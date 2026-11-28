import test from "node:test";
import assert from "node:assert/strict";
import { GroupMembershipError } from "../src/groups/group-membership.mjs";
import { createMembershipRouteHandlers } from "../src/groups/membership-routes.mjs";

const session = {
  accessToken: "rotated-access", refreshToken: "rotated-refresh",
  expiresIn: 1800, refreshed: true,
  user: { id: "11111111-1111-4111-8111-111111111111", role: "ti" },
};
const groupId = "22222222-2222-4222-8222-222222222222";
const profileId = "33333333-3333-4333-8333-333333333333";
const request = (body) => ({
  cookies: { get: () => undefined },
  json: async () => body,
});
const context = { params: Promise.resolve({ groupId }) };
const allowed = () => ({ authorized: true, status: 200, session });

test("POST adiciona integrante com ator da sessão validada e exige TI/desktop", async () => {
  let args, options;
  const handlers = createMembershipRouteHandlers({
    authorize: async (_request, value) => { options = value; return allowed(); },
    add: async (value) => { args = value; return { id: profileId }; },
  });
  const response = await handlers.POST(request({ profileId }), context);
  assert.equal(response.status, 200);
  assert.deepEqual(args, { actorProfileId: session.user.id, groupId, memberProfileId: profileId });
  assert.deepEqual(options.allowedRoles, ["ti"]);
  assert.equal(options.enforceDeviceCompatibility, true);
  assert.equal(options.preserveSessionOnForbidden, true);
  assert.equal(response.cookies.get("polychat_access_token").value, session.accessToken);
});

test("DELETE remove integrante e mantém cookies renovados", async () => {
  const handlers = createMembershipRouteHandlers({
    authorize: async () => allowed(),
    remove: async () => ({ id: profileId, ended_at: "2026-11-28T20:00:00Z" }),
  });
  const response = await handlers.DELETE(request({ profileId }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).membership.ended_at, "2026-11-28T20:00:00Z");
  assert.equal(response.cookies.get("polychat_refresh_token").value, session.refreshToken);
});

test("nega usuário comum e não executa a mutação", async () => {
  const handlers = createMembershipRouteHandlers({
    authorize: async () => ({ authorized: false, status: 403, session }),
    add: async () => assert.fail("não deve adicionar"),
  });
  const response = await handlers.POST(request({ profileId }), context);
  assert.equal(response.status, 403);
});

test("rejeita payload com campos extras", async () => {
  const handlers = createMembershipRouteHandlers({
    authorize: async () => allowed(),
    add: async () => assert.fail("não deve executar"),
  });
  const response = await handlers.POST(request({ profileId, role: "ti" }), context);
  assert.equal(response.status, 400);
});

test("mapeia falha da operação sem expor erro interno", async () => {
  const handlers = createMembershipRouteHandlers({
    authorize: async () => allowed(),
    remove: async () => { throw new GroupMembershipError("Grupo não encontrado.", 404); },
  });
  const response = await handlers.DELETE(request({ profileId }), context);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Grupo não encontrado." });
});
