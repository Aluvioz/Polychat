# Issue #111 — horários de leitura

## Escopo desta entrega

Esta entrega da Issue #111 trata da consulta e apresentação dos horários persistidos de leitura das mensagens enviadas pelo usuário autenticado.

- Reutiliza a tabela existente `public.message_reads` e sua chave composta por mensagem/leitor.
- Mantém o registro de leitura no endpoint autenticado `POST /api/conversations/[conversationId]/read`.
- Consulta os recibos pelo endpoint `GET /api/conversations/[conversationId]/read?messageId=...`.
- Restringe a consulta à conversa solicitada, às mensagens enviadas pelo usuário autenticado e aos IDs informados.
- Usa o JWT da sessão do chamador; as policies RLS existentes permanecem como fronteira de autorização.
- Apresenta na interface os valores persistidos de `message_reads.read_at`, sem expor o UUID interno do leitor.
- Não cria tabelas/colunas, não altera policies e não modifica o fluxo de envio/persistência de mensagens.
- Falha na consulta de recibos não impede a abertura do histórico persistido.

## Funcionalidades preexistentes na main

- A RPC `list_recent_conversations()` fornece última mensagem, timestamp de atividade, preview e contador de não lidas.
- O contador deriva das mensagens persistidas e dos registros em `message_reads`, excluindo mensagens próprias e excluídas.
- A interface exibe preview, horário da última atividade, contador e estado vazio.
- A abertura do histórico registra recibos para mensagens recebidas na página carregada.

Esses comportamentos preexistentes são contexto da integração, não novas entregas desta issue.

## Validação

A homologação integrada no Polyford com duas contas foi executada e confirmada pelo responsável pelo teste. Foram exercitados:

- Envio e recebimento de mensagens entre as duas contas.
- Leitura da mensagem pela segunda conta e apresentação do horário persistido ao remetente.
- Persistência do horário após refresh e reabertura do histórico.
- Isolamento de conversa sem autorização.
- Reconexão e recuperação do histórico.

Não incluir logout ou expiração de sessão como cenário desta homologação da Issue #111.

Os testes automatizados em `tests/conversation-messages-service.test.mjs` cobrem consulta de recibos com JWT e filtros de conversa/remetente/IDs, deduplicação, lista vazia, timestamp inválido e registro de leitura apenas para mensagens não próprias e não excluídas. Os testes que usam `fetchImpl` simulado não comprovam, isoladamente, a execução real das policies RLS no Supabase.

Não há evidência nesta documentação de testes automatizados específicos dos handlers HTTP GET/POST nem de testes de componente que comprovem a renderização visual. Esses limites não anulam a homologação integrada já realizada.

## Limite de escopo da PR #205

O objetivo desta PR é a visualização dos horários de leitura da Issue #111. O diff atualmente associado à PR #205 contém também arquivos de outras entregas, incluindo:

- Workflow e documentação de outras issues.
- Rotas e serviços de envio/persistência de mensagens (Issue #109).
- Provisionamento/reset de senha e console de TI (Issue #104 e fluxo relacionado).
- Migrations de idempotência/publicação Realtime de mensagens.
- Arquivos de autenticação, auditoria e testes de outros fluxos.

Esses itens não são requisitos da visualização de horários de leitura e não devem ser atribuídos à Issue #111. Esta documentação registra a divergência, mas não a corrige: para remover o impedimento SQA, o diff da PR precisa ser efetivamente separado/alinhado ao escopo da Issue #111. Uma justificativa documental não substitui essa separação.

## Estado de revisão — 2026-11-29

- PR: [#205](https://github.com/Aluvioz/Polychat/pull/205).
- Issue relacionada: [#111](https://github.com/Aluvioz/Polychat/issues/111).
- A homologação integrada está registrada como concluída.
- A pendência de escopo do diff permanece aberta.
- A PR deve permanecer em Draft até o diff estar alinhado e ocorrer nova revisão SQA/Tech Lead.
- Esta documentação não declara aprovação SQA, não autoriza merge e não autoriza deploy em produção.
