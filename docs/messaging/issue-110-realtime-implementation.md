# Issue #110 — Implementação experimental de Realtime

## Base e escopo

Esta implementação parte exclusivamente da `main` e mantém o histórico paginado existente. Ela adiciona Supabase Realtime com Postgres Changes para eventos `INSERT` e `UPDATE` em `public.messages`, filtrados pela conversa aberta e autorizados pelo JWT do usuário e pelas políticas RLS existentes.

A inscrição no cliente declara explicitamente dois handlers (`INSERT` e `UPDATE`). Eventos `DELETE` não fazem parte do contrato desta implementação e não são assinados nem tratados.

## Comportamento esperado para teste

- Uma mensagem só é exibida como enviada depois da confirmação HTTP de persistência já existente.
- A assinatura recebe somente INSERT e UPDATE da conversa atual e atualiza a interface sem refresh manual.
- O identificador da mensagem é usado para deduplicar o evento contra a resposta HTTP.
- O Supabase Realtime mantém a reconexão do canal; após uma nova inscrição, o cliente revalida o acesso.
- A tela executa verificação periódica de acesso à conversa a cada 5 segundos. Ao receber 401, 403 ou 404, encerra o canal e redireciona o usuário.
- O histórico persistido continua sendo a fonte da verdade. A recuperação de eventos perdidos deve ser validada com desconexão/reconexão e paginação.

## Segurança e limites — pendência SQA

- O navegador recebe somente o access token da própria sessão validada para autenticar o cliente Realtime. O refresh token e a chave secreta do Supabase não são enviados ao navegador.
- A autorização continua dependente de RLS; o filtro por `conversation_id` é apenas otimização de escopo, não autorização.
- **A revalidação HTTP de 5 segundos não comprova revogação imediata do WebSocket.** Ela encerra o canal somente depois que o cliente executa a próxima chamada e recebe 401/403/404. Portanto, existe uma janela na qual eventos podem chegar após a remoção do participante.
- A documentação oficial do Supabase informa que as permissões de Realtime Authorization são calculadas no ingresso e ficam em cache durante a conexão; alterações nas políticas são reavaliadas quando o cliente conecta ou envia um novo JWT. Isso significa que a política RLS, isoladamente, não comprova encerramento instantâneo de uma assinatura já estabelecida.
- **Bloqueador:** esta implementação ainda não atende ao requisito SQA de evidenciar que nenhum evento posterior à remoção chega ao participante removido. Não declarar revogação imediata nem considerar este critério aprovado.
- Para fechar o bloqueador é necessário substituir/estender o desenho por um mecanismo de revogação efetiva, com encerramento server-side verificável da conexão/entrega, ou obter decisão formal de governança alterando o critério. Não foi introduzido um mecanismo presumido ou não comprovado nesta correção.
- A publicação remota precisa conter `public.messages`. A assinatura não depende de eventos de `memberships` para autorizar; a API autenticada revalida o acesso, mas isso não substitui o mecanismo de revogação pendente.

## ADR-007

A ADR-007 permanece `Proposed`. A autorização para experimentar Postgres Changes não equivale à aceitação formal da ADR nem à homologação da revogação de acesso. A ADR só deve mudar de status mediante registro formal do Tech Lead e atendimento das condições de segurança.

## Roteiro de validação manual

1. Abrir a mesma conversa em dois usuários participantes, em navegadores diferentes.
2. Enviar uma mensagem em um navegador e confirmar que aparece no outro sem atualizar a página.
3. Editar uma mensagem e confirmar a atualização do registro recebido. Exclusões não fazem parte da inscrição desta implementação.
4. Desconectar a rede, enviar mensagens de outro participante, reconectar e verificar reconciliação do histórico.
5. Remover um dos participantes com TI enquanto a conversa está aberta. Registrar o instante da remoção, os eventos recebidos depois dela e o encerramento do canal. O teste deve demonstrar zero eventos posteriores à remoção; o heartbeat atual, sozinho, não satisfaz esse critério.
6. Confirmar que usuários de outra conversa não recebem os eventos.
7. Repetir com conta desativada e sessão expirada.

## Resultado

Esta PR entrega uma implementação experimental para teste, com inscrição limitada a INSERT/UPDATE e documentação alinhada ao comportamento real. A pendência de revogação imediata continua aberta; esta alteração não declara aprovação SQA, ADR-007 Accepted, fechamento da Issue #110 ou autorização de merge/deploy.
