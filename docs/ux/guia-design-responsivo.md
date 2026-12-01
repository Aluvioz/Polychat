# Polychat — Guia técnico de design responsivo por tela

**Complemento da PR #212 — Refatoração visual mobile-first e identidade Polychat.**

Este documento descreve a estrutura HTML renderizada pelo Next.js (React/TSX), as regras CSS e a adaptação de **cada rota visual existente** no código da refatoração. Não é uma proposta de substituição da aplicação nem uma nova implementação do back-end.

- Referência da implementação: commit `fe0c50f7210b0e69bb61c909fa52ed56ed92d8d8` da PR #212.
- [CSS global de produção](../../src/app/globals.css) e [CSS específico do Console TI](../../src/app/ti/console.css).
- [Capturas comparativas e testes da refatoração](../qa/evidencias-mobile-ui-refactor/README.md).
- Exemplos navegáveis sem servidor: [Lista de conversas](exemplos-responsivos/lista.html) e [Histórico de mensagens](exemplos-responsivos/historico.html).

> **Como ler:** os blocos HTML abaixo são equivalentes estáticos e resumidos da estrutura renderizada (com dados fictícios). Os blocos CSS selecionam declarações do código real; não substituem os arquivos completos. No projeto, os eventos, valores dinâmicos, navegação e estados são implementados em TSX, não em arquivos HTML independentes. Os exemplos estáticos reutilizam diretamente o CSS e os assets de produção, sem acessar APIs nem simular autenticação.

## 1. Arquitetura das telas e princípios

| Rota / estado                     | Origem em TSX                                                                          | Folha de estilos          | Finalidade                            |
| --------------------------------- | -------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------- |
| `/`                               | [page.tsx](../../src/app/page.tsx)                                                     | globals.css               | Apresentação e entrada                |
| `/login`                          | [login/page.tsx](../../src/app/login/page.tsx)                                         | globals.css               | Autenticação corporativa              |
| `/conversations`                  | [conversations/page.tsx](../../src/app/conversations/page.tsx)                         | globals.css               | Conversas recentes e busca local      |
| `/conversations/new`              | [conversations/new/page.tsx](../../src/app/conversations/new/page.tsx)                 | globals.css               | Pesquisa de usuários ativos           |
| `/conversations/[conversationId]` | [histórico/page.tsx](../../src/app/conversations/%5BconversationId%5D/page.tsx)        | globals.css               | Mensagens, paginação e composição     |
| `/ti`                             | [ti/layout.tsx](../../src/app/ti/layout.tsx), [ti/page.tsx](../../src/app/ti/page.tsx) | console.css + globals.css | Dashboard administrativo desktop      |
| `/acesso-negado`                  | [acesso-negado/page.tsx](../../src/app/acesso-negado/page.tsx)                         | console.css               | Permissão ou dispositivo incompatível |
| `/indisponivel`                   | [indisponivel/page.tsx](../../src/app/indisponivel/page.tsx)                           | console.css               | Serviço de autenticação indisponível  |
| Carregamento e erro de TI         | [loading.tsx](../../src/app/ti/loading.tsx), [error.tsx](../../src/app/ti/error.tsx)   | console.css               | Estados do dashboard                  |

Não existe rota de autocadastro. A decisão D-004 da [baseline v0.5](../09-baseline-requisitos-mvp.md) determina criação e administração de contas pelo TI. Os itens administrativos indisponíveis não devem ser interpretados como módulos funcionais.

### 1.1 Estrutura do documento

O [layout raiz](../../src/app/layout.tsx) importa `globals.css`, define `lang="pt-BR"`, metadados e viewport. O Next.js converte a configuração abaixo em metadados de navegação:

```tsx
export const viewport: Viewport = {
  themeColor: "#003478",
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};
```

Equivalente em HTML para um exemplo estático:

```html
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1, interactive-widget=resizes-content"
    />
    <meta name="theme-color" content="#003478" />
    <title>Polychat | Comunicação interna</title>
  </head>
  <body>
    <!-- Conteúdo da rota -->
  </body>
</html>
```

O atributo de viewport evita a escala inicial de desktop em celulares. `interactive-widget=resizes-content` solicita redimensionamento do conteúdo com o teclado virtual em navegadores compatíveis; não é garantia de comportamento idêntico em todos os motores.

### 1.2 Identidade visual e tokens

