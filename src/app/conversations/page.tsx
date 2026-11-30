"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConversationHeader } from "@/components/ConversationHeader";
import { UiIcon } from "@/components/UiIcon";

type SessionUser = { id: string; username: string; role: "user" | "ti" };
type Conversation = {
  conversationId: string;
  kind: "direct" | "group";
  name: string | null;
  lastMessageId: string | null;
  lastMessageBody: string | null;
  lastMessageAt: string | null;
  lastMessageSenderId: string | null;
  lastMessageDeleted: boolean;
  unreadCount: number;
};

function conversationTitle(conversation: Conversation) {
  return conversation.kind === "group" ? conversation.name || "Grupo" : "Conversa individual";
}

function formatActivity(value: string | null) {
  if (!value) return "Sem mensagens";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function preview(conversation: Conversation, userId: string) {
  if (!conversation.lastMessageId) return "Nenhuma mensagem ainda";
  if (conversation.lastMessageDeleted) return "Mensagem removida";
  if (conversation.lastMessageBody === null) return "Anexo";
  return (
    (conversation.lastMessageSenderId === userId ? "Você: " : "") + conversation.lastMessageBody
  );
}

export default function ConversationsPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
      if (sessionResponse.status === 401) {
        router.replace("/login");
        return;
      }
      const sessionData = await sessionResponse.json().catch(() => null);
      if (!sessionResponse.ok || !sessionData?.user) {
        setError(sessionData?.error ?? "Não foi possível validar sua sessão.");
        return;
      }
      if (sessionData.user.role !== "user") {
        router.replace("/");
        return;
      }
      setUser(sessionData.user);
      const response = await fetch("/api/conversations", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.conversations)) {
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        setError(data?.error ?? "Não foi possível carregar as conversas.");
        return;
      }
      setConversations(data.conversations);
    } catch {
      setError("Não foi possível conectar ao serviço de conversas.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadConversations());
  }, [loadConversations]);

  async function logout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* The navigation still clears the local application flow. */
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  const search = query.trim().toLocaleLowerCase("pt-BR");
  const visibleConversations = conversations.filter(
    (conversation) =>
      !search ||
      conversationTitle(conversation).toLocaleLowerCase("pt-BR").includes(search) ||
      preview(conversation, user?.id ?? "")
        .toLocaleLowerCase("pt-BR")
        .includes(search),
  );

  return (
    <main className="conversations-shell">
      <ConversationHeader>
        <span className="conversation-username" title={user?.username}>
          {user?.username ?? "Usuário"}
        </span>
        <button className="conversations-logout" onClick={logout} type="button">
          <UiIcon name="logout" /> Sair
        </button>
      </ConversationHeader>
      <section className="conversations-content" aria-labelledby="conversations-title">
        <div className="conversations-heading">
          <div>
            <p className="conversations-eyebrow">COMUNICAÇÃO INTERNA</p>
            <h1 id="conversations-title">Conversas</h1>
            <p className="conversations-subtitle">Suas conversas mais recentes em um só lugar.</p>
          </div>
          <div className="conversation-actions">
            <Link className="conversation-new-link" href="/conversations/new">
              <UiIcon name="new" /> Nova conversa
            </Link>
            <button
              className="conversations-refresh"
              type="button"
              onClick={() => void loadConversations()}
              disabled={loading}
            >
              <UiIcon name="refresh" /> {loading ? "Atualizando..." : "Atualizar"}
            </button>
          </div>
        </div>
        {!loading && !error && conversations.length > 0 ? (
          <div className="conversation-search">
            <label htmlFor="conversation-search" className="sr-only">
              Buscar conversas recentes
            </label>
            <UiIcon name="search" />
            <input
              id="conversation-search"
              type="search"
              placeholder="Buscar conversas recentes"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        ) : null}
        {loading ? (
          <div className="conversations-state" role="status" aria-live="polite">
            <span className="conversations-spinner" aria-hidden="true" />
            <p>Carregando suas conversas...</p>
          </div>
        ) : error ? (
          <div className="conversations-state conversations-state-error" role="alert">
            <h2>Não foi possível carregar</h2>
            <p>{error}</p>
            <button type="button" onClick={() => void loadConversations()}>
              Tentar novamente
            </button>
          </div>
        ) : conversations.length === 0 ? (
          <div className="conversations-state conversations-state-empty">
            <span className="conversations-empty-icon">
              <UiIcon name="chat" />
            </span>
            <h2>Nenhuma conversa por enquanto</h2>
            <p>Inicie uma conversa com um usuário ativo ou aguarde uma conversa em grupo.</p>
            <Link className="conversation-new-link" href="/conversations/new">
              Iniciar conversa
            </Link>
          </div>
        ) : visibleConversations.length === 0 ? (
          <div className="conversations-state conversations-state-empty" role="status">
            <h2>Nenhuma conversa encontrada</h2>
            <p>Experimente outro termo ou limpe a busca.</p>
            <button type="button" onClick={() => setQuery("")}>
              Limpar busca
            </button>
          </div>
        ) : (
          <div className="conversation-list" aria-label="Lista de conversas recentes">
            {visibleConversations.map((conversation) => (
              <Link
                className={
                  conversation.unreadCount > 0
                    ? "conversation-link conversation-link-unread"
                    : "conversation-link"
                }
                href={"/conversations/" + conversation.conversationId}
                key={conversation.conversationId}
              >
                <article className="conversation-item">
                  <div className="conversation-avatar" aria-hidden="true">
                    <UiIcon name={conversation.kind === "group" ? "group" : "person"} />
                  </div>
                  <div className="conversation-main">
                    <div className="conversation-title-row">
                      <h2>{conversationTitle(conversation)}</h2>
                      <time dateTime={conversation.lastMessageAt ?? undefined}>
                        {formatActivity(conversation.lastMessageAt)}
                      </time>
                    </div>
                    <div className="conversation-preview-row">
                      <p>{preview(conversation, user?.id ?? "")}</p>
                      {conversation.unreadCount > 0 ? (
                        <span
                          className="conversation-unread"
                          aria-label={conversation.unreadCount + " mensagens não lidas"}
                        >
                          {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </article>
              </Link>
            ))}
          </div>
        )}
      </section>
      <footer className="conversations-footer">POLYCHAT · COMUNICAÇÃO CORPORATIVA</footer>
    </main>
  );
}
