# Issue #110 — Implementação experimental de Realtime

## Base e escopo

Esta implementação parte exclusivamente da `main` e mantém o histórico paginado existente. Ela adiciona Supabase Realtime com Postgres Changes para eventos INSERT/UPDATE em `public.messages`, filtrados pela conversa aberta e autorizados pelo JWT do usuário e pelas políticas RLS existentes.

## Comportamento esperado para teste

- Uma mensagem só é exibida como enviada depois da confirmação HTTP de persistência já existente.
- A assinatura recebe INSERT/UPDATE da conversa atual e atualiza a interface sem refresh manual.
- O identificador da mensagem é usado para deduplicar o evento contra a resposta HTTP.
- O Supabase Realtime mantém a reconexão do canal; após uma nova inscrição, o cliente revalida o acesso.
- A tela executa verificação periódica de acesso à conversa a cada 5 segundos. Ao receber 401, 403 ou 404, encerra os canais e redireciona o usuário. Essa verificação limita a janela de detecção de remoção, mas não é prova de revogação instantânea.
- O histórico persistido continua sendo a fonte da verdade. A recuperação completa de eventos perdidos deve ser validada com desconexão/reconexão e paginação.

## Segurança e limites

- O navegador recebe somente o access token da própria sessão validada para autenticar o cliente Realtime. O refresh token e a chave secreta do Supabase não são enviados ao navegador.
- A autorização continua dependente de RLS; o filtro por conversation_id é apenas otimização de escopo, não autorização.
- O JWT usado pelo Realtime pode manter contexto de autorização em cache. O heartbeat de 5 segundos fecha a assinatura após a API negar acesso, mas a latência de detecção e o comportamento de eventos já em trânsito precisam ser testados.
- Não afirmar revogação imediata até executar o teste com dois usuários, remover um participante enquanto o canal está aberto e comprovar que nenhum evento posterior chega a ele.
- A migration/publication remota atual deve incluir `public.messages`. Não se adiciona `memberships` à publicação nesta implementação porque a assinatura do cliente não depende de receber eventos de membership para autorizar; a API autenticada revalida o acesso.

## Aprovação técnica solicitada

O responsável pelo desenvolvimento informou que o Tech Lead deu aprovação verbal para experimentar Postgres Changes. Esta PR solicita que o Tech Lead registre a aprovação formal da modalidade e do desenho aqui implementados, ou indique os ajustes necessários. Até essa revisão, a ADR-007 permanece Proposed e a implementação não deve ser mesclada na main.

## Roteiro de validação manual

1. Abrir a mesma conversa em dois usuários participantes, em navegadores diferentes.
2. Enviar uma mensagem em um navegador e confirmar que aparece no outro sem atualizar a página.
3. Editar/excluir administrativamente uma mensagem e confirmar a atualização do registro recebido.
4. Desconectar a rede, enviar mensagens de outro participante, reconectar e verificar reconciliação do histórico.
5. Remover um dos participantes com TI enquanto a conversa está aberta; confirmar que o cliente removido é redirecionado após a próxima validação de acesso e não continua recebendo eventos após esse momento.
6. Confirmar que usuários de outra conversa não recebem os eventos.
7. Repetir com conta desativada e sessão expirada.

## Resultado

Esta PR entrega uma implementação para teste e solicita revisão SQA/Tech Lead. Ela não declara a ADR-007 Accepted nem considera a revogação imediata homologada antes das evidências acima.
