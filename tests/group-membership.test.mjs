import test from "node:test";
import assert from "node:assert/strict";
import { addGroupMember, removeGroupMember, GroupMembershipError } from "../src/groups/group-membership.mjs";

const env = { NEXT_PUBLIC_SUPABASE_URL: "https://polychat.example.supabase.co", SUPABASE_SECRET_KEY: "server-secret" };
const ids = {
  actorProfileId: "11111111-1111-4111-8111-111111111111",
  groupId: "22222222-2222-4222-8222-222222222222",
  memberProfileId: "33333333-3333-4333-8333-333333333333",
};
const result = { id: "44444444-4444-4444-8444-444444444444", ...ids };
const response = (body, ok = true) => ({ ok, json: async () => body });

test("adiciona membro usando RPC e segredo somente no servidor", async () => {
  let request;
  const value = await addGroupMember({ ...ids, env, fetchImpl: async (url, init) => {
    request = { url, init }; return response(result);
  }});
  assert.equal(value.id, result.id);
  assert.match(request.url, /rpc\/add_group_member_with_audit$/);
  assert.equal(request.init.headers.apikey, env.SUPABASE_SECRET_KEY);
  assert.equal("Authorization" in request.init.headers, false);
  assert.deepEqual(JSON.parse(request.init.body), {
    p_actor_profile_id: ids.actorProfileId,
    p_group_id: ids.groupId,
    p_member_profile_id: ids.memberProfileId,
  });
});

test("remove membro usa RPC transacional correspondente", async () => {
  let url;
  const value = await removeGroupMember({ ...ids, env, fetchImpl: async (target) => {
    url = target; return response({ ...result, ended_at: "2026-11-28T20:00:00Z" });
  }});
  assert.match(url, /rpc\/remove_group_member_with_audit$/);
  assert.ok(value.ended_at);
});

test("rejeita IDs inválidos sem chamar o provedor", async () => {
  let called = false;
  await assert.rejects(addGroupMember({ ...ids, groupId: "invalid", env,
    fetchImpl: async () => { called = true; },
  }), (error) => error instanceof GroupMembershipError && error.status === 400);
  assert.equal(called, false);
});

test("mapeia conta inativa e duplicidade para respostas de domínio", async () => {
  await assert.rejects(addGroupMember({ ...ids, env,
    fetchImpl: async () => response({ code: "22023" }, false),
  }), (error) => error instanceof GroupMembershipError && error.status === 400);
  await assert.rejects(addGroupMember({ ...ids, env,
    fetchImpl: async () => response({ code: "23505" }, false),
  }), (error) => error instanceof GroupMembershipError && error.status === 409);
});

test("falha de auditoria ou rede não é apresentada como sucesso", async () => {
  await assert.rejects(addGroupMember({ ...ids, env,
    fetchImpl: async () => response({ code: "XX000" }, false),
  }), (error) => error instanceof GroupMembershipError && error.status === 503);
  await assert.rejects(removeGroupMember({ ...ids, env,
    fetchImpl: async () => { throw new Error("network"); },
  }), (error) => error instanceof GroupMembershipError && error.status === 503);
});
