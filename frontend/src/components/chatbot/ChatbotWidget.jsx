import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, X, Send, Sparkles, ChevronDown, Check, Cpu } from "lucide-react";
import { apiRequest } from "@/lib/api.js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChatbotMessage } from "./ChatbotMessage.jsx";
import { ChatbotProductCard } from "./ChatbotProductCard.jsx";
import { useVisualViewport } from "./useVisualViewport.js";

const MAX_CLIENT_HISTORY = 6;
const MAX_MESSAGE_LENGTH = 500;
const MODEL_STORAGE_KEY = "buykaro_chat_provider";
const WELCOME_CHIPS = ["Fashion under 1000", "Best products", "Electronics", "Gym items"];

const DEFAULT_MODELS = [
  { id: "auto", label: "Auto", description: "Gemini → Nemotron → OpenRouter", configured: true },
  { id: "gemini", label: "Gemini Flash-Lite", description: "Primary", configured: false },
  { id: "nvidia", label: "Nemotron Lightning", description: "Fallback", configured: false },
  { id: "openrouter", label: "OpenRouter", description: "Backup", configured: false },
];

const PROVIDER_LABELS = {
  gemini: "Gemini Flash-Lite",
  nvidia: "Nemotron Lightning",
  openrouter: "OpenRouter",
  fallback: "Quick search",
};

function readStoredProvider() {
  if (typeof window === "undefined") return "auto";
  try {
    const value = window.localStorage.getItem(MODEL_STORAGE_KEY);
    if (value && DEFAULT_MODELS.some((m) => m.id === value)) return value;
  } catch {
    // Ignore storage access errors.
  }
  return "auto";
}

