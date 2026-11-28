# Issue #109 — envio e persistência de mensagens textuais

## Implementação

- A rota `POST /api/conversations/{conversationId}/messages` autentica a sessão e aceita somente o perfil `user`.
- O identificador do remetente é obtido da sessão validada no servidor; não é aceito do corpo da requisição.
- A gravação usa o JWT do próprio usuário no Supabase Data API. As políticas RLS existentes continuam responsáveis por validar perfil ativo, participação vigente e conversa ativa.
- A resposta HTTP de sucesso só é enviada depois que o Supabase confirma a gravação.
- A coluna `messages.client_message_id` e o índice único por remetente/chave implementam idempotência. O índice permite múltiplas linhas legadas com chave nula. O endpoint informa explicitamente `on_conflict=sender_profile_id,client_message_id` ao PostgREST. O cliente gera um UUID por envio lógico e reutiliza a mesma chave em todas as tentativas.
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

Os checks da PR #201 foram concluídos com sucesso:
- Testes automatizados, ESLint, TypeScript, build Next.js e smoke test: [execução aprovada](https://github.com/Aluvioz/Polychat/actions/runs/46184090028).
- Job de build: [execução aprovada](https://github.com/Aluvioz/Polychat/actions/runs/46184090026).
- Instalação limpa, aplicação de todas as migrations em banco vazio, asserções de integração e verificação do histórico: [execução aprovada](https://github.com/Aluvioz/Polychat/actions/runs/46184090031).

## Revisão read-only das policies no Supabase

No projeto Polyford, a policy `messages_insert_member` exige `sender_profile_id = auth.uid()` e `private.can_send_to_conversation(conversation_id)`. A função verifica perfil ativo, membership vigente (`ended_at IS NULL`) e conversa com status `active`. A policy `messages_select_authorized` exige `private.can_read_conversation(conversation_id)`. A rota usa o JWT do usuário e não usa chave privilegiada para gravar mensagens. Essa inspeção confirma a regra declarada no banco; os testes automatizados e a validação manual complementam essa inspeção.

## Estado do Supabase de desenvolvimento

A inspeção do projeto Polyford encontrou a entrada remota `20261128182032_issue_109_message_idempotency` no histórico, mas a tabela `public.messages` não possuía a coluna `client_message_id`, o índice único correspondente nem a permissão de INSERT nessa coluna. A publicação `supabase_realtime` também não incluía `public.messages`. Essa divergência de schema era a causa identificada para a falha de persistência e para a mensagem permanecer pendente.

A correção foi aplicada no Supabase de desenvolvimento pela migration remota `20261128195938_issue_109_message_idempotency_repair`. A verificação posterior confirmou:
- coluna `client_message_id uuid` presente;
- índice único `messages_sender_client_message_unique` em `(sender_profile_id, client_message_id)`;
- privilégio `INSERT` da coluna para `authenticated`;
- tabela `public.messages` incluída na publicação `supabase_realtime`.

O SQL correspondente está versionado na branch desta PR como `supabase/migrations/20261128195938_issue_109_message_idempotency_repair.sql`, para manter o repositório alinhado ao histórico remoto. A migration original foi preservada.

## Preview e validação manual

O Preview da branch da PR #201 foi concluído como `READY`: [abrir Preview](https://polyford-git-feat-issue-109-message-persistence-polychat1.vercel.app). O envio de mensagem foi testado manualmente nesse Preview e o responsável confirmou que a mensagem foi enviada e teve sua confirmação exibida na interface.

Não é necessária uma nova implantação para atender à pendência documental desta revisão SQA. A última tentativa de criar um deploy adicional foi bloqueada pelo limite diário gratuito da Vercel (`api-deployments-free-per-day`); essa limitação não altera o estado `READY` do Preview já existente nem invalida a validação manual registrada acima.

## Limitação conhecida

O retry pendente permanece em memória na página. Fechar ou recarregar a página antes da confirmação não é coberto por uma fila durável no cliente. Essa limitação permanece registrada e não é apresentada como resolvida por esta PR.

## Estado da revisão

Os checks automatizados e a instalação limpa das migrations estão aprovados, e o Preview existente foi validado manualmente. Esta atualização corrige as informações desatualizadas sobre CI, instalação limpa e validação do Preview apontadas na revisão SQA. A aprovação final continua sob responsabilidade do SQA e do Tech Lead; este documento não declara aprovação por eles.
