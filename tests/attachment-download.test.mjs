import test from "node:test";
import assert from "node:assert/strict";
import {
  AttachmentDownloadError,
  downloadAttachment,
} from "../src/storage/attachment-download.mjs";

const env = {
  NEXT_PUBLIC_SUPABASE_URL: "https://polyford.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  SUPABASE_SECRET_KEY: "sb_secret_test",
};
const attachmentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const messageId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const objectName = "cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf";
const attachment = {
  id: attachmentId,
  message_id: messageId,
  storage_reference: `${messageId}/${objectName}`,
  original_filename: "relatorio.pdf",
  mime_type: "application/pdf",
  size_bytes: 12,
  scan_status: "clean",
};
const jsonResponse = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { "Content-Type": "application/json" },
});
const config = { env, accessToken: "user-access-token", attachmentId, actorRole: "user" };

test("authorizes metadata with the caller JWT before fetching the private object", async () => {
  const calls = [];
  const result = await downloadAttachment({
    ...config,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      if (calls.length === 1) return jsonResponse([attachment]);
      return new Response("file-bytes", { status: 200 });
    },
  });

  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/rest\/v1\/attachments\?/);
  assert.equal(calls[0].options.headers.Authorization, "Bearer user-access-token");
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[1].url, `https://polyford.supabase.co/storage/v1/object/attachments/${messageId}%2F${objectName}`);
  assert.equal(calls[1].options.headers.apikey, "sb_secret_test");
  assert.equal(calls[1].options.redirect, "error");
  assert.equal(result.headers["Cache-Control"], "private, no-store");
  assert.equal(result.headers["Content-Type"], "application/pdf");
  assert.equal(result.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(result.headers["Content-Disposition"], "attachment; filename=\"relatorio.pdf\"; filename*=UTF-8''relatorio.pdf");
  assert.equal(await new Response(result.body).text(), "file-bytes");
});

test("does not fetch Storage when RLS returns no visible attachment", async () => {
  let calls = 0;
  await assert.rejects(
    downloadAttachment({
      ...config,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse([]);
      },
    }),
    (error) => error instanceof AttachmentDownloadError && error.status === 404,
  );
  assert.equal(calls, 1);
});

test("ordinary users cannot download an attachment without a clean scan result", async () => {
  let calls = 0;
  await assert.rejects(
    downloadAttachment({
      ...config,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse([{ ...attachment, scan_status: null }]);
      },
    }),
    (error) => error instanceof AttachmentDownloadError && error.status === 404,
  );
  assert.equal(calls, 1);
});

test("TI can retrieve an attachment for an audited investigation download", async () => {
  let calls = 0;
  const result = await downloadAttachment({
    ...config,
    actorRole: "ti",
    fetchImpl: async () => {
      calls += 1;
      return calls === 1
        ? jsonResponse([{ ...attachment, scan_status: "pending" }])
        : new Response("investigation-bytes");
    },
  });
  assert.equal(calls, 2);
  assert.equal(await new Response(result.body).text(), "investigation-bytes");
});

test("rejects storage references that do not match the message-scoped upload key", async () => {
  let calls = 0;
  await assert.rejects(
    downloadAttachment({
      ...config,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse([{ ...attachment, storage_reference: "../private.pdf" }]);
      },
    }),
    (error) => error instanceof AttachmentDownloadError && error.status === 503,
  );
  assert.equal(calls, 1);
});

test("fails closed when the authorization metadata request is unavailable", async () => {
  await assert.rejects(
    downloadAttachment({
      ...config,
      fetchImpl: async () => { throw new Error("database unavailable"); },
    }),
    (error) => error instanceof AttachmentDownloadError && error.status === 503,
  );
});

test("does not return bytes when the private Storage object is unavailable", async () => {
  let calls = 0;
  await assert.rejects(
    downloadAttachment({
      ...config,
      fetchImpl: async () => {
        calls += 1;
        return calls === 1 ? jsonResponse([attachment]) : new Response("missing", { status: 404 });
      },
    }),
    (error) => error instanceof AttachmentDownloadError && error.status === 404,
  );
});

test("rejects malformed attachment identifiers before network access", async () => {
  let called = false;
  await assert.rejects(
    downloadAttachment({
      ...config,
      attachmentId: "not-a-uuid",
      fetchImpl: async () => { called = true; return jsonResponse([]); },
    }),
    (error) => error instanceof AttachmentDownloadError && error.status === 404,
  );
  assert.equal(called, false);
});
