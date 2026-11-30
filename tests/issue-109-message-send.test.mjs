import test from "node:test";
import assert from "node:assert/strict";
import { sendConversationMessage } from "../src/conversations/conversation-messages-service.mjs";

const env = {
  NEXT_PUBLIC_SUPABASE_URL: "https://polychat.example/",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-test-key",
};
const senderId = "11111111-1111-4111-8111-111111111111";
const conversationId = "22222222-2222-4222-8222-222222222222";
const clientMessageId = "33333333-3333-4333-8333-333333333333";
const messageId = "44444444-4444-4444-8444-444444444444";

function row(overrides = {}) {
  return {
    id: messageId,
    conversation_id: conversationId,
    sender_profile_id: senderId,
    body: "Olá, Polyford",
    created_at: "2026-11-28T18:00:00.000Z",
    edited_at: null,
    deleted_at: null,
    client_message_id: clientMessageId,
    ...overrides,
  };
}

function input(overrides = {}) {
  return {
    accessToken: "valid-user-jwt",
    senderProfileId: senderId,
    conversationId,
    body: " Olá, Polyford ",
    clientMessageId,
    env,
    ...overrides,
  };
}

test("persists with caller JWT and returns only the confirmed database row", async () => {
  let request;
  const result = await sendConversationMessage(input({
    fetchImpl: async (url, options) => {
      request = { url: String(url), options };
      return new Response(JSON.stringify([row()]), { status: 201 });
    },
  }));

  assert.equal(result.ok, true);
  assert.equal(result.duplicate, false);
  assert.equal(result.message.id, messageId);
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.Authorization, "Bearer valid-user-jwt");
  assert.match(request.url, /rest\/v1\/messages/);
  assert.match(request.url, /on_conflict=sender_profile_id%2Cclient_message_id/);
  assert.deepEqual(JSON.parse(request.options.body), {
    conversation_id: conversationId,
    sender_profile_id: senderId,
    body: "Olá, Polyford",
    client_message_id: clientMessageId,
  });
});

test("retry with the same key returns the original row without creating another message", async () => {
  const requests = [];
  const result = await sendConversationMessage(input({
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), options });
      if (requests.length === 1) return new Response("[]", { status: 201 });
      return new Response(JSON.stringify([row()]), { status: 200 });
    },
  }));

  assert.equal(result.ok, true);
  assert.equal(result.duplicate, true);
  assert.equal(result.message.id, messageId);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.method, "POST");
  assert.match(requests[1].url, /client_message_id=eq\./);
  assert.equal(requests[1].options.method, undefined);
});

test("rejects reuse of an idempotency key with different content", async () => {
  const result = await sendConversationMessage(input({
    fetchImpl: async (_url, options) => options.method === "POST"
      ? new Response("[]", { status: 201 })
      : new Response(JSON.stringify([row({ body: "Conteúdo diferente" })]), { status: 200 }),
  }));
  assert.deepEqual(result, { ok: false, status: 409, reason: "idempotency_key_conflict" });
});

test("rejects unauthenticated, malformed and empty messages before database access", async () => {
  const noFetch = async () => assert.fail("database must not be called");
  assert.equal((await sendConversationMessage(input({ accessToken: null, fetchImpl: noFetch }))).status, 401);
  assert.equal((await sendConversationMessage(input({ body: "   ", fetchImpl: noFetch }))).status, 400);
  assert.equal((await sendConversationMessage(input({ clientMessageId: "invalid", fetchImpl: noFetch }))).status, 400);
});

test("RLS authorization denial is returned as forbidden", async () => {
  const result = await sendConversationMessage(input({
    fetchImpl: async () => new Response("{}", { status: 403 }),
  }));
  assert.deepEqual(result, { ok: false, status: 403, reason: "forbidden" });
});

test("network failure is recoverable and instructs retry with the same key", async () => {
  const result = await sendConversationMessage(input({
    fetchImpl: async () => { throw new Error("connection interrupted"); },
  }));
  assert.deepEqual(result, {
    ok: false,
    status: 503,
    reason: "database_unavailable_retry_same_key",
  });
});
