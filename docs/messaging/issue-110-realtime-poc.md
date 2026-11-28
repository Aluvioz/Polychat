# Issue #110 — prova de conceito do Supabase Realtime

## Objetivo

Comparar Postgres Changes e Broadcast privado para a mensageria do Polychat, priorizando autorização por conversa, revogação de membership, recuperação após reconexão e esforço operacional. Este documento registra a avaliação técnica e o roteiro reproduzível; não declara que uma prova de conceito ao vivo já foi executada.

## Evidências da arquitetura atual

- A migration da Issue #101 define `private.can_read_conversation(conversation_id)`, que permite leitura ao TI ou a participante com perfil ativo, membership vigente (`ended_at IS NULL`) e conversa não encerrada.
- A policy `messages_select_authorized` usa essa função.
- A policy `memberships_select_authorized` permite ao usuário consultar o próprio registro de membership quando o perfil está ativo, inclusive após o preenchimento de `ended_at`. Isso permite que a sessão receba a alteração da própria membership.
- A consulta read-only ao catálogo do projeto Polyford encontrou somente `public.messages` na publicação `supabase_realtime`; `public.memberships` ainda não está publicada.
- O repositório não declara dependência `@supabase/supabase-js` no `package.json`, não contém `supabase/config.toml` no caminho verificado e não apresenta implementação cliente Realtime existente.

## Comparação

| Critério | Postgres Changes | Broadcast privado |
| --- | --- | --- |
| Autorização de recebimento | RLS da tabela de origem; a autorização é verificada para cada evento/subscritor | RLS em `realtime.messages` no ingresso/publicação do canal |
| Revogação durante conexão aberta | A policy de `messages` pode negar os eventos seguintes após `memberships.ended_at` ser atualizado | A autorização do canal é armazenada em cache durante a conexão; remover membership não invalida automaticamente o cache |
| Necessidade de políticas extras | Reutiliza `messages_select_authorized`; a atualização da própria membership precisa ser observável | Exige políticas próprias em `realtime.messages`, canais privados e configuração que bloqueie canais públicos |
| Complexidade inicial | Menor: publicação da tabela e subscriptions filtradas | Maior: trigger/função de broadcast, tópico, políticas de canal e payload |
| Escalabilidade | Cada evento é autorizado para cada assinante; processamento de mudanças é serializado | Melhor fan-out e maior escala segundo a documentação Supabase |
| Reconexão e consistência | O evento é aviso; recuperar registros persistidos pela API de histórico | Também exige recuperar registros persistidos; Broadcast não substitui o histórico |

## Recomendação técnica para o MVP

**Preferir Postgres Changes inicialmente**, condicionado à prova de conceito executável e à revisão do Tech Lead/SQA.

Motivos:
1. A exigência mais sensível desta ADR é a revogação imediata de acesso quando TI encerra uma membership.
2. A documentação atual do Supabase informa que Postgres Changes aplica RLS aos eventos de banco; assim, depois do commit que encerra a membership, os eventos subsequentes de `messages` devem deixar de passar pela policy de participação vigente.
3. A autorização de Broadcast privado é calculada no ingresso e armazenada em cache durante a conexão. A documentação informa que uma remoção de membership pode continuar permitindo recebimento até atualização do JWT ou expiração; isso não satisfaz, isoladamente, o requisito de revogação imediata.
4. O volume atual do MVP não apresenta evidência que justifique assumir desde já a complexidade operacional e de políticas do Broadcast. A limitação de escala de Postgres Changes deve ser monitorada e reavaliada com métricas reais.

