# Issue #124 — Auditoria de login TI e ações privilegiadas

**Baseline:** POLY-REQ-001 v0.5  
**ADR relacionada:** ADR-010 — Proposed (regras de produto consolidadas; integrações técnicas ainda parciais)  
**Estado deste documento:** fotografia de implementação e evidências para revisão; não representa homologação nem aceite integral.

## 1. Estruturas e responsabilidades

O projeto mantém duas estruturas, sem terceira trilha paralela:

- **Auditoria privilegiada:** `public.privileged_action_audit`, com writer SQL `public.write_privileged_audit_event` e módulo central `src/audit/privileged-audit.mjs`. `src/audit/privileged-audit-rest.mjs` é somente um adaptador de transporte REST que delega validação do evento, validação do ator e sanitização ao writer central; não cria writer SQL nem uma terceira trilha. Acesso de aplicação é server-side.
- **Auditoria genérica:** `public.audit_events`, com writer `src/audit/audit-events.mjs` e controles de retenção da Issue #102.

A classificação do evento deve seguir o catálogo e a responsabilidade documentada. Não registrar o mesmo fato nas duas estruturas apenas por ser uma ação administrativa.

## 2. Entregas existentes reutilizadas

| Entrega | Situação comprovada | Limite preservado |
|---|---|---|
| PR #170 — base privilegiada | Integrada à `main`; migration correta `supabase/migrations/20261125222249_issue_124_privileged_audit.sql`, tabela, catálogo, função SQL, RLS server-only, writer e pesquisa | Nove testes unitários e verificações remotas de ACL/RLS/sanitização; não houve gravação positiva com ator TI real no ambiente consultado |
| PR #173 — auditoria genérica | Integrada à `main`; `audit_events`, writer, append-only, retenção investigativa e descarte controlado | Não substitui callsites ausentes; descarte implementado cobre `audit_events`, não a trilha privilegiada |
| PR #178 — grupos | Integrada à `main`; criação e edição de nome de grupos | RPCs gravam mutação e evento privilegiado na mesma transação PostgreSQL |
| PR #207 — membership | Integrada à `main`; inclusão e remoção de participantes | RPCs de membership e auditoria são transacionais; revogação de links de download permanece pendente na Issue #113/#117 |
| PR #187 — reset de senha | Integrada à `main`; reset de senha de identidade Auth já existente | `account.updated` é gravado na trilha privilegiada; chamada Auth e gravação de auditoria são remotas e separadas, sem transação distribuída. Falha de auditoria após alteração exige reconciliação |
| PR #124 — login TI e pesquisa | Implementação nesta branch, ainda não integrada à `main` | Requer CI atualizado, revisão independente e evidência real/homologação |

## 3. Matriz de cobertura operacional

