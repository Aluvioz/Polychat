# Issue #109 — envio e persistência de mensagens textuais

## Implementação

- A rota `POST /api/conversations/{conversationId}/messages` autentica a sessão e aceita somente o perfil `user`.
- O identificador do remetente é obtido da sessão validada no servidor; não é aceito do corpo da requisição.
- A gravação usa o JWT do próprio usuário no Supabase Data API. As políticas RLS existentes continuam responsáveis por validar perfil ativo, participação vigente e conversa ativa.
- A resposta HTTP de sucesso só é enviada depois que o Supabase confirma a gravação.
- A coluna `messages.client_message_id` e o índice único por remetente/chave implementam idempotência. O índice inclui linhas legadas com chave nula (PostgreSQL permite múltiplos NULLs em índice UNIQUE), e o endpoint informa explicitamente `on_conflict=sender_profile_id,client_message_id` ao PostgREST. O cliente deve gerar um UUID por envio lógico e reutilizá-lo em todas as tentativas.
- Uma repetição com a mesma chave e o mesmo conteúdo retorna a mensagem persistida; reutilização da chave com conversa ou conteúdo diferente retorna conflito.
- A migration adiciona `public.messages` à publicação padrão `supabase_realtime`, quando essa publicação existe e a tabela ainda não está nela. O evento é consequência da gravação confirmada no banco.
- A tela de conversa permite enviar texto e mantém uma tentativa pendente em memória para retry com a mesma chave quando a conexão volta, além de oferecer retry manual.

## Contrato da requisição

```http
POST /api/conversations/{conversationId}/messages
Content-Type: application/json

{
  "body": "Texto da mensagem",
  "clientMessageId": "UUID gerado pelo cliente"
}
```

Respostas:
- `201`: mensagem gravada nesta requisição.
- `200`: mensagem já havia sido gravada para a mesma chave idempotente.
- `400`: conteúdo vazio/inválido ou chave inválida.
- `401`: sessão ausente, inválida ou expirada.
- `403`: RLS negou a operação por falta de autorização/participação.
- `409`: chave idempotente reutilizada com conteúdo/conversa diferente.
- `503`: falha recuperável ou impossibilidade de confirmar a gravação; o cliente deve repetir usando a mesma chave.

## Verificações automatizadas

Foi adicionado `tests/issue-109-message-send.test.mjs` cobrindo gravação com JWT do usuário, retry idempotente, conflito de chave, conteúdo inválido, negação RLS e falha de rede.

Comandos do projeto:
- `npm test`
- `npm run lint`
- `npm run typecheck`
- `npm run build`

## Limitações e evidências pendentes

Uma execução anterior do CI passou em testes automatizados, ESLint, TypeScript, build Next.js e smoke test. Depois disso, o alvo `on_conflict` e a sequência da migration foram corrigidos; a revisão atual ainda precisa de uma nova execução de CI. A primeira instalação limpa aplicou uma revisão anterior da migration em PostgreSQL descartável, mas falhou ao iniciar todos os containers porque a porta 54324 já estava ocupada pelo Inbucket; as asserções de integração foram ignoradas. Essa execução não valida a migration atual. O fluxo de retry da interface mantém a mensagem pendente em memória da página; recarregar/fechar a página antes da confirmação não é coberto por uma fila durável no cliente. A homologação de realtime requer confirmar a publicação `supabase_realtime` e observar o evento após commit no ambiente.

## Revisão read-only das policies no Supabase

No projeto Polyford, a policy `messages_insert_member` exige `sender_profile_id = auth.uid()` e `private.can_send_to_conversation(conversation_id)`. A função verifica perfil ativo, membership vigente (`ended_at IS NULL`) e conversa com status `active`. A policy `messages_select_authorized` exige `private.can_read_conversation(conversation_id)`. A rota usa o JWT do usuário e não usa chave privilegiada para gravar mensagens. Essa inspeção confirma a regra declarada no banco, mas não substitui testes de integração com sessões reais.

## Estado do Supabase de desenvolvimento

A inspeção do projeto Polyford encontrou a entrada remota `20261128182032_issue_109_message_idempotency` no histórico, mas a tabela `public.messages` não possuía a coluna `client_message_id`, o índice único correspondente nem a permissão de INSERT nessa coluna. A publicação `supabase_realtime` também não incluía `public.messages`. Isso explica a falha de persistência: a rota enviava a coluna idempotente, mas o schema remoto não estava alinhado e a aplicação convertia a resposta de erro do PostgREST em `503`, mantendo a mensagem pendente.

A correção foi aplicada no Supabase de desenvolvimento pela migration remota `20261128195938_issue_109_message_idempotency_repair`. A verificação posterior confirmou:
- coluna `client_message_id uuid` presente;
- índice único `messages_sender_client_message_unique` em `(sender_profile_id, client_message_id)`;
- privilégio `INSERT` da coluna para `authenticated`;
- tabela `public.messages` incluída na publicação `supabase_realtime`.

O SQL correspondente foi versionado na branch desta PR como `supabase/migrations/20261128195938_issue_109_message_idempotency_repair.sql`, para manter o repositório alinhado ao histórico remoto. A migration original de 19:00 foi preservada.

## Preview e bloqueios externos

O Preview da Vercel do commit anterior `42463b1` foi concluído como `READY`. Após a correção de schema, a migration de reparo foi versionada na branch; o novo commit precisa concluir CI e gerar um Preview atualizado. Ainda é necessária uma tentativa real de envio autenticada no Preview para confirmar a resposta ponta a ponta. A instalação local de Supabase ainda não teve suas asserções de integração concluídas, pois a inicialização dos containers foi interrompida anteriormente pela porta 54324 ocupada pelo Inbucket.

Este documento registra a correção de schema e as evidências verificadas; não declara homologação SQA nem aprovação final.
