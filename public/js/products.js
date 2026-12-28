import "./select.js";
import { apiRequest } from "./api.js";
import { showToast } from "./toast.js";
import { FALLBACK_IMAGE, escapeHtml, safeImageUrl } from "./escape.js";

let currentPage = 1;
const limit = 8;

async function loadProducts(page = 1) {
  currentPage = page;

  const search = document.getElementById("search-input").value.trim();
  const sort = document.getElementById("sort-select").value;
  const category = document.getElementById("category-select").value;
  const minPrice = document.getElementById("min-price").value;
  const maxPrice = document.getElementById("max-price").value;

  let query = `?page=${encodeURIComponent(page)}&limit=${encodeURIComponent(limit)}`;
  if (search) query += `&search=${encodeURIComponent(search)}`;
  if (sort) query += `&sort=${encodeURIComponent(sort)}`;
  if (category) query += `&category=${encodeURIComponent(category)}`;
  if (minPrice) query += `&minPrice=${encodeURIComponent(minPrice)}`;
  if (maxPrice) query += `&maxPrice=${encodeURIComponent(maxPrice)}`;

  const res = await apiRequest(`/products${query}`);
  const list = document.getElementById("product-list");

  if (!res.ok) {
    currentPage = 1;
    list.innerHTML = `
      <div id="no-results" class="empty-state" style="display:flex; grid-column: 1 / -1;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 15.5h.01"/></svg>
        <p>${escapeHtml(res.message || "Could not load products.")}</p>
      </div>`;
    updatePaginationButtons(1, 0, 0);
    showToast(res.message || "Could not load products.", "error");
    return;
  }
  if (!res.productArray || res.productArray.length === 0) {
    list.innerHTML = `
      <div id="no-results" class="empty-state" style="display:flex; grid-column: 1 / -1;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.3-4.3"/><path d="M8 8l5 5"/></svg>
        <p>No products found. Try adjusting your search or filters.</p>
      </div>`;
    updatePaginationButtons(page, 0);
    return;
  }

  list.innerHTML = res.productArray
    .map(
      (p) => `
    <div class="product-card">
      <a href="/products/${Number(p.id)}">
        <img src="${escapeHtml(safeImageUrl(p.image))}" alt="${escapeHtml(p.name)}" class="product-image" loading="lazy" decoding="async" width="300" height="160" onerror="this.src='${FALLBACK_IMAGE}'">
      </a>
      <h3><a href="/products/${Number(p.id)}">${escapeHtml(p.name)}</a></h3>
      <p class="price">₹${escapeHtml(p.price)}</p>
      <p class="category">${escapeHtml(p.category)}</p>
      <button class="add-cart-btn" data-id="${Number(p.id)}" ${p.stock === 0 ? "disabled" : ""}>${p.stock === 0 ? "Out of stock" : "Add to Cart"}</button>
    </div>
  `,
    )
    .join("");

  document.querySelectorAll(".add-cart-btn").forEach((btn) => {
    btn.addEventListener("click", () => addToCart(btn.dataset.id, btn));
  });

  updatePaginationButtons(page, res.productArray.length, res.totalPages);
}

function updatePaginationButtons(page, resultCount, totalPages = 0) {
  const pagination = document.querySelector(".pagination");
  const pageLabel = document.getElementById("page-label");
  const prevBtn = document.getElementById("prev-btn");
  const nextBtn = document.getElementById("next-btn");
  if (pagination) pagination.style.display = totalPages > 0 ? "" : "none";
  if (pageLabel) pageLabel.textContent = `Page ${page}`;
  if (prevBtn) prevBtn.disabled = page <= 1 || totalPages <= 0;
  if (nextBtn) nextBtn.disabled = page >= totalPages || totalPages <= 0;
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

// Keeps the "Filters" button badge in sync with how many advanced filters are active.
function updateFilterBadge() {
  const minPrice = document.getElementById("min-price").value;
  const maxPrice = document.getElementById("max-price").value;
  const activeCount = (minPrice ? 1 : 0) + (maxPrice ? 1 : 0);

  const filterBtn = document.getElementById("advanced-filter-btn");
  const filterCount = document.getElementById("filter-count");

  filterCount.textContent = activeCount;
  filterBtn.classList.toggle("has-filters", activeCount > 0);
}

function closeFilterPanel() {
  document.getElementById("advanced-filter-panel").classList.remove("open");
  document.getElementById("advanced-filter-btn").setAttribute("aria-expanded", "false");
}

document.addEventListener("DOMContentLoaded", () => {
  // Old hash bookmarks also resolve to the new shop route.
  if (window.location.hash === "#shop") history.replaceState(null, "", "/shop");
  if (window.location.pathname.replace(/\/$/, "") === "/shop") {
    document.querySelector(".store-hero").hidden = true;
    document.title = "Shop — buyKaro.";
  }
  loadProducts(1);

  const filterBtn = document.getElementById("advanced-filter-btn");
  const filterPanel = document.getElementById("advanced-filter-panel");

  filterBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = filterPanel.classList.toggle("open");
    filterBtn.setAttribute("aria-expanded", String(isOpen));
  });

  // Clicking anywhere outside the panel closes it.
  document.addEventListener("click", (e) => {
    if (!filterPanel.contains(e.target) && e.target !== filterBtn) {
      closeFilterPanel();
    }
  });

  filterPanel.addEventListener("click", (e) => e.stopPropagation());

  document.getElementById("apply-filters-btn").addEventListener("click", () => {
    updateFilterBadge();
    closeFilterPanel();
    loadProducts(1);
  });

  document.getElementById("clear-filters-btn").addEventListener("click", () => {
    document.getElementById("min-price").value = "";
    document.getElementById("max-price").value = "";
    updateFilterBadge();
    closeFilterPanel();
    loadProducts(1);
  });

  document.getElementById("search-input").addEventListener("keypress", (e) => {
    if (e.key === "Enter") loadProducts(1);
  });

  document.getElementById("search-icon-btn").addEventListener("click", () => loadProducts(1));
  document.getElementById("search-icon-btn").addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      loadProducts(1);
    }
  });

  document.getElementById("sort-select").addEventListener("change", () => loadProducts(1));
  document.getElementById("category-select").addEventListener("change", () => loadProducts(1));

  document
    .getElementById("prev-btn")
    .addEventListener("click", () => loadProducts(currentPage - 1));

  document
    .getElementById("next-btn")
    .addEventListener("click", () => loadProducts(currentPage + 1));
});
