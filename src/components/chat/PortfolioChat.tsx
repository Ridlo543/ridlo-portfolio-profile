import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  MessageSquare,
  RotateCcw,
  SendHorizontal,
  Square,
  X,
} from "lucide-react";
import type {
  ChatStreamDeltaEvent,
  ChatStreamDoneEvent,
  ChatStreamErrorEvent,
  ChatStreamMetaEvent,
  Lang,
  SourceSummary,
} from "../../lib/rag/types";
import { CHAT_COPY } from "./chatCopy";
import { MarkdownMessage } from "./MarkdownMessage";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  displayedContent?: string;
  sources?: SourceSummary[];
  citations?: string[];
  inScope?: boolean;
  streaming?: boolean;
  error?: string;
}

function readDocumentLang(): Lang {
  if (typeof document === "undefined") return "id";
  const raw = document.documentElement.dataset.lang;
  return raw === "en" || raw === "ja" ? raw : "id";
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function navigatePortfolioToSource(
  source: SourceSummary,
  closeDrawer: (skipFocusReturn?: boolean) => void,
) {
  const action = source.action;
  if (action.type === "link") {
    window.open(
      action.url,
      action.url.startsWith("mailto:") ? "_self" : "_blank",
      "noopener,noreferrer",
    );
    return;
  }

  const opensModal = Boolean(action.modal);
  closeDrawer(opensModal);

  if (!opensModal) {
    ["modal-all-projects", "modal-all-certs", "lightbox"].forEach((id) => {
      const dlg = document.getElementById(id);
      if (dlg instanceof HTMLDialogElement && dlg.open) {
        dlg.close();
      }
    });
  }

  const tabBtn = document.querySelector<HTMLButtonElement>(
    `[data-tab-btn="${action.tab}"]`,
  );
  tabBtn?.click();

  if (action.modal === "projects") {
    document.getElementById("btn-open-projects-modal")?.click();
  } else if (action.modal === "certs") {
    document.getElementById("btn-open-certs-modal")?.click();
  }
  if (action.itemId) {
    requestAnimationFrame(() => {
      const selector =
        action.tab === "projects"
          ? `[data-project-item="${action.itemId}"]`
          : `[data-experience-item="${action.itemId}"]`;
      const targets = Array.from(document.querySelectorAll<HTMLElement>(selector));
      const visibleTarget =
        targets.find((el) => el.offsetParent !== null) ?? targets[0];
      if (visibleTarget) {
        visibleTarget.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "center",
        });
        visibleTarget.classList.add("chat-highlight-pulse");
        window.setTimeout(() => {
          visibleTarget.classList.remove("chat-highlight-pulse");
        }, 1800);
      }
    });
  }
}

