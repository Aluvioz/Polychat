import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright";
import axe from "axe-core";

const base = process.env.POLYCHAT_TEST_URL ?? "http://127.0.0.1:3000";
const before = process.env.POLYCHAT_COMPARE_URL;
const output = process.env.POLYCHAT_UI_OUTPUT ?? "artifacts/mobile-ui-refactor";
const user = { id: "qa-1", username: "colaborador.qa", role: "user" };
const conversationId = "qa-conversation";
const timestamp = "2026-11-30T14:30:00.000Z";
const conversation = (id, kind, name, body, unreadCount) => ({
  conversationId: id,
  kind,
  name,
  lastMessageId: id + "-message",
  lastMessageBody: body,
  lastMessageAt: timestamp,
  lastMessageSenderId: "qa-2",
  lastMessageDeleted: false,
  unreadCount,
});
const conversations = [
  conversation(
    conversationId,
    "group",
    "Equipe de projetos",
    "Combinado! Vou atualizar o documento.",
    3,
  ),
  conversation("qa-direct", "direct", null, "Obrigado pelo retorno.", 0),
  conversation("qa-support", "group", "Suporte interno", "Chamado atualizado.", 1),
  conversation("qa-planning", "group", "Planejamento semanal", "Reunião às 15h.", 0),
];
const message = (id, body, own = false, extra = {}) => ({
  id,
  body,
  senderProfileId: own ? user.id : "qa-2",
  createdAt: timestamp,
  editedAt: null,
  deletedAt: null,
  ...extra,
});
const messages = [
  message("m1", "Bom dia, equipe! Tudo certo para a reunião?"),
  message("m2", "Sim. Já revisei as pendências do projeto.", true),
  message("m3", "Precisamos confirmar o horário com os demais colaboradores."),
  message("m4", "Vou organizar o material de apoio.", true),
  message("m5", "Você pode compartilhar a versão revisada?"),
  message("m6", "Claro! Vou finalizar os ajustes antes do almoço.", true, { editedAt: timestamp }),
  message("m7", "Combinado! Vou atualizar o documento."),
];
const older = Array.from({ length: 12 }, (_, i) =>
  message("older-" + i, "Mensagem anterior " + (i + 1), i % 2 === 0),
);

await mkdir(output, { recursive: true });

async function fixture(page) {
  const state = { requests: [], failNextSend: false };
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const payload = (body, status = 200) => route.fulfill({ status, json: body });
    if (url.pathname === "/api/auth/session") return payload({ user });
    if (url.pathname === "/api/auth/logout") return payload({});
    if (url.pathname === "/api/auth/login")
      return payload({ error: "Credenciais inválidas." }, 401);
    if (url.pathname === "/api/conversations/users")
      return payload({ users: [{ id: "qa-2", username: "colega.qa" }] });
    if (url.pathname === "/api/conversations/direct") return payload({ conversationId });
    if (url.pathname === "/api/conversations") return payload({ conversations });
    if (url.pathname.endsWith("/read"))
      return payload({ receipts: [{ messageId: "m4", readAt: timestamp }] });
    if (url.pathname.endsWith("/messages") && method === "GET") {
      return url.searchParams.has("beforeMessageId")
        ? payload({ messages: [...older].reverse(), hasMore: false })
        : payload({
            messages: [...messages].reverse(),
            hasMore: true,
            nextCursor: { createdAt: timestamp, messageId: "m1" },
          });
    }
    if (url.pathname.endsWith("/messages") && method === "POST") {
      const request = route.request().postDataJSON();
      state.requests.push(request);
      if (state.failNextSend) {
        state.failNextSend = false;
        return payload({ error: "Falha simulada" }, 503);
      }
      return payload({ message: message("sent", request.body, true) });
    }
    return payload({ error: "Rota sem fixture" }, 404);
  });
  return state;
}

async function assertNoOverflow(page) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    "horizontal overflow",
  );
}

async function assertAxe(page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    });
    return result.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((node) => node.target),
    }));
  });
  assert.deepEqual(violations, []);
}

async function screenshot(page, name) {
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((image) => image.decode().catch(() => null)));
  });
  await page.screenshot({ path: `${output}/${name}.png`, animations: "disabled" });
}