| Variável ou regra                   | Valor no CSS                 | Uso                                    |
| ----------------------------------- | ---------------------------- | -------------------------------------- |
| `--ford-blue`                       | `#003478`                    | Botões primários, marca e destaque     |
| `--ford-blue-deep`                  | `#071347`                    | Títulos e realce                       |
| `--ford-blue-bright`                | `#075ebc`                    | Foco e indicação de não lidas          |
| `--ink`                             | `#10243e`                    | Texto principal                        |
| `--muted`                           | `#526176`                    | Texto secundário                       |
| `--surface`                         | `#ffffff`                    | Cartões, barras e mensagens recebidas  |
| `--page`                            | `#f1f4f8`                    | Fundo geral                            |
| `--line`                            | `#d6dee8`                    | Divisores e bordas                     |
| `--ui-control-line`                 | `#7b899b`                    | Contorno dos controles                 |
| `--ui-blue-soft` / `--ui-blue-pale` | `#e4eefb` / `#f3f7fd`        | Avatares e estados destacados          |
| `--ui-radius`                       | `5px`                        | Geometria predominantemente retangular |
| Tipografia                          | Arial, Helvetica, sans-serif | Texto, formulários e títulos           |

O Console TI mantém seus próprios tokens `--ti-*` (azul principal `#00095b`, azul profundo `#00142e`, branco e cinza). Os avisos de erro e foco administrativo usam cores semânticas específicas: a paleta de marca não invalida a distinção de erros e estados de interação.

O objeto da refatoração é uma organização própria, não uma reprodução da interface de outro aplicativo. A arte integral está em [polychat-logo.png](../../public/assets/brand/polychat-logo.png). O símbolo [polychat-symbol.png](../../public/assets/brand/polychat-symbol.png) deriva dessa mesma imagem, sem redesenho. Os arquivos `src/app/favicon.ico` e `src/app/icon.png` fornecem os ícones do aplicativo.

### 1.3 Componentes transversais

| Componente                                                        | HTML / função                                                                                     | CSS                                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [PolychatBrand](../../src/components/PolychatBrand.tsx)           | Link identificado com imagem Next.js; `full` alterna arte integral e símbolo acompanhado de texto | `.brand-logo`, `.brand-symbol`, classe recebida por propriedade                  |
| [ConversationHeader](../../src/components/ConversationHeader.tsx) | `header`, marca, área de conta, link de retorno quando `back=true`                                | `.conversations-header`, `.conversations-header-inner`, `.conversations-account` |
| [UiIcon](../../src/components/UiIcon.tsx)                         | SVG de 24 × 24 unidades, traço `currentColor`, decorativo e não focalizável                       | `.ui-icon` (20 × 20 px por padrão)                                               |
| Estados compartilhados                                            | Caixas de carregamento, vazio, erro e nova tentativa                                              | `.conversations-state`, `.conversations-state-error`, `.conversations-spinner`   |

```css
.brand-symbol {
  width: 44px;
  height: 44px;
  object-fit: contain;
  border-radius: var(--ui-radius);
}
.brand-logo {
  width: min(148px, 100%);
  height: auto;
  object-fit: contain;
}
```

A proporção da imagem é preservada. No cabeçalho das conversas, o símbolo passa de 44 px para 38 px em larguras de até 600 px. O `alt` é vazio quando a imagem é decorativa e já está acompanhada de texto; a marca integral usada no login tem texto alternativo.

## 2. Mapa de responsividade

O layout usa dimensões flexíveis, Flexbox, Grid, `min()`, `clamp()` e media queries. O objetivo mobile-first se refere à prioridade de usabilidade; as regras reais incluem consultas `max-width` que adaptam estilos-base a telas menores.

| Limite no código                  | Área           | Efeito                                                                                                                                        |
| --------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Base / acima de 760 px            | Institucional  | Container até 1120 px, hero em duas colunas e três cartões por linha                                                                          |
| Até 760 px                        | Institucional  | Hero e cartões em uma coluna; rodapé vertical                                                                                                 |
| Até 480 px                        | Login          | Padding lateral do cartão de 22 px e título de 29 px                                                                                          |
| Base / acima de 600 px            | Mensageria     | Container fluido limitado a 1040 px; ações lado a lado; bolhas até 80%/620 px                                                                 |
| Até 600 px                        | Mensageria     | Margens laterais de 12 px nas telas de lista; ações quebram linha; histórico ocupa toda a largura, bolhas até 90%, busca de usuário em linhas |
| Até 360 px                        | Mensageria     | Nome da conta oculto no cabeçalho, espaçamento e horário compactados                                                                          |
| Até 1100 px                       | Console TI     | Grade passa de três para duas colunas                                                                                                         |
| Até 760 px                        | Console TI     | Sidebar deixa de acompanhar a rolagem (sticky) e passa à primeira linha; navegação em duas colunas                                            |
| Até 520 px                        | Console TI     | Navegação e cartões em uma coluna; aviso vertical                                                                                             |
| Preferência de movimento reduzido | Hero e spinner | Animações são aplicadas apenas se não houver preferência explícita por movimento reduzido                                                     |

