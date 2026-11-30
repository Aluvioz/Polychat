import { createPrivilegedAuditRouteHandlers } from "@/audit/privileged-audit-routes.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = createPrivilegedAuditRouteHandlers();
export const GET = handlers.GET;