export default function PortfolioChat() {
  const [lang, setLang] = useState<Lang>("id");
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const userScrolledUpRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const skipReturnFocusRef = useRef(false);
  const activePromptRef = useRef<string | null>(null);
  const copy = CHAT_COPY[lang];

  useEffect(() => {
    setLang(readDocumentLang());
    const observer = new MutationObserver(() => {
      setLang(readDocumentLang());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-lang"],
    });
    return () => observer.disconnect();
  }, []);

  const hasPendingReveal = messages.some(
    (m) =>
      m.role === "assistant" &&
      (m.displayedContent?.length ?? 0) < m.content.length,
  );

  // Smooth character-drain typing animation while streaming
  useEffect(() => {
    if (!hasPendingReveal) return;

    if (prefersReducedMotion()) {
      setMessages((prev) =>
        prev.map((m) =>
          m.role === "assistant" &&
          (m.displayedContent?.length ?? 0) < m.content.length
            ? { ...m, displayedContent: m.content }
            : m,
        ),
      );
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(8, now - lastTime));
      lastTime = now;

      setMessages((prev) =>
        prev.map((m) => {
          if (m.role !== "assistant") return m;
          const shownLen = m.displayedContent?.length ?? 0;
          if (shownLen >= m.content.length) return m;

          const backlog = m.content.length - shownLen;
          const charsPerMs = m.streaming ? 0.24 : 0.65;
          const step = Math.max(2, Math.ceil(dt * charsPerMs + backlog * 0.08));
          const nextLen = Math.min(m.content.length, shownLen + step);
          return { ...m, displayedContent: m.content.slice(0, nextLen) };
        }),
      );

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasPendingReveal]);

  const openDrawer = useCallback((triggerEl?: HTMLElement | null) => {
    returnFocusRef.current =
      triggerEl ?? (document.activeElement as HTMLElement | null);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      document.documentElement.classList.add("modal-open");
      setIsOpen(true);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, []);

  const closeDrawer = useCallback((skipFocusReturn = false) => {
    skipReturnFocusRef.current = skipFocusReturn;
    setIsOpen(false);
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      setIsOpen(false);
      if (!document.querySelector("dialog[open]")) {
        document.documentElement.classList.remove("modal-open");
      }
      if (!skipReturnFocusRef.current) {
        returnFocusRef.current?.focus();
      }
      skipReturnFocusRef.current = false;
    };

    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target === dialog) {
        dialog.close();
      }
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("click", handleBackdropClick);
    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("click", handleBackdropClick);
    };
  }, []);

  useEffect(() => {
    const handleExternalOpen = (e: Event) => {
      const custom = e as CustomEvent<{ trigger?: HTMLElement | null }>;
      openDrawer(custom.detail?.trigger ?? null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialogRef.current?.open) {
          closeDrawer(false);
        } else {
          openDrawer();
        }
      }
    };

    document.documentElement.dataset.chatReady = "1";
    if (document.documentElement.dataset.chatPending === "1") {
      delete document.documentElement.dataset.chatPending;
      openDrawer(document.getElementById("btn-open-chat-desktop"));
    }

    window.addEventListener("portfolio:open-chat", handleExternalOpen);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      delete document.documentElement.dataset.chatReady;
      window.removeEventListener("portfolio:open-chat", handleExternalOpen);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openDrawer, closeDrawer]);

  useEffect(() => {
    if (isOpen && !userScrolledUpRef.current) {
      scrollEndRef.current?.scrollIntoView({ behavior: "auto", block: "end" });
    }
  }, [messages, isOpen]);
  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    let stoppedBeforeText = false;
    setMessages((prev) =>
      prev.map((m) => {
        if (!m.streaming) return m;
        if (m.content.trim().length === 0) {
          stoppedBeforeText = true;
          return { ...m, streaming: false, error: copy.stoppedMessage };
        }
        return { ...m, streaming: false, displayedContent: m.content };
      }),
    );
    if (stoppedBeforeText && activePromptRef.current) {
      setLastFailedPrompt(activePromptRef.current);
    }
  }, [copy.stoppedMessage]);

  const sendPrompt = useCallback(
    async (rawPrompt: string, options: { reuseLastUser?: boolean } = {}) => {
      const prompt = rawPrompt.trim();
      if (!prompt || isStreaming) return;

      activePromptRef.current = prompt;
      setLastFailedPrompt(null);
      userScrolledUpRef.current = false;
      const userTurnId = `u-${Date.now()}`;
      const assistantTurnId = `a-${Date.now() + 1}`;

      const historyPayload = messages
        .filter((m) => !m.error && m.content.trim().length > 0)
        .slice(-10)
        .map((m) => ({
          role: m.role,
          content:
            m.role === "assistant"
              ? m.content.slice(0, 1500)
              : m.content.slice(0, 800),
        }));

      const nextPayloadMessages = options.reuseLastUser
        ? historyPayload
        : [...historyPayload, { role: "user" as const, content: prompt }];
      setMessages((prev) => {
        const base = options.reuseLastUser
          ? prev.filter((m) => !m.error)
          : [
              ...prev,
              { id: userTurnId, role: "user" as const, content: prompt },
            ];
        return [
          ...base,
          {
            id: assistantTurnId,
            role: "assistant" as const,
            content: "",
            displayedContent: "",
            streaming: true,
          },
        ];
      });

      if (!options.reuseLastUser) {
        setInput("");
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lang,
            messages: nextPayloadMessages,
          }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          let errMsg = copy.networkError;
          try {
            const errJson = (await response.json()) as {
              error?: { message?: string };
            };
            if (errJson.error?.message) errMsg = errJson.error.message;
          } catch {
            // Keep fallback message
          }
          setLastFailedPrompt(prompt);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantTurnId
                ? { ...m, streaming: false, error: errMsg }
                : m,
            ),
          );
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const processSseBlock = (block: string) => {
          const trimmed = block.trim();
          if (!trimmed) return;

          let eventName = "message";
          const dataLines: string[] = [];
          for (const line of trimmed.split(/\r?\n/)) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          const dataStr = dataLines.join("\n");
          if (!dataStr) return;

          try {
            if (eventName === "meta") {
              const meta = JSON.parse(dataStr) as ChatStreamMetaEvent;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantTurnId
                    ? {
                        ...m,
                        sources: meta.sources,
                        inScope: meta.inScope,
                      }
                    : m,
                ),
              );
            } else if (eventName === "delta") {
              const delta = JSON.parse(dataStr) as ChatStreamDeltaEvent;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantTurnId
                    ? { ...m, content: m.content + delta.text }
                    : m,
                ),
              );
            } else if (eventName === "done") {
              const doneData = JSON.parse(dataStr) as ChatStreamDoneEvent;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantTurnId
                    ? {
                        ...m,
                        citations: doneData.citations,
                        streaming: false,
                      }
                    : m,
                ),
              );
            } else if (eventName === "error") {
              const errData = JSON.parse(dataStr) as ChatStreamErrorEvent;
              setLastFailedPrompt(prompt);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantTurnId
                    ? { ...m, streaming: false, error: errData.message }
                    : m,
                ),
              );
            }
          } catch {
            // Ignore malformed SSE block
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            processSseBlock(block);
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          processSseBlock(buffer);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setLastFailedPrompt(prompt);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantTurnId
              ? { ...m, streaming: false, error: copy.networkError }
              : m,
          ),
        );
      } finally {
        abortRef.current = null;
        setIsStreaming(false);
        setMessages((prev) =>
          prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
        );
      }
    },
    [isStreaming, messages, lang, copy.networkError],
  );

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleReset = () => {
    stopStreaming();
    setMessages([]);
    setLastFailedPrompt(null);
    setExpandedSources({});
    inputRef.current?.focus();
  };

  return (
    <>
      {/* Mobile floating launcher (desktop uses the workspace header trigger) */}
      <button
        type="button"
        onClick={(e) => openDrawer(e.currentTarget)}
        aria-label={copy.triggerAria}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className="lg:hidden fixed bottom-4 right-4 z-30 inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-[14px] border-2 border-[var(--app-text)] bg-[var(--app-pop)] text-[var(--app-on-pop)] font-bold text-sm shadow-[4px_4px_0_var(--app-shade)] hover:shadow-[5px_5px_0_var(--app-shade)] active:scale-[0.97] transition-transform cursor-pointer"
      >
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        <span>{copy.triggerLabel}</span>
      </button>

      <dialog
        ref={dialogRef}
        id="portfolio-chat-drawer"
        aria-labelledby="chat-drawer-title"
        aria-modal="true"
        className="chat-drawer p-0 m-0 sm:ml-auto sm:mr-4 sm:my-4 w-full h-[100dvh] sm:h-[calc(100dvh-2rem)] sm:w-[min(92vw,470px)] max-w-none max-h-none sm:rounded-[18px] border-[1.5px] border-[var(--app-border-strong)] bg-[var(--app-surface)] text-[var(--app-text)] shadow-[6px_7px_0_var(--app-shade)] overflow-hidden"
      >
        <div className="flex h-full flex-col">
          {/* Header */}
          <header className="flex items-start justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3.5 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full bg-[var(--app-pop)] shrink-0"
                  aria-hidden="true"
                />
                <h2
                  id="chat-drawer-title"
                  className="text-base font-bold tracking-tight text-[var(--app-text)] truncate"
                >
                  {copy.title}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[var(--app-text-muted)] leading-snug">
                {copy.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleReset}
                disabled={messages.length === 0 && !isStreaming}
                aria-label={copy.resetLabel}
                title={copy.resetLabel}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[10px] border border-[var(--app-border)] bg-[var(--app-surface-raised)] text-[var(--app-text-muted)] hover:border-[var(--app-border-strong)] hover:text-[var(--app-text)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => closeDrawer(false)}
                aria-label={copy.closeAria}
                title={copy.closeAria}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[10px] border border-[var(--app-border)] bg-[var(--app-surface-raised)] text-[var(--app-text)] hover:border-[var(--app-pop)] hover:text-[var(--app-pop-text)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Conversation Body */}
          <div
            ref={scrollContainerRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              const distanceFromBottom =
                el.scrollHeight - el.scrollTop - el.clientHeight;
              userScrolledUpRef.current = distanceFromBottom > 80;
            }}
            className="chat-scroll-fade flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[var(--app-bg)]/40"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-[14px] border-[1.5px] border-[var(--app-border)] bg-[var(--app-surface-raised)]/80 p-4 space-y-1.5">
                  <h3 className="text-sm font-semibold text-[var(--app-text)]">
                    {copy.emptyHeading}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--app-text-muted)]">
                    {copy.emptyBody}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--app-text-muted)]">
                    {copy.starterHeading}
                  </p>
                  <div className="grid gap-2">
                    {copy.starters.map((starter) => (
                      <button
                        key={starter.label}
                        type="button"
                        onClick={() => void sendPrompt(starter.prompt)}
                        className="group text-left rounded-[12px] border-[1.5px] border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2.5 hover:border-[var(--app-accent)] hover:bg-[var(--app-surface-raised)] transition-colors cursor-pointer"
                      >
                        <span className="block text-xs font-semibold text-[var(--app-accent)] group-hover:text-[var(--app-pop-text)] transition-colors">
                          {starter.label}
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--app-text-muted)] leading-snug">
                          {starter.prompt}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((turn) => {
                if (turn.role === "user") {
                  return (
                    <div key={turn.id} className="flex justify-end">
                      <div className="max-w-[86%] rounded-[14px] rounded-br-[4px] border-[1.5px] border-[var(--app-border-strong)] bg-[var(--app-primary)] px-3.5 py-2.5 text-sm text-[var(--app-on-primary)] shadow-[2px_3px_0_var(--app-shade)]">
                        <p className="leading-relaxed whitespace-pre-wrap">
                          {turn.content}
                        </p>
                      </div>
                    </div>
                  );
                }

                const rawSources = turn.sources ?? [];
                const isSourcesOpen = Boolean(expandedSources[turn.id]);
                const visibleText = turn.displayedContent ?? turn.content;
                const isTyping =
                  Boolean(turn.streaming) ||
                  visibleText.length < turn.content.length;
                const displaySources = (() => {
                  if (!isTyping && turn.citations && turn.citations.length > 0) {
                    const byId = new Map(
                      rawSources.map((s) => [s.id.toLowerCase(), s]),
                    );
                    const cited = turn.citations
                      .map((id) => byId.get(id.toLowerCase()))
                      .filter((s): s is SourceSummary => Boolean(s));
                    if (cited.length > 0) return cited;
                  }
                  return !isTyping && rawSources.length > 3
                    ? rawSources.slice(0, 3)
                    : rawSources;
                })();
                const errorActions = (
                  <div className="flex flex-wrap items-center gap-2">
                    {lastFailedPrompt ? (
                      <button
                        type="button"
                        onClick={() =>
                          void sendPrompt(lastFailedPrompt, {
                            reuseLastUser: true,
                          })
                        }
                        className="inline-flex items-center gap-1.5 min-h-[44px] rounded-[10px] border-[1.5px] border-[var(--app-border-strong)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--app-text)] hover:border-[var(--app-pop)] cursor-pointer"
                      >
                        {copy.retryLabel}
                      </button>
                    ) : null}
                    <a
                      href="mailto:ridloabdullahulinnuha543@gmail.com"
                      className="inline-flex items-center min-h-[44px] rounded-[10px] border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 py-2 text-xs font-medium text-[var(--app-accent)] hover:border-[var(--app-accent)]"
                    >
                      <span>{copy.emailLabel}</span>
                    </a>
                  </div>
                );

                return (
                  <div key={turn.id} className="space-y-2">
                    <div className="rounded-[14px] rounded-bl-[4px] border-[1.5px] border-[var(--app-border)] bg-[var(--app-surface-raised)]/85 px-3.5 py-3 space-y-2">
                      {isTyping && visibleText.length > 0 ? (
                        <div className="flex items-center justify-end">
                          <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-medium text-[var(--app-text-muted)]">
                            <span className="chat-typing-dots inline-flex items-center gap-1" aria-hidden="true">
                              <span />
                              <span />
                              <span />
                            </span>
                            <span>{copy.typingLabel}</span>
                          </span>
                        </div>
                      ) : null}
                      {turn.inScope === false ? (
                        <span className="inline-block rounded-[6px] border border-[var(--app-border-strong)] bg-[var(--app-pop-soft)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--app-pop-text)]">
                          {copy.outOfScopeBadge}
                        </span>
                      ) : null}

                      {visibleText ? (
                        <div className="space-y-2">
                          <MarkdownMessage
                            content={visibleText}
                            sources={displaySources}
                            streaming={isTyping}
                            onSelectSource={(src) =>
                              navigatePortfolioToSource(src, closeDrawer)
                            }
                          />
                          {turn.error ? (
                            <div className="space-y-2 border-t border-[var(--app-border)] pt-2">
                              <p className="text-xs font-medium text-[var(--app-pop-text)] leading-relaxed">
                                {turn.error}
                              </p>
                              {errorActions}
                            </div>
                          ) : null}
                        </div>
                      ) : turn.error ? (
                        <div className="space-y-2.5">
                          <p className="text-sm text-[var(--app-pop-text)] font-medium leading-relaxed">
                            {turn.error}
                          </p>
                          {errorActions}
                        </div>
                      ) : (
                        <div className="space-y-2 py-1" role="status">
                          <div className="flex items-center gap-2.5">
                            <span className="chat-typing-dots inline-flex items-center gap-1" aria-hidden="true">
                              <span />
                              <span />
                              <span />
                            </span>
                            <p className="text-xs font-medium text-[var(--app-text-muted)]">
                              {rawSources.length > 0
                                ? copy.draftingLabel
                                : copy.searchingLabel}
                            </p>
                          </div>
                          <div className="chat-thinking-bar" aria-hidden="true" />
                        </div>
                      )}

                      {!isTyping && displaySources.length > 0 ? (
                        <div className="border-t border-[var(--app-border)] pt-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              const btn = e.currentTarget;
                              const willOpen = !isSourcesOpen;
                              setExpandedSources((prev) => ({
                                ...prev,
                                [turn.id]: willOpen,
                              }));
                              if (willOpen) {
                                requestAnimationFrame(() => {
                                  btn.nextElementSibling?.scrollIntoView({
                                    block: "nearest",
                                    behavior: prefersReducedMotion()
                                      ? "auto"
                                      : "smooth",
                                  });
                                });
                              }
                            }}
                            aria-expanded={isSourcesOpen}
                            className="flex w-full min-h-[44px] items-center justify-between gap-2 text-left text-xs text-[var(--app-text-muted)] hover:text-[var(--app-text)] cursor-pointer py-1"
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium shrink-0">
                              <span>{copy.sourcesLabel}</span>
                              <span className="rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] px-1.5 py-0.2 text-[0.68rem] font-semibold tabular-nums text-[var(--app-text)]">
                                {copy.sourcesCount.replace(
                                  "{count}",
                                  String(displaySources.length),
                                )}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 min-w-0 text-[0.72rem] text-[var(--app-text-muted)]">
                              <span className="truncate">
                                {displaySources[0]?.title}
                              </span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                                  isSourcesOpen ? "rotate-180" : ""
                                }`}
                                aria-hidden="true"
                              />
                            </span>
                          </button>

                          {isSourcesOpen ? (
                            <ul className="mt-1 max-h-44 overflow-y-auto space-y-1 pr-0.5">
                              {displaySources.map((src, idx) => (
                                <li key={src.id}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigatePortfolioToSource(src, closeDrawer)
                                    }
                                    className="flex w-full min-h-[44px] items-center justify-between gap-2 text-left rounded-[10px] border border-[var(--app-border)] bg-[var(--app-surface)] px-2.5 py-2 hover:border-[var(--app-accent)] transition-colors cursor-pointer"
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] bg-[var(--app-accent-soft)] text-[0.68rem] font-semibold text-[var(--app-accent)] tabular-nums">
                                        {idx + 1}
                                      </span>
                                      <span className="truncate text-xs font-medium text-[var(--app-text)]">
                                        {src.title}
                                      </span>
                                    </span>
                                    <span className="shrink-0 text-[0.68rem] font-medium text-[var(--app-text-muted)]">
                                      {copy.facetLabels[src.facet]}
                                    </span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 space-y-2 shrink-0"
          >
            <label
              htmlFor="portfolio-chat-input"
              className="block text-xs font-medium text-[var(--app-text-muted)]"
            >
              {copy.inputLabel}
            </label>
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                id="portfolio-chat-input"
                rows={2}
                maxLength={800}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendPrompt(input);
                  }
                }}
                placeholder={copy.inputPlaceholder}
                className="flex-1 resize-none rounded-[12px] border-[1.5px] border-[var(--app-field-border)] bg-[var(--app-surface-raised)] px-3 py-2 text-sm text-[var(--app-text)] placeholder:text-[var(--app-text-muted)] focus:border-[var(--app-accent)]"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  aria-label={copy.stopLabel}
                  title={copy.stopLabel}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[12px] border-2 border-[var(--app-text)] bg-[var(--app-surface-raised)] text-[var(--app-pop-text)] hover:bg-[var(--app-pop-soft)] cursor-pointer shrink-0"
                >
                  <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={input.trim().length === 0}
                  aria-label={copy.sendLabel}
                  title={copy.sendLabel}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-[12px] border-2 border-[var(--app-text)] bg-[var(--app-pop)] text-[var(--app-on-pop)] shadow-[3px_3px_0_var(--app-shade)] hover:shadow-[4px_4px_0_var(--app-shade)] disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed active:scale-[0.97] transition-transform cursor-pointer shrink-0"
                >
                  <SendHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[0.7rem] text-[var(--app-text-muted)]">
              <span>{copy.contactFallback}</span>
              <a
                href="mailto:ridloabdullahulinnuha543@gmail.com"
                className="inline-flex items-center min-h-[44px] px-1 font-medium text-[var(--app-accent)] hover:text-[var(--app-pop-text)] hover:underline underline-offset-2"
              >
                {copy.emailLabel}
              </a>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
