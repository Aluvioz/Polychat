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
    return NextResponse.json({ error: authorization.message ?? "Autenticação necessária." }, {
      status: authorization.status,
      headers: { "Cache-Control": "no-store" },
    });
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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId) ||
      (quotaBytes !== undefined && (!Number.isSafeInteger(quotaBytes) || quotaBytes <= 0)) ||
      (capacityBytes !== undefined && (!Number.isSafeInteger(capacityBytes) || capacityBytes <= 0)) ||
      (quotaBytes === undefined && capacityBytes === undefined)) {
    return NextResponse.json({ error: "Informe uma quota individual (com usuário) e/ou capacidade total válida em bytes." }, { status: 400 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !secretKey) {
    return NextResponse.json({ error: "Serviço administrativo indisponível." }, { status: 503 });
  }

  const actorUrl = new URL(`${baseUrl}/rest/v1/profiles`);
  actorUrl.searchParams.set("select", "role,is_active");
  actorUrl.searchParams.set("id", `eq.${authorization.session.user.id}`);
  actorUrl.searchParams.set("limit", "1");
  const actorResponse = await fetch(actorUrl, { headers: apiHeaders(secretKey), cache: "no-store" });
  if (!actorResponse.ok) {
    return NextResponse.json({ error: "Não foi possível validar o perfil TI." }, { status: 503 });
  }
  const actors = await actorResponse.json().catch(() => []);
  const actor = Array.isArray(actors) ? actors[0] : null;
  if (!actor || actor.role !== "ti" || !actor.is_active) {
    return NextResponse.json({ error: "Ação exclusiva de TI ativo." }, { status: 403 });
  }

  if (quotaBytes !== undefined) {
    const targetUrl = new URL(`${baseUrl}/rest/v1/profiles`);
    targetUrl.searchParams.set("select", "id");
    targetUrl.searchParams.set("id", `eq.${profileId}`);
    targetUrl.searchParams.set("limit", "1");
    const targetResponse = await fetch(targetUrl, { headers: apiHeaders(secretKey), cache: "no-store" });
    const targets = await targetResponse.json().catch(() => []);
    if (!targetResponse.ok || !Array.isArray(targets) || !targets[0]) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }
  }
