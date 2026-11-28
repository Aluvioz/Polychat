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
