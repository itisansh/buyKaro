import { apiRequest } from "./api.js";
import { showToast } from "./toast.js";
import { escapeHtml, safeImageUrl } from "./escape.js";

const DETAIL_FALLBACK_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 260 220%22%3E%3Crect width=%22260%22 height=%22220%22 fill=%22%23F0EDFC%22/%3E%3C/svg%3E";

function getProductId() {
  return window.location.pathname.split("/").filter(Boolean).at(-1);
}

async function loadProduct() {
  const id = getProductId();
  const res = await apiRequest(`/products/${encodeURIComponent(id)}`);
  const container = document.getElementById("product-detail");

  if (!res.ok || !res.productObj) {
    console.warn("Product lookup failed for id:", id, "response:", res);
    container.innerHTML = `<p>${escapeHtml(res.message || "Product not found.")}</p>`;
    return;
  }

  const p = res.productObj;
  container.innerHTML = `
    <img src="${escapeHtml(safeImageUrl(p.image, DETAIL_FALLBACK_IMAGE))}" alt="${escapeHtml(p.name)}" class="detail-image" decoding="async" width="260" height="220" onerror="this.src='${DETAIL_FALLBACK_IMAGE}'">
    <div class="detail-copy"><span class="eyebrow">${escapeHtml(p.category)}</span><h1>${escapeHtml(p.name)}</h1>
    <p class="price">₹${escapeHtml(p.price)}</p>
    <p class="stock">${p.stock > 0 ? `${Number(p.stock)} available` : "Currently unavailable"}</p>
    <button id="add-to-cart-btn" ${p.stock === 0 ? "disabled" : ""}>${p.stock === 0 ? "Out of stock" : "Add to Cart"}</button></div>
  `;

  document
    .getElementById("add-to-cart-btn")
    .addEventListener("click", (e) => addToCart(p.id, e.currentTarget));
}

async function addToCart(itemId, button = null) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  let redirecting = false;
  try {
    const res = await apiRequest("/cart/add", "POST", { itemId: Number(itemId) });

    if (res.status === 401) {
      redirecting = true;
      showToast("Please login to add items to your cart.", "info");
      setTimeout(() => {
        window.location.href = "/login";
      }, 700);
      return;
    }

    if (res.ok) {
      showToast("Added to cart.", "success");
    } else {
      showToast(res.message || "Could not add to cart.", "error");
    }
  } finally {
    if (button && !redirecting) button.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", loadProduct);
