import { recordPrivilegedAuditEvent } from "../audit/privileged-audit.mjs";

const BUCKET = "attachments";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "image/jpeg"]);

export class AttachmentDownloadError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = "AttachmentDownloadError";
    this.status = status;
  }
}

function getConfig(env) {
  const baseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !publishableKey || !secretKey) {
    throw new AttachmentDownloadError("Serviço de anexos indisponível.", 503);
  }
  return { baseUrl: baseUrl.replace(/\/$/, ""), publishableKey, secretKey };
}

function isSafeStorageReference(reference, messageId) {
  if (typeof reference !== "string" || typeof messageId !== "string") return false;
  const prefix = `${messageId}/`;
  if (!reference.startsWith(prefix)) return false;
  const filename = reference.slice(prefix.length);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|jpg|jpeg)$/i.test(filename);
}

function safeDownloadFilename(value) {
  if (typeof value !== "string") return "attachment";
  const name = value
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return name || "attachment";
}

function contentDisposition(filename) {
  const fallback = filename
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_") || "attachment";
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

function apiHeaders(apiKey, accessToken) {
  return {
    apikey: apiKey,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}

/**
 * Reads attachment metadata through the caller's JWT so RLS re-evaluates
 * active membership (or the active TI role) for every download request.
 * The private Storage object is fetched only after that check succeeds.
 */
export async function downloadAttachment({
  attachmentId,
  accessToken,
  actorRole,
  env = process.env,
  fetchImpl = fetch,
}) {
  if (typeof attachmentId !== "string" || !UUID_PATTERN.test(attachmentId)) {
    throw new AttachmentDownloadError("Anexo não encontrado.", 404);
  }
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    throw new AttachmentDownloadError("Autenticação necessária.", 401);
  }

  const config = getConfig(env);
  const metadataUrl = new URL(`${config.baseUrl}/rest/v1/attachments`);
  metadataUrl.searchParams.set(
    "select",
    "id,message_id,storage_reference,original_filename,mime_type,size_bytes,scan_status",
  );
  metadataUrl.searchParams.set("id", `eq.${attachmentId}`);
  metadataUrl.searchParams.set("limit", "1");

  let metadataResponse;
  try {
    metadataResponse = await fetchImpl(metadataUrl, {
      headers: {
        ...apiHeaders(config.publishableKey, accessToken),
        Accept: "application/json",
      },
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new AttachmentDownloadError("Não foi possível validar o acesso ao anexo.", 503);
  }

  if (!metadataResponse.ok) {
    if (metadataResponse.status === 401 || metadataResponse.status === 403 ||
        metadataResponse.status === 404) {
      throw new AttachmentDownloadError("Anexo não encontrado.", 404);
    }
    throw new AttachmentDownloadError("Não foi possível validar o acesso ao anexo.", 503);
  }

  const rows = await metadataResponse.json().catch(() => null);
  const attachment = Array.isArray(rows) ? rows[0] : null;
  if (!attachment || attachment.id !== attachmentId) {
    throw new AttachmentDownloadError("Anexo não encontrado.", 404);
  }

  // Ordinary users may download only files explicitly marked clean by the
  // FORD scanner. TI investigation downloads are separately audited below.
  if (actorRole !== "ti" && attachment.scan_status !== "clean") {
    throw new AttachmentDownloadError("Anexo não encontrado.", 404);
  }

  if (!UUID_PATTERN.test(attachment.message_id ?? "") ||
      !isSafeStorageReference(attachment.storage_reference, attachment.message_id) ||
      !ALLOWED_MIME_TYPES.has(attachment.mime_type) ||
      !Number.isSafeInteger(attachment.size_bytes) || attachment.size_bytes <= 0) {
    throw new AttachmentDownloadError("Metadados do anexo inválidos.", 503);
  }

  const encodedPath = attachment.storage_reference
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const objectUrl = `${config.baseUrl}/storage/v1/object/${BUCKET}/${encodedPath}`;

  let objectResponse;
  try {
    objectResponse = await fetchImpl(objectUrl, {
      headers: apiHeaders(config.secretKey),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new AttachmentDownloadError("Não foi possível obter o anexo.", 503);
  }

  if (!objectResponse.ok || !objectResponse.body) {
    if (objectResponse.status === 404) {
      throw new AttachmentDownloadError("Anexo não encontrado.", 404);
    }
    throw new AttachmentDownloadError("Não foi possível obter o anexo.", 503);
  }

  const filename = safeDownloadFilename(attachment.original_filename);
  return {
    body: objectResponse.body,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": attachment.mime_type,
      "Content-Disposition": contentDisposition(filename),
      "Content-Length": String(attachment.size_bytes),
      "X-Content-Type-Options": "nosniff",
      "Pragma": "no-cache",
    },
    audit: {
      id: attachment.id,
      mimeType: attachment.mime_type,
      sizeBytes: attachment.size_bytes,
    },
  };
}

/** Records privileged TI downloads before any file bytes are returned. */
export async function auditTiAttachmentDownload({
  actor,
  attachment,
  env = process.env,
  fetchImpl = fetch,
}) {
  const config = getConfig(env);
  const supabase = {
    async rpc(functionName, args) {
      let response;
      try {
        response = await fetchImpl(
          `${config.baseUrl}/rest/v1/rpc/${functionName}`,
          {
            method: "POST",
            headers: {
              ...apiHeaders(config.secretKey, config.secretKey),
              "Content-Type": "application/json",
            },
            body: JSON.stringify(args),
            cache: "no-store",
            redirect: "error",
          },
        );
      } catch {
        return { data: null, error: new Error("Audit service unavailable.") };
      }

      const data = await response.json().catch(() => null);
      return response.ok
        ? { data, error: null }
        : { data: null, error: new Error("Audit service rejected the event.") };
    },
  };

  await recordPrivilegedAuditEvent({
    supabase,
    actor: { id: actor.id, role: "ti", isActive: true },
    eventType: "sensitive.consultation",
    resourceType: "attachment",
    resourceId: attachment.id,
    outcome: "success",
    metadata: {
      action: "attachment.download",
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
    },
  });
}
