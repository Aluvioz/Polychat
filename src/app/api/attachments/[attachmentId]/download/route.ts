import { NextRequest, NextResponse } from "next/server";
import { authorizeNextRequest } from "@/auth/next-authorization.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function headers(key: string, token?: string) {
  return {
    apikey: key,
    ...(token ? { Authorization: \`Bearer \${token}\` } : {}),
  };
}

async function auditDownload(
  baseUrl: string,
  secretKey: string,
  actorId: string,
  attachmentId: string,
  privileged: boolean,
) {
  const response = await fetch(\`\${baseUrl}/rest/v1/audit_events\`, {
    method: "POST",
    headers: {
      ...headers(secretKey),
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      actor_profile_id: actorId,
      event_type: "attachment_downloaded",
      resource_type: "attachment",
      resource_id: attachmentId,
      outcome: "success",
      metadata: { privileged_ti_access: privileged },
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("attachment_download_audit_failed");
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> },
) {
  const authorization = await authorizeNextRequest(request, {
    enforceDeviceCompatibility: true,
  });
  if (!authorization.authorized || !authorization.session) {
    return NextResponse.json(
      { error: authorization.message ?? "Autenticação necessária." },
      { status: authorization.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { attachmentId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attachmentId)) {
    return NextResponse.json({ error: "Anexo não encontrado." }, { status: 404 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !publishableKey || !secretKey) {
    return NextResponse.json({ error: "Armazenamento indisponível." }, { status: 503 });
  }

  const profileUrl = new URL(\`\${baseUrl}/rest/v1/profiles\`);
  profileUrl.searchParams.set("select", "role,is_active");
  profileUrl.searchParams.set("id", \`eq.\${authorization.session.user.id}\`);
  profileUrl.searchParams.set("limit", "1");
  const profileResponse = await fetch(profileUrl, {
    headers: headers(secretKey),
    cache: "no-store",
  });
  if (!profileResponse.ok) {
    return NextResponse.json({ error: "Não foi possível validar o perfil." }, { status: 503 });
  }
  const profiles = await profileResponse.json().catch(() => []);
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile?.is_active) {
    return NextResponse.json({ error: "Conta inativa." }, { status: 403 });
  }
  const isTi = profile.role === "ti";

  const attachmentUrl = new URL(\`\${baseUrl}/rest/v1/attachments\`);
  attachmentUrl.searchParams.set(
    "select",
    "id,storage_reference,original_filename,mime_type,size_bytes,scan_status,released_at",
  );
  attachmentUrl.searchParams.set("id", \`eq.\${attachmentId}\`);
  attachmentUrl.searchParams.set("limit", "1");
  const attachmentResponse = await fetch(attachmentUrl, {
    headers: isTi
      ? headers(secretKey)
      : headers(publishableKey, authorization.session.accessToken),
    cache: "no-store",
  });
  if (!attachmentResponse.ok) {
    return NextResponse.json({ error: "Não foi possível validar o acesso ao anexo." }, { status: 503 });
  }
  const attachments = await attachmentResponse.json().catch(() => []);
  const attachment = Array.isArray(attachments) ? attachments[0] : null;
  if (!attachment) {
    return NextResponse.json({ error: "Anexo não encontrado." }, { status: 404 });
  }
  // Active TI can inspect blocked files during an investigation. Normal users
  // can download only a clean result or a separately audited exceptional release.
  if (attachment.scan_status !== "clean" && !attachment.released_at && !isTi) {
    return NextResponse.json(
      { error: "Anexo indisponível: análise pendente, bloqueada ou inconclusiva." },
      { status: 423, headers: { "Cache-Control": "no-store" } },
    );
  }

  // No signed URL is issued. Every request rechecks the current membership via
  // attachments_select_authorized/RLS; a removed participant cannot reuse it.
  const objectPath = String(attachment.storage_reference)
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const objectResponse = await fetch(
    \`\${baseUrl}/storage/v1/object/attachments/\${objectPath}\`,
    { headers: headers(secretKey), cache: "no-store" },
  );
  if (!objectResponse.ok) {
    return NextResponse.json({ error: "Não foi possível recuperar o anexo." }, { status: 503 });
  }

  try {
    await auditDownload(
      baseUrl,
      secretKey,
      authorization.session.user.id,
      attachmentId,
      isTi,
    );
  } catch {
    return NextResponse.json({ error: "Não foi possível registrar a auditoria." }, { status: 503 });
  }

  const filename = String(attachment.original_filename || "anexo").replace(/[\r\n"]/g, "_");
  return new NextResponse(await objectResponse.arrayBuffer(), {
    status: 200,
    headers: {
      "Content-Type": String(attachment.mime_type),
      "Content-Length": String(attachment.size_bytes),
      "Content-Disposition": \`attachment; filename*=UTF-8''\${encodeURIComponent(filename)}\`,
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