const sizes = [
  { name: "mobile-320", width: 320, height: 720 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1280", width: 1280, height: 900 },
];

for (const size of sizes) {
  test(`interface responsiva — ${size.name}`, async () => {
    const browser = await chromium.launch({
      ...(process.env.POLYCHAT_CHROMIUM_PATH
        ? { executablePath: process.env.POLYCHAT_CHROMIUM_PATH }
        : {}),
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    try {
      const page = await browser.newPage({
        viewport: { width: size.width, height: size.height },
        locale: "pt-BR",
        timezoneId: "America/Bahia",
        deviceScaleFactor: 1,
      });
      const state = await fixture(page);
      const capture = size.name === "mobile-390" || size.name === "desktop-1280";

      if (before && capture) {
        await page.goto(before + "/login");
        await page.getByRole("heading", { name: "Entrar no Polychat" }).waitFor();
        await screenshot(page, `before-${size.name}-login`);
        await page.goto(before + "/conversations");
        await page.getByText("Equipe de projetos", { exact: true }).waitFor();
        await screenshot(page, `before-${size.name}-list`);
        await page.getByText("Equipe de projetos", { exact: true }).click();
        await page.getByRole("form", { name: "Enviar mensagem" }).waitFor();
        await screenshot(page, `before-${size.name}-history`);
      }

      await page.goto(base + "/login");
      await page.getByRole("heading", { name: "Entrar no Polychat" }).waitFor();
      const logo = page.getByRole("img", { name: "Polychat" });
      await logo.waitFor();
      assert.ok(
        await logo.evaluate(async (image) => {
          await image.decode();
          return image.naturalWidth > 0;
        }),
      );
      await assertNoOverflow(page);
      if (capture) await screenshot(page, `after-${size.name}-login`);
      await page.getByLabel("Nome de usuário", { exact: true }).fill("qa");
      await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await page.getByRole("alert").filter({ hasText: "Credenciais inválidas." }).waitFor();

      await page.goto(base + "/conversations");
      await page.getByText("Equipe de projetos", { exact: true }).waitFor();
      const search = page.getByRole("searchbox", { name: "Buscar conversas recentes" });
      await assertNoOverflow(page);
      await assertAxe(page);
      if (capture) await screenshot(page, `after-${size.name}-list`);
      await search.fill("suporte");
      assert.equal(await page.locator(".conversation-link").count(), 1);
      await search.fill("termo-inexistente");
      await page.getByText("Nenhuma conversa encontrada").waitFor();
      await page.getByRole("button", { name: "Limpar busca" }).click();
      assert.equal(await page.locator(".conversation-link").count(), 4);
      assert.ok(await page.getByLabel("3 mensagens não lidas").isVisible());

      await page.getByRole("link", { name: "Nova conversa" }).click();
      await page.getByLabel("Nome de usuário").fill("colega");
      await page.getByRole("button", { name: "Pesquisar" }).click();
      await page.getByText("colega.qa", { exact: true }).waitFor();
      await assertNoOverflow(page);
      if (capture) await screenshot(page, `after-${size.name}-directory`);
      await page.getByRole("button", { name: "Conversar" }).click();

      await page.getByRole("form", { name: "Enviar mensagem" }).waitFor();
      const history = page.getByRole("region", { name: "Área de rolagem do histórico" });
      const composer = page.getByRole("form", { name: "Enviar mensagem" });
      const body = page.getByRole("textbox", { name: "Mensagem" });
      const send = page.getByRole("button", { name: "Enviar", exact: true });
      await assertNoOverflow(page);
      assert.ok(
        await history.evaluate(
          (area) => area.scrollHeight - area.scrollTop - area.clientHeight <= 2,
        ),
      );
      const composerBox = await composer.boundingBox();
      assert.ok(
        composerBox && composerBox.y + composerBox.height <= size.height,
        "composer outside viewport",
      );
      await assertAxe(page);
      if (capture) await screenshot(page, `after-${size.name}-history`);

      await page.getByRole("button", { name: "Carregar mensagens anteriores" }).click();
      await page.getByText("Mensagem anterior 1", { exact: true }).waitFor();
      assert.equal(await page.locator(".history-message").count(), messages.length + older.length);
      await body.fill("Mensagem de teste.");
      state.failNextSend = true;
      await send.click();
      await page.getByText("Mensagem pendente de confirmação.", { exact: false }).waitFor();
      assert.ok(await body.isDisabled());
      await page.getByRole("button", { name: "Tentar novamente", exact: true }).click();
      await page.getByText("Mensagem de teste.", { exact: true }).waitFor();
      assert.equal(state.requests.length, 2);
      assert.equal(state.requests[0].clientMessageId, state.requests[1].clientMessageId);
      assert.ok(await body.isEnabled());
      await assertNoOverflow(page);

      await page.getByRole("link", { name: "Conversas", exact: true }).click();
      await page.getByText("Equipe de projetos", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Sair" }).click();
      await page.waitForURL("**/login");
    } finally {
      await browser.close();
    }
  });
}