function writeStoredProvider(value) {
  try {
    window.localStorage.setItem(MODEL_STORAGE_KEY, value);
  } catch {
    // Ignore storage access errors.
  }
}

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
  const [models, setModels] = useState(DEFAULT_MODELS);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(readStoredProvider);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  const panelRef = useRef(null);
  const toggleRef = useRef(null);
  const inputRef = useRef(null);
  const modelPickerRef = useRef(null);
  const modelTriggerRef = useRef(null);
  const modelMenuRef = useRef(null);
  const msgIdRef = useRef(0);
  const messagesEndRef = useRef(null);
  const historyPushedRef = useRef(false);
  const { height: viewportHeight, offsetTop: viewportOffsetTop, isDesktop } = useVisualViewport();

  const nextMsgId = (prefix) => {
    msgIdRef.current += 1;
    return `${prefix}_${msgIdRef.current}`;
  };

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
    setModelMenuOpen(false);
    setOpen(false);
    if (historyPushedRef.current && !fromPopState) {
      historyPushedRef.current = false;
      window.history.back();
    } else if (fromPopState) {
      historyPushedRef.current = false;
    }
    toggleRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setModelsLoading(true);

    apiRequest("/chat/models", { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted) return;
      setModelsLoading(false);
      if (!res.ok || !Array.isArray(res.models) || !res.models.length) return;
      setModels(res.models);
      setSelectedProvider((current) => {
        const match = res.models.find((m) => m.id === current);
        if (match && (match.id === "auto" || match.configured)) return current;
        writeStoredProvider("auto");
        return "auto";
      });
    });

    return () => {
      controller.abort();
    };
  }, [open]);

  useEffect(() => {
    if (!modelMenuOpen) return;

    // Move focus to the selected (or first enabled) item when menu opens.
    requestAnimationFrame(() => {
      const items = modelMenuRef.current?.querySelectorAll('[role="menuitemradio"]:not([disabled])');
      if (!items?.length) return;
      const checked = modelMenuRef.current.querySelector('[role="menuitemradio"][aria-checked="true"]:not([disabled])');
      (checked || items[0]).focus({ preventScroll: true });
    });

    const onPointerDown = (event) => {
      if (modelPickerRef.current && !modelPickerRef.current.contains(event.target)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [modelMenuOpen]);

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
        if (modelMenuOpen) {
          setModelMenuOpen(false);
          modelTriggerRef.current?.focus({ preventScroll: true });
          return;
        }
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
  }, [open, closePanel, modelMenuOpen]);

  useEffect(() => {
    if (open) messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, open]);

  const handleModelMenuKeyDown = (event) => {
    const items = [...(modelMenuRef.current?.querySelectorAll('[role="menuitemradio"]:not([disabled])') || [])];
    if (!items.length) return;

    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(currentIndex + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length].focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1].focus();
    }
  };

  const handleSelectProvider = (providerId) => {
    setSelectedProvider(providerId);
    writeStoredProvider(providerId);
    setModelMenuOpen(false);
    modelTriggerRef.current?.focus({ preventScroll: true });
  };

  const activeModel = models.find((m) => m.id === selectedProvider) || models[0];

  const sendMessage = async (
    rawText,
    { isRetry = false, retryHistory = null, retryProvider = null } = {},
  ) => {
    const text = String(rawText ?? "").trim();
    if (!text || sending) return;
    const reqHistory = Array.isArray(retryHistory) ? retryHistory : chatHistory;
    const reqProvider = retryProvider || selectedProvider;

    if (text.length > MAX_MESSAGE_LENGTH) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("err"),
          role: "error",
          text: `Keep your message under ${MAX_MESSAGE_LENGTH} characters.`,
          retryText: text.slice(0, MAX_MESSAGE_LENGTH),
          retryHistory: reqHistory,
          retryProvider: reqProvider,
        },
      ]);
      return;
    }

    if (!isRetry) {
      setMessages((prev) => [...prev, { id: nextMsgId("u"), role: "user", text, products: [] }]);
      setInput("");
    }

    setSending(true);
    const res = await apiRequest("/chat", {
      method: "POST",
      body: { message: text, history: reqHistory, provider: reqProvider },
    });
    setSending(false);

    if (isDesktopFinePointer()) {
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }

    if (!res.ok) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("err"),
          role: "error",
          text: res.message || "Could not get a reply right now.",
          retryText: text,
          retryHistory: reqHistory,
          retryProvider: reqProvider,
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
        id: nextMsgId("a"),
        role: "assistant",
        text: replyText,
        products: Array.isArray(res.products) ? res.products : [],
        provider: typeof res.provider === "string" ? res.provider : null,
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
          <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#292923] bg-primary text-[#292923]">
                <Sparkles className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-medium leading-tight text-foreground">buyKaro Assistant</h2>
                <p className="text-[11px] leading-tight text-muted-foreground">Find items, prices, and stock</p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              onClick={() => closePanel()}
              aria-label="Close shopping assistant"
              className="rounded-lg"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/80 px-4 py-2">
            <div ref={modelPickerRef} className="relative">
              <button
                ref={modelTriggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={modelMenuOpen}
                aria-controls="chatbot-model-menu"
                aria-label="Choose AI model"
                onClick={() => setModelMenuOpen((prev) => !prev)}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-[#292923] hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ac6bd1]"
              >
                <Cpu className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{activeModel?.label || "Auto"}</span>
                <ChevronDown
                  className={`h-3 w-3 shrink-0 transition-transform ${modelMenuOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              {modelMenuOpen && (
                <div
                  ref={modelMenuRef}
                  id="chatbot-model-menu"
                  role="menu"
                  aria-label="AI models"
                  onKeyDown={handleModelMenuKeyDown}
                  className="absolute left-0 top-full z-20 mt-1.5 w-60 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
                >
                  {models.map((model) => {
                    const selected = model.id === selectedProvider;
                    const disabled = model.id !== "auto" && !model.configured;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        disabled={disabled}
                        onClick={() => handleSelectProvider(model.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          disabled
                            ? "cursor-not-allowed opacity-50"
                            : selected
                              ? "bg-primary text-primary-foreground"
                              : "hover:bg-secondary"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium">{model.label}</span>
                          <span
                            className={`block truncate text-[10px] ${
                              selected ? "text-primary-foreground/80" : "text-muted-foreground"
                            }`}
                          >
                            {modelsLoading && model.id !== "auto"
                              ? "Checking..."
                              : disabled
                                ? "API key not set"
                                : model.description}
                          </span>
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <span className="truncate text-[10px] text-muted-foreground">
              {modelsLoading
                ? "Checking models..."
                : selectedProvider === "auto"
                  ? "Auto fallback"
                  : activeModel?.configured
                    ? activeModel.description
                    : "No key"}
            </span>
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
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm border border-[#292923] bg-primary px-3.5 py-2 text-primary-foreground">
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
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                        sendMessage(msg.retryText, {
                          isRetry: true,
                          retryHistory: msg.retryHistory,
                          retryProvider: msg.retryProvider,
                        });
                      }}
                      className="mt-2 h-7 border-[var(--danger-border)] bg-card px-2.5 text-[11px]"
                    >
                      Retry
                    </Button>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="space-y-2">
                  <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-border bg-secondary px-3.5 py-2.5 text-foreground">
                    <ChatbotMessage role="assistant" text={msg.text} />
                    {msg.provider && PROVIDER_LABELS[msg.provider] && (
                      <p className="mt-1.5 text-[10px] text-muted-foreground">
                        Answered by {PROVIDER_LABELS[msg.provider]}
                      </p>
                    )}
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
                  <Button
                    key={chip}
                    type="button"
                    variant="secondary"
                    size="pill"
                    onClick={() => sendMessage(chip)}
                    className="h-auto bg-card px-3 py-1.5 font-normal hover:border-[#292923] hover:bg-primary hover:text-primary-foreground"
                  >
                    {chip}
                  </Button>
                ))}
              </div>
            )}

            {sending && (
              <div className="w-fit rounded-2xl rounded-bl-sm border border-border bg-secondary px-3.5 py-2 text-xs text-muted-foreground">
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
            className="flex shrink-0 items-center gap-2 border-t border-border bg-card px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <Input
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
              className="h-10 min-w-0 flex-1 rounded-full px-4 focus-visible:outline-none"
            />
            <Button
              type="submit"
              size="icon"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="h-10 w-10 shrink-0 rounded-full"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </section>
      )}

      <button
        ref={toggleRef}
        type="button"
        onClick={() => (open ? closePanel() : openPanel())}
        aria-label={open ? "Close buyKaro shopping assistant" : "Open buyKaro shopping assistant"}
        aria-expanded={open}
        aria-controls="chatbot-panel"
        className={`${
          open ? "hidden sm:inline-flex" : "inline-flex"
        } group fixed bottom-5 right-5 z-50 h-14 w-14 items-center justify-center rounded-full border border-[#292923] bg-[#eacbf9] text-[#292923] shadow-lg transition-transform duration-200 hover:scale-105 hover:bg-[#dfb4f3] active:scale-95 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#ac6bd1] focus-visible:ring-offset-2`}
      >
        {!open && (
          <>
            <span
              aria-hidden="true"
              className="chatbot-fab-ring pointer-events-none absolute inset-0 rounded-full border-2 border-[#ac6bd1]/60"
            />
            <span
              aria-hidden="true"
              className="chatbot-fab-orbit pointer-events-none absolute inset-1.5 rounded-full"
            >
              <span className="block mx-auto h-1.5 w-1.5 rounded-full bg-[#292923]/65" />
            </span>
          </>
        )}
        <span className="relative flex h-full w-full items-center justify-center">
          {open ? (
            <X className="h-5 w-5 transition-transform duration-200 group-hover:rotate-90" strokeWidth={2} aria-hidden="true" />
          ) : (
            <>
              <MessageCircle className="chatbot-fab-icon h-6 w-6" strokeWidth={1.9} aria-hidden="true" />
              <Sparkles
                className="chatbot-fab-spark pointer-events-none absolute right-2.5 top-2.5 h-3 w-3 text-[#292923]"
                strokeWidth={2.2}
                aria-hidden="true"
              />
            </>
          )}
        </span>
      </button>
    </>
  );
}
