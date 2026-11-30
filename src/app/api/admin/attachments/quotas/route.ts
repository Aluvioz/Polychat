import { NextRequest, NextResponse } from "next/server";
import { authorizeNextRequest } from "@/auth/next-authorization.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function apiHeaders(key: string) {
  return { apikey: key };
}

export async function POST(request: NextRequest) {
  const authorization = await authorizeNextRequest(request, {
    enforceDeviceCompatibility: true,
  });
  if (!authorization.authorized || !authorization.session) {
    return NextResponse.json(
      { error: authorization.message ?? "Autenticação necessária." },
      { status: authorization.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: { profileId?: unknown; quotaBytes?: unknown; capacityBytes?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Configuração inválida." }, { status: 400 });
  }
  const profileId = typeof body.profileId === "string" ? body.profileId : "";
  const quotaBytes = body.quotaBytes === undefined ? undefined : Number(body.quotaBytes);
  const capacityBytes = body.capacityBytes === undefined ? undefined : Number(body.capacityBytes);
  const validProfileId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId);
  if (
    (quotaBytes !== undefined && (!validProfileId || !Number.isSafeInteger(quotaBytes) || quotaBytes <= 0)) ||
    (capacityBytes !== undefined && (!Number.isSafeInteger(capacityBytes) || capacityBytes <= 0)) ||
    (quotaBytes === undefined && capacityBytes === undefined)
  ) {
    return NextResponse.json(
      { error: "Informe quota individual com usuário e/ou capacidade total válida em bytes." },
      { status: 400 },
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !secretKey) {
    return NextResponse.json({ error: "Serviço administrativo indisponível." }, { status: 503 });
  }

  const actorUrl = new URL(baseUrl + "/rest/v1/profiles");
  actorUrl.searchParams.set("select", "role,is_active");
  actorUrl.searchParams.set("id", "eq." + authorization.session.user.id);
  actorUrl.searchParams.set("limit", "1");
  const actorResponse = await fetch(actorUrl, {
    headers: apiHeaders(secretKey),
    cache: "no-store",
  });
  if (!actorResponse.ok) {
    return NextResponse.json({ error: "Não foi possível validar o perfil TI." }, { status: 503 });
  }
  const actors = await actorResponse.json().catch(() => []);
  const actor = Array.isArray(actors) ? actors[0] : null;
  if (!actor || actor.role !== "ti" || !actor.is_active) {
    return NextResponse.json({ error: "Ação exclusiva de TI ativo." }, { status: 403 });
  }

  if (quotaBytes !== undefined) {
    const targetUrl = new URL(baseUrl + "/rest/v1/profiles");
    targetUrl.searchParams.set("select", "id");
    targetUrl.searchParams.set("id", "eq." + profileId);
    targetUrl.searchParams.set("limit", "1");
    const targetResponse = await fetch(targetUrl, {
      headers: apiHeaders(secretKey),
      cache: "no-store",
    });
    const targets = await targetResponse.json().catch(() => []);
    if (!targetResponse.ok || !Array.isArray(targets) || !targets[0]) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }

    const quotaResponse = await fetch(baseUrl + "/rest/v1/attachment_user_quotas?on_conflict=profile_id", {
      method: "POST",
      headers: {
        ...apiHeaders(secretKey),
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        profile_id: profileId,
        quota_bytes: quotaBytes,
        updated_at: new Date().toISOString(),
      }),
      cache: "no-store",
    });
    if (!quotaResponse.ok) {
      return NextResponse.json({ error: "Não foi possível salvar a quota individual." }, { status: 503 });
    }
  }

  if (capacityBytes !== undefined) {
    const capacityResponse = await fetch(baseUrl + "/rest/v1/attachment_storage_capacity?on_conflict=singleton_id", {
      method: "POST",
      headers: {
        ...apiHeaders(secretKey),
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        singleton_id: 1,
        capacity_bytes: capacityBytes,
        updated_at: new Date().toISOString(),
      }),
      cache: "no-store",
    });
    if (!capacityResponse.ok) {
      return NextResponse.json({ error: "Não foi possível salvar a capacidade total." }, { status: 503 });
    }
  }

  const audit = await fetch(baseUrl + "/rest/v1/audit_events", {
    method: "POST",
    headers: {
      ...apiHeaders(secretKey),
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      actor_profile_id: authorization.session.user.id,
      event_type: "configuration_changed",
      resource_type: "configuration",
      resource_id: quotaBytes === undefined ? authorization.session.user.id : profileId,
      outcome: "success",
      metadata: {
        setting: "attachment_storage_limits",
        target_profile_id: quotaBytes === undefined ? null : profileId,
        quota_bytes: quotaBytes ?? null,
        capacity_bytes: capacityBytes ?? null,
      },
    }),
    cache: "no-store",
  });
  if (!audit.ok) {
    return NextResponse.json(
      { error: "A configuração foi aplicada, mas a auditoria falhou. Verifique o registro antes de repetir." },
      { status: 503 },
    );
  }

  return NextResponse.json({
    profileId: quotaBytes === undefined ? null : profileId,
    quotaBytes: quotaBytes ?? null,
    capacityBytes: capacityBytes ?? null,
  }, { headers: { "Cache-Control": "no-store" } });
}
