# Issue #113 — gestão de integrantes e membership

## Escopo desta implementação incremental

Esta branch acrescenta operações administrativas de inclusão e remoção de participantes em grupos, mantendo o modelo existente em `public.memberships`.

- `POST /api/ti/groups/:groupId/members`: adiciona uma conta ativa ao grupo.
- `DELETE /api/ti/groups/:groupId/members`: encerra o período atual de participação.
- As duas rotas exigem sessão TI ativa e compatibilidade de dispositivo validada por `authorizeNextRequest`.
- O ator é obtido exclusivamente de `authorization.session.user.id`; o cliente informa somente `profileId` como alvo.
- A chave `SUPABASE_SECRET_KEY` é utilizada exclusivamente no servidor.
- As RPCs verificam novamente o ator TI ativo e a conta-alvo ativa no PostgreSQL.
- A mutação e o evento `group.member_added` ou `group.member_removed` são gravados na mesma transação PostgreSQL.
- Não é criada tabela paralela de participantes. Cada reinclusão cria um novo período em `public.memberships`.

## Proteção do histórico por período de membership

A migration substitui as funções auxiliares de leitura de mensagens/anexos e as policies de leitura correspondentes para exigir que a mensagem tenha sido criada durante o período de membership vigente do usuário.

Consequências:
- Membership encerrada deixa de autorizar novas leituras.
- Uma reinclusão não restaura acesso a mensagens de períodos anteriores.
- Anexos vinculados a mensagens anteriores seguem a mesma fronteira de autorização.
- O acesso administrativo TI previsto nas policies existentes é preservado.
- As regras e permissões de conversas individuais não são alteradas.

## Limitação que impede declarar a Issue #113 concluída

O requisito RF-006 / CA-006.6 exige revogação imediata de links de download previamente emitidos. A fotografia técnica da ADR-008 informa que o repositório ainda não possui endpoint de download/signed URL: o Storage tem bucket privado e upload server-side parcial, mas download autorizado, emissão e revogação de links continuam pendentes.

Portanto, esta branch **não declara** a revogação de links previamente emitidos como implementada ou testada. A ADR-008 permanece Proposed e não há mecanismo de download vigente no código da `main` que possa ser invalidado por esta entrega. A definição e validação desse mecanismo devem ocorrer no escopo de Storage correspondente, sem introduzir uma solução arbitrária nesta issue.

## Testes e evidências

Adicionados:
- Testes unitários do serviço de membership e do limite HTTP/autorização.
- Roteiro SQL de integração para inclusão/remoção atômicas, auditoria, bloqueio de auto inclusão/saída e acesso por período de membership.

**Validações executadas no commit `5c0528eab2545ba423bcee7701f825f71aa79f55`:**

- **CI #709 — concluído com sucesso:** `npm test` aprovou 188 testes (0 falhas); ESLint, verificação TypeScript, build Next.js e smoke test HTTP da página inicial também passaram.
- **CI #778 — concluído com sucesso:** job `build` finalizado com conclusão `success`. Esta execução complementar não substitui as verificações detalhadas registradas no CI #709.
- **Supabase clean migration install #230 — concluído com sucesso:** stack Supabase descartável iniciada; migrations aplicadas em banco PostgreSQL local vazio; roteiro de integração executado com resultado `issue_113_result = PASS` e `assertions_passed`; verificação do histórico de migrations concluída. A execução utilizou ambiente local descartável, não o projeto Supabase de produção.
- **Vercel:** o check associado reportou `build-rate-limit`; não há Preview Vercel confirmado por essas execuções.

O roteiro SQL termina em `ROLLBACK`. Sua execução validada ocorreu no ambiente local descartável do workflow, nunca no projeto de produção.

## Estado

Entrega incremental em revisão. Não conclui a Issue #113 enquanto o critério de revogação de links de download não tiver implementação e evidência verificável.
