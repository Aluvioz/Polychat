import { NextResponse } from "next/server.js";
import { authorizeNextRequest } from "../auth/next-authorization.mjs";
import { applyRefreshedSessionCookies } from "../auth/next-session-cookies.mjs";
import {
  addGroupMember,
  GroupMembershipError,
  removeGroupMember,
} from "./group-membership.mjs";

function json(status, body, session = null) {
  const response = NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
  return applyRefreshedSessionCookies(response, session);
}

function isMemberPayload(body) {
  return Boolean(
    body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    Object.keys(body).length === 1 &&
    Object.prototype.hasOwnProperty.call(body, "profileId") &&
    typeof body.profileId === "string"
  );
}

/** Testable App Router handlers for TI-only group membership operations. */
export function createMembershipRouteHandlers({
  authorize = authorizeNextRequest,
  add = addGroupMember,
  remove = removeGroupMember,
} = {}) {
  async function authorizeTi(request) {
    return authorize(request, {
      allowedRoles: ["ti"],
      enforceDeviceCompatibility: true,
      preserveSessionOnForbidden: true,
    });
  }

  async function execute(request, context, operation, action) {
    const authorization = await authorizeTi(request);
    if (!authorization.authorized || !authorization.session) {
      const message = authorization.status === 401
        ? "Autenticação necessária."
        : authorization.status === 403
          ? authorization.message ?? "Acesso permitido somente ao perfil TI ativo."
          : "Não foi possível validar a autorização.";
      return json(authorization.status, { error: message }, authorization.session);
    }

    let groupId;
    try {
      ({ groupId } = await context.params);
    } catch {
      return json(400, { error: "Identificador do grupo inválido." }, authorization.session);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: "Corpo da requisição inválido." }, authorization.session);
    }
    if (!isMemberPayload(body)) {
      return json(400, { error: "Informe somente o campo profileId." }, authorization.session);
    }

    try {
      const membership = await operation({
        actorProfileId: authorization.session.user.id,
        groupId,
        memberProfileId: body.profileId,
      });
      return json(200, { membership }, authorization.session);
    } catch (error) {
      if (error instanceof GroupMembershipError) {
        return json(error.status, { error: error.message }, authorization.session);
      }
      return json(503, { error: action }, authorization.session);
    }
  }

  return {
    POST: (request, context) =>
      execute(
        request,
        context,
        add,
        "Não foi possível adicionar o integrante ao grupo.",
      ),
    DELETE: (request, context) =>
      execute(
        request,
        context,
        remove,
        "Não foi possível remover o integrante do grupo.",
      ),
  };
}

const handlers = createMembershipRouteHandlers();
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;
