import { NextResponse } from "next/server.js";
import { authorizeNextRequest } from "../auth/next-authorization.mjs";
import { applyRefreshedSessionCookies } from "../auth/next-session-cookies.mjs";
import { searchPrivilegedAuditEventsRest } from "./privileged-audit-rest.mjs";

function response(status, body, session = null) {
  const result = NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
  return applyRefreshedSessionCookies(result, session);
}

export function createPrivilegedAuditRouteHandlers({
  authorize = authorizeNextRequest,
  search = searchPrivilegedAuditEventsRest,
} = {}) {
  async function GET(request) {
    const authorization = await authorize(request, {
      allowedRoles: ["ti"],
      enforceDeviceCompatibility: true,
      preserveSessionOnForbidden: true,
    });
    if (!authorization.authorized || !authorization.session) {
      const message = authorization.status === 401
        ? "Autenticação necessária."
        : authorization.status === 403
          ? "Acesso permitido somente ao perfil TI ativo em dispositivo compatível."
          : "Não foi possível validar a sessão.";
      return response(authorization.status, { error: message }, authorization.session);
    }

    try {
      const result = await search({ params: request.nextUrl.searchParams });
      return response(200, result, authorization.session);
    } catch (error) {
      const invalidInput = error instanceof TypeError;
      return response(invalidInput ? 400 : 503, {
        error: invalidInput
          ? error.message
          : "Não foi possível consultar a trilha de auditoria.",
      }, authorization.session);
    }
  }

  return { GET };
}
