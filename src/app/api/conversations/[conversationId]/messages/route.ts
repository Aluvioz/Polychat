import { NextRequest, NextResponse } from "next/server";
import { authorizeNextRequest } from "@/auth/next-authorization.mjs";
import { listConversationMessages, sendConversationMessage } from "@/conversations/conversation-messages-service.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ conversationId: string }> };

function json(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest, context: RouteContext) {
  const authorization = await authorizeNextRequest(request, { allowedRoles: ["user"] });
  if (!authorization.authorized || !authorization.session) {
    return json(authorization.status, {
      error: authorization.status === 401
        ? "Sessão inválida ou expirada."
        : authorization.status === 403
          ? "Esta área está disponível somente para o perfil Usuário."
          : "Não foi possível validar a sessão.",
    });
  }

  const { conversationId } = await context.params;
  const beforeCreatedAt = request.nextUrl.searchParams.get("beforeCreatedAt");
  const beforeMessageId = request.nextUrl.searchParams.get("beforeMessageId");
  const rawLimit = request.nextUrl.searchParams.get("limit");
  const limit = rawLimit === null ? 50 : Number(rawLimit);

  const result = await listConversationMessages({
    accessToken: authorization.session.accessToken,
    conversationId,
    beforeCreatedAt,
    beforeMessageId,
    limit,
  });

  if (!result.ok) {
    return json(result.status, {
      error: result.status === 401
        ? "Sessão inválida ou expirada."
        : result.status === 403 || result.status === 404
          ? "Conversa indisponível ou sem acesso autorizado."
          : result.status === 400
            ? "Parâmetros de consulta inválidos."
            : "Não foi possível carregar as mensagens.",
    });
  }

  return json(200, {
    messages: result.messages,
    hasMore: result.hasMore,
    nextCursor: result.nextCursor,
  });
}


/**
 * Persists the message first. Supabase Realtime observes the committed row;
 * the HTTP success response is never sent before the Data API confirms it.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  const authorization = await authorizeNextRequest(request, { allowedRoles: ["user"] });
  if (!authorization.authorized || !authorization.session) {
    return json(authorization.status, {
      error: authorization.status === 401
        ? "Sessão inválida ou expirada."
        : authorization.status === 403
          ? "Esta área está disponível somente para o perfil Usuário."
          : "Não foi possível validar a sessão.",
    });
  }

  const { conversationId } = await context.params;
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json(400, { error: "Conteúdo da mensagem inválido." });
  }

  const result = await sendConversationMessage({
    accessToken: authorization.session.accessToken,
    senderProfileId: authorization.session.user.id,
    conversationId,
    body: payload.body,
    clientMessageId: payload.clientMessageId,
  });

  if (!result.ok) {
    const messages: Record<number, string> = {
      400: "Informe uma mensagem de texto válida e um identificador de envio válido.",
      401: "Sessão inválida ou expirada.",
      403: "Você não tem autorização para enviar mensagens nesta conversa.",
      409: "O identificador de envio já foi utilizado com outro conteúdo.",
      503: "Não foi possível confirmar o envio. Tente novamente usando o mesmo identificador.",
    };
    return json(result.status, { error: messages[result.status] ?? "Não foi possível enviar a mensagem." });
  }

  return json(result.duplicate ? 200 : 201, {
    message: result.message,
    duplicate: result.duplicate,
  });
}
