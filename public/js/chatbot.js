import { apiRequest } from "./api.js";
import { FALLBACK_IMAGE, safeImageUrl } from "./escape.js";

const MAX_CLIENT_HISTORY = 6;
const MAX_MESSAGE_LENGTH = 500;

let history = [];
let isSending = false;

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function buildProductCards(products) {
  const wrap = createEl("div", "chatbot-products");
  for (const product of products) {
    const id = Number(product?.id);
    if (!Number.isSafeInteger(id) || id < 1) continue;

    const card = document.createElement("a");
    card.href = `/products/${id}`;
    card.className = "chatbot-product-card";

    const img = document.createElement("img");
    img.src = safeImageUrl(product.image);
    img.alt = String(product.name ?? "Product");
    img.loading = "lazy";
    img.decoding = "async";
    img.width = 44;
    img.height = 44;
    img.addEventListener("error", () => {
      img.src = FALLBACK_IMAGE;
    });

    const info = createEl("div", "chatbot-product-info");
    info.appendChild(createEl("span", "chatbot-product-name", String(product.name ?? "")));
    const stockText = Number(product.stock) > 0 ? `${Number(product.stock)} in stock` : "Out of stock";
    info.appendChild(createEl("span", "chatbot-product-meta", `₹${product.price} · ${stockText}`));

    card.append(img, info);
    wrap.appendChild(card);
  }
  return wrap;
}

function initChatbot() {
  if (document.getElementById("chatbot-widget")) return;

  const widget = createEl("div", "chatbot-widget");
  widget.id = "chatbot-widget";

  const toggleBtn = createEl("button", "chatbot-toggle");
  toggleBtn.type = "button";
  toggleBtn.id = "chatbot-toggle-btn";
  toggleBtn.setAttribute("aria-label", "Open buyKaro shopping assistant");
  toggleBtn.setAttribute("aria-expanded", "false");
  toggleBtn.setAttribute("aria-controls", "chatbot-panel");
  toggleBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H7l-4 2 1.2-3.6A8 8 0 1 1 21 12Z"/><path d="M8.5 11.5h7M8.5 14.5h4.5"/></svg><span>Ask buyKaro</span>`;

  const panel = createEl("section", "chatbot-panel");
  panel.id = "chatbot-panel";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "buyKaro shopping assistant");

  const header = createEl("div", "chatbot-header");
  const titleWrap = createEl("div");
  titleWrap.appendChild(createEl("h2", "chatbot-title", "buyKaro Assistant"));
  titleWrap.appendChild(createEl("p", "chatbot-subtitle", "Find items, prices, and stock"));

  const closeBtn = createEl("button", "chatbot-close-btn btn-secondary");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close shopping assistant");
  closeBtn.textContent = "×";
  header.append(titleWrap, closeBtn);

  const messages = createEl("div", "chatbot-messages");
  messages.id = "chatbot-messages";
  messages.setAttribute("role", "log");
  messages.setAttribute("aria-live", "polite");

  const form = createEl("form", "chatbot-form");
  form.setAttribute("aria-label", "Send a message to the shopping assistant");

  const input = document.createElement("input");
  input.type = "text";
  input.id = "chatbot-input";
  input.maxLength = MAX_MESSAGE_LENGTH;
  input.placeholder = "Ask e.g. 'mouse under 1000'";
  input.setAttribute("aria-label", "Chat message");
  input.autocomplete = "off";

  const sendBtn = createEl("button", "chatbot-send-btn", "Send");
  sendBtn.type = "submit";
  sendBtn.id = "chatbot-send-btn";
  sendBtn.setAttribute("aria-label", "Send message");

  form.append(input, sendBtn);
  panel.append(header, messages, form);
  widget.append(panel, toggleBtn);
  document.body.appendChild(widget);

  function scrollToBottom() {
    messages.scrollTop = messages.scrollHeight;
  }

  function appendMessage(role, text, products = []) {
    const bubble = createEl("div", `chatbot-message chatbot-message-${role}`);
    const body = createEl("p", "chatbot-message-text", text);
    bubble.appendChild(body);
    if (Array.isArray(products) && products.length > 0) {
      bubble.appendChild(buildProductCards(products));
    }
    messages.appendChild(bubble);
    scrollToBottom();
    return bubble;
  }

  function appendError(errorText, retryMessage, retryHistory = []) {
    const bubble = createEl("div", "chatbot-message chatbot-message-error");
    bubble.appendChild(createEl("p", "chatbot-message-text", errorText));
    const retryBtn = createEl("button", "chatbot-retry-btn btn-secondary", "Retry");
    retryBtn.type = "button";
    retryBtn.addEventListener("click", () => {
      bubble.remove();
      sendMessage(retryMessage, true, retryHistory);
    });
    bubble.appendChild(retryBtn);
    messages.appendChild(bubble);
    scrollToBottom();
  }

  function ensureWelcome() {
    if (messages.children.length > 0) return;
    appendMessage(
      "assistant",
      "Hi! Ask me to find products by name, category, or budget (like \"Electronics under 2000\" or \"is Wireless Mouse in stock?\").",
    );
  }

  function openPanel() {
    panel.hidden = false;
    toggleBtn.setAttribute("aria-expanded", "true");
    ensureWelcome();
    input.focus();
  }

  function closePanel() {
    panel.hidden = true;
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.focus();
  }

  async function sendMessage(rawText, isRetry = false, retryHistory = null) {
    const text = rawText.trim();
    if (!text || isSending) return;
    const requestHistory = Array.isArray(retryHistory) ? retryHistory.slice() : history.slice();
    if (text.length > MAX_MESSAGE_LENGTH) {
      appendError(`Keep your message under ${MAX_MESSAGE_LENGTH} characters.`, text.slice(0, MAX_MESSAGE_LENGTH), requestHistory);
      return;
    }

    if (!isRetry) {
      appendMessage("user", text);
      input.value = "";
    }

    isSending = true;
    sendBtn.disabled = true;
    input.disabled = true;
    const loadingBubble = appendMessage("assistant", "Thinking...");
    loadingBubble.classList.add("chatbot-message-loading");

    const res = await apiRequest("/chat", "POST", { message: text, history: requestHistory });

    loadingBubble.remove();
    isSending = false;
    sendBtn.disabled = false;
    input.disabled = false;
    input.focus();

    if (!res.ok) {
      appendError(res.message || "Could not get a reply right now.", text, requestHistory);
      return;
    }

    const replyText = typeof res.reply === "string" && res.reply.trim()
      ? res.reply
      : "Sorry, I couldn't generate a reply. Try asking about a product or category.";
    appendMessage("assistant", replyText, res.products);

    history.push({ role: "user", content: text });
    history.push({ role: "assistant", content: replyText.slice(0, MAX_MESSAGE_LENGTH) });
    if (history.length > MAX_CLIENT_HISTORY) {
      history = history.slice(-MAX_CLIENT_HISTORY);
    }
  }

  toggleBtn.addEventListener("click", () => {
    if (panel.hidden) openPanel();
    else closePanel();
  });

  closeBtn.addEventListener("click", closePanel);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage(input.value);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage(input.value);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      closePanel();
    }
  });
}

document.addEventListener("DOMContentLoaded", initChatbot);