**Restrição importante:** a adaptação CSS do console a larguras menores NÃO autoriza seu uso por celular. A regra de acesso ao Console TI continua validada no servidor, por [proxy.ts](../../src/proxy.ts), [autorização TI](../../src/auth/ti-console.mjs) e requisitos de dispositivo. A mensagem de incompatibilidade indica computador com Chrome, Edge ou Firefox atual.

## 3. Página institucional — `/`

**Objetivo:** apresentar o Polychat, informar seu contexto corporativo e oferecer acesso ao login.

**Estrutura HTML equivalente:**

```html
<main class="page-shell">
  <header class="topbar">
    <a class="wordmark" href="/">Polychat</a>
    <div class="topbar-actions">
      <span class="topbar-context">AMBIENTE CORPORATIVO</span>
      <a class="topbar-login" href="/login">Entrar</a>
    </div>
  </header>
  <section class="hero" aria-labelledby="hero-title">
    <div class="hero-copy">
      <h1 id="hero-title">Conexões que <span>movem equipes.</span></h1>
      <p class="hero-description">Comunicação interna corporativa.</p>
      <div class="hero-note"><p>Informações de acesso.</p></div>
    </div>
    <div class="hero-panel"><div class="panel-content">POLYCHAT</div></div>
  </section>
  <section class="capabilities" aria-labelledby="capabilities-title">
    <h2 id="capabilities-title">Um ambiente. Dois perfis.</h2>
    <div class="capability-grid">
      <article class="capability-card"><h3>Comunicação centralizada</h3></article>
      <article class="capability-card"><h3>Acesso controlado</h3></article>
      <article class="capability-card"><h3>Gestão pelo TI</h3></article>
    </div>
  </section>
  <footer class="footer">Projeto de comunicação interna · FORD</footer>
</main>
```

