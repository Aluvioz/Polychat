import test from "node:test";
import assert from "node:assert/strict";
import {
  AttachmentDownloadError,
  auditTiAttachmentDownload,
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
  assert.equal(calls[1].url, `https://polyford.supabase.co/storage/v1/object/attachments/${messageId}/${objectName}`);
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

test("records TI investigation downloads through the existing privileged audit RPC", async () => {
  let request;
  await auditTiAttachmentDownload({
    actor: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", role: "ti" },
    attachment: { id: attachmentId, mimeType: "application/pdf", sizeBytes: 12 },
    env,
    fetchImpl: async (url, options) => {
      request = { url: String(url), options };
      return jsonResponse("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");
    },
  });

  assert.equal(request.url, "https://polyford.supabase.co/rest/v1/rpc/write_privileged_audit_event");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.apikey, "sb_secret_test");
  assert.equal(request.options.headers.Authorization, "Bearer sb_secret_test");
  const payload = JSON.parse(request.options.body);
  assert.equal(payload.p_actor_profile_id, "dddddddd-dddd-4ddd-8ddd-dddddddddddd");
  assert.equal(payload.p_event_type, "sensitive.consultation");
  assert.equal(payload.p_resource_type, "attachment");
  assert.equal(payload.p_resource_id, attachmentId);
  assert.deepEqual(payload.p_metadata, {
    action: "attachment.download",
    mimeType: "application/pdf",
    sizeBytes: 12,
  });
  assert.equal(JSON.stringify(payload).includes("user-access-token"), false);
});

test("does not treat a failed privileged audit RPC as a successful download audit", async () => {
  await assert.rejects(
    auditTiAttachmentDownload({
      actor: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", role: "ti" },
      attachment: { id: attachmentId, mimeType: "application/pdf", sizeBytes: 12 },
      env,
      fetchImpl: async () => jsonResponse({ message: "database failure" }, 500),
    }),
    /Não foi possível registrar o evento de auditoria/,
  );
});