Fontes oficiais consultadas:
- Supabase — [Subscribing to Database Changes](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes)
- Supabase — [Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization)
- Supabase — [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)
- Supabase — [Benchmarks](https://supabase.com/docs/guides/realtime/benchmarks)

## Prova de conceito executável pendente

A recomendação acima é uma avaliação documental/arquitetural, não um resultado de teste ao vivo. Antes de marcar a ADR-007 como Accepted, executar em Supabase local:

1. Criar duas identidades de teste e uma conversa com duas memberships ativas.
2. Habilitar `public.messages` e `public.memberships` na publicação `supabase_realtime`.
3. Assinar `INSERT` em `public.messages` com JWT de cada participante. O filtro `conversation_id` é otimização, nunca autorização.
4. Assinar `UPDATE` da própria linha em `public.memberships`; confirmar que a atualização de `ended_at` é observável pelo participante removido.
5. Com a assinatura ainda aberta, encerrar a membership de uma conta. Confirmar que ela recebe o evento de encerramento, limpa o estado local e encerra a assinatura; confirmar também que nenhum evento posterior de `messages` chega a essa conta.
6. Confirmar que a conta remanescente continua recebendo eventos.
7. Simular queda/reconexão, recuperar o histórico pela API paginada existente e reconciliar por `message.id`, sem duplicação e sem lacunas.
8. Repetir os casos com conversa encerrada, conta inativa, usuário externo e JWT expirado.
9. Registrar latência, erros, ordem de eventos e comportamento de reconexão.

Critério de aprovação: nenhum evento de mensagem após a revogação confirmada para o participante removido; os membros restantes continuam recebendo; a reconexão recupera mensagens persistidas sem duplicatas ou lacunas.

## Dependências de implementação identificadas

- Adicionar `public.memberships` à publicação Realtime por migration versionada, sem executar alterações no projeto remoto nesta etapa.
- Implementar a subscription de `messages` e a observação da própria membership.
- A arquitetura atual usa cookies HttpOnly e não inclui cliente Supabase no browser. Uma conexão Realtime direta no browser exige fornecer ao cliente um JWT de acesso em memória ou adotar outro mecanismo de transporte. Essa decisão de exposição/renovação do token deve ser documentada e revisada; não devolver o JWT ao browser sem controles explícitos.
- Em qualquer transporte, evento é apenas notificação. Persistência confirmada e a API paginada permanecem a fonte da verdade.
- Não incluir presença, digitação ou outros estados não exigidos.

## Estado

- Avaliação documental comparativa: concluída.
- Recomendação: Postgres Changes para o MVP, sujeita à prova de conceito.
- Prova de conceito ao vivo/local: pendente.
- ADR-007: permanece Proposed até execução, evidências e revisão formal.


## Roteiro de homologação no Polyford — duas contas comuns

Executar somente quando a branch de implementação tiver Preview `READY`. Não usar produção. As senhas permanecem com o responsável pelos testes e não devem ser compartilhadas no chat.

| ID | Conta A | Conta B | Resultado esperado |
| --- | --- | --- | --- |
| H01 | Abre a conversa e envia uma mensagem | Mantém a conversa aberta | B recebe uma única mensagem após persistência confirmada |
| H02 | Envia duas mensagens em sequência | Recebe ambas | Ordem cronológica correta, sem duplicação |
| H03 | Mantém a conversa aberta | Abre a conversa e lê as mensagens | A recebe/consulta recibo persistido com horário correto; contador de não lidas é reconciliado |
| H04 | Atualiza a página | Atualiza a página | Histórico e recibos persistidos permanecem consistentes |
| H05 | Desconecta a rede e volta | Envia mensagens durante a desconexão de A | A recupera pelo histórico paginado tudo o que foi persistido, sem lacunas nem duplicatas |
| H06 | Tenta abrir uma conversa à qual não pertence, usando um UUID de teste conhecido | Faz o mesmo com outro UUID não autorizado | API nega acesso; nenhum conteúdo ou evento da conversa é entregue |
| H07 | Permanece conectado durante o encerramento de sua membership | Continua participante | A recebe o aviso de encerramento, limpa o conteúdo local e deixa de receber eventos; B continua recebendo |
| H08 | Faz logout ou deixa a sessão expirar | Continua conectado | A não consegue manter/renovar assinatura autenticada; não há acesso após expiração/revogação |

### Observações operacionais

- H01–H06 podem ser executados com as duas contas comuns existentes.
- H07 requer uma ação administrativa de encerramento de membership. Como as duas contas disponíveis são contas comuns sem credenciais de TI, esse cenário deverá ser acionado por um responsável TI/SQA autorizado ou por fixture controlada do teste local; não se deve improvisar permissões nem compartilhar credenciais.
- H08 deve validar o comportamento do ciclo de sessão sem expor tokens.
- Registrar resultado, horário, versão/commit do Preview e eventuais erros de console/rede. A homologação não deve ser marcada como aprovada apenas com testes unitários.
