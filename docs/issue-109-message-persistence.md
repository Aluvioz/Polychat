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

Uma execução anterior do CI passou em testes automatizados, ESLint, TypeScript, build Next.js e smoke test. Depois disso, o alvo `on_conflict` e a sequência da migration foram corrigidos; a revisão atual ainda precisa de uma nova execução de CI. A primeira instalação limpa aplicou uma revisão anterior da migration em PostgreSQL descartável, mas falhou ao iniciar todos os containers porque a porta 54324 já estava ocupada pelo Inbucket; as asserções de integração foram ignoradas. Essa execução não valida a migration atual. A migration atual ainda precisa ser validada em instalação limpa e aplicada no Supabase de desenvolvimento após reconciliação do histórico. O fluxo de retry da interface mantém a mensagem pendente na memória da página; recarregar/fechar a página antes da confirmação não é coberto por uma fila durável no cliente. A homologação de realtime requer confirmar a publicação `supabase_realtime` e observar o evento após commit no ambiente.




## Revisão read-only das policies no Supabase

No projeto Polyford, a policy `messages_insert_member` exige `sender_profile_id = auth.uid()` e `private.can_send_to_conversation(conversation_id)`. A função verifica perfil ativo, membership vigente (`ended_at IS NULL`) e conversa com status `active`. A policy `messages_select_authorized` exige `private.can_read_conversation(conversation_id)`. A rota usa o JWT do usuário e não usa chave privilegiada para gravar mensagens. Essa inspeção confirma a regra declarada no banco, mas não substitui testes de integração com sessões reais.

## Estado do Supabase de desenvolvimento

O projeto Polyford possui uma entrada de histórico remota `20261128182032_issue_109_message_idempotency`, mas a inspeção read-only de `public.messages` não encontrou a coluna `client_message_id`. Para não criar uma migration local com timestamp anterior ao histórico remoto nem assumir o conteúdo de uma alteração já aplicada, esta entrega usa a versão posterior `20261128190000`. A migration desta PR ainda não foi aplicada ao projeto remoto; essa aplicação deve ocorrer após revisão e reconciliação do histórico.

## Preview e bloqueios externos

Uma execução anterior do CI concluiu com sucesso. O Preview da Vercel falhou no typecheck de `src/app/api/conversations/direct/route.ts:53` (TS2345: valor `number | undefined` passado onde `number` é exigido). Esse arquivo não integra as alterações desta issue; a rota foi preservada para não ampliar o escopo. O resultado do Preview para o commit atual ainda está pendente.

A primeira tentativa de instalação limpa aplicou uma revisão anterior da migration no PostgreSQL descartável, mas a inicialização dos containers foi interrompida porque a porta 54324 estava ocupada pelo Inbucket. As asserções de integração foram ignoradas; uma nova execução da versão atual ainda é necessária.

Este documento descreve a implementação e as evidências atuais; não declara aplicação da migration no Supabase de desenvolvimento nem homologação SQA.
