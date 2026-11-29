"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

type RealtimeMessage = {
  id: string;
  conversation_id: string;
  sender_profile_id: string;
  body: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
};

type Message = {
  id: string;
  body: string | null;
  senderProfileId: string;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
};

type Props = {
  conversationId: string;
  accessToken: string;
  onMessage: (message: Message) => void;
};

function toMessage(row: RealtimeMessage): Message | null {
  if (!row || typeof row.id !== "string" ||
      typeof row.conversation_id !== "string" ||
      typeof row.sender_profile_id !== "string" ||
      typeof row.created_at !== "string") return null;
  return {
    id: row.id,
    body: row.deleted_at ? null : row.body,
    senderProfileId: row.sender_profile_id,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    deletedAt: row.deleted_at,
  };
}

export default function RealtimeConversationSync({
  conversationId,
  accessToken,
  onMessage,
}: Props) {
  const router = useRouter();

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key || !accessToken || !conversationId) return;

    const supabase = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      realtime: { params: { eventsPerSecond: 10 } },
    });
    let disposed = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let checkingAccess = false;

    const reconcile = async () => {
      const response = await fetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/messages?limit=1`,
        { cache: "no-store" },
      ).catch(() => null);
      if (disposed || !response) return;
      if (response.status === 401) {
        disposed = true;
        if (channel) void supabase.removeChannel(channel);
        router.replace("/login");
      } else if (response.status === 403 || response.status === 404) {
        disposed = true;
        if (channel) void supabase.removeChannel(channel);
        router.replace("/conversations");
      }
    };

    const recoverHistory = async () => {
      const response = await fetch(
        `/api/conversations/${encodeURIComponent(conversationId)}/messages?limit=50`,
        { cache: "no-store" },
      ).catch(() => null);
      if (!response || disposed || !response.ok) return;
      const data = await response.json().catch(() => null);
      if (!Array.isArray(data?.messages)) return;
      for (const message of data.messages as Message[]) onMessage(message);
    };

    const validateAccess = async () => {
      if (checkingAccess || disposed) return;
      checkingAccess = true;
      try {
        await reconcile();
      } finally {
        checkingAccess = false;
      }
    };

    const handleMessageChange = (payload: {
      new: Record<string, unknown>;
    }) => {
      const message = toMessage(payload.new as unknown as RealtimeMessage);
      if (message) onMessage(message);
    };

    void supabase.realtime.setAuth(accessToken).then(() => {
      if (disposed) return;
      channel = supabase
        .channel(`conversation:${conversationId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          handleMessageChange,
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${conversationId}`,
          },
          handleMessageChange,
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            // The persisted history is authoritative; reconcile after every successful
            // (re)subscription so events missed while offline are recovered.
            void validateAccess();
            void recoverHistory();
            window.dispatchEvent(new CustomEvent("polychat:realtime-ready"));
          }
        });
    }).catch(() => {
      // A failed subscription is retried by the next page lifecycle/reconnect.
    });

    const heartbeat = window.setInterval(() => void validateAccess(), 5000);
    const refreshSession = async () => {
      const response = await fetch("/api/auth/session", { cache: "no-store" }).catch(() => null);
      if (disposed || !response) return;
      if (response.status === 401) {
        disposed = true;
        if (channel) void supabase.removeChannel(channel);
        router.replace("/login");
        return;
      }
      const data = await response.json().catch(() => null);
      if (response.ok && typeof data?.accessToken === "string") {
        await supabase.realtime.setAuth(data.accessToken).catch(() => null);
      }
    };
    const tokenRefresh = window.setInterval(() => void refreshSession(), 60000);
    const onOnline = () => void validateAccess();
    window.addEventListener("online", onOnline);

    return () => {
      disposed = true;
      window.clearInterval(heartbeat);
      window.clearInterval(tokenRefresh);
      window.removeEventListener("online", onOnline);
      if (channel) void supabase.removeChannel(channel);
      void supabase.removeAllChannels();
    };
  }, [accessToken, conversationId, onMessage, router]);

  return null;
}
