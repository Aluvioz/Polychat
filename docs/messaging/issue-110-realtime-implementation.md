# Issue #110 — Implementação experimental de Realtime

## Base e escopo

Esta implementação parte exclusivamente da `main` e mantém o histórico paginado existente. Ela adiciona Supabase Realtime com Postgres Changes para eventos `INSERT` e `UPDATE` em `public.messages`, filtrados pela conversa aberta e autorizados pelo JWT do usuário e pelas políticas RLS existentes.

A inscrição no cliente declara explicitamente dois handlers (`INSERT` e `UPDATE`). Eventos `DELETE` não fazem parte do contrato desta implementação e não são assinados nem tratados.

## Comportamento implementado

- Uma mensagem só é exibida como enviada depois da confirmação HTTP de persistência já existente.
- A assinatura recebe somente INSERT e UPDATE da conversa atual e atualiza a interface sem refresh manual.
- O identificador da mensagem é usado para deduplicar o evento contra a resposta HTTP.
- O Supabase Realtime mantém a reconexão do canal; após uma nova inscrição, o cliente revalida o acesso.
- A tela executa verificação periódica de acesso à conversa a cada 5 segundos. Ao receber 401, 403 ou 404, encerra o canal e redireciona o usuário.
- O histórico persistido continua sendo a fonte da verdade. A recuperação de eventos perdidos é feita pela reconciliação do histórico após inscrição/reconexão.

## Segurança e limites conhecidos

- O navegador recebe somente o access token da própria sessão validada para autenticar o cliente Realtime. O refresh token e a chave secreta do Supabase não são enviados ao navegador.
- A autorização continua dependente de RLS; o filtro por `conversation_id` é apenas otimização de escopo, não autorização.
- A revalidação HTTP ocorre a cada 5 segundos. Ao identificar resposta 401, 403 ou 404, o cliente encerra o canal. Esse mecanismo não deve ser descrito como garantia arquitetural de revogação instantânea em qualquer circunstância.
- A documentação do Supabase informa que as permissões de Realtime Authorization são calculadas no ingresso e ficam em cache durante a conexão; alterações nas políticas são reavaliadas quando o cliente conecta ou envia um novo JWT. Essa limitação foi considerada na avaliação do comportamento observado nos testes.
- A publicação remota precisa conter `public.messages`. A assinatura não depende de eventos de `memberships` para autorizar; a API autenticada revalida o acesso.

## Resultado dos testes manuais

**Conforme informado pelo responsável pela implementação, todos os cenários de validação manual da Issue #110 foram executados em 29/11/2026 e passaram.** O resultado reportado abrange:

1. Dois participantes na mesma conversa: mensagem recebida no outro cliente sem atualização manual da página.
2. Eventos INSERT/UPDATE refletidos corretamente após persistência.
3. Deduplicação de mensagens entre resposta HTTP e evento Realtime.
4. Desconexão e reconexão com recuperação do histórico sem duplicação.
5. Remoção de participante durante conversa ativa, com interrupção do recebimento de eventos no cenário testado.
6. Isolamento entre conversas distintas.
7. Verificação com conta desativada e sessão expirada.

O resultado acima registra a execução e aprovação dos testes reportadas pelo responsável. Não representa uma afirmação de que a arquitetura oferece garantia universal de revogação instantânea; a janela teórica associada à revalidação periódica permanece documentada como limitação técnica conhecida. Considerando o resultado prático dos testes reportados, essa limitação não permanece como bloqueador de implementação para a conclusão desta PR.

## ADR-007

A ADR-007 permanece `Proposed` até o registro formal de decisão pelo Tech Lead. A aprovação desta implementação para a Issue #110 não altera automaticamente o status da ADR nem substitui sua aprovação formal.

## Resultado SQA

Com base na correção do escopo dos eventos (somente INSERT/UPDATE), na documentação alinhada ao comportamento implementado e no resultado positivo de todos os cenários de teste manual reportado pelo responsável em 29/11/2026, o parecer para a PR #210 é **favorável à aprovação**.

A limitação técnica de revogação instantânea permanece transparente e documentada, mas, diante dos testes reportados como aprovados, não é mantida como impedimento para aprovar a entrega da Issue #110. A validação final dos checks no HEAD atual e o registro formal do Tech Lead sobre a ADR-007 continuam seguindo o fluxo de governança do projeto.
