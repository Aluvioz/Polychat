# Issue #110 — histórico paginado e Realtime

## Objetivo e estado desta entrega

Esta documentação registra a separação entre o histórico paginado já integrado e o Realtime ainda pendente. Ela não declara a Issue #110 concluída nem substitui os critérios de aceite da issue.

## Histórico paginado — já integrado

A implementação de histórico paginado está na `main`, entregue pela PR #194 no escopo da Issue #107. Deve ser preservada, sem reimplementação nesta frente.

- Endpoint: `GET /api/conversations/[conversationId]/messages`.
- A rota valida a sessão e o perfil por `authorizeNextRequest`.
- O serviço consulta a conversa e as mensagens usando o JWT do chamador; a RLS permanece como fronteira de autorização.
- A ordenação é determinística por `created_at DESC, id DESC`.
- A paginação usa cursor keyset composto por `created_at` e `id`.
- A interface apresenta as mensagens em ordem cronológica e permite carregar mensagens anteriores.
- Os testes unitários existentes cobrem cursor, ordenação, continuidade da paginação e cenários simulados de sessão/RLS. Eles não substituem testes integrados reais.

## Relação com a Issue #111

A PR #205, relacionada à Issue #111, foi integrada à `main`. Ela acrescenta a consulta autenticada e a apresentação dos horários persistidos de leitura, reutilizando `public.message_reads`.

Essa integração deve ser considerada como estado atual da `main`; não deve ser copiada ou reimplementada nesta PR. A entrega da #111 não implementa nem comprova o transporte Realtime, a reconexão automática ou a revogação de uma assinatura ativa exigidos pela #110.

## Realtime e reconexão — pendentes

A ADR-007 permanece **Proposed**. A decisão entre Postgres Changes e Broadcast privado depende da POC registrada na Issue #206. Até a conclusão dessa decisão e das evidências exigidas, esta PR não deve introduzir uma escolha de transporte por inferência.

A ADR-007 exige, entre outros pontos:

1. Comparação reproduzível entre Postgres Changes e Broadcast privado no ambiente Polyford.
2. Autorização e isolamento entre conversas, incluindo tentativa de assinatura por não participante.
3. Prova de revogação imediata durante uma assinatura ativa após encerramento da membership pela TI; aguardar expiração normal do JWT não atende ao requisito.
4. Persistência confirmada antes da notificação; falha de publicação não pode perder mensagem persistida.
5. Reconexão com recuperação pelo histórico/cursor, tolerando duplicidade e reordenação.
6. Evidências de que o participante removido deixa de receber eventos e os membros restantes continuam recebendo.
7. Decisão formal registrada na ADR-007 e revisão técnica/SQA.

A Issue #206 declara explicitamente que a POC é bloqueadora para orientar a implementação de Realtime nas Issues #110 e #114 e que a implementação completa não deve ser antecipada antes da decisão formal.

## Limites desta PR

- É uma atualização documental de rastreabilidade e estado; não implementa subscriptions, canais, migrations, policies ou configuração Realtime.
- Não duplica o histórico paginado já integrado pela PR #194.
- Não altera o escopo nem os critérios de aceite da Issue #110.
- Não declara Realtime, reconexão ou revogação imediata como concluídos.
- Não realiza deploy ou alteração no ambiente de produção.

## Escopo solicitado para revisão SQA

Solicita-se que o SQA avalie especificamente:

- se a documentação representa corretamente o estado atual da `main`;
- se a rastreabilidade entre Issues #107, #110, #111 e #206, PRs #194 e #205 e ADR-007 está consistente;
- se a separação entre histórico já integrado e Realtime ainda bloqueado está explícita;
- se a documentação evita atribuir à #110 funcionalidades ou evidências que ainda não foram demonstradas.

Esta revisão documental não equivale à homologação funcional da Issue #110. A análise SQA da implementação Realtime deverá ocorrer após a POC da #206, a decisão da ADR-007 e a implementação/testes correspondentes.

## Estado resumido

- Histórico paginado: integrado na `main` pela PR #194.
- Recibos/horários de leitura da #111: integrados na `main` pela PR #205.
- Realtime e reconexão da #110: pendentes da POC #206 e da decisão ADR-007.
- Issue #110: permanece aberta até que seus critérios de aceite sejam comprovados.
