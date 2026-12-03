"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bot,
  Send,
  X,
  Sparkles,
  Trash2,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  Radio,
  BellRing,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormattedMessage } from "@/components/assistant/FormattedMessage";
import { apiClient, ApiError } from "@/lib/api/client";
import { useProjectStore } from "@/stores/projectStore";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  error?: boolean;
  meta?: {
    model?: string;
    active_alerts?: number;
    online_sensors?: number;
    total_sensors?: number;
    ppe_compliance_pct?: number | null;
  };
}

const QUICK_PROMPTS = [
  "Summarize current site alerts & PPE status",
  "How do I connect an RTSP camera or IoT sensor?",
  "Recommend safety rules for an excavation zone",
  "How does 3-frame temporal voting stop false alarms?",
];

export function SafetyChatbot() {
  const pathname = usePathname();
  const activeSiteId = useProjectStore((s) => s.activeSiteId);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I am **BuildTrack AI**, connected to your live site context. Ask me about active alerts, PPE compliance, sensor rules, or connecting cameras & IoT streams.",
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen, isSending]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen]);

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };

    const historyPayload = messages
      .filter((m) => m.id !== "welcome" && !m.error)
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput("");
    setIsSending(true);

    try {
      const res = await apiClient.post<{
        reply: string;
        model: string;
        site_context_used: boolean;
        context_summary?: Record<string, any>;
      }>("/api/v1/assistant/chat", {
        message: trimmed,
        history: historyPayload,
        site_id: activeSiteId || null,
        project_id: activeProjectId || null,
        current_path: pathname || null,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          meta: {
            model: res.model,
            active_alerts: res.context_summary?.active_alerts,
            online_sensors: res.context_summary?.online_sensors,
            total_sensors: res.context_summary?.total_sensors,
            ppe_compliance_pct: res.context_summary?.ppe_compliance_pct,
          },
        },
      ]);
    } catch (err: any) {
      const errMsg =
        err instanceof ApiError
          ? err.message
          : err?.message || "Unable to reach BuildTrack AI assistant.";

      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          error: true,
          content: errMsg,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleClear = () => {
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content:
          "Conversation cleared. Ask me anything about live site telemetry, safety rules, or hardware connections.",
      },
    ]);
  };

  return (
    <>
      {/* Floating Chat Panel */}
      {isOpen && (
        <div
          className="fixed bottom-20 right-5 z-40 flex h-[540px] max-h-[calc(100vh-6.5rem)] w-[380px] sm:w-[410px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl"
          role="dialog"
          aria-label="BuildTrack AI Safety Assistant"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900/90 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-zinc-950 shadow-sm">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-50 tracking-tight">
                    BuildTrack AI
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    <Sparkles className="h-2.5 w-2.5" />
                    BUILDAI
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Live site-aware safety &amp; ops assistant
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleClear}
                title="Clear chat"
                className="h-7 w-7 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen(false)}
                title="Close assistant"
                className="h-7 w-7 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-white dark:bg-zinc-950"
          >
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-amber-500 text-zinc-950 font-medium shadow-sm whitespace-pre-wrap"
                      : m.error
                        ? "border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300"
                        : "border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100"
                  }`}
                >
                  {m.error && (
                    <div className="mb-1 flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>Assistant Service Error</span>
                    </div>
                  )}
                  {m.role === "user" || m.error ? (
                    m.content
                  ) : (
                    <FormattedMessage content={m.content} />
                  )}
                </div>

                {m.meta && !m.error && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[10px] font-mono text-zinc-400">
                    {typeof m.meta.active_alerts === "number" && (
                      <span className="inline-flex items-center gap-1">
                        <BellRing className="h-2.5 w-2.5 text-amber-500" />
                        {m.meta.active_alerts} alerts
                      </span>
                    )}
                    {typeof m.meta.online_sensors === "number" && (
                      <span className="inline-flex items-center gap-1">
                        <Radio className="h-2.5 w-2.5 text-emerald-500" />
                        {m.meta.online_sensors}/{m.meta.total_sensors ?? 0}{" "}
                        sensors
                      </span>
                    )}
                    {m.meta.ppe_compliance_pct !== null &&
                      m.meta.ppe_compliance_pct !== undefined && (
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="h-2.5 w-2.5 text-sky-500" />
                          {m.meta.ppe_compliance_pct.toFixed(0)}% PPE
                        </span>
                      )}
                  </div>
                )}
              </div>
            ))}

            {isSending && (
              <div className="flex items-start">
                <div className="flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5 text-xs text-zinc-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
                  <span>Analyzing site telemetry...</span>
                </div>
              </div>
            )}

            {/* Quick Prompt Chips on initial state */}
            {messages.length === 1 && !isSending && (
              <div className="pt-2 space-y-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Quick Prompts
                </span>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="text-left rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 px-3 py-2 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-amber-500/50 hover:bg-amber-500/10 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/80 p-3"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about alerts, PPE, or sensors..."
              disabled={isSending}
              className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
            />
            <Button
              type="submit"
              variant="amber"
              size="icon"
              disabled={!input.trim() || isSending}
              aria-label="Send message"
              className="h-8 w-8 shrink-0"
            >
              {isSending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </Button>
          </form>
        </div>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label={
          isOpen
            ? "Close BuildTrack AI Assistant"
            : "Open BuildTrack AI Assistant"
        }
        className="fixed bottom-5 right-16 z-40 flex items-center gap-2 rounded-full bg-amber-500 px-4 py-2.5 text-xs font-bold text-zinc-950 shadow-xl ring-1 ring-amber-400/50 hover:bg-amber-400 transition-all cursor-pointer"
      >
        {isOpen ? (
          <>
            <X className="h-4 w-4" />
            <span>Close AI</span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" />
            <span>Ask AI</span>
          </>
        )}
      </button>
    </>
  );
}
