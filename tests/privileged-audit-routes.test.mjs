import test from "node:test";
import assert from "node:assert/strict";
import { createPrivilegedAuditRouteHandlers } from "../src/audit/privileged-audit-routes.mjs";

const session = {
  refreshed: true,
  accessToken: "rotated-access",
  refreshToken: "rotated-refresh",
  expiresIn: 1800,
  user: { id: "11111111-1111-4111-8111-111111111111", role: "ti" },
};
const request = () => ({
  nextUrl: { searchParams: new URLSearchParams("limit=10") },
});

test("nega pesquisa sem sessão TI autorizada e exige compatibilidade do dispositivo", async () => {
  let options;
  const handlers = createPrivilegedAuditRouteHandlers({
    authorize: async (_request, value) => {
      options = value;
      return { authorized: false, status: 403, session: null };
    },
  });
  const result = await handlers.GET(request());
  assert.equal(result.status, 403);
  assert.deepEqual(options.allowedRoles, ["ti"]);
  assert.equal(options.enforceDeviceCompatibility, true);
  assert.equal(options.preserveSessionOnForbidden, true);
});

test("permite pesquisa somente após autorização server-side e preserva cookies renovados", async () => {
  let searchArgs;
  const handlers = createPrivilegedAuditRouteHandlers({
    authorize: async () => ({ authorized: true, status: 200, session }),
    search: async (value) => { searchArgs = value; return { events: [], total: 0, limit: 10, offset: 0 }; },
  });
  const result = await handlers.GET(request());
  assert.equal(result.status, 200);
  assert.deepEqual(searchArgs.params, new URLSearchParams("limit=10"));
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  assert.equal(result.cookies.get("polychat_access_token")?.value, "rotated-access");
  assert.equal(result.cookies.get("polychat_refresh_token")?.value, "rotated-refresh");
});

test("retorna 400 para filtros inválidos sem expor detalhes internos", async () => {
  const handlers = createPrivilegedAuditRouteHandlers({
    authorize: async () => ({ authorized: true, status: 200, session }),
    search: async () => { throw new TypeError("Parâmetro limit inválido."); },
  });
  const result = await handlers.GET(request());
  assert.equal(result.status, 400);
  assert.deepEqual(await result.json(), { error: "Parâmetro limit inválido." });
});

test("retorna 503 genérico quando o serviço de auditoria falha", async () => {
  const handlers = createPrivilegedAuditRouteHandlers({
    authorize: async () => ({ authorized: true, status: 200, session }),
    search: async () => { throw new Error("database secret detail"); },
  });
  const result = await handlers.GET(request());
  assert.equal(result.status, 503);
  assert.deepEqual(await result.json(), { error: "Não foi possível consultar a trilha de auditoria." });
});

test("não consulta a trilha quando a autorização falha", async () => {
  let called = false;
  const handlers = createPrivilegedAuditRouteHandlers({
    authorize: async () => ({ authorized: false, status: 401, session: null }),
    search: async () => { called = true; return { events: [] }; },
  });
  const result = await handlers.GET(request());
  assert.equal(result.status, 401);
  assert.equal(called, false);
});
