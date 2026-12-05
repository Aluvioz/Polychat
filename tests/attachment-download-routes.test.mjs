import test from "node:test";
import assert from "node:assert/strict";
import { AttachmentDownloadError } from "../src/storage/attachment-download.mjs";
import { createAttachmentDownloadRouteHandlers } from "../src/storage/attachment-download-routes.mjs";

const session = {
  accessToken: "rotated-access",
  refreshToken: "rotated-refresh",
  expiresIn: 1800,
  refreshed: true,
  user: { id: "11111111-1111-4111-8111-111111111111", role: "user" },
};
const attachmentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const request = { cookies: { get: () => undefined } };
const context = { params: Promise.resolve({ attachmentId }) };
const allowed = () => ({ authorized: true, status: 200, session });
const downloadResult = () => ({
  body: new Response("attachment-bytes").body,
  headers: {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/pdf",
    "Content-Disposition": "attachment; filename=\"report.pdf\"",
    "X-Content-Type-Options": "nosniff",
  },
  audit: { id: attachmentId, mimeType: "application/pdf", sizeBytes: 18 },
});

test("requires a valid session and compatible device before querying the attachment", async () => {
  let called = false;
  let options;
  const handlers = createAttachmentDownloadRouteHandlers({
    authorize: async (_request, value) => {
      options = value;
      return { authorized: false, status: 401 };
    },
    download: async () => { called = true; return downloadResult(); },
  });
  const response = await handlers.GET(request, context);
  assert.equal(response.status, 401);
  assert.equal(called, false);
  assert.equal(options.enforceDeviceCompatibility, true);
});

test("streams user download without exposing Storage URLs and refreshes session cookies", async () => {
  let args;
  let audited = false;
  const handlers = createAttachmentDownloadRouteHandlers({
    authorize: async () => allowed(),
    download: async (value) => { args = value; return downloadResult(); },
    audit: async () => { audited = true; },
  });
  const response = await handlers.GET(request, context);
  assert.equal(response.status, 200);
  assert.deepEqual(args, {
    attachmentId,
    accessToken: session.accessToken,
    actorRole: "user",
  });
  assert.equal(audited, false);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("location"), null);
  assert.equal(await response.text(), "attachment-bytes");
  assert.equal(response.cookies.get("polychat_access_token").value, session.accessToken);
  assert.equal(response.cookies.get("polychat_refresh_token").value, session.refreshToken);
});

test("audits TI investigation downloads before returning file bytes", async () => {
  const tiSession = { ...session, user: { ...session.user, role: "ti" } };
  let auditArgs;
  let auditCompleted = false;
  const handlers = createAttachmentDownloadRouteHandlers({
    authorize: async () => ({ authorized: true, status: 200, session: tiSession }),
    download: async () => downloadResult(),
    audit: async (value) => { auditArgs = value; auditCompleted = true; },
  });
  const response = await handlers.GET(request, context);
  assert.equal(response.status, 200);
  assert.equal(auditCompleted, true);
  assert.equal(auditArgs.actor.id, tiSession.user.id);
  assert.equal(auditArgs.attachment.id, attachmentId);
  assert.equal(await response.text(), "attachment-bytes");
});

test("fails closed when privileged download audit cannot be persisted", async () => {
  const tiSession = { ...session, user: { ...session.user, role: "ti" } };
  const handlers = createAttachmentDownloadRouteHandlers({
    authorize: async () => ({ authorized: true, status: 200, session: tiSession }),
    download: async () => downloadResult(),
    audit: async () => { throw new Error("audit unavailable"); },
  });
  const response = await handlers.GET(request, context);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Não foi possível registrar o acesso administrativo.",
  });
});

test("maps denied access without attempting privileged audit", async () => {
  let audited = false;
  const handlers = createAttachmentDownloadRouteHandlers({
    authorize: async () => allowed(),
    download: async () => { throw new AttachmentDownloadError("Anexo não encontrado.", 404); },
    audit: async () => { audited = true; },
  });
  const response = await handlers.GET(request, context);
  assert.equal(response.status, 404);
  assert.equal(audited, false);
});
