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

## Limites funcionais e de validação

- O contador e a lista são atualizados por nova consulta; atualização automática em tempo real entre sessões depende da ADR-007, que permanece Proposed.
- O fluxo de recibos descrito nesta issue reutiliza o schema e as policies existentes; não cria tabela/coluna nem altera RLS para implementar a visualização dos horários.
- A PR #205 também contém alterações de outros fluxos/issues no diff (incluindo migration/índice/publicação Realtime para idempotência de mensagens e arquivos de provisionamento/reset de senha). Essas alterações não devem ser apresentadas como parte do requisito de visualização de recibos. O escopo efetivo do diff precisa ser formalmente alinhado na PR — por separação das alterações ou justificativa/rastreabilidade explícita — antes da aprovação SQA.
- Os horários são apresentados sem nomes de leitores, pois o requisito RF-019 pede o horário da leitura e não define uma regra de identificação/ordenação de leitores em grupos.
- A validação integrada com duas contas já foi executada e confirmada pelo responsável pelo teste. A conclusão da issue ainda depende do tratamento da pendência de escopo e das aprovações formais.

## Revisão SQA — atualização documental em 2026-11-29

### HEAD e CI atuais

- PR: [#205](https://github.com/Aluvioz/Polychat/pull/205).
- Branch: `feat/issue-111-read-receipt-timestamps`.
- HEAD analisado: `0bcfd0c91caee7cf1b45d72877fcec426b50abe0`.
- [CI #782](https://github.com/Aluvioz/Polychat/actions/runs/46289282153): concluído com sucesso.
- [CI #713](https://github.com/Aluvioz/Polychat/actions/runs/46289282161): concluído com sucesso.
- Os workflows aprovados cobrem os checks automatizados executados pelo pipeline; não comprovam por si só RLS real, integração entre duas contas ou renderização visual dos horários.

### Preview e autenticação

- Deployment Preview do HEAD atual: [Polyford — Preview](https://polyford-6kbib615t-polychat1.vercel.app).
- Estado consultado no Vercel: `READY`.
- Deployment ID: `dpl_7TzdMEtwyu1ay8wpN7WVahH9QT4s`.
- O responsável pelo teste confirmou manualmente que o login passou a funcionar após a configuração do Preview para utilizar o projeto Supabase principal do Polyford.
- Além do login, o responsável confirmou que a validação integrada com duas contas foi realizada. Os cenários funcionais de mensagens, recibos, persistência, isolamento/autorização e reconexão foram exercitados no teste integrado.

### Cobertura automatizada e seus limites

Em `tests/conversation-messages-service.test.mjs`, os testes de serviço cobrem:

- Consulta de horários de leitura para mensagens enviadas pelo usuário autenticado, com JWT e filtros de conversa/remetente/IDs.
- Deduplicação de IDs repetidos na solicitação.
- Retorno vazio sem consulta à tabela de mensagens quando a lista de IDs está vazia.
- Rejeição de timestamp inválido.
- Registro de leitura apenas para mensagens não próprias e não excluídas, usando o JWT do usuário.

Limites conhecidos:

- Os testes usam `fetchImpl` simulado; portanto, não comprovam o comportamento efetivo das policies RLS no Supabase.
- Não foram identificados testes automatizados específicos dos handlers HTTP GET/POST para autenticação, validação de parâmetros e mapeamento de respostas.
- Não foram identificados testes automatizados de componente/interface que comprovem a renderização dos horários de leitura.
- A cobertura simulada não substitui a validação integrada no Preview com duas contas reais.

### Validação integrada — estado registrado

| Cenário | Estado |
|---|---|
| Login no Preview | Confirmado pelo responsável pelo teste |
| Envio e recebimento de mensagens entre duas contas | Executado no teste integrado |
| Segunda conta lê a mensagem e o remetente vê o horário persistido | Executado no teste integrado |
| Horário permanece após refresh e reabertura do histórico | Executado no teste integrado |
| Isolamento de conversa sem autorização | Executado no teste integrado |
| Reconexão e recuperação do histórico | Executado no teste integrado |

O responsável pelo teste confirmou que a homologação integrada foi realizada. Não há cenário de logout ou expiração de sessão no escopo desta validação da Issue #111.

### Pendências para nova revisão SQA

1. Alinhar o escopo do diff da PR #205 com o objetivo declarado, separando alterações de outras issues ou documentando formalmente sua necessidade e rastreabilidade.
2. Manter explícitos os limites dos testes simulados; eles não devem ser apresentados isoladamente como prova de RLS ou renderização. A validação integrada já foi realizada.
3. Solicitar nova revisão SQA e Tech Lead após tratar o alinhamento de escopo.

Até a resolução dessas pendências e das aprovações formais, manter a PR #205 em Draft e a Issue #111 aberta. Esta atualização documental não representa aprovação SQA, autorização para merge ou autorização para deploy em produção.
