"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import RealtimeConversationSync from "@/components/RealtimeConversationSync";

type SessionUser = { id: string; username: string; role: "user" | "ti" };
type Attachment = {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: string;
  releasedAt: string | null;
};
type Message = {
  id: string;
  body: string | null;
  senderProfileId: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  attachments?: Attachment[];
};
type Cursor = { createdAt: string; messageId: string };
type PendingMessage = { body: string | null; clientMessageId: string; attachmentOnly: boolean };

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
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [attachmentMessageId, setAttachmentMessageId] = useState<string | null>(null);

  const handleRealtimeMessage = useCallback((message: Message) => {
    setMessages((current) => {
      const index = current.findIndex((item) => item.id === message.id);
      if (index >= 0) {
        const updated = [...current];
        updated[index] = { ...message, attachments: message.attachments ?? updated[index].attachments };
        return updated;
      }
      return [...current, message].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      );
    });
  }, []);

  const markRead = useCallback(async (items: Message[], readerProfileId: string) => {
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
  }, [conversationId]);

  const loadReadReceipts = useCallback(async (items: Message[], readerProfileId: string) => {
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
        if (!receipt || typeof receipt.messageId !== "string" ||
            typeof receipt.readAt !== "string" || !Number.isFinite(Date.parse(receipt.readAt))) continue;
        (grouped[receipt.messageId] ??= []).push(receipt.readAt);
      }
      setReadReceipts((current) => ({ ...current, ...grouped }));
    } catch {
      // Receipt lookup is supplementary; it must not make persisted history unavailable.
    }
  }, [conversationId]);

  const loadInitial = useCallback(async () => {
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

      const response = await fetch(
        `/api/conversations/${conversationId}/messages?limit=50`,
        { cache: "no-store" },
      );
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


  const transmitMessage = useCallback(async (pending: PendingMessage): Promise<string | null> => {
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
        return null;
      }
      if (response.ok && data?.message) {
        setMessages((current) => current.some((item) => item.id === data.message.id)
          ? current
          : [...current, data.message as Message]);
        setPendingMessage(null);
        setSendStatus(data.duplicate ? "Mensagem já havia sido confirmada." : "Mensagem enviada.");
        return String(data.message.id);
      }
      if (response.status >= 500) {
        setSendStatus("Envio ainda não confirmado. A mensagem será reenviada quando a conexão voltar.");
        return null;
      }
      setPendingMessage(null);
      setSendStatus(data?.error ?? "Não foi possível enviar a mensagem.");
      return null;
    } catch {
      setSendStatus("Sem conexão. A mensagem ficará pendente e será reenviada automaticamente.");
      return null;
    }
  }, [conversationId, router]);

  const uploadAttachments = useCallback(async (messageId: string, files: File[]) => {
    const failed: File[] = [];
    for (const file of files) {
      const form = new FormData();
      form.append("messageId", messageId);
      form.append("file", file);
      try {
        const response = await fetch("/api/attachments/upload", {
          method: "POST",
          body: form,
          cache: "no-store",
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.attachment) {
          failed.push(file);
          setSendStatus(data?.error ?? "Não foi possível enviar o anexo.");
          continue;
        }
        const attachment: Attachment = {
          id: data.attachment.id,
          filename: data.attachment.filename,
          mimeType: data.attachment.mimeType,
          sizeBytes: data.attachment.sizeBytes,
          scanStatus: data.attachment.scanStatus,
          releasedAt: null,
        };
        setMessages((current) => current.map((message) =>
          message.id === messageId
            ? { ...message, attachments: [...(message.attachments ?? []), attachment] }
            : message,
        ));
      } catch {
        failed.push(file);
        setSendStatus("Falha de conexão ao enviar um anexo. Você pode tentar novamente.");
      }
    }
    if (failed.length === 0) {
      setAttachmentMessageId(null);
      setSendStatus("Mensagem e anexos enviados. A disponibilidade depende do resultado da análise.");
    }
    return failed;
  }, []);

  const retryPendingMessage = useCallback(async () => {
    if (!pendingMessage || sending) return;
    setSending(true);
    const messageId = await transmitMessage(pendingMessage);
    if (messageId && selectedFiles.length > 0) {
      setAttachmentMessageId(messageId);
      const failed = await uploadAttachments(messageId, selectedFiles);
      setSelectedFiles(failed);
    }
    setSending(false);
  }, [pendingMessage, sending, selectedFiles, transmitMessage, uploadAttachments]);

  const retryAttachments = useCallback(async () => {
    if (!attachmentMessageId || selectedFiles.length === 0 || sending) return;
    setSending(true);
    const failed = await uploadAttachments(attachmentMessageId, selectedFiles);
    setSelectedFiles(failed);
    setSending(false);
  }, [attachmentMessageId, selectedFiles, sending, uploadAttachments]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (sending || pendingMessage) return;
    if (attachmentMessageId && selectedFiles.length > 0) {
      setSendStatus("Conclua ou tente novamente o envio dos anexos pendentes antes de enviar outra mensagem.");
      return;
    }
    if (!body && selectedFiles.length === 0) {
      setSendStatus("Escreva uma mensagem ou selecione ao menos um anexo.");
      return;
    }
    if (selectedFiles.length > 5) {
      setSendStatus("Cada mensagem aceita no máximo 5 anexos.");
      return;
    }
    if (selectedFiles.some((file) => file.size > 10 * 1024 * 1024)) {
      setSendStatus("Cada arquivo deve ter no máximo 10 MB.");
      return;
    }
    const pending = {
      body: body || null,
      clientMessageId: crypto.randomUUID(),
      attachmentOnly: !body && selectedFiles.length > 0,
    };
    setDraft("");
    setPendingMessage(pending);
    setSending(true);
    const messageId = await transmitMessage(pending);
    if (messageId && selectedFiles.length > 0) {
      setAttachmentMessageId(messageId);
      const failed = await uploadAttachments(messageId, selectedFiles);
      setSelectedFiles(failed);
    }
    setSending(false);
  }

  useEffect(() => {
    if (!pendingMessage) return;
    const retryWhenOnline = () => {
      void retryPendingMessage();
    };
    window.addEventListener("online", retryWhenOnline);
    return () => window.removeEventListener("online", retryWhenOnline);
  }, [pendingMessage, retryPendingMessage]);

  return (
    <main className="conversations-shell">
      <header className="conversations-header">
        <Link className="conversations-brand" href="/conversations" aria-label="Voltar às conversas">
          <span className="conversations-brand-mark">P</span>
          <span>polychat</span>
        </Link>
        <div className="conversations-account">
          <span>{user?.username ?? "Usuário"}</span>
          <Link className="history-back" href="/conversations">Conversas</Link>
        </div>
      </header>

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
          <button className="conversations-refresh" type="button" onClick={() => void loadInitial()} disabled={loading}>
            Atualizar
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
            <button type="button" onClick={() => void loadInitial()}>Tentar novamente</button>
          </div>
        ) : (
          <div className="history-panel">
            {hasMore ? (
              <button className="history-older" type="button" onClick={() => void loadOlder()} disabled={loadingOlder}>
                {loadingOlder ? "Carregando..." : "Carregar mensagens anteriores"}
              </button>
            ) : null}
            {error ? <p className="history-inline-error" role="alert">{error}</p> : null}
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
                    <li className={own ? "history-message history-message-own" : "history-message"} key={message.id}>
                      <div className="history-message-meta">
                        <span>{own ? "Você" : "Colaborador"}</span>
                        <time dateTime={message.createdAt}>{formatMessageDate(message.createdAt)}</time>
                      </div>
                      <p>{message.deletedAt ? "Mensagem removida" : message.body ?? "Anexo"}</p>
                      {message.attachments?.length ? (
                        <ul aria-label="Anexos da mensagem">
                          {message.attachments.map((attachment) => (
                            <li key={attachment.id}>
                              {attachment.scanStatus === "clean" || attachment.releasedAt ? (
                                <div className="history-attachment-card">
                                  <div className="history-attachment-actions">
                                    <span className="history-attachment-name">{attachment.filename}</span>
                                    {attachment.mimeType === "image/jpeg" ? (
                                      <a
                                        href={"/api/attachments/" + attachment.id + "/download?inline=1"}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        Abrir imagem
                                      </a>
                                    ) : (
                                      <a
                                        href={"/api/attachments/" + attachment.id + "/download?inline=1"}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        Visualizar PDF
                                      </a>
                                    )}
                                    <a
                                      href={"/api/attachments/" + attachment.id + "/download"}
                                      download={attachment.filename}
                                    >
                                      Baixar arquivo
                                    </a>
                                  </div>
                                  {attachment.mimeType === "image/jpeg" ? (
                                    <a
                                      className="history-attachment-image-link"
                                      href={"/api/attachments/" + attachment.id + "/download?inline=1"}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={"Abrir imagem " + attachment.filename}
                                    >
                                      <img
                                        className="history-attachment-image"
                                        src={"/api/attachments/" + attachment.id + "/download?inline=1"}
                                        alt={"Pré-visualização de " + attachment.filename}
                                        loading="lazy"
                                        decoding="async"
                                        referrerPolicy="no-referrer"
                                      />
                                    </a>
                                  ) : null}
                                </div>
                              ) : (
                                <span>{attachment.filename} — {attachment.scanStatus === "blocked" ? "bloqueado" : "aguardando análise"}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {message.editedAt && !message.deletedAt ? <small>Mensagem editada</small> : null}
                      {own && (readReceipts[message.id]?.length ?? 0) > 0 ? (
                        <small className="history-message-read">
                          Leitura registrada: {(readReceipts[message.id] ?? []).map(formatMessageDate).join(" · ")}
                        </small>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
            {!hasMore && messages.length > 0 ? <p className="history-end">Início do histórico disponível</p> : null}
            <form className="history-composer" onSubmit={sendMessage} aria-label="Enviar mensagem">
              <label htmlFor="message-body">Mensagem</label>
              <textarea
                id="message-body"
                className="history-composer-textarea"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Escreva uma mensagem..."
                rows={3}
                disabled={sending || Boolean(pendingMessage)}
              />
              <section className="attachment-picker" aria-labelledby="attachment-picker-title">
                <div className="attachment-picker-heading">
                  <div>
                    <h2 id="attachment-picker-title">Anexos</h2>
                    <p>PDF ou JPEG · até 5 arquivos · 10 MB por arquivo</p>
                  </div>
                  <span className="attachment-count">{selectedFiles.length}/5</span>
                </div>
                <input
                  id="attachment-files"
                  className="attachment-input"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,application/pdf,image/jpeg"
                  multiple
                  onChange={(event) => {
                    const incoming = Array.from(event.currentTarget.files ?? []);
                    event.currentTarget.value = "";
                    if (incoming.length + selectedFiles.length > 5) {
                      setSendStatus("Você pode anexar no máximo 5 arquivos por mensagem.");
                      return;
                    }
                    const oversized = incoming.find((file) => file.size > 10 * 1024 * 1024);
                    if (oversized) {
                      setSendStatus(`“${oversized.name}” excede o limite de 10 MB.`);
                      return;
                    }
                    const invalid = incoming.find((file) => !/\.(pdf|jpe?g)$/i.test(file.name) ||
                      (file.type !== "" && !["application/pdf", "image/jpeg"].includes(file.type)));
                    if (invalid) {
                      setSendStatus(`“${invalid.name}” não é PDF/JPEG válido para seleção.`);
                      return;
                    }
                    setSelectedFiles((current) => [...current, ...incoming]);
                    setSendStatus("");
                  }}
                  disabled={sending || Boolean(pendingMessage) || selectedFiles.length >= 5}
                />
                <label className="attachment-select-button" htmlFor="attachment-files">
                  <span aria-hidden="true">＋</span>
                  Selecionar arquivos
                </label>
                {selectedFiles.length > 0 ? (
                  <ul className="attachment-selected-list" aria-label="Arquivos selecionados">
                    {selectedFiles.map((file, index) => (
                      <li key={`${file.name}-${file.size}-${index}`}>
                        <span className="attachment-file-icon" aria-hidden="true">PDF</span>
                        <span className="attachment-file-details">
                          <strong>{file.name}</strong>
                          <small>{(file.size / (1024 * 1024)).toFixed(2)} MB</small>
                        </span>
                        <button
                          type="button"
                          className="attachment-remove"
                          aria-label={`Remover ${file.name}`}
                          disabled={sending || Boolean(pendingMessage)}
                          onClick={() => setSelectedFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                        >
                          Remover
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="attachment-empty">Nenhum arquivo selecionado.</p>
                )}
              </section>
              <button
                className="history-send-button"
                type="submit"
                disabled={(!draft.trim() && selectedFiles.length === 0) || sending || Boolean(pendingMessage)}
              >
                {sending ? "Enviando..." : selectedFiles.length > 0 && !draft.trim()
                  ? "Enviar anexo(s)"
                  : selectedFiles.length > 0
                    ? "Enviar mensagem e anexo(s)"
                    : "Enviar mensagem"}
              </button>
            </form>
            {pendingMessage ? (
              <div role="status" aria-live="polite">
                <p>Mensagem pendente de confirmação. A tentativa será repetida com o mesmo identificador quando a conexão voltar.</p>
                <button type="button" disabled={sending} onClick={() => void retryPendingMessage()}>
                  Tentar novamente
                </button>
              </div>
            ) : null}
            {selectedFiles.length > 0 && attachmentMessageId && !pendingMessage ? (
              <button type="button" disabled={sending} onClick={() => void retryAttachments()}>
                Tentar anexos novamente
              </button>
            ) : null}
            {sendStatus ? <p role="status" aria-live="polite">{sendStatus}</p> : null}
          </div>
        )}
      </section>
      <footer className="conversations-footer">POLYCHAT · COMUNICAÇÃO CORPORATIVA</footer>
    </main>
  );
}
