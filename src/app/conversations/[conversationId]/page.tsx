"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ConversationHeader } from "@/components/ConversationHeader";
import { UiIcon } from "@/components/UiIcon";
import { useParams, useRouter } from "next/navigation";
import RealtimeConversationSync from "@/components/RealtimeConversationSync";

type SessionUser = { id: string; username: string; role: "user" | "ti" };
type Message = {
  id: string;
  body: string | null;
  senderProfileId: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
};
type Cursor = { createdAt: string; messageId: string };
type PendingMessage = { body: string; clientMessageId: string };

function formatMessageDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function ConversationHistoryPage() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId;
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [accessToken, setAccessToken] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [readReceipts, setReadReceipts] = useState<Record<string, string[]>>({});
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [pendingMessage, setPendingMessage] = useState<PendingMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [sendStatus, setSendStatus] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedToLatest = useRef(true);
  const olderAnchor = useRef<{ height: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const area = scrollRef.current;
    if (!area || loading) return;
    if (olderAnchor.current) {
      area.scrollTop = olderAnchor.current.top + area.scrollHeight - olderAnchor.current.height;
      olderAnchor.current = null;
    } else if (pinnedToLatest.current) {
      area.scrollTop = area.scrollHeight;
    }
  }, [messages, loading]);

  function trackHistoryScroll() {
    const area = scrollRef.current;
    if (area) pinnedToLatest.current = area.scrollHeight - area.scrollTop - area.clientHeight <= 80;
  }

  const handleRealtimeMessage = useCallback((message: Message) => {
    setMessages((current) => {
      const index = current.findIndex((item) => item.id === message.id);
      if (index >= 0) {
        const updated = [...current];
        updated[index] = message;
        return updated;
      }
      return [...current, message].sort(
        (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      );
    });
  }, []);

  const markRead = useCallback(
    async (items: Message[], readerProfileId: string) => {
      const messageIds = items
        .filter((message) => message.senderProfileId !== readerProfileId && !message.deletedAt)
        .map((message) => message.id);
      if (messageIds.length === 0) return;
      await fetch(`/api/conversations/${conversationId}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageIds }),
        cache: "no-store",
      }).catch(() => null);
    },
    [conversationId],
  );

  const loadReadReceipts = useCallback(
    async (items: Message[], readerProfileId: string) => {
      const ownMessageIds = items
        .filter((message) => message.senderProfileId === readerProfileId)
        .map((message) => message.id);
      if (ownMessageIds.length === 0) return;

      const query = new URLSearchParams();
      for (const messageId of ownMessageIds) query.append("messageId", messageId);
      try {
        const response = await fetch(
          `/api/conversations/${conversationId}/read?${query.toString()}`,
          { cache: "no-store" },
        );
        const data = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(data?.receipts)) return;

        const grouped: Record<string, string[]> = {};
        for (const receipt of data.receipts) {
          if (
            !receipt ||
            typeof receipt.messageId !== "string" ||
            typeof receipt.readAt !== "string" ||
            !Number.isFinite(Date.parse(receipt.readAt))
          )
            continue;
          (grouped[receipt.messageId] ??= []).push(receipt.readAt);
        }
        setReadReceipts((current) => ({ ...current, ...grouped }));
      } catch {
        // Receipt lookup is supplementary; it must not make persisted history unavailable.
      }
    },
    [conversationId],
  );

  const loadInitial = useCallback(async () => {
    pinnedToLatest.current = true;
    olderAnchor.current = null;
    setLoading(true);
    setError("");
    setReadReceipts({});
    try {
      const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
      if (sessionResponse.status === 401) {
        router.replace("/login");
        return;
      }
      const sessionData = await sessionResponse.json().catch(() => null);
      if (!sessionResponse.ok || !sessionData?.user || sessionData.user.role !== "user") {
        router.replace(sessionData?.user ? "/" : "/login");
        return;
      }
      setUser(sessionData.user);
      setAccessToken(typeof sessionData.accessToken === "string" ? sessionData.accessToken : "");

      const response = await fetch(`/api/conversations/${conversationId}/messages?limit=50`, {
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.messages)) {
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        setError(data?.error ?? "Não foi possível carregar o histórico.");
        return;
      }

      const chronological = [...data.messages].reverse() as Message[];
      setMessages(chronological);
      setHasMore(Boolean(data.hasMore));
      setCursor(data.nextCursor ?? null);
      await markRead(chronological, sessionData.user.id);
      await loadReadReceipts(chronological, sessionData.user.id);
    } catch {
      setError("Não foi possível conectar ao serviço de mensagens.");
    } finally {
      setLoading(false);
    }
  }, [conversationId, loadReadReceipts, markRead, router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  async function loadOlder() {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    setError("");
    try {
      const query = new URLSearchParams({
        limit: "50",
        beforeCreatedAt: cursor.createdAt,
        beforeMessageId: cursor.messageId,
      });
      const response = await fetch(
        `/api/conversations/${conversationId}/messages?${query.toString()}`,
        { cache: "no-store" },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.messages)) {
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        setError(data?.error ?? "Não foi possível carregar mensagens anteriores.");
        return;
      }
      const older = [...data.messages].reverse() as Message[];
      const area = scrollRef.current;
      if (area && older.length > 0) {
        olderAnchor.current = { height: area.scrollHeight, top: area.scrollTop };
      }
      setMessages((current) => [...older, ...current]);
      setHasMore(Boolean(data.hasMore));
      setCursor(data.nextCursor ?? null);
      if (user?.id) {
        await markRead(older, user.id);
        await loadReadReceipts(older, user.id);
      }
    } catch {
      setError("Não foi possível conectar ao serviço de mensagens.");
    } finally {
      setLoadingOlder(false);
    }
  }

  const transmitMessage = useCallback(
    async (pending: PendingMessage) => {
      try {
        const response = await fetch(`/api/conversations/${conversationId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(pending),
          cache: "no-store",
        });
        const data = await response.json().catch(() => null);
        if (response.status === 401) {
          router.replace("/login");
          return false;
        }
        if (response.ok && data?.message) {
          setMessages((current) =>
            current.some((item) => item.id === data.message.id)
              ? current
              : [...current, data.message as Message],
          );
          setPendingMessage(null);
          setSendStatus(
            data.duplicate ? "Mensagem já havia sido confirmada." : "Mensagem enviada.",
          );
          return true;
        }
        if (response.status >= 500) {
          setSendStatus(
            "Envio ainda não confirmado. A mensagem será reenviada quando a conexão voltar.",
          );
          return false;
        }
        setPendingMessage(null);
        setSendStatus(data?.error ?? "Não foi possível enviar a mensagem.");
        return false;
      } catch {
        setSendStatus("Sem conexão. A mensagem ficará pendente e será reenviada automaticamente.");
        return false;
      }
    },
    [conversationId, router],
  );

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending || pendingMessage) return;
    pinnedToLatest.current = true;
    const pending = { body, clientMessageId: crypto.randomUUID() };
    setDraft("");
    setPendingMessage(pending);
    setSending(true);
    await transmitMessage(pending);
    setSending(false);
  }

  useEffect(() => {
    if (!pendingMessage) return;
    const retryWhenOnline = () => {
      setSending(true);
      void transmitMessage(pendingMessage).finally(() => setSending(false));
    };
    window.addEventListener("online", retryWhenOnline);
    return () => window.removeEventListener("online", retryWhenOnline);
  }, [pendingMessage, transmitMessage]);

  return (
    <main className="conversations-shell history-shell">
      <ConversationHeader back>
        <span className="conversation-username" title={user?.username}>
          {user?.username ?? "Usuário"}
        </span>
      </ConversationHeader>

      <section className="conversations-content history-content" aria-labelledby="history-title">
        {!loading && user && accessToken ? (
          <RealtimeConversationSync
            conversationId={conversationId}
            accessToken={accessToken}
            onMessage={handleRealtimeMessage}
          />
        ) : null}
        <div className="conversations-heading">
          <div>
            <p className="conversations-eyebrow">MENSAGERIA</p>
            <h1 id="history-title">Conversa</h1>
            <p className="conversations-subtitle">Histórico disponível para sua participação.</p>
          </div>
          <button
            className="conversations-refresh"
            type="button"
            onClick={() => void loadInitial()}
            disabled={loading}
          >
            <UiIcon name="refresh" /> Atualizar
          </button>
        </div>

        {loading ? (
          <div className="conversations-state" role="status" aria-live="polite">
            <span className="conversations-spinner" aria-hidden="true" />
            <p>Carregando mensagens...</p>
          </div>
        ) : error && messages.length === 0 ? (
          <div className="conversations-state conversations-state-error" role="alert">
            <h2>Não foi possível abrir a conversa</h2>
            <p>{error}</p>
            <button type="button" onClick={() => void loadInitial()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="history-panel">
            <div
              className="history-scroll"
              ref={scrollRef}
              onScroll={trackHistoryScroll}
              tabIndex={0}
              role="region"
              aria-label="Área de rolagem do histórico"
            >
              {hasMore ? (
                <button
                  className="history-older"
                  type="button"
                  onClick={() => void loadOlder()}
                  disabled={loadingOlder}
                >
                  {loadingOlder ? "Carregando..." : "Carregar mensagens anteriores"}
                </button>
              ) : null}
              {error ? (
                <p className="history-inline-error" role="alert">
                  {error}
                </p>
              ) : null}
              {!hasMore && messages.length > 0 ? (
                <p className="history-end">Início do histórico disponível</p>
              ) : null}
              {messages.length === 0 ? (
                <div className="conversations-state conversations-state-empty">
                  <h2>Nenhuma mensagem disponível</h2>
                  <p>Esta conversa ainda não possui mensagens visíveis.</p>
                </div>
              ) : (
                <ol className="history-message-list" aria-label="Histórico de mensagens">
                  {messages.map((message) => {
                    const own = message.senderProfileId === user?.id;
                    return (
                      <li
                        className={own ? "history-message history-message-own" : "history-message"}
                        key={message.id}
                      >
                        <div className="history-message-meta">
                          <span>{own ? "Você" : "Colaborador"}</span>
                          <time dateTime={message.createdAt}>
                            {formatMessageDate(message.createdAt)}
                          </time>
                        </div>
                        <p>{message.deletedAt ? "Mensagem removida" : (message.body ?? "Anexo")}</p>
                        {message.editedAt && !message.deletedAt ? (
                          <small>Mensagem editada</small>
                        ) : null}
                        {own && (readReceipts[message.id]?.length ?? 0) > 0 ? (
                          <small className="history-message-read">
                            Leitura registrada:{" "}
                            {(readReceipts[message.id] ?? []).map(formatMessageDate).join(" · ")}
                          </small>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            <div className="history-composer">
              <form
                onSubmit={sendMessage}
                aria-label="Enviar mensagem"
                className="history-composer-form"
              >
                <label htmlFor="message-body" className="sr-only">
                  Mensagem
                </label>
                <textarea
                  id="message-body"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Escreva uma mensagem..."
                  rows={2}
                  disabled={sending || Boolean(pendingMessage)}
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending || Boolean(pendingMessage)}
                >
                  <UiIcon name="send" /> {sending ? "Enviando..." : "Enviar"}
                </button>
              </form>
              {pendingMessage ? (
                <div className="history-pending" role="status" aria-live="polite">
                  <p>
                    Mensagem pendente de confirmação. A tentativa será repetida com o mesmo
                    identificador quando a conexão voltar.
                  </p>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setSending(true);
                      void transmitMessage(pendingMessage).finally(() => setSending(false));
                    }}
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : null}
              {sendStatus ? (
                <p className="history-send-status" role="status" aria-live="polite">
                  {sendStatus}
                </p>
              ) : null}
            </div>
          </div>
        )}
      </section>
      <footer className="conversations-footer">POLYCHAT · COMUNICAÇÃO CORPORATIVA</footer>
    </main>
  );
}
