import { NextRequest, NextResponse } from "next/server";
import { authorizeNextRequest } from "@/auth/next-authorization.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function apiHeaders(key: string) {
  return { apikey: key, Authorization: `Bearer ${key}` };
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ attachmentId: string }> },
) {
  const authorization = await authorizeNextRequest(request, {
    enforceDeviceCompatibility: true,
  });
  if (!authorization.authorized || !authorization.session) {
    return NextResponse.json({ error: authorization.message ?? "Autenticação necessária." }, {
      status: authorization.status,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const { attachmentId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attachmentId)) {
    return NextResponse.json({ error: "Anexo inválido." }, { status: 400 });
  }
  let body: { reason?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Informe a justificativa da liberação." }, { status: 400 });
  }
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 10 || reason.length > 500) {
    return NextResponse.json({ error: "A justificativa deve ter entre 10 e 500 caracteres." }, { status: 400 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !secretKey) {
    return NextResponse.json({ error: "Serviço administrativo indisponível." }, { status: 503 });
  }

  const profileUrl = new URL(`${baseUrl}/rest/v1/profiles`);
  profileUrl.searchParams.set("select", "role,is_active");
  profileUrl.searchParams.set("id", `eq.${authorization.session.user.id}`);
  profileUrl.searchParams.set("limit", "1");
  const profileResponse = await fetch(profileUrl, { headers: apiHeaders(secretKey), cache: "no-store" });
  if (!profileResponse.ok) {
    return NextResponse.json({ error: "Não foi possível validar o perfil TI." }, { status: 503 });
  }
  const profiles = await profileResponse.json().catch(() => []);
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile || profile.role !== "ti" || !profile.is_active) {
    return NextResponse.json({ error: "Ação exclusiva de TI ativo." }, { status: 403 });
  }

  const attachmentUrl = new URL(`${baseUrl}/rest/v1/attachments`);
  attachmentUrl.searchParams.set("id", `eq.${attachmentId}`);
  const update = await fetch(attachmentUrl, {
    method: "PATCH",
    headers: {
      ...apiHeaders(secretKey),
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      released_by_profile_id: authorization.session.user.id,
      released_at: new Date().toISOString(),
      release_reason: reason,
    }),
    cache: "no-store",
  });
  if (!update.ok) {
    return NextResponse.json({ error: "Não foi possível liberar o anexo." }, { status: 503 });
  }
  const rows = await update.json().catch(() => []);
  if (!Array.isArray(rows) || !rows[0]) {
    return NextResponse.json({ error: "Anexo não encontrado." }, { status: 404 });
  }

  const audit = await fetch(`${baseUrl}/rest/v1/audit_events`, {
    method: "POST",
    headers: {
      ...apiHeaders(secretKey),
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      actor_profile_id: authorization.session.user.id,
      event_type: "attachment_released",
      resource_type: "attachment",
      resource_id: attachmentId,
      outcome: "success",
      metadata: { reason, original_scan_status: rows[0].scan_status },
    }),
    cache: "no-store",
  });
  if (!audit.ok) {
    const rollbackUrl = new URL(`${baseUrl}/rest/v1/attachments`);
    rollbackUrl.searchParams.set("id", `eq.${attachmentId}`);
    await fetch(rollbackUrl, {
      method: "PATCH",
      headers: { ...apiHeaders(secretKey), "Content-Type": "application/json" },
      body: JSON.stringify({
        released_by_profile_id: null,
        released_at: null,
        release_reason: null,
      }),
      cache: "no-store",
    }).catch(() => undefined);
    return NextResponse.json({ error: "A auditoria falhou; a liberação foi revertida." }, { status: 503 });
  }

  return NextResponse.json({
    attachmentId,
    released: true,
    scanStatus: rows[0].scan_status,
  }, { headers: { "Cache-Control": "no-store" } });
}
