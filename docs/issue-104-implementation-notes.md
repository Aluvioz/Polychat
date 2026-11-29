# Issue #104 — Implementação parcial de provisionamento e reset por TI

## Escopo desta entrega

Esta entrega implementa somente a redefinição de senha de uma conta que já possua identidade no Supabase Auth e perfil em `public.profiles`.

- A rota é `POST /api/ti/users/{profileId}/password`.
- A rota valida a sessão no servidor e restringe a operação ao perfil TI ativo.
- O alvo é identificado pelo ID interno do perfil; o endpoint não recebe e-mail e não procura e-mail.
- A senha é enviada somente ao endpoint administrativo do Supabase Auth, no servidor.
- O evento `account.updated` é gravado na trilha append-only existente, com `operation=password_reset`; a senha e outros segredos não são incluídos nos metadados.
- A rota não altera o papel, o estado ativo ou o nome de usuário da conta.
- Não há troca obrigatória de senha no primeiro acesso nem expiração periódica introduzida.

O Tech Lead registrou parecer favorável à entrega de reset de senha da PR #187, já integrada à `main`. Essa aprovação é parcial e não equivale à conclusão integral da Issue #104.

## Limite intencional e decisões pendentes

A criação de uma nova identidade Auth não foi implementada nesta etapa. A API administrativa de criação de usuário exige que o mecanismo de identidade receba um identificador suportado. O contrato de produto aprovado determina login por nome de usuário, mas não aprova e-mail corporativo como identificador interno obrigatório. A implementação não inventa e-mail, domínio, telefone, alias ou outro identificador.

O parecer do Tech Lead na Issue #104 aprova o reset entregue e determina que a decisão técnica específica para o provisionamento seja formalizada na ADR-004: como associar o `username` de `public.profiles` à identidade `auth.users`, preservando o contrato aprovado e sem presumir identificadores não autorizados. A ADR-004 permanece `Proposed` até a revisão e aprovação formal dos responsáveis.

A Q-025 foi concluída em 24/11/2026, com aprovação da TI e da FORD para a compatibilidade e o modelo de utilização Supabase + Vercel, nos limites registrados. **A Q-025 não é uma decisão pendente nem deve ser tratada como bloqueio para o provisionamento.** Sua conclusão não substitui a decisão específica de identidade/provisionamento da ADR-004, nem comprova homologação funcional.

Até que a decisão da ADR-004 seja formalizada, não se deve implementar criação de identidades com base em e-mail, domínio, telefone, alias ou qualquer outro identificador presumido.

## Auditoria e limite operacional

A atualização de senha no Supabase Auth e a gravação do evento no banco são chamadas remotas separadas; não existe transação distribuída entre elas. Se a senha for atualizada e a gravação de auditoria falhar, a API retorna erro explícito para reconciliação. A operação não registra a senha, tokens, cabeçalhos ou respostas internas do provedor.

## Validação

Os testes unitários adicionados simulam a API REST e verificam autorização TI, conta inexistente, validação de entrada, atualização sem e-mail, auditoria de sucesso/falha, ausência da senha nos metadados e falha fechada sem configuração. Eles não substituem teste de integração no ambiente homologado da FORD.

## Próximas etapas da Issue #104

1. Formalizar e aprovar na ADR-004 a decisão técnica específica sobre o provisionamento e a associação entre perfil e identidade Auth, com os responsáveis competentes.
2. Implementar criação de contas pela TI, associação perfil/identidade, credenciais e auditoria conforme a decisão aprovada.
3. Integrar e habilitar a área T-03 de gerenciamento de usuários conforme o escopo aprovado.
4. Executar testes integrados e homologação em ambiente apropriado, registrando evidências.
5. Manter a Issue #104 aberta até a conclusão dos critérios restantes.