**CSS selecionado — [globals.css](../../src/app/globals.css#L34):**

```css
.page-shell {
  width: min(1120px, calc(100% - 48px));
  margin: 0 auto;
}
.hero {
  display: grid;
  grid-template-columns: 1.08fr 0.92fr;
  align-items: center;
  gap: 64px;
  padding: 88px 0 96px;
}
.capability-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}
@media (max-width: 760px) {
  .page-shell {
    width: min(100% - 36px, 560px);
  }
  .hero {
    grid-template-columns: 1fr;
    gap: 38px;
    padding: 58px 0 68px;
  }
  .capability-grid {
    grid-template-columns: 1fr;
  }
  .footer {
    align-items: flex-start;
    flex-direction: column;
  }
}
```

O Grid mantém texto e painel institucional lado a lado em telas amplas, e empilha as regiões quando falta largura. O painel usa gradiente, raio de 8 px e ilustração decorativa. Cartões de capacidade são gerados pelo array `capabilities` em TSX, reduzindo duplicação. Não há chamada de API nessa página.

## 4. Login — `/login`

**Objetivo:** autenticar usuário ou TI com credenciais fornecidas pela organização. O login integral utiliza a logo original.

**Estrutura HTML equivalente:**

```html
<main class="login-shell">
  <section class="login-card" aria-labelledby="login-title">
    <a class="login-brand" href="/" aria-label="Voltar ao início">
      <img class="brand-logo" src="/assets/brand/polychat-logo.png" alt="Polychat" />
    </a>
    <p class="login-eyebrow">ACESSO CORPORATIVO · FORD</p>
    <h1 id="login-title">Entrar no Polychat</h1>
    <p class="login-description">Use as credenciais fornecidas pelo TI.</p>
    <form class="login-form">
      <label for="username">Nome de usuário</label>
      <input id="username" name="username" autocomplete="username" maxlength="128" required />
      <label for="password">Senha</label>
      <input
        id="password"
        name="password"
        type="password"
        autocomplete="current-password"
        maxlength="1024"
        required
      />
      <button type="submit">Entrar</button>
    </form>
    <p class="login-footnote">Problemas de acesso? Contate o TI.</p>
  </section>
</main>
```

**CSS selecionado — [globals.css](../../src/app/globals.css#L380):**

```css
.login-shell {
  display: grid;
  min-height: 100svh;
  place-items: center;
  padding: 28px 18px;
  background: var(--page);
}
.login-card {
  width: min(100%, 440px);
  padding: 28px 38px 34px;
  border: 1px solid var(--line);
  border-top: 4px solid var(--ford-blue);
  border-radius: 8px;
  background: var(--surface);
}
.login-form {
  display: grid;
  gap: 10px;
  margin-top: 20px;
}
.login-form input {
  width: 100%;
  min-height: 46px;
  border-radius: 5px;
}
.login-form button {
  min-height: 48px;
  border-radius: 5px;
  background: var(--ford-blue);
  color: white;
}
@media (max-width: 480px) {
  .login-card {
    padding: 28px 22px;
  }
  .login-card h1 {
    font-size: 29px;
  }
}
```

**Comportamento TSX:**

- `username`, `password`, `error` e `loading` são estados React.
- O formulário faz `POST /api/auth/login` com JSON; em sucesso, navega para `/ti` se o perfil retornado for TI, ou para `/conversations` no outro caso.
- `.login-notice` usa `role="status"` para a mensagem de sessão expirada; `.login-error` usa `role="alert"`.
- Durante validação, o botão fica desabilitado e apresenta “Validando...”. O formulário de produção não possui cadastro público.
- O anel de foco tem 3 px para navegação por teclado. O cartão nunca ultrapassa a largura útil.

**Evidência:** [390 × 844](../qa/evidencias-mobile-ui-refactor/after-mobile-390-login.png) · [1280 × 900](../qa/evidencias-mobile-ui-refactor/after-desktop-1280-login.png).

## 5. Lista de conversas — `/conversations`

**Objetivo:** organizar conversas recentes, prévias, horários, não lidas e acesso a novas conversas, com aparência empresarial.

**Estrutura HTML equivalente (um item):**

```html
<main class="conversations-shell">
  <header class="conversations-header">
    <div class="conversations-header-inner">
      <a class="conversations-brand" href="/">Polychat</a>
      <div class="conversations-account">
        <span class="conversation-username">Usuário</span>
        <button class="conversations-logout" type="button">Sair</button>
      </div>
    </div>
  </header>
  <section class="conversations-content" aria-labelledby="conversations-title">
    <div class="conversations-heading">
      <div><h1 id="conversations-title">Conversas</h1></div>
      <div class="conversation-actions">
        <a class="conversation-new-link" href="/conversations/new">Nova conversa</a>
        <button class="conversations-refresh" type="button">Atualizar</button>
      </div>
    </div>
    <div class="conversation-search">
      <label for="conversation-search" class="sr-only">Buscar conversas recentes</label>
      <input id="conversation-search" type="search" placeholder="Buscar conversas recentes" />
    </div>
    <div class="conversation-list" aria-label="Lista de conversas recentes">
      <a class="conversation-link conversation-link-unread" href="/conversations/exemplo">
        <article class="conversation-item">
          <div class="conversation-avatar" aria-hidden="true">G</div>
          <div class="conversation-main">
            <div class="conversation-title-row">
              <h2>Equipe de projetos</h2>
              <time datetime="2026-11-30T14:30:00Z">30/11, 11:30</time>
            </div>
            <div class="conversation-preview-row">
              <p>Combinado! Vou atualizar o documento.</p>
              <span class="conversation-unread" aria-label="3 mensagens não lidas">3</span>
            </div>
          </div>
        </article>
      </a>
    </div>
  </section>
  <footer class="conversations-footer">POLYCHAT · COMUNICAÇÃO CORPORATIVA</footer>
</main>
```

**CSS selecionado — [globals.css](../../src/app/globals.css#L579):**

```css
.conversations-shell {
  display: flex;
  min-height: 100svh;
  flex-direction: column;
}
.conversations-content {
  display: flex;
  width: min(100% - 32px, 1040px);
  flex: 1;
  flex-direction: column;
  margin: 0 auto;
}
.conversation-list {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--ui-radius);
}
.conversation-item {
  display: flex;
  min-height: 82px;
  align-items: center;
  gap: 13px;
  padding: 14px 16px;
}
.conversation-main {
  min-width: 0;
  flex: 1;
}
.conversation-preview-row p {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.conversation-link-unread {
  border-inline-start-color: var(--ford-blue-bright);
  background: var(--ui-blue-pale);
}
@media (max-width: 600px) {
  .conversations-content {
    width: calc(100% - 24px);
    padding: 20px 0;
  }
  .conversations-heading {
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 12px;
  }
  .conversation-actions {
    width: 100%;
  }
  .conversation-new-link {
    flex: 1;
  }
  .conversation-item {
    min-height: 78px;
    gap: 10px;
    padding: 12px 10px;
  }
}
```

**Comportamento TSX:** após validar `GET /api/auth/session` para perfil usuário, busca `GET /api/conversations`. O filtro é executado sobre título e prévia já recebidos; não consulta mensagens além das retornadas. Conversas individuais recebem o título genérico “Conversa individual”, pois o contrato atual não retorna um nome de participante para essa apresentação. O avatar usa ícone de pessoa ou grupo; a contagem de não lidas é limitada visualmente a 99+, mantendo o valor completo no `aria-label`. “Sair” chama `POST /api/auth/logout` e navega ao login.

O CSS limita a largura dos textos com `min-width: 0` e reticências; horários e badges mantêm seu espaço. O cabeçalho, a busca, a lista e as ações continuam acessíveis sem rolagem horizontal nas resoluções verificadas. Estados de carregamento, erro com re-tentativa, nenhuma conversa e nenhum resultado têm mensagens próprias.

**Exemplo HTML/CSS:** [abrir demonstração estática](exemplos-responsivos/lista.html).

**Evidência:** [390 × 844](../qa/evidencias-mobile-ui-refactor/after-mobile-390-list.png) · [1280 × 900](../qa/evidencias-mobile-ui-refactor/after-desktop-1280-list.png).

## 6. Nova conversa — `/conversations/new`

**Objetivo:** encontrar um usuário ativo e abrir conversa direta.

```html
<main class="conversations-shell">
  <header class="conversations-header">
    <div class="conversations-header-inner">
      <a class="conversations-brand" href="/conversations">Polychat</a>
      <a class="history-back" href="/conversations">Conversas</a>
    </div>
  </header>
  <section class="conversations-content" aria-labelledby="new-conversation-title">
    <div class="conversations-heading"><h1 id="new-conversation-title">Encontrar usuário</h1></div>
    <form class="directory-search">
      <label for="active-user-query">Nome de usuário</label>
      <div class="directory-search-row">
        <input
          id="active-user-query"
          name="q"
          type="search"
          minlength="2"
          maxlength="64"
          required
        />
        <button type="submit">Pesquisar</button>
      </div>
    </form>
    <ul class="directory-results" aria-label="Usuários ativos encontrados">
      <li>
        <span class="directory-user"><span class="conversation-avatar">U</span>colega.qa</span>
        <button type="button">Conversar</button>
      </li>
    </ul>
  </section>
  <footer class="conversations-footer">POLYCHAT · COMUNICAÇÃO CORPORATIVA</footer>
</main>
```

**CSS — [globals.css](../../src/app/globals.css#L1163):**

```css
.directory-search {
  display: grid;
  gap: 9px;
  padding: 16px;
  border-radius: var(--ui-radius);
}
.directory-search-row {
  display: flex;
  gap: 8px;
}
.directory-search-row input {
  min-width: 0;
  min-height: 44px;
  flex: 1;
}
.directory-results li {
  display: flex;
  min-height: 70px;
  align-items: center;
  justify-content: space-between;
}
.directory-user {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .directory-search {
    padding: 12px;
  }
  .directory-search-row {
    flex-wrap: wrap;
  }
  .directory-search-row button {
    width: 100%;
  }
  .directory-search-row input {
    width: 100%;
  }
}
```

O formulário valida no cliente o mínimo de dois caracteres; limita o campo a 64. A pesquisa utiliza `GET /api/conversations/users?q=...` com codificação do termo. Ao selecionar usuário, envia `POST /api/conversations/direct` com `otherProfileId` e navega ao identificador de conversa retornado. Nenhuma conta é criada pela tela. O botão exibe “Pesquisando...” ou “Abrindo...” conforme o estado; erro, espera e resultado vazio são tratados separadamente.

Em mobile, campo e ação ocupam linhas completas. A lista deixa nomes compridos quebrarem linha, sem impedir a visualização do botão.

**Evidência:** [390 × 844](../qa/evidencias-mobile-ui-refactor/after-mobile-390-directory.png) · [1280 × 900](../qa/evidencias-mobile-ui-refactor/after-desktop-1280-directory.png).

## 7. Histórico de mensagens — `/conversations/[conversationId]`

**Objetivo:** consultar e enviar mensagens em uma conversa autorizada sem perder o contexto ao carregar mensagens anteriores.

**HTML equivalente:**

```html
<main class="conversations-shell history-shell">
  <header class="conversations-header">
    <div class="conversations-header-inner">
      <a class="conversations-brand" href="/conversations">Polychat</a>
      <a class="history-back" href="/conversations">Conversas</a>
    </div>
  </header>
  <section class="conversations-content history-content" aria-labelledby="history-title">
    <div class="conversations-heading">
      <div><h1 id="history-title">Conversa</h1></div>
      <button class="conversations-refresh" type="button">Atualizar</button>
    </div>
    <div class="history-panel">
      <div
        class="history-scroll"
        tabindex="0"
        role="region"
        aria-label="Área de rolagem do histórico"
      >
        <ol class="history-message-list" aria-label="Histórico de mensagens">
          <li class="history-message">
            <div class="history-message-meta">
              <span>Colaborador</span><time datetime="2026-11-30T14:30:00Z">30/11, 11:30</time>
            </div>
            <p>Bom dia, equipe!</p>
          </li>
          <li class="history-message history-message-own">
            <div class="history-message-meta"><span>Você</span></div>
            <p>Bom dia! Já revisei o documento.</p>
          </li>
        </ol>
      </div>
      <div class="history-composer">
        <form class="history-composer-form" aria-label="Enviar mensagem">
          <label for="message-body" class="sr-only">Mensagem</label>
          <textarea id="message-body" rows="2" placeholder="Escreva uma mensagem..."></textarea>
          <button type="submit">Enviar</button>
        </form>
      </div>
    </div>
  </section>
  <footer class="conversations-footer">POLYCHAT · COMUNICAÇÃO CORPORATIVA</footer>
</main>
```

**CSS — [globals.css](../../src/app/globals.css#L973):**

```css
.history-shell {
  height: max(420px, 100dvh);
  min-height: 0;
  overflow: hidden;
}
.history-content {
  min-height: 0;
  padding: 16px 0;
}
.history-panel {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--ui-radius);
  background: #eaf0f7;
}
.history-scroll {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  overflow-anchor: none;
  padding: 18px 22px;
}
.history-composer {
  flex: 0 0 auto;
  padding: 12px;
  border-top: 1px solid var(--line);
  background: var(--surface);
}
.history-composer-form {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}
.history-composer-form textarea {
  min-width: 0;
  min-height: 48px;
  max-height: min(160px, 25dvh);
  flex: 1;
  resize: vertical;
}
```

O shell vertical e o painel flexível reservam altura para o cabeçalho e o compositor. A combinação de `min-height: 0` e `overflow-y: auto` permite rolar **somente o histórico**, em vez de empurrar o campo de envio para fora da tela. Não se utiliza `position: fixed` no formulário; ele permanece na base do painel por Flexbox nas alturas usuais. A altura mínima de 420 px permite reflow do documento quando a viewport for extremamente baixa.

```css
.history-message {
  align-self: flex-start;
  width: fit-content;
  min-width: min(160px, 100%);
  max-width: min(80%, 620px);
  padding: 10px 12px;
  border-radius: 5px 5px 5px 1px;
  background: var(--surface);
}
.history-message-own {
  align-self: flex-end;
  border-color: #b9d1ee;
  border-radius: 5px 5px 1px 5px;
  background: #d8e8fc;
}
.history-message p {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
@media (max-width: 600px) {
  .history-shell .conversation-username,
  .history-shell .conversations-footer {
    display: none;
  }
  .history-content {
    width: 100%;
    padding: 0;
  }
  .history-panel {
    border-inline: 0;
    border-radius: 0;
  }
  .history-scroll {
    padding: 12px;
  }
  .history-message {
    max-width: 90%;
  }
  .history-composer {
    padding: 8px 10px max(8px, env(safe-area-inset-bottom));
  }
}
```

**Decisões de interação e código TSX:**

- Mensagens recebidas ficam à esquerda em branco; mensagens próprias à direita em azul claro. O texto pode quebrar palavras extensas, preservando quebras de linha digitadas. A distinção também aparece no texto “Você”/“Colaborador”.
- `loadInitial` valida sessão, carrega até 50 mensagens e as ordena cronologicamente a partir da resposta, registra leituras e busca recibos próprios. `loadOlder` usa cursor `beforeCreatedAt` + `beforeMessageId`.
- O `scrollRef` identifica a região de rolagem. `pinnedToLatest` considera uma distância de até 80 px do fim; `useLayoutEffect` posiciona na parte recente se essa marca estiver ativa. Ao inserir mensagens mais antigas, `olderAnchor` conserva a posição por diferença de altura.
- A assinatura existente de [RealtimeConversationSync](../../src/components/RealtimeConversationSync.tsx) é montada quando há usuário, token e carregamento inicial concluído. A função `handleRealtimeMessage` substitui uma mensagem já existente ou adiciona/ordena uma nova.
- `sendMessage` impede texto vazio ou envio concorrente; gera `clientMessageId` com UUID e transmite `POST /api/conversations/[conversationId]/messages`. Erro de rede ou erro 5xx mantém o estado pendente para reenviar com o mesmo identificador ao voltar conexão ou por ação manual.
- A tela distingue mensagem removida, mensagem editada, anexo e recibo de leitura. Não adiciona upload ou outras funcionalidades inexistentes no fluxo visual.

**Acessibilidade:** região de rolagem focalizável por teclado, lista ordenada, rótulo do textarea para leitor de tela, botão desabilitado durante envio e `role="status"` nos estados de confirmação.

**Exemplo HTML/CSS:** [abrir demonstração estática](exemplos-responsivos/historico.html).

**Evidência:** [390 × 844](../qa/evidencias-mobile-ui-refactor/after-mobile-390-history.png) · [1280 × 900](../qa/evidencias-mobile-ui-refactor/after-desktop-1280-history.png).

## 8. Dashboard do Console TI — `/ti`

**Objetivo:** oferecer visão administrativa e identificar áreas previstas. Essa interface é destinada ao perfil TI em dispositivo homologado, e não equivale a um chat de usuário.

A disposição é fornecida por `ti/layout.tsx`; `ti/page.tsx` fornece título, aviso e cartões organizados a partir do array `areas`.

```html
<div class="ti-console">
  <aside class="ti-sidebar" aria-label="Console TI">
    <a class="ti-brand" href="/ti"><span class="ti-brand-name">Polychat</span></a>
    <nav class="ti-navigation" aria-label="Navegação administrativa">
      <ul>
        <li>
          <a class="ti-nav-link ti-nav-link-active" href="/ti" aria-current="page">Dashboard</a>
        </li>
        <li>
          <span class="ti-nav-link ti-nav-link-disabled" aria-disabled="true"
            >Usuários — indisponível</span
          >
        </li>
      </ul>
    </nav>
  </aside>
  <div class="ti-main-column">
    <header class="ti-topbar">Polychat · Ambiente administrativo</header>
    <main class="ti-main" id="conteudo-principal">
      <div class="ti-dashboard">
        <header class="ti-page-heading"><h1>Dashboard TI</h1></header>
        <section class="ti-notice" aria-labelledby="ti-notice-title">
          <h2 id="ti-notice-title">Bem-vindo ao ambiente administrativo</h2>
        </section>
        <section class="ti-area-section" aria-labelledby="ti-areas-title">
          <h2 id="ti-areas-title">Áreas administrativas</h2>
          <div class="ti-area-grid">
            <article class="ti-area-card">
              <span class="ti-area-code">T-03</span>
              <h3>Usuários</h3>
              <span class="ti-area-status">Indisponível nesta entrega</span>
            </article>
          </div>
        </section>
      </div>
    </main>
  </div>
</div>
```

**CSS — [console.css](../../src/app/ti/console.css#L1):**

```css
.ti-console {
  display: grid;
  min-height: 100vh;
  grid-template-columns: 272px minmax(0, 1fr);
}
.ti-sidebar {
  position: sticky;
  top: 0;
  display: flex;
  height: 100vh;
  flex-direction: column;
}
.ti-main-column {
  min-width: 0;
}
.ti-main {
  width: min(1240px, 100%);
  margin: 0 auto;
  padding: 42px 36px 56px;
}
.ti-area-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
@media (max-width: 1100px) {
  .ti-area-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 760px) {
  .ti-console {
    grid-template-columns: 1fr;
  }
  .ti-sidebar {
    position: static;
    height: auto;
    min-height: 0;
  }
  .ti-navigation ul {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 520px) {
  .ti-navigation ul,
  .ti-area-grid {
    grid-template-columns: 1fr;
  }
  .ti-notice {
    flex-direction: column;
  }
}
```

A grade protege a coluna principal contra overflow com `minmax(0, 1fr)` e `min-width: 0`. A barra lateral tem largura base de 272 px; os cartões reduzem colunas para acomodar janelas menores. A logo deriva da mesma arte das demais telas. A navegação ativa possui `aria-current="page"`; itens indisponíveis são `span` com `aria-disabled="true"`, não links falsos.

O Dashboard é a única área administrativa habilitada nessa entrega. Usuários, grupos, consulta de conversas, alertas, auditoria e configurações aparecem como indisponíveis. Não são exibidos dados operacionais inventados. Consultar [design do Console TI](issue-92-console-ti-desktop.md) para propostas de UX que ainda não constituem rotas implementadas.

## 9. Acesso negado — `/acesso-negado`

**Objetivo:** informar ausência de autorização ou incompatibilidade do dispositivo. A variante é selecionada pelo parâmetro `motivo=dispositivo-incompativel`.

```html
<main class="ti-state-page">
  <section class="ti-state-card" aria-labelledby="access-denied-title">
    <p class="ti-eyebrow">POLYCHAT · CONTROLE DE ACESSO</p>
    <h1 id="access-denied-title">Acesso não autorizado</h1>
    <p>Seu perfil não possui permissão para acessar o Console TI.</p>
    <a class="ti-state-link" href="/">Voltar ao início</a>
  </section>
</main>
```

O cartão centralizado, sem largura fixa, serve para celular e desktop [via estilos compartilhados abaixo](#11-css-compartilhado-de-estados-e-estados-do-console-ti). A variante de dispositivo mantém a estrutura, substitui título e explicação e não oferece forma de contornar a restrição.

## 10. Serviço indisponível — `/indisponivel`

**Objetivo:** comunicar falha de validação sem liberar acesso administrativo.

```html
<main class="ti-state-page">
  <section class="ti-state-card" role="alert">
    <p class="ti-eyebrow">POLYCHAT · CONSOLE TI</p>
    <h1>Não foi possível validar seu acesso</h1>
    <p>O serviço de autenticação está temporariamente indisponível.</p>
    <a class="ti-state-link" href="/login">Ir para o login</a>
  </section>
</main>
```

O `role="alert"` torna o conteúdo relevante para tecnologias assistivas. A mesma estrutura responsiva limita o cartão a 560 px e usa padding do container em telas estreitas. Não existe autenticação alternativa nesta tela.

## 11. CSS compartilhado de estados e estados do Console TI

As rotas públicas de estado importam `console.css`; as variáveis possuem fallback porque as páginas não estão necessariamente dentro de `.ti-console`.

```css
.ti-state-page {
  display: grid;
  min-height: 100vh;
  place-items: center;
  padding: 28px;
  background: var(--ti-neutral, #f0f0f0);
}
.ti-state-card {
  width: min(100%, 560px);
  padding: 32px;
  border: 1px solid var(--ti-border, #64748b);
  border-radius: 12px;
  background: var(--ti-white, #ffffff);
}
.ti-state-link,
.ti-state-button {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
}
.ti-skeleton {
  width: 100%;
  height: 20px;
  margin-top: 14px;
  border-radius: 5px;
  background: #e2e8f0;
}
```

Estado de erro de TI (estrutura equivalente de `error.tsx`):

```html
<section class="ti-state-card" role="alert">
  <h1>Não foi possível carregar o Console TI</h1>
  <p>Tente novamente ou entre em contato com a equipe de TI.</p>
  <button class="ti-state-button" type="button">Tentar novamente</button>
</section>
```

O botão real chama a função `reset()` do boundary Next.js. Estado de espera de TI (`loading.tsx`):

```html
<section aria-busy="true" aria-live="polite">
  <p class="ti-eyebrow">CONSOLE TI</p>
  <h1>Carregando o dashboard</h1>
  <p class="ti-skeleton"></p>
  <p class="ti-skeleton"></p>
  <p class="ti-skeleton"></p>
</section>
```

Os esqueletos ocupam a largura disponível. Os estados são parte do fluxo Next.js; não são rotas independentes.

## 12. Exemplo responsivo reproduzível e evidências

1. Com o repositório nessa branch, abra `docs/ux/exemplos-responsivos/lista.html` no navegador. O link do primeiro item abre `historico.html`; o cabeçalho do histórico retorna à lista.
2. Use a ferramenta de simulação de dispositivos e redimensione para 320 × 720, 390 × 844, 768 × 1024 e 1280 × 900. As regras são as mesmas de `src/app/globals.css` porque as páginas de demonstração importam diretamente a folha de produção.
3. Na lista, observe container, ações, avatar, truncamento e indicativo de não lidas. No histórico, observe o limite de largura das bolhas, a rolagem independente e a área de composição.
4. Os botões de API são desabilitados nos exemplos; eles servem apenas para design e navegação local. Para testar funcionalidades reais, execute a aplicação Next.js e os testes descritos nas [evidências de QA](../qa/evidencias-mobile-ui-refactor/README.md).

**Validação adicional dos exemplos estáticos:** os dois arquivos foram abertos no Chromium nas quatro resoluções acima (oito combinações de página e largura). Foram verificados carregamento do CSS e do símbolo oficial, ausência de overflow horizontal, navegação de ida e volta, rolagem interna do histórico, compositor dentro da viewport e mudança de raio do painel conforme a largura. Todos os cenários passaram. Links locais do guia e classes CSS dos exemplos foram verificados contra o repositório.

| Verificação da refatoração (commit citado) | Evidência                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| Testes existentes                          | 191/191 aprovados                                                             |
| ESLint, TypeScript, Next.js build          | Aprovados                                                                     |
| Navegador Chromium                         | 4/4 cenários (320, 390, 768, 1280 px)                                         |
| Acessibilidade automatizada                | axe-core na lista e no histórico, sem violações detectadas pelo teste         |
| Evidências visuais existentes              | [14 capturas mobile e desktop](../qa/evidencias-mobile-ui-refactor/README.md) |

Para executar os testes no build local, consultar [mobile-ui-refactor.test.mjs](../../tests/browser/mobile-ui-refactor.test.mjs) e o relatório de QA. Os cenários utilizam respostas de API simuladas; não constituem validação de autenticação, integração Realtime, ambiente FORD real ou homologação. As telas institucionais, estados TI e dashboard são descritos por inspeção de código; a suíte refatorada não demonstra teste de ponta a ponta de todas essas rotas.

## 13. Critérios de revisão do design

- [ ] Verificar a fidelidade da logo à arte aprovada pela equipe.
- [ ] Revisar se a UI retangular e a hierarquia de navegação atendem ao produto.
- [ ] Conferir as quatro larguras de teste, foco visível e rolagem vertical do histórico.
- [ ] Verificar estados de erro, vazio, carregamento e pendência.
- [ ] Manter os elementos sem implementação indisponíveis; não introduzir cadastro público.
- [ ] Revisão independente, checks do GitHub e aprovação antes do merge.

A documentação e os exemplos são complementos da mesma PR; não introduzem código executável no aplicativo, dependências de produção, mudanças em APIs, autenticação, autorização ou dados.
