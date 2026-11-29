/**
 * Server-only membership administration through transaction-safe PostgreSQL RPCs.
 * Never import this module into a Client Component.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class GroupMembershipError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = "GroupMembershipError";
    this.status = status;
  }
}

function getConfig(env) {
  const baseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !secretKey) {
    throw new GroupMembershipError("Serviço de integrantes indisponível.", 503);
  }
  return { baseUrl: baseUrl.replace(/\/$/, ""), secretKey };
}

function assertUuid(value, message) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new GroupMembershipError(message, 400);
  }
}

function mapDatabaseError(payload) {
  switch (payload?.code) {
    case "42501":
      return new GroupMembershipError("Operação administrativa não autorizada.", 403);
    case "22023":
      return new GroupMembershipError("A conta informada não está ativa ou é inválida.", 400);
    case "P0002":
      return new GroupMembershipError("Grupo ou participação ativa não encontrado.", 404);
    case "P0001":
      return new GroupMembershipError("O recurso informado não é um grupo.", 409);
    case "23505":
      return new GroupMembershipError("A conta já participa deste grupo.", 409);
    default:
      return new GroupMembershipError("Não foi possível atualizar os integrantes do grupo.", 503);
  }
}

async function invokeMembershipRpc({
  functionName,
  args,
  env = process.env,
  fetchImpl = fetch,
}) {
  const config = getConfig(env);
  let response;
  try {
    response = await fetchImpl(
      `${config.baseUrl}/rest/v1/rpc/${functionName}`,
      {
        method: "POST",
        headers: {
          apikey: config.secretKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(args),
        cache: "no-store",
      },
    );
  } catch {
    throw new GroupMembershipError("Não foi possível acessar o serviço de integrantes.", 503);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // Invalid provider payload is handled as an unavailable service below.
  }
  if (!response.ok) throw mapDatabaseError(payload);
  if (!payload || typeof payload !== "object" || !UUID_PATTERN.test(payload.id ?? "")) {
    throw new GroupMembershipError("O serviço de integrantes retornou uma resposta inválida.", 503);
  }
  return payload;
}

function validateArguments({ actorProfileId, groupId, memberProfileId }) {
  assertUuid(actorProfileId, "Identidade administrativa inválida.");
  assertUuid(groupId, "Identificador do grupo inválido.");
  assertUuid(memberProfileId, "Identificador da conta inválido.");
}

export async function addGroupMember({
  actorProfileId,
  groupId,
  memberProfileId,
  env = process.env,
  fetchImpl = fetch,
}) {
  validateArguments({ actorProfileId, groupId, memberProfileId });
  return invokeMembershipRpc({
    functionName: "add_group_member_with_audit",
    args: {
      p_actor_profile_id: actorProfileId,
      p_group_id: groupId,
      p_member_profile_id: memberProfileId,
    },
    env,
    fetchImpl,
  });
}

export async function removeGroupMember({
  actorProfileId,
  groupId,
  memberProfileId,
  env = process.env,
  fetchImpl = fetch,
}) {
  validateArguments({ actorProfileId, groupId, memberProfileId });
  return invokeMembershipRpc({
    functionName: "remove_group_member_with_audit",
    args: {
      p_actor_profile_id: actorProfileId,
      p_group_id: groupId,
      p_member_profile_id: memberProfileId,
    },
    env,
    fetchImpl,
  });
}
