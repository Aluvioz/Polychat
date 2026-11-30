import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAMES } from "@/auth/supabase-session.mjs";
import { authorizeNextRequest } from "@/auth/next-authorization.mjs";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  validateAttachment,
} from "@/storage/attachment-validation.mjs";
import { scanAttachment } from "@/storage/antimalware-scanner.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "attachments";

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function apiHeaders(apiKey: string, accessToken?: string) {
  return {
    apikey: apiKey,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}

function setSessionCookies(
  response: NextResponse,
  session: { accessToken: string; refreshToken: string; expiresIn: number | null },
) {
  const common = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
  response.cookies.set(AUTH_COOKIE_NAMES.access, session.accessToken, {
    ...common,
    ...(session.expiresIn ? { maxAge: session.expiresIn } : {}),
  });
  response.cookies.set(AUTH_COOKIE_NAMES.refresh, session.refreshToken, common);
}

async function removeUploadedObject(storageUrl: string, secretKey: string) {
  try {
    await fetch(storageUrl, {
      method: "DELETE",
      headers: apiHeaders(secretKey),
      cache: "no-store",
    });
  } catch {
    // Never expose provider details or credentials to the caller.
  }
}

async function readRows(url: URL, secretKey: string) {
  const response = await fetch(url, {
    headers: { ...apiHeaders(secretKey), Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("storage_policy_lookup_failed");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("storage_policy_invalid_response");
  return rows as Array<Record<string, unknown>>;
}

export async function POST(request: NextRequest) {
  const authorization = await authorizeNextRequest(request, {
    enforceDeviceCompatibility: true,
  });
  if (!authorization.authorized || !authorization.session) {
    return json(authorization.status, {
      error: authorization.message ?? "Autenticação necessária.",
      ...(authorization.reason ? { code: authorization.reason } : {}),
    });
  }

  const session = authorization.session;
  const respond = (status: number, body: Record<string, unknown>) => {
    const response = json(status, body);
    if (session.refreshed) setSessionCookies(response, session);
    return response;
  };

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !publishableKey || !secretKey) {
    return respond(503, { error: "Armazenamento indisponível." });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return respond(400, { error: "Solicitação inválida." });
  }

  const messageId = form.get("messageId");
  const file = form.get("file");
  if (
    typeof messageId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId) ||
    !(file instanceof File)
  ) {
    return respond(400, { error: "Informe uma mensagem e um arquivo válidos." });
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return respond(413, { error: "O arquivo excede o limite de 10 MB." });
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return respond(400, { error: "Não foi possível ler o arquivo enviado." });
  }

  const validation = validateAttachment({
    filename: file.name,
    mimeType: file.type,
    bytes,
  });
  if (!validation.ok) {
    const status = typeof validation.status === "number" ? validation.status : 400;
    return respond(status, {
      error: status === 413
        ? "O arquivo excede o limite de 10 MB."
        : status === 415
          ? "Envie somente um PDF/JPEG válido e não protegido por senha."
          : "O arquivo enviado é inválido.",
      code: validation.reason,
    });
  }

  // The caller's JWT is used for message authorization; RLS hides messages
  // outside the caller's active memberships.
  const messageUrl = new URL(`${baseUrl}/rest/v1/messages`);
  messageUrl.searchParams.set("select", "id,sender_profile_id");
  messageUrl.searchParams.set("id", `eq.${messageId}`);
  messageUrl.searchParams.set("limit", "1");

  let messageResponse: Response;
  try {
    messageResponse = await fetch(messageUrl, {
      headers: {
        ...apiHeaders(publishableKey, session.accessToken),
        Accept: "application/json",
      },
      cache: "no-store",
    });
  } catch {
    return respond(503, { error: "Não foi possível validar a mensagem." });
  }
  if (!messageResponse.ok) {
    return respond(messageResponse.status >= 500 ? 503 : 404, {
      error: "Não foi possível validar a mensagem.",
    });
  }
  const messages = await messageResponse.json().catch(() => null);
  const message = Array.isArray(messages) ? messages[0] : null;
  if (!message) return respond(404, { error: "Mensagem não encontrada." });
  if (message.sender_profile_id !== session.user.id) {
    return respond(403, { error: "Você não pode anexar arquivos a esta mensagem." });
  }

  // Limits and quotas are checked with the server credential, never exposed to
  // the browser. Missing TI configuration fails closed instead of inventing a quota.
  try {
    const quotaUrl = new URL(`${baseUrl}/rest/v1/attachment_user_quotas`);
    quotaUrl.searchParams.set("select", "quota_bytes");
    quotaUrl.searchParams.set("profile_id", `eq.${session.user.id}`);
    quotaUrl.searchParams.set("limit", "1");
    const capacityUrl = new URL(`${baseUrl}/rest/v1/attachment_storage_capacity`);
    capacityUrl.searchParams.set("select", "capacity_bytes");
    capacityUrl.searchParams.set("singleton_id", "eq.1");
    capacityUrl.searchParams.set("limit", "1");
    const messageAttachmentsUrl = new URL(`${baseUrl}/rest/v1/attachments`);
    messageAttachmentsUrl.searchParams.set("select", "id");
    messageAttachmentsUrl.searchParams.set("message_id", `eq.${messageId}`);
    const totalUsageUrl = new URL(`${baseUrl}/rest/v1/attachments`);
    totalUsageUrl.searchParams.set("select", "size_bytes");
    const userUsageUrl = new URL(`${baseUrl}/rest/v1/attachments`);
    userUsageUrl.searchParams.set("select", "size_bytes,messages!inner(sender_profile_id)");
    userUsageUrl.searchParams.set("messages.sender_profile_id", `eq.${session.user.id}`);

    const [quotaRows, capacityRows, messageAttachmentRows, totalRows, userRows] =
      await Promise.all([
        readRows(quotaUrl, secretKey),
        readRows(capacityUrl, secretKey),
        readRows(messageAttachmentsUrl, secretKey),
        readRows(totalUsageUrl, secretKey),
        readRows(userUsageUrl, secretKey),
      ]);
    const quotaBytes = Number(quotaRows[0]?.quota_bytes);
    const capacityBytes = Number(capacityRows[0]?.capacity_bytes);
    if (!Number.isSafeInteger(quotaBytes) || quotaBytes <= 0 ||
        !Number.isSafeInteger(capacityBytes) || capacityBytes <= 0) {
      return respond(503, { error: "A TI ainda não configurou a quota do usuário e a capacidade total." });
    }
    if (messageAttachmentRows.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
      return respond(409, { error: "Cada mensagem aceita no máximo 5 anexos." });
    }
    const totalUsed = totalRows.reduce((sum, row) => sum + Number(row.size_bytes || 0), 0);
    const userUsed = userRows.reduce((sum, row) => sum + Number(row.size_bytes || 0), 0);
    if (userUsed + validation.sizeBytes > quotaBytes) {
      return respond(413, { error: "A quota individual de anexos foi atingida." });
    }
    if (totalUsed + validation.sizeBytes > capacityBytes) {
      return respond(507, { error: "A capacidade total de anexos foi atingida." });
    }
  } catch {
    return respond(503, { error: "Não foi possível validar as quotas de armazenamento." });
  }

  // Scanner failure is fail-closed. The internal engine is explicitly a
  // demonstration adapter; inconclusive results are never downloadable.
  let scan: { status: "clean" | "blocked" | "inconclusive"; result: string };
  try {
    scan = await scanAttachment(validation.bytes);
  } catch {
    return respond(503, { error: "A análise do anexo não pôde ser concluída." });
  }

  const objectPath = `${messageId}/${randomUUID()}.${validation.extension}`;
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const storageUrl = `${baseUrl}/storage/v1/object/${BUCKET}/${encodedPath}`;

  let uploadResponse: Response;
  try {
    uploadResponse = await fetch(storageUrl, {
      method: "POST",
      headers: {
        ...apiHeaders(secretKey),
        "Content-Type": validation.mimeType,
        "x-upsert": "false",
        "cache-control": "max-age=0",
      },
      body: Buffer.from(validation.bytes),
      cache: "no-store",
    });
  } catch {
    return respond(503, { error: "Não foi possível armazenar o anexo." });
  }
  if (!uploadResponse.ok) {
    return respond(503, { error: "Não foi possível armazenar o anexo." });
  }

  // Generate the row id before INSERT so we can use return=minimal.
  // return=representation invokes the attachments SELECT RLS policy for the
  // returned row; that policy resolves visibility through the attachment
  // record itself and rejects this not-yet-visible row.
  const attachmentId = randomUUID();
  let attachmentResponse: Response;
  try {
    attachmentResponse = await fetch(`${baseUrl}/rest/v1/attachments`, {
      method: "POST",
      headers: {
        ...apiHeaders(publishableKey, session.accessToken),
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        id: attachmentId,
        message_id: messageId,
        storage_reference: objectPath,
        original_filename: validation.filename,
        mime_type: validation.mimeType,
        size_bytes: validation.sizeBytes,
        scan_status: "pending",
      }),
      cache: "no-store",
    });
  } catch {
    await removeUploadedObject(storageUrl, secretKey);
    return respond(503, { error: "Não foi possível registrar o anexo." });
  }
  if (!attachmentResponse.ok) {
    await removeUploadedObject(storageUrl, secretKey);
    return respond(attachmentResponse.status === 401 || attachmentResponse.status === 403 ? 403 : 503, {
      error: "Não foi possível registrar o anexo.",
    });
  }
  // Persist the scanner verdict with the privileged server key. If this update
  // fails, the row remains pending and the download endpoint refuses it.
  let finalStatus = "pending";
  try {
    const updateUrl = new URL(`${baseUrl}/rest/v1/attachments`);
    updateUrl.searchParams.set("id", `eq.${attachmentId}`);
    const scanUpdate = await fetch(updateUrl, {
      method: "PATCH",
      headers: {
        ...apiHeaders(secretKey),
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        scan_status: scan.status,
        scan_result: scan.result,
        scanned_at: new Date().toISOString(),
      }),
      cache: "no-store",
    });
    if (scanUpdate.ok) finalStatus = scan.status;
  } catch {
    // Keep pending; fail-closed at download.
  }

  return respond(201, {
    attachment: {
      id: attachmentId,
      messageId,
      filename: validation.filename,
      mimeType: validation.mimeType,
      sizeBytes: validation.sizeBytes,
      scanStatus: finalStatus,
      metadataRemoved: Boolean(validation.metadataRemoved),
    },
  });
}
