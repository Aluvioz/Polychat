# Refatoração visual mobile-first do Polychat — 30/11/2026

## Escopo e identidade

O front-end foi refatorado sem modificar rotas de API, serviços de domínio, autorização, sessão, banco de dados, integração Realtime ou dependências de produção. A referência é a usabilidade de aplicativos de mensagens móveis, com uma identidade própria em azul, branco e cinza e raios discretos.

A arte integral `public/assets/brand/polychat-logo.png` foi extraída, sem regravação, do arquivo `ppt/media/polychat-logo.png` da apresentação da equipe `PolyChat_A3_modelo_oficial.pptx` (slide 2, 29/11/2026). Dimensões: 1254 × 1254 px; SHA-256: `bf247a181e45fb64b47e161c5b574cb35c9e9489e7c04b7d06527942fbcc65ca`. Os ícones foram derivados exclusivamente por recorte e redimensionamento do símbolo existente; o PNG integral não foi alterado. A identificação da arte recuperada pode ser confirmada durante a revisão da PR.

Não foi criada tela de autocadastro: a decisão D-004 da baseline v0.5 determina que TI cria e administra as contas. Também não foram habilitadas seções administrativas ainda indisponíveis, nem introduzidos nomes de participantes que a API atual não retorna. A busca local filtra apenas os títulos e prévias de conversas já carregadas e autorizadas.

## Capturas comparativas

Antes: commit `581496d59aeb85da297969c0177d850dd95fca76`. Depois: esta branch. As capturas foram feitas no Chromium com os dois builds de produção executados localmente e a mesma fixture sintética. Não contêm dados, credenciais ou mensagens reais da FORD.

| Tela mobile (390 × 844) | Antes | Depois |
| --- | --- | --- |
| Login | [Antes](before-mobile-390-login.png) | [Depois](after-mobile-390-login.png) |
| Conversas | [Antes](before-mobile-390-list.png) | [Depois](after-mobile-390-list.png) |
| Histórico | [Antes](before-mobile-390-history.png) | [Depois](after-mobile-390-history.png) |
| Nova conversa | — | [Depois](after-mobile-390-directory.png) |

| Tela desktop (1280 × 900) | Antes | Depois |
| --- | --- | --- |
| Login | [Antes](before-desktop-1280-login.png) | [Depois](after-desktop-1280-login.png) |
| Conversas | [Antes](before-desktop-1280-list.png) | [Depois](after-desktop-1280-list.png) |
| Histórico | [Antes](before-desktop-1280-history.png) | [Depois](after-desktop-1280-history.png) |
| Nova conversa | — | [Depois](after-desktop-1280-directory.png) |

## Validação local

- `npm test`: 191/191 testes aprovados.
- `npm run lint`, `npm run typecheck`, `npm run build`: aprovados.
- `tests/browser/mobile-ui-refactor.test.mjs`: 4/4 cenários aprovados no Chromium (320 × 720, 390 × 844, 768 × 1024, 1280 × 900).
- Testes de navegador cobrem carregamento da logo, erro de login simulado, busca e limpeza da busca, não lidas, pesquisa de usuário, navegação, rolagem do histórico, paginação anterior, envio, falha/reenvio com o mesmo identificador, logout, ausência de overflow horizontal e axe-core em lista e histórico (WCAG 2.0/2.1 A/AA). A análise automatizada não constitui certificação de acessibilidade.

Para repetir localmente, com os pacotes auxiliares de QA (sem introduzir dependências de produção):

```bash
npm install
npm install --no-save --no-package-lock playwright axe-core
npx playwright install chromium
npm run build
npm run start
# Em outro terminal:
POLYCHAT_TEST_URL=http://127.0.0.1:3000 node --test tests/browser/mobile-ui-refactor.test.mjs
```

Use `POLYCHAT_COMPARE_URL` para capturas de um build anterior e `POLYCHAT_UI_OUTPUT` para escolher o diretório de evidências. `POLYCHAT_CHROMIUM_PATH` permite testar com Chromium pré-instalado.

## Limitações

Os endpoints foram interceptados com fixtures nos testes de navegador. Não houve validação com uma sessão real, Supabase Realtime real, integração de produção, console TI com credenciais reais ou outros motores de navegador nesta entrega. Isso não é evidência de homologação da FORD. A aprovação do Product Owner e revisão independente permanecem necessárias antes de merge.