| Operação | Handler/fluxo existente | Evento | Estrutura | Instrumentação e atomicidade | Teste/evidência | Situação e dependência |
|---|---|---|---|---|---|---|
| Login TI bem-sucedido | `POST /api/auth/login` nesta branch | `admin.login.succeeded` | `privileged_action_audit` | Writer chamado antes da emissão dos cookies; ator vem do perfil retornado pela autenticação server-side | Testes unitários; SQL PostgreSQL #124 12/12 no Polyford dev; clean-install #46528636029 e #46529317825 success: login TI HTTP, evento persistido, cookies seguros, bundle sem segredo e teste de TI inativo | Implementado e validado em Supabase local descartável; homologação hospedada continua pendente |
| Falha de login de TI conhecido | `POST /api/auth/login` + callback em `loginWithUsername` nesta branch | `admin.login.failed` | `privileged_action_audit` | Para tentativa sem sessão validada, ator é `null`; falha de persistência retorna erro genérico e não concede sessão | Testes unitários para TI conhecido, usuário comum e falha do writer | Implementado nesta branch; não inventar eventos para falha de usuário comum |
| Pesquisa de auditoria | `GET /api/admin/audit` nesta branch | Não gera evento de consulta por si só | Lê `privileged_action_audit` | TI ativo e compatibilidade de dispositivo validados server-side; paginação/filtros; `Cache-Control: no-store` | Workflows #46528636029 e #46529317825 success: Usuário 403; TI ativo 200 com evento; após desativação, novo login e sessão TI existente foram negados (401), com `Cache-Control: no-store` | Implementado e validado em Supabase local descartável; homologação hospedada e revisão independentes pendentes |
| Criação de conta | Nenhum handler de criação de identidade encontrado na `main` | `account.created` | Privilegiada, conforme catálogo | Não há operação para instrumentar | Não há teste de fluxo | Pendente; Issue #104 depende da decisão técnica de provisionamento/identidade |
| Listagem/pesquisa de contas TI | `GET /api/ti/users` (`src/admin/user-admin.mjs`) | Nenhum evento de listagem explicitamente estabelecido na baseline; não inventar `sensitive.consultation` sem confirmação | Não há callsite de auditoria identificado | Handler exige TI ativo e dispositivo compatível; chave privilegiada usada somente server-side; retorna metadados de perfil, sem credenciais | `tests/user-admin.test.mjs` usa `fetchImpl` simulado; não comprova RLS/integração real | Handler implementado; classificação/auditoria da consulta precisa de decisão documental, sem criar evento por suposição |
| Alteração de conta — reset de senha | `POST /api/ti/users/{profileId}/password` (PR #187) | `account.updated`, metadata `operation=password_reset` | `privileged_action_audit` | Auth Admin API e gravação de auditoria são chamadas separadas; não afirmar atomicidade distribuída. Falha de auditoria após reset exige reconciliação | Testes unitários registrados na PR #187; sem integração com identidade real | Parcialmente implementado; Issue #104 permanece aberta para provisionamento |
| Desativação/reativação de conta | Não foi identificado handler administrativo correspondente | `account.deactivated` / evento aplicável do catálogo | Privilegiada | Sem callsite; não criar handler artificial | Sem teste de fluxo | Pendente; depende do ciclo de vida de contas |
| Criação de grupo | `POST /api/ti/groups` (PR #178) | `group.created` | `privileged_action_audit` | RPC `create_group_with_audit`; mutação e evento na mesma transação | `supabase/tests/issue_112_group_admin.integration.sql`; evidência de CI/Polyford registrada na PR #178 | Implementado e testado no escopo da PR #178 |
| Edição do nome do grupo | `PATCH /api/ti/groups/:groupId` (PR #178) | `group.updated` | `privileged_action_audit` | RPC `update_group_with_audit`; mutação e evento na mesma transação | Mesmo roteiro SQL da #112 | Implementado e testado no escopo da PR #178 |
| Inclusão/remoção de participante | `POST/DELETE /api/ti/groups/:groupId/members` (PR #207) | `group.member_added` / `group.member_removed` | `privileged_action_audit` | RPCs de membership e auditoria na mesma transação | `supabase/tests/issue_113_membership.integration.sql`; CI #709 e instalação limpa #230 registrados na PR #207 | Implementado; revogação imediata de links emitidos continua pendente |
| Consulta administrativa de conversas | Nenhum endpoint/handler de consulta de conteúdo identificado | `sensitive.consultation` | Privilegiada | Não habilitar consulta de conteúdo nesta entrega. A regra de produto já permite consulta por qualquer TI, sem justificativa/segunda aprovação; a integração técnica e os controles continuam pendentes | Sem teste de fluxo | Pendente; não reabrir decisão de produto; ADR-010 permanece Proposed até integrações e revisão |
| Consulta/tratamento/encerramento de alertas | Fila e handlers completos não identificados | Eventos conforme catálogo vigente | Genérica e/ou privilegiada conforme evento e catálogo; sem duplicação | PR #173 contém trigger de auditoria genérica para fechamento, mas não entrega a fila/fluxo completo | Testes SQL da #102 cobrem controles de auditoria; não comprovam fila funcional | Pendente das Issues #122 e #123 |
| Download/liberação de anexos | Upload parcial existe em PR #185; download não identificado na `main` | Evento administrativo aplicável | Conforme catálogo; não duplicar em duas trilhas | Sem fluxo de download/liberação para instrumentar | Teste de bucket/upload não comprova download, scanner ou revogação | Pendente das Issues #116/#117 |
| Alteração de configurações | Nenhum handler administrativo/callsite verificado | `configuration_changed` permanece no catálogo genérico | `audit_events` | Triggers automáticos de configuração foram removidos na PR #173; writer existe, callsite não | Sem teste de handler | Pendente; não declarar cobertura pela existência do evento no catálogo |
| Exportação de conversas | Nenhum handler identificado | `sensitive.consultation`/evento de exportação conforme catálogo vigente | Privilegiada | Sem callsite | Sem teste de fluxo | Pendente; depende de implementação administrativa |
| Edição/exclusão administrativa de mensagens | Não foi identificado handler HTTP completo | Evento de alteração conforme catálogo | PR #173 registra operações por trigger em `audit_events`; não confundir com handler privilegiado | Trigger é transacional com a mutação SQL coberta; integração de aplicação permanece pendente | Testes SQL da PR #173 cobrem triggers; não comprovam jornada administrativa E2E | Parcial na camada de banco; handler/E2E pendentes |

## 4. Regras de segurança obrigatórias

- A identidade do ator de sucesso deve vir exclusivamente da sessão/perfil validado no servidor. Não aceitar `actor_profile_id` do corpo, query ou cabeçalho enviado pelo cliente.
- Para falha de login sem identidade autenticada, usar ator nulo somente no evento `admin.login.failed`, conforme a função SQL e o catálogo.
- `SUPABASE_SECRET_KEY` permanece exclusivamente no servidor. Nunca expor em `NEXT_PUBLIC_*`, bundle, logs ou respostas.
- Metadados devem conter somente contexto operacional mínimo. Não registrar senha, token, cookie, chave, cabeçalho Authorization, conteúdo integral de mensagem ou anexo.
- Pesquisa administrativa exige TI ativo; usuários comuns e TI desativado devem receber negação. A rota também deve aplicar a compatibilidade de dispositivo do perfil TI.
- Falha de persistência no login TI deve falhar fechada: não emitir cookies de sessão.
- Para mutações administrativas executadas no PostgreSQL, usar a RPC transacional existente/padrão aprovado. Não simular atomicidade com duas chamadas remotas independentes.
- A consulta administrativa de conversas é regra funcional aprovada pela FORD para qualquer TI, sem justificativa obrigatória ou segunda aprovação. A pendência é técnica (handler, autorização, auditoria, evidência e revisão), não uma nova decisão de produto.

## 5. Evidências e estados independentes

| Área | Especificado | Implementado | Testado | Executado em integração real | Aprovado formalmente |
|---|---|---|---|---|---|
| Login TI / pesquisa (esta branch) | Sim | Sim, na branch | Testes unitários versionados; CI desta atualização pendente | Não comprovado para identidade TI real | Não |
| Grupos (#112) | Sim | Sim | Testes unitários e SQL registrados | Polyfordtest/CI conforme PR #178 | Revisão técnica registrada; SQA integral da entrega ainda depende dos registros da PR |
| Membership (#113) | Sim | Sim | Testes unitários e SQL registrados | Banco PostgreSQL local descartável no CI; evidência remota conforme PR #207 não equivale a download revogável | PR #207 integrada; critério de revogação de links permanece pendente |
| Reset de senha (#104) | Sim | Parcial | Testes unitários | Sem identidade real | Não encerra #104 |
| Consulta de conteúdo, alertas, anexos, exportação, configurações | Sim | Não/Parcial conforme matriz | Apenas controles de banco específicos onde indicado | Não | Não |

## 6. Pendências para revisão integral da Issue #124

1. CI #46526145805 e #46526141819 concluídos com sucesso no HEAD `8ec9726f31cb4b9567ece650f11c36a2d8e97057`; o workflow UX #46526141790 permanecia em execução na última consulta. Confirmar seu resultado final e a instalação limpa Supabase antes de declarar validação completa.
2. Obter nova revisão independente SQA e parecer do Tech Lead sobre o HEAD atual; o parecer SQA registrado em 27/11 antecede a reconciliação final da branch.
3. Validar login TI com identidade sintética autorizada em ambiente de teste, sem utilizar produção e sem criar dados fictícios em ambiente não autorizado.
4. Conferir persistência real dos eventos de login e pesquisa protegida com identidade TI ativa no ambiente autorizado.
5. Manter explícitas as operações sem handler; integrar eventos quando os respectivos fluxos forem entregues, sem duplicar PRs #173, #178 e #207.
6. Preservar o estado Draft até que as pendências de implementação, integração e revisão aplicáveis sejam tratadas.

## 7. Histórico de atualização

- 26/11/2026 — PR #170 integrada: base privilegiada, catálogo, função SQL, writer e pesquisa.
- 26/11/2026 — PR #173 integrada: auditoria genérica e controles de retenção.
- 27/11/2026 — PR #178 integrada: criação/edição de grupos com auditoria transacional.
- 29/11/2026 — PR #207 integrada: membership com auditoria transacional; revogação de links permanece pendente.
- 30/11/2026 — atualização desta branch: integração de login TI, pesquisa protegida e matriz reconciliada com entregas posteriores da `main`.


## Complemento — teste de integração PostgreSQL (30/11/2026)

Foi adicionado `supabase/tests/issue_124_privileged_audit.integration.sql` à suíte de instalação limpa do workflow `.github/workflows/supabase-clean-install.yml`. O script usa três identidades Auth sintéticas, executa as verificações em uma única transação e termina obrigatoriamente com `ROLLBACK`.

**Execução observada no Polyford de desenvolvimento (PostgreSQL 17.11.0.019): 12/12 verificações aprovadas.** A execução confirmou:

- RLS habilitado e ausência de policies públicas na tabela privilegiada;
- ausência de privilégios diretos de leitura/inserção para `anon` e `authenticated`;
- acesso de leitura/inserção restrito a `service_role`, sem UPDATE/DELETE/TRUNCATE;
- execução do writer restrita a `service_role`;
- persistência de `admin.login.succeeded` para ator TI ativo;
- persistência de `admin.login.failed` sem identidade validada;
- remoção recursiva de chaves de credenciais nos metadados;
- rejeição de ator comum e TI inativo;
- rejeição de UPDATE/DELETE pelo trigger append-only.

A consulta imediatamente posterior confirmou **zero** usuários Auth sintéticos, perfis sintéticos e eventos de auditoria de teste remanescentes. O script não altera dados persistentes do ambiente.

**Limite:** este teste valida o writer, as permissões e as invariantes PostgreSQL da trilha. Não comprova login HTTP real no navegador nem pesquisa `GET /api/admin/audit` com sessão TI hospedada; essas evidências permanecem pendentes.


### Execução do workflow clean-install — 30/11/2026

A primeira execução após incluir o script (#46528370011) falhou na etapa `Set up Supabase CLI`: `supabase/setup-cli@v1` não conseguiu resolver `latest` devido a `rate limit exceeded` na API do GitHub. A stack local nem chegou a ser inicializada, os testes SQL não foram executados e a limpeza falhou apenas porque o workspace não existia.

Correção aplicada no commit `399612d14a803e4f85a5d70b93461eef21c72cee`: fornecer `${{ github.token }}` ao setup-cli e tornar a limpeza condicional à existência de `supabase/config.toml`. A nova execução #46528636029 estava em andamento na última consulta; nenhum resultado positivo é atribuído a ela até sua conclusão.


### Resultado final do workflow clean-install — 30/11/2026

A execução #46528636029 concluiu com **success** no commit de código `399612d14a803e4f85a5d70b93461eef21c72cee`. O workflow:

- iniciou stack Supabase local descartável;
- aplicou as 25 migrations da branch em banco vazio;
- executou os scripts de integração disponíveis (#112, #113, #124, #107) e os roteiros obrigatórios #101/#102;
- confirmou a correspondência do histórico local de migrations (25 arquivos / 25 entradas);
- executou build Next.js e verificou 19 arquivos estáticos sem a chave server-side exata;
- validou login HTTP de Usuário, rejeição genérica para senha incorreta/conta desconhecida e bloqueio do Usuário na rota de auditoria (403);
- validou login HTTP TI, cookies `HttpOnly`/`Secure`/`SameSite=Lax`, persistência de `admin.login.succeeded`, pesquisa `GET /api/admin/audit` com resposta 200 e presença do evento;
- validou falha de senha de TI conhecido com `admin.login.failed` sem atribuir ator não autenticado;
- encerrou a stack local com sucesso.

O CI #46528636004 e #46528636006 também concluiu com success; o status Vercel do commit `399612d` retornou success. A execução UX/browser #46528635979 ainda estava em andamento na última consulta.

**Limite:** esses testes são integração real com Supabase/PostgreSQL local descartável e HTTP local. Não equivalem a homologação do deployment Vercel ou login em Polyford hospedado, nem cobrem operações administrativas sem handlers. A PR permanece Draft para revisão independente.


### Resultado do workflow UX/browser — 30/11/2026

O workflow UX #46528635979 concluiu com **success** e publicou o artefato `ux129-login-browser-evidence.zip` (Artifact ID `15431007151`). Foram aprovados cinco cenários de interface/login: Chromium mobile 320px, Chromium mobile 390px, WebKit mobile 390px, Chromium desktop 1280px e Firefox desktop 1280px. As verificações axe reportaram zero violações nos estados inicial e de erro.

**Limite:** o cenário de erro de login do teste browser utiliza resposta simulada; portanto, esse workflow é evidência de navegação/layout/teclado/acessibilidade automatizada da tela, não de autenticação real. O login TI HTTP real e a pesquisa protegida foram validados separadamente pelo clean-install #46528636029. Edge, dispositivos físicos Android/iOS e homologação FORD permanecem fora desta evidência.


### Verificação de TI desativado e revogação de sessão — workflow #46529317825

O clean-install foi repetido após acrescentar o cenário de TI desativado e concluiu com **success**. O teste confirmou, por HTTP real em Supabase local descartável:

- TI ativo autentica e consulta a trilha (200);
- após desativar o perfil, novo login TI é negado (401);
- o cookie da sessão TI emitida antes da desativação não permite mais consultar `GET /api/admin/audit` (401);
- a tentativa de login do TI desativado e a tentativa com senha incorreta geram `admin.login.failed` sem atribuir identidade não validada;
- perfil é reativado apenas para completar o cenário de senha incorreta; a stack local é descartada ao final.

CI #46529317812/#46529317834, UX #46529317945 e clean-install #46529317825 concluíram com success. O status Vercel do commit `12c22f25` estava pending na última consulta. A execução não é homologação em Polyford hospedado/produção.
