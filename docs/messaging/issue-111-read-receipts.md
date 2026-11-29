# Issue #111 — confirmação de leitura e mensagens não lidas

## Implementação acrescentada

- Reutiliza a tabela persistida `public.message_reads` e sua chave composta por mensagem/leitor.
- A leitura continua sendo registrada pelo endpoint autenticado `POST /api/conversations/[conversationId]/read`.
- O novo `GET /api/conversations/[conversationId]/read?messageId=...` consulta recibos somente para mensagens enviadas pelo usuário autenticado e dentro da conversa solicitada.
- A consulta usa o JWT do chamador e a relação `messages -> message_reads`; as políticas RLS existentes determinam quais recibos podem ser vistos.
- A interface apresenta os horários persistidos `read_at` nas mensagens enviadas pelo usuário. Se houver mais de um recibo (por exemplo, em uma conversa em grupo), exibe os horários disponíveis sem inferir identidade ou prioridade entre leitores.
- Falha ao consultar recibos não impede a abertura do histórico persistido.

## Funcionalidades já existentes na main

- A RPC `list_recent_conversations()` fornece última mensagem, timestamp de atividade, preview e contador de não lidas.
- O contador deriva das mensagens persistidas e dos registros em `message_reads`, excluindo mensagens do próprio usuário e mensagens excluídas.
- A interface exibe preview, horário da última atividade, contador e estado vazio.
- A abertura do histórico registra recibos para mensagens recebidas na página carregada.

## Limites

- O contador e a lista são atualizados por nova consulta; atualização automática em tempo real entre sessões depende da ADR-007, que permanece Proposed.
- A implementação não cria nova tabela/coluna nem altera RLS.
- Os horários são apresentados sem nomes de leitores, pois o requisito RF-019 pede o horário da leitura e não define uma regra de identificação/ordenação de leitores em grupos.
- A Issue #111 não deve ser declarada concluída até a integração e validação dos fluxos de mensagens e a sincronização dependente do Realtime aprovado.

## Revisão complementar e resultado real do CI — 2026-11-29

### Revisão estática da PR #205

A revisão do HEAD `97a75154a748059813b7ec0f008ba5af5d74983d` confirmou:

- O endpoint GET exige sessão válida e perfil `user`; a identidade usada na consulta vem da sessão validada no servidor.
- A consulta usa o JWT do chamador, limita os registros à conversa, ao remetente autenticado e aos IDs solicitados, e permanece sujeita às policies RLS existentes.
- A resposta expõe somente `messageId` e `readAt`; o UUID interno do leitor não é enviado à interface.
- Falha na consulta dos recibos não impede o carregamento do histórico persistido.
- Não foram identificadas alterações de schema, policies ou uso de `service_role` no fluxo de recibos revisado.

### Cobertura automatizada identificada

Em `tests/conversation-messages-service.test.mjs`, os testes cobrem:

- Consulta de horários de leitura para mensagens enviadas pelo usuário autenticado, com JWT e filtros de conversa/remetente/IDs.
- Deduplicação de IDs repetidos na solicitação.
- Retorno vazio sem consulta à tabela de mensagens quando a lista de IDs está vazia.
- Rejeição de timestamp inválido.
- Registro de leitura apenas para mensagens não próprias e não excluídas, usando o JWT do usuário.

Limites da cobertura atual:

- Não foram identificados testes automatizados específicos do handler HTTP GET/POST para autenticação, validação de parâmetros e mapeamento de respostas.
- Não foram identificados testes de componente/interface que comprovem a renderização dos horários de leitura.
- Os testes com `fetchImpl` simulado não comprovam o comportamento efetivo das policies RLS, nem substituem o teste integrado com duas contas no Polyford.
- A consulta de recibos ocorre ao carregar o histórico; atualização automática entre sessões continua dependente do Realtime previsto na ADR-007.

### CI — resultado observado no GitHub

No HEAD acima, em 2026-11-29, foram observadas duas execuções concluídas com sucesso:

- [CI — execução #701](https://github.com/Aluvioz/Polychat/actions/runs/46199772815): job `Lint, typecheck and build` aprovado. Passaram instalação de dependências, testes automatizados, ESLint, verificação TypeScript, build Next.js e smoke test da aplicação compilada.
- [CI — execução #770](https://github.com/Aluvioz/Polychat/actions/runs/46199772827): job `build` concluído com sucesso.

Esses resultados atestam os checks automatizados executados nesses workflows e nesse commit; não atestam validação integrada no Polyford.

### Pendências preservadas

- Preview correspondente ao commit ainda indisponível; não usar deployment antigo/falho como evidência.
- Aguardar Preview válido para validar o fluxo integrado no Polyford, incluindo RLS real, persistência e comportamento entre duas contas.
- Obter as revisões formais do SQA e do Tech Lead.
- Manter a PR #205 em Draft e a Issue #111 aberta até que as validações e aprovações pendentes sejam concluídas.
