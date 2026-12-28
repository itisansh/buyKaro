import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MessageCircle, X, Send, Sparkles, Cpu } from "lucide-react";
import { apiRequest } from "@/lib/api.js";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChatbotMessage } from "./ChatbotMessage.jsx";
import { ChatbotProductCard } from "./ChatbotProductCard.jsx";
import { useVisualViewport } from "./useVisualViewport.js";
import { SPRING_PANEL, SPRING_POP } from "@/animations/motionTokens.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";
import { useLenis } from "@/animations/LenisProvider.jsx";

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

function TypingDots({ reducedMotion }) {
  return (
    <div
      role="status"
      aria-label="Thinking..."
      className="flex w-fit items-center gap-1.5 rounded-2xl rounded-bl-sm border border-border bg-secondary px-4 py-3"
    >
      {[0, 1, 2].map((dot) => (
        <motion.span
          key={dot}
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
          animate={reducedMotion ? undefined : { y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
          transition={{
            duration: 0.9,
            repeat: Infinity,
            ease: "easeInOut",
            delay: dot * 0.16,
          }}
        />
      ))}
    </div>
  );
}

export function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [chatHistory, setChatHistory] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendPulse, setSendPulse] = useState(0);
  const [models, setModels] = useState(DEFAULT_MODELS);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(readStoredProvider);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(
    () => typeof document !== "undefined" && document.documentElement.getAttribute("data-nav-menu-open") === "true",
  );

  const panelRef = useRef(null);
  const toggleRef = useRef(null);
  const closeBtnRef = useRef(null);
  const inputRef = useRef(null);
  const msgIdRef = useRef(0);
  const messagesEndRef = useRef(null);
  const historyPushedRef = useRef(false);
  const historyVersionRef = useRef(0);
  const modelsLoadedRef = useRef(false);
  const mountedRef = useRef(true);
  const chatAbortRef = useRef(null);
  const focusRafIdsRef = useRef(new Set());
  const { height: viewportHeight, offsetTop: viewportOffsetTop, isDesktop } = useVisualViewport();
  const { prefersReducedMotion } = useDeviceCapabilities();
  const lenis = useLenis();

  const useDesktopMotion = isDesktop && !prefersReducedMotion;
  const keyboardOpen =
    !isDesktop &&
    typeof window !== "undefined" &&
    viewportHeight < window.innerHeight - 80;

  const cancelQueuedFocus = useCallback(() => {
    focusRafIdsRef.current.forEach((id) => cancelAnimationFrame(id));
    focusRafIdsRef.current.clear();
  }, []);

  const scheduleFocus = useCallback((fn) => {
    const rafId = requestAnimationFrame(() => {
      focusRafIdsRef.current.delete(rafId);
      if (!mountedRef.current) return;
      fn();
    });
    focusRafIdsRef.current.add(rafId);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      chatAbortRef.current?.abort();
      chatAbortRef.current = null;
      cancelQueuedFocus();
    };
  }, [cancelQueuedFocus]);

  const nextMsgId = (prefix) => {
    msgIdRef.current += 1;
    return `${prefix}_${msgIdRef.current}`;
  };

  const isDesktopFinePointer = () =>
    typeof window !== "undefined" && window.matchMedia("(min-width: 640px) and (pointer: fine)").matches;

  const openPanel = useCallback(() => {
    setOpen(true);
    const isMobileSheet =
      typeof window !== "undefined" && !window.matchMedia("(min-width: 640px)").matches;
    if (isMobileSheet && !historyPushedRef.current) {
      window.history.pushState({ buykaroChatbot: true }, "");
      historyPushedRef.current = true;
    }
    cancelQueuedFocus();
    scheduleFocus(() => {
      if (isDesktopFinePointer()) {
        inputRef.current?.focus({ preventScroll: true });
      } else {
        (closeBtnRef.current || panelRef.current)?.focus({ preventScroll: true });
      }
    });
  }, [cancelQueuedFocus, scheduleFocus]);

  const closePanel = useCallback(({ fromPopState = false, skipHistoryBack = false } = {}) => {
    const hadHistory = historyPushedRef.current;
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setSending(false);
    setModelMenuOpen(false);
    setOpen(false);
    if (hadHistory && !fromPopState && !skipHistoryBack) {
      historyPushedRef.current = false;
      window.history.back();
    } else if (fromPopState || skipHistoryBack) {
      historyPushedRef.current = false;
    }
    cancelQueuedFocus();
    if (!skipHistoryBack) {
      scheduleFocus(() => {
        toggleRef.current?.focus({ preventScroll: true });
      });
    }
    return hadHistory;
  }, [cancelQueuedFocus, scheduleFocus]);

  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") return undefined;
    const root = document.documentElement;
    const sync = () => setNavMenuOpen(root.getAttribute("data-nav-menu-open") === "true");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-nav-menu-open"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open || modelsLoadedRef.current) return;
    const controller = new AbortController();
    setModelsLoading(true);
    setModelsError(false);

    apiRequest("/chat/models", { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted) return;
      setModelsLoading(false);
      if (!res.ok || !Array.isArray(res.models) || !res.models.length) {
        setModelsError(true);
        return;
      }
      modelsLoadedRef.current = true;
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

  // Signal global UI (Footer Back-to-Top, ProductDetailPage mobile sticky buy bar) while chat is open.
  useEffect(() => {
    if (!open) return undefined;
    document.documentElement.setAttribute("data-chatbot-open", "true");
    return () => {
      document.documentElement.removeAttribute("data-chatbot-open");
    };
  }, [open]);

  // Lock background page scroll & pause Lenis while full-screen mobile sheet is open.
  useEffect(() => {
    if (!open || isDesktop) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    lenis?.stop();
    return () => {
      document.body.style.overflow = prevOverflow;
      lenis?.start();
    };
  }, [open, isDesktop, lenis]);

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
      // Let Radix Select handle Escape and Tab while its dropdown is open.
      if (modelMenuOpen) return;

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
      const active = document.activeElement;
      if (!panelRef.current.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === panelRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, closePanel, modelMenuOpen]);

  useEffect(() => {
    if (open) messagesEndRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, [messages, sending, open, prefersReducedMotion]);

  const handleSelectProvider = (providerId) => {
    setSelectedProvider(providerId);
    writeStoredProvider(providerId);
  };

  const activeModel = models.find((m) => m.id === selectedProvider) || models[0];

  const sendMessage = async (
    rawText,
    { isRetry = false, retryErrorId = null, retryHistory = null, retryHistoryVersion = null, retryProvider = null } = {},
  ) => {
    const text = String(rawText ?? "").trim();
    if (!text || sending) return;
    const reqHistory = Array.isArray(retryHistory) ? retryHistory : chatHistory;
    const reqHistoryVersion =
      isRetry && typeof retryHistoryVersion === "number" ? retryHistoryVersion : historyVersionRef.current;
    const reqProvider = retryProvider || selectedProvider;

    if (text.length > MAX_MESSAGE_LENGTH) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextMsgId("err"),
          role: "error",
          kind: "too_long",
          text: `Keep your message under ${MAX_MESSAGE_LENGTH} characters.`,
          truncatedText: text.slice(0, MAX_MESSAGE_LENGTH),
        },
      ]);
      return;
    }

    if (isRetry && retryErrorId) {
      setMessages((prev) => prev.filter((m) => m.id !== retryErrorId));
    }

    if (!isRetry) {
      setSendPulse((n) => n + 1);
      setMessages((prev) => [...prev, { id: nextMsgId("u"), role: "user", text, products: [] }]);
      setInput("");
    }

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    setSending(true);
    const res = await apiRequest("/chat", {
      method: "POST",
      body: { message: text, history: reqHistory, provider: reqProvider },
      signal: controller.signal,
    });
    if (chatAbortRef.current === controller) {
      chatAbortRef.current = null;
    }
    if (!mountedRef.current || controller.signal.aborted || res.aborted) return;
    setSending(false);

    if (isDesktopFinePointer()) {
      scheduleFocus(() => inputRef.current?.focus({ preventScroll: true }));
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
          retryHistoryVersion: reqHistoryVersion,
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

    if (!isRetry || reqHistoryVersion === historyVersionRef.current) {
      historyVersionRef.current += 1;
      setChatHistory((prev) => {
        const next = [
          ...prev,
          { role: "user", content: text },
          { role: "assistant", content: replyText.slice(0, MAX_MESSAGE_LENGTH) },
        ];
        return next.slice(-MAX_CLIENT_HISTORY);
      });
    }
  };

  // On mobile, fill the exact visible viewport above the keyboard (no 540px cap!).
  const mobilePanelStyle = !isDesktop
    ? { top: `${viewportOffsetTop}px`, height: `${viewportHeight}px` }
    : undefined;

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.section
            ref={panelRef}
            id="chatbot-panel"
            role="dialog"
            aria-modal="true"
            aria-label="buyKaro shopping assistant"
            tabIndex={-1}
            style={mobilePanelStyle}
            initial={
              useDesktopMotion
                ? { opacity: 0, scale: 0.9, y: 16 }
                : { opacity: 0 }
            }
            animate={
              useDesktopMotion
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: 1 }
            }
            exit={
              useDesktopMotion
                ? { opacity: 0, scale: 0.92, y: 12, transition: { duration: 0.16, ease: "easeIn" } }
                : { opacity: 0, transition: { duration: 0.15 } }
            }
            transition={
              useDesktopMotion
                ? SPRING_PANEL
                : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
            className="fixed inset-x-0 z-[60] flex w-full origin-bottom-right flex-col overflow-hidden bg-[var(--bg)] sm:inset-x-auto sm:bottom-20 sm:right-5 sm:h-[520px] sm:max-h-[calc(100dvh-7rem)] sm:w-[376px] sm:rounded-2xl sm:border sm:border-[var(--border)] sm:shadow-xl"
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
                ref={closeBtnRef}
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
              <Select
                value={selectedProvider}
                onValueChange={handleSelectProvider}
                open={modelMenuOpen}
                onOpenChange={setModelMenuOpen}
              >
                <SelectTrigger
                  aria-label="Choose AI model"
                  className="h-9 w-auto min-w-[160px] max-w-[215px] gap-1.5 px-3 text-xs font-medium sm:h-8"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <SelectValue placeholder="Choose model" />
                  </span>
                </SelectTrigger>
                <SelectContent align="start" data-lenis-prevent className="z-[65] w-60">
                  {models.map((model) => {
                    const disabled = model.id !== "auto" && !model.configured;
                    return (
                      <SelectItem
                        key={model.id}
                        value={model.id}
                        disabled={disabled}
                        className="py-2 text-xs"
                      >
                        {model.label}
                        {modelsLoading && model.id !== "auto"
                          ? " (checking...)"
                          : disabled
                            ? " (no key)"
                            : ""}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>

              <span className="truncate text-[10px] text-muted-foreground">
                {modelsLoading
                  ? "Checking..."
                  : modelsError
                    ? "Auto mode"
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
              data-lenis-prevent
              className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-4 py-3.5"
            >
              {messages.map((msg) => {
                if (msg.role === "user") {
                  return (
                    <motion.div
                      key={msg.id}
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 18, scale: 0.96 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      transition={prefersReducedMotion ? { duration: 0.14 } : SPRING_POP}
                      className="flex justify-end"
                    >
                      <div className="max-w-[82%] rounded-2xl rounded-br-sm border border-[#292923] bg-primary px-3.5 py-2 text-primary-foreground">
                        <ChatbotMessage role="user" text={msg.text} />
                      </div>
                    </motion.div>
                  );
                }

                if (msg.role === "error") {
                  return (
                    <motion.div
                      key={msg.id}
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={prefersReducedMotion ? { duration: 0.14 } : SPRING_POP}
                      className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger-text)]"
                    >
                      <p>{msg.text}</p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={msg.kind === "too_long" ? false : sending}
                        onClick={() => {
                          if (msg.kind === "too_long") {
                            setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                            setInput(msg.truncatedText || "");
                            scheduleFocus(() => inputRef.current?.focus({ preventScroll: true }));
                            return;
                          }
                          sendMessage(msg.retryText, {
                            isRetry: true,
                            retryErrorId: msg.id,
                            retryHistory: msg.retryHistory,
                            retryHistoryVersion: msg.retryHistoryVersion,
                            retryProvider: msg.retryProvider,
                          });
                        }}
                        className="mt-2 h-8 border-[var(--danger-border)] bg-card px-3 text-[11px] sm:h-7 sm:px-2.5"
                      >
                        {msg.kind === "too_long" ? "Edit trimmed message" : "Retry"}
                      </Button>
                    </motion.div>
                  );
                }

                return (
                  <motion.div
                    key={msg.id}
                    initial={
                      msg.id === "welcome"
                        ? false
                        : prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: -18, scale: 0.97 }
                    }
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    transition={prefersReducedMotion ? { duration: 0.14 } : SPRING_POP}
                    className="space-y-2"
                  >
                    <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-border bg-secondary px-3.5 py-2.5 text-foreground">
                      <ChatbotMessage role="assistant" text={msg.text} />
                      {msg.provider && PROVIDER_LABELS[msg.provider] && (
                        <Badge variant="outline" className="mt-2 px-2 py-0.5 text-[10px] font-normal text-muted-foreground">
                          {PROVIDER_LABELS[msg.provider]}
                        </Badge>
                      )}
                    </div>
                    {msg.products?.length > 0 && (
                      <div className="space-y-2">
                        {msg.products.map((product) => (
                          <ChatbotProductCard
                            key={product.id}
                            product={product}
                            onClosePanel={() => closePanel({ skipHistoryBack: true })}
                          />
                        ))}
                      </div>
                    )}
                  </motion.div>
                );
              })}

              {messages.length === 1 && !sending && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {WELCOME_CHIPS.map((chip, index) => (
                    <motion.div
                      key={chip}
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.14 }
                          : { ...SPRING_POP, delay: 0.08 + index * 0.05 }
                      }
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                    >
                      <Button
                        type="button"
                        variant="secondary"
                        size="pill"
                        onClick={() => sendMessage(chip)}
                        className="h-auto min-h-[34px] bg-card px-3.5 py-2 font-normal hover:border-[var(--ring)] hover:bg-primary hover:text-primary-foreground sm:min-h-0 sm:px-3 sm:py-1.5"
                      >
                        {chip}
                      </Button>
                    </motion.div>
                  ))}
                </div>
              )}

              {sending && <TypingDots reducedMotion={prefersReducedMotion} />}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              aria-label="Send a message to the shopping assistant"
              className={`flex shrink-0 items-center gap-2 border-t border-border bg-card px-3 py-3 ${
                !isDesktop && !keyboardOpen ? "pb-[max(0.75rem,env(safe-area-inset-bottom))]" : ""
              }`}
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
                className="h-10 min-w-0 flex-1 rounded-full px-4 transition-[border-color,box-shadow] duration-200 focus-visible:border-[#ac6bd1] focus-visible:outline-none focus-visible:ring-[#ac6bd1]/30"
              />
              <Button
                type="submit"
                size="icon"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="h-10 w-10 shrink-0 rounded-full"
              >
                <motion.span
                  key={sendPulse}
                  className="inline-flex items-center justify-center"
                  initial={
                    sendPulse > 0 && !prefersReducedMotion
                      ? { x: -4, y: 4, rotate: -22, scale: 0.85 }
                      : false
                  }
                  animate={{ x: 0, y: 0, rotate: 0, scale: 1 }}
                  transition={SPRING_POP}
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                </motion.span>
              </Button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>

      <button
        ref={toggleRef}
        type="button"
        onClick={() => (open ? closePanel() : openPanel())}
        aria-label={open ? "Close buyKaro shopping assistant" : "Open buyKaro shopping assistant"}
        aria-expanded={open}
        aria-controls="chatbot-panel"
        aria-hidden={navMenuOpen && !open ? true : undefined}
        tabIndex={navMenuOpen && !open ? -1 : undefined}
        className={`${
          open
            ? "hidden sm:inline-flex"
            : navMenuOpen
              ? "hidden md:inline-flex"
              : "inline-flex"
        } bk-fab-slot group fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-[60] h-14 w-14 items-center justify-center rounded-full border border-[#292923] bg-[#eacbf9] text-[#292923] shadow-lg transition-[transform,bottom] duration-200 hover:scale-105 hover:bg-[#dfb4f3] active:scale-95 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#ac6bd1] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] motion-reduce:transition-none`}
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
