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

async function addToCartFromChat(productId, button, buyNow) {
  if (button.disabled) return;
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Adding...";
  const res = await apiRequest("/cart/add", "POST", { itemId: productId });
  if (res.status === 401) {
    button.textContent = "Login required";
    setTimeout(() => { window.location.href = "/login"; }, 800);
    return;
  }
  if (!res.ok) {
    button.textContent = res.message || "Could not add";
    setTimeout(() => { button.textContent = originalText; button.disabled = false; }, 1800);
    return;
  }
  if (buyNow) {
    button.textContent = "Opening cart...";
    window.location.href = "/cart";
    return;
  }
  button.textContent = "Added \u2713";
  setTimeout(() => { button.textContent = originalText; button.disabled = false; }, 1800);
}

function buildProductCards(products) {
  const wrap = createEl("div", "chatbot-products");
  for (const product of products) {
    const id = Number(product?.id);
    if (!Number.isSafeInteger(id) || id < 1) continue;
    const inStock = Number(product.stock) > 0;

    const card = createEl("div", "chatbot-product-card");

    const main = document.createElement("a");
    main.href = `/products/${id}`;
    main.className = "chatbot-product-main";
    const img = document.createElement("img");
    img.src = safeImageUrl(product.image);
    img.alt = String(product.name ?? "Product");
    img.loading = "lazy";
    img.decoding = "async";
    img.width = 44;
    img.height = 44;
    img.addEventListener("error", () => { img.src = FALLBACK_IMAGE; });
    const info = createEl("div", "chatbot-product-info");
    info.appendChild(createEl("span", "chatbot-product-name", String(product.name ?? "")));
    info.appendChild(createEl("span", "chatbot-product-meta",
      `₹${product.price} · ${inStock ? `${Number(product.stock)} in stock` : "Out of stock"}`));
    main.append(img, info);

    // The shopper taps these; the AI itself never adds, orders, or pays.
    const actions = createEl("div", "chatbot-product-actions");
    const addBtn = createEl("button", "chatbot-action-btn", inStock ? "Add to Cart" : "Out of Stock");
    addBtn.type = "button";
    addBtn.disabled = !inStock;
    addBtn.addEventListener("click", () => addToCartFromChat(id, addBtn, false));
    const buyBtn = createEl("button", "chatbot-action-btn chatbot-action-primary", "Buy Now");
    buyBtn.type = "button";
    buyBtn.disabled = !inStock;
    buyBtn.addEventListener("click", () => addToCartFromChat(id, buyBtn, true));
    const viewLink = createEl("a", "chatbot-action-btn chatbot-action-ghost", "View");
    viewLink.href = `/products/${id}`;
    actions.append(addBtn, buyBtn, viewLink);

    card.append(main, actions);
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
  input.enterKeyHint = "send";
  input.setAttribute("autocapitalize", "sentences");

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

  // Render the small markdown subset the assistant uses (**bold**, "- "
  // bullet lines) as real DOM nodes. Text always goes through textContent,
  // never innerHTML, so model output cannot inject markup.
  function appendInline(parent, text) {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        parent.appendChild(createEl("strong", null, part.slice(2, -2)));
      } else {
        parent.appendChild(document.createTextNode(part.replace(/\*([^*]+)\*/g, "$1")));
      }
    }
  }

  function renderRichText(container, text) {
    let list = null;
    for (const rawLine of String(text).split(/\n+/)) {
      const line = rawLine.trim();
      if (!line) { list = null; continue; }
      const bullet = line.match(/^[-\u2022]\s+(.*)$/);
      if (bullet) {
        if (!list) {
          list = createEl("ul", "chatbot-message-list");
          container.appendChild(list);
        }
        const item = createEl("li");
        appendInline(item, bullet[1]);
        list.appendChild(item);
      } else {
        list = null;
        const para = createEl("p", "chatbot-message-text");
        appendInline(para, line.replace(/^#{1,6}\s+/, ""));
        container.appendChild(para);
      }
    }
  }

  function appendMessage(role, text, products = []) {
    const bubble = createEl("div", `chatbot-message chatbot-message-${role}`);
    if (role === "assistant") {
      renderRichText(bubble, text);
    } else {
      bubble.appendChild(createEl("p", "chatbot-message-text", text));
    }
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
    const chips = createEl("div", "chatbot-chips");
    for (const label of ["Fashion under 1000", "Best products", "Electronics", "Gym items"]) {
      const chip = createEl("button", "chatbot-chip", label);
      chip.type = "button";
      chip.addEventListener("click", () => sendMessage(label));
      chips.appendChild(chip);
    }
    messages.appendChild(chips);
  }

  // --- Mobile keyboard / visual-viewport handling -------------------------
  // The on-screen keyboard shrinks the visual viewport but not always the
  // layout viewport, which used to push the panel header off-screen. Track
  // the real visible height in a CSS variable the panel sizes itself from.
  function syncVisualViewport() {
    const vv = window.visualViewport;
    const height = vv ? vv.height : window.innerHeight;
    document.documentElement.style.setProperty("--chat-vh", `${Math.round(height)}px`);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncVisualViewport);
    window.visualViewport.addEventListener("scroll", syncVisualViewport);
  }
  syncVisualViewport();

  // --- Back-button handling -------------------------------------------------
  // Opening the chat pushes a history entry, so Android/browser Back closes
  // the chat instead of leaving the site. Closing from the UI consumes that
  // entry again so Back afterwards behaves normally.
  let historyEntryPushed = false;

  function openPanel() {
    if (!panel.hidden) return;
    panel.hidden = false;
    widget.classList.add("chatbot-open");
    document.documentElement.classList.add("chatbot-open");
    toggleBtn.setAttribute("aria-expanded", "true");
    ensureWelcome();
    syncVisualViewport();
    scrollToBottom();
    if (!historyEntryPushed) {
      history.pushState({ buykaroChatbot: true }, "");
      historyEntryPushed = true;
    }
    // Only autofocus where there is a real keyboard. On phones, opening the
    // chat should show the conversation first; the keyboard appears when the
    // user taps the input, and the panel then resizes above it.
    if (window.matchMedia("(min-width: 601px) and (pointer: fine)").matches) {
      input.focus({ preventScroll: true });
    }
  }

  function closePanel({ fromPopState = false } = {}) {
    if (panel.hidden) return;
    panel.hidden = true;
    widget.classList.remove("chatbot-open");
    document.documentElement.classList.remove("chatbot-open");
    toggleBtn.setAttribute("aria-expanded", "false");
    if (historyEntryPushed && !fromPopState) {
      historyEntryPushed = false;
      history.back();
    } else if (fromPopState) {
      historyEntryPushed = false;
    }
    toggleBtn.focus({ preventScroll: true });
  }

  window.addEventListener("popstate", () => {
    if (!panel.hidden) closePanel({ fromPopState: true });
  });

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
    input.focus({ preventScroll: true });
    syncVisualViewport();
    scrollToBottom();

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
