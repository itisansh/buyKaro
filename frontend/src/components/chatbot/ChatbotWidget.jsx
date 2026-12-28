import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, X, Send } from "lucide-react";
import { apiRequest } from "../../lib/api.js";
import { ChatbotMessage } from "./ChatbotMessage.jsx";
import { ChatbotProductCard } from "./ChatbotProductCard.jsx";
import { useVisualViewport } from "./useVisualViewport.js";

const MAX_CLIENT_HISTORY = 6;
const MAX_MESSAGE_LENGTH = 500;
const WELCOME_CHIPS = ["Fashion under 1000", "Best products", "Electronics", "Gym items"];

const INITIAL_MESSAGES = [
  {
    id: "welcome",
    role: "assistant",
    text: 'Hi! Ask me to find products by name, category, or budget (like "Electronics under 2000" or "is Wireless Mouse in stock?").',
    products: [],
  },
];

export function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [chatHistory, setChatHistory] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const panelRef = useRef(null);
  const toggleRef = useRef(null);
  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const historyPushedRef = useRef(false);
  const { height: viewportHeight, offsetTop: viewportOffsetTop, isDesktop } = useVisualViewport();

  const isDesktopFinePointer = () =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 640px) and (pointer: fine)").matches;

  const openPanel = useCallback(() => {
    setOpen(true);
    if (!historyPushedRef.current) {
      window.history.pushState({ buykaroChatbot: true }, "");
      historyPushedRef.current = true;
    }
    requestAnimationFrame(() => {
      if (isDesktopFinePointer()) inputRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const closePanel = useCallback(({ fromPopState = false } = {}) => {
    setOpen(false);
    if (historyPushedRef.current && !fromPopState) {
      historyPushedRef.current = false;
      window.history.back();
    } else if (fromPopState) {
      historyPushedRef.current = false;
    }
    toggleRef.current?.focus({ preventScroll: true });
  }, []);

  // Lock background page scroll while full-screen mobile sheet is open.
  useEffect(() => {
    if (!open || isDesktop) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isDesktop]);

  useEffect(() => {
    const onPopState = () => {
      if (open) closePanel({ fromPopState: true });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [open, closePanel]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePanel();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, closePanel]);

  useEffect(() => {
    if (open) messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, open]);

  const sendMessage = async (rawText, { isRetry = false, retryHistory = null } = {}) => {
    const text = String(rawText ?? "").trim();
    if (!text || sending) return;
    const reqHistory = Array.isArray(retryHistory) ? retryHistory : chatHistory;

    if (text.length > MAX_MESSAGE_LENGTH) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "error",
          text: `Keep your message under ${MAX_MESSAGE_LENGTH} characters.`,
          retryText: text.slice(0, MAX_MESSAGE_LENGTH),
          retryHistory: reqHistory,
        },
      ]);
      return;
    }

    if (!isRetry) {
      setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: "user", text, products: [] }]);
      setInput("");
    }

    setSending(true);
    const res = await apiRequest("/chat", {
      method: "POST",
      body: { message: text, history: reqHistory },
    });
    setSending(false);

    if (isDesktopFinePointer()) {
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }

    if (!res.ok) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "error",
          text: res.message || "Could not get a reply right now.",
          retryText: text,
          retryHistory: reqHistory,
        },
      ]);
      return;
    }

    const replyText =
      typeof res.reply === "string" && res.reply.trim()
        ? res.reply
        : "Sorry, I couldn't generate a reply. Try asking about a product or category.";

    setMessages((prev) => [
      ...prev,
      {
        id: `a_${Date.now()}`,
        role: "assistant",
        text: replyText,
        products: Array.isArray(res.products) ? res.products : [],
      },
    ]);

    setChatHistory((prev) => {
      const next = [
        ...prev,
        { role: "user", content: text },
        { role: "assistant", content: replyText.slice(0, MAX_MESSAGE_LENGTH) },
      ];
      return next.slice(-MAX_CLIENT_HISTORY);
    });
  };

  // On mobile, fill the exact visible viewport above the keyboard (no 540px cap!).
  const mobilePanelStyle = !isDesktop
    ? { top: `${viewportOffsetTop}px`, height: `${viewportHeight}px` }
    : undefined;

  return (
    <>
      {open && (
        <section
          ref={panelRef}
          id="chatbot-panel"
          role="dialog"
          aria-modal="true"
          aria-label="buyKaro shopping assistant"
          style={mobilePanelStyle}
          className="chatbot-panel-animate fixed inset-x-0 z-50 flex w-full flex-col overflow-hidden bg-[var(--bg)] sm:inset-x-auto sm:bottom-20 sm:right-5 sm:h-[520px] sm:max-h-[calc(100dvh-7rem)] sm:w-[376px] sm:rounded-2xl sm:border sm:border-[var(--border)] sm:shadow-xl"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div>
              <h2 className="text-base font-medium text-[var(--text)]">buyKaro Assistant</h2>
              <p className="text-[11px] text-[var(--text-muted)]">Find items, prices, and stock</p>
            </div>
            <button
              type="button"
              onClick={() => closePanel()}
              aria-label="Close shopping assistant"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div
            role="log"
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
          >
            {messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm border border-[#292923] bg-[#eacbf9] px-3.5 py-2 text-[#292923]">
                      <ChatbotMessage role="user" text={msg.text} />
                    </div>
                  </div>
                );
              }

              if (msg.role === "error") {
                return (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger-text)]"
                  >
                    <p>{msg.text}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                        sendMessage(msg.retryText, { isRetry: true, retryHistory: msg.retryHistory });
                      }}
                      className="mt-2 rounded-md border border-[var(--danger-border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)]"
                    >
                      Retry
                    </button>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="space-y-2">
                  <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-[var(--border)] bg-[var(--surface-alt)] px-3.5 py-2.5 text-[var(--text)]">
                    <ChatbotMessage role="assistant" text={msg.text} />
                  </div>
                  {msg.products?.length > 0 && (
                    <div className="space-y-2">
                      {msg.products.map((product) => (
                        <ChatbotProductCard
                          key={product.id}
                          product={product}
                          onCloseMobile={() => {
                            if (!isDesktopFinePointer()) closePanel();
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {messages.length === 1 && !sending && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {WELCOME_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => sendMessage(chip)}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text)] hover:border-[#292923] hover:bg-[#eacbf9] hover:text-[#292923]"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {sending && (
              <div className="w-fit rounded-2xl rounded-bl-sm border border-[var(--border)] bg-[var(--surface-alt)] px-3.5 py-2 text-xs text-[var(--text-muted)]">
                Thinking...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            aria-label="Send a message to the shopping assistant"
            className="flex shrink-0 items-center gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              maxLength={MAX_MESSAGE_LENGTH}
              disabled={sending}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask e.g. 'mouse under 1000'"
              aria-label="Chat message"
              autoComplete="off"
              enterKeyHint="send"
              className="h-10 min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-4 text-sm text-[var(--text)] placeholder:text-[var(--text-faint)] focus:border-[#ac6bd1] focus:outline-none focus:ring-2 focus:ring-[#ac6bd1]/25 focus-visible:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#292923] bg-[#eacbf9] text-[#292923] hover:bg-[#dfb4f3] disabled:opacity-45"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      <button
        ref={toggleRef}
        type="button"
        onClick={() => (open ? closePanel() : openPanel())}
        aria-label="Open buyKaro shopping assistant"
        aria-expanded={open}
        aria-controls="chatbot-panel"
        className={`${
          open ? "hidden sm:inline-flex" : "inline-flex"
        } fixed bottom-5 right-5 z-50 items-center gap-2 rounded-full border border-[#292923] bg-[#eacbf9] px-4 py-3 text-sm font-semibold text-[#292923] shadow-lg transition-transform hover:scale-[1.03] hover:bg-[#dfb4f3]`}
      >
        <MessageCircle className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        <span>Ask buyKaro</span>
      </button>
    </>
  );
}
