import { NextResponse } from "next/server.js";
import { authorizeNextRequest } from "../auth/next-authorization.mjs";
import { applyRefreshedSessionCookies } from "../auth/next-session-cookies.mjs";
import {
  AttachmentDownloadError,
  auditTiAttachmentDownload,
  downloadAttachment,
} from "./attachment-download.mjs";

function json(status, body, session = null) {
  const response = NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
  return applyRefreshedSessionCookies(response, session);
}

/** Testable App Router handler for private, per-request authorized downloads. */
export function createAttachmentDownloadRouteHandlers({
  authorize = authorizeNextRequest,
  download = downloadAttachment,
  audit = auditTiAttachmentDownload,
} = {}) {
  async function GET(request, context) {
    const authorization = await authorize(request, {
      enforceDeviceCompatibility: true,
      preserveSessionOnForbidden: true,
    });

    if (!authorization.authorized || !authorization.session) {
      const message = authorization.status === 401
        ? "Autenticação necessária."
        : authorization.status === 403
          ? authorization.message ?? "Acesso não permitido."
          : "Não foi possível validar a autorização.";
      return json(authorization.status, { error: message }, authorization.session);
    }

    let attachmentId;
    try {
      ({ attachmentId } = await context.params);
    } catch {
      return json(404, { error: "Anexo não encontrado." }, authorization.session);
    }

    let result;
    try {
      result = await download({
        attachmentId,
        accessToken: authorization.session.accessToken,
        actorRole: authorization.session.user.role,
      });
    } catch (error) {
      if (error instanceof AttachmentDownloadError) {
        return json(error.status, { error: error.message }, authorization.session);
      }
      return json(503, { error: "Não foi possível obter o anexo." }, authorization.session);
    }

    if (authorization.session.user.role === "ti") {
      try {
        await audit({
          actor: authorization.session.user,
          attachment: result.audit,
        });
      } catch {
        // A privileged download is fail-closed if its audit event cannot persist.
        return json(503, { error: "Não foi possível registrar o acesso administrativo." }, authorization.session);
      }
    }

    const response = new NextResponse(result.body, {
      status: 200,
      headers: result.headers,
    });
    return applyRefreshedSessionCookies(response, authorization.session);
  }

  return { GET };
}

const handlers = createAttachmentDownloadRouteHandlers();
export const GET = handlers.GET;
