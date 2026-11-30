# Alinhamento do frontend com UX/UI — 29/11/2026

## Base utilizada
- Decisões Q-018/Q-019 em `docs/ux/decisoes-produto-q018-q019.md`.
- Jornada mobile do Usuário (#91), console desktop TI (#92) e Design System v0.1 (#93).
- Registros de inspeção, contraste e acessibilidade das entregas #93/#94.

## Alterações
- Aplicada ao runtime a paleta provisória definida em Q-019: Ford Blue `#00095B`, Ford Twilight `#00142E`, Ford Skyview `#066FEF`, branco e neutros.
- Centralizados tokens semânticos de cor, espaçamento, raio, tipografia, foco e estados desabilitados em `src/app/globals.css`, mantendo aliases para reduzir risco de regressão.
- Alinhada a cor do tema do navegador.
- Adicionado link de salto para o conteúdo principal, foco visível consistente, alvos de botão com altura mínima de 44px e respeito a `prefers-reduced-motion`.
- Removidos monogramas substitutos; a identificação da interface passa a usar o nome Polychat em texto, conforme Q-019.
- Console TI passou a consumir os tokens globais, preservando estrutura e fluxos existentes.

## Limites preservados
- Nenhuma rota, permissão, regra de autorização, integração Supabase, autenticação, histórico, envio ou leitura de mensagens foi intencionalmente alterada.
- Nenhum logotipo Ford foi adicionado. A referência Wikimedia permanece apenas na galeria documental, sem autorização para runtime.
- O Design System #93 continua identificado como proposta v0.1, não homologação final de marca ou acessibilidade. Esta PR aplica a paleta provisória Q-019 e recomendações técnicas para revisão.
- #91 e #92 são baselines de UX de baixa fidelidade; esta entrega não declara homologação em dispositivos reais.
- Não foram declarados testes manuais, de leitor de tela, zoom, navegadores/dispositivos físicos ou usabilidade que não tenham sido executados.

## Validação
Aguardando lint, typecheck, testes e build nos checks desta PR. Revisão visual e testes manuais de acessibilidade/responsividade permanecem sujeitos à validação independente de SQA.
