import { apiRequest } from "./api.js";
import { showToast } from "./toast.js";
import { FALLBACK_IMAGE, escapeHtml, safeImageUrl } from "./escape.js";

let products = [];
let editingId = null;
let isBusy = false;

function showFormError(message) {
  const box = document.getElementById("admin-form-error");
  const text = document.getElementById("admin-form-error-text");
  if (!message) {
    box.style.display = "none";
    text.textContent = "";
    return;
  }
  text.textContent = message;
  box.style.display = "flex";
}

function updatePreview() {
  const raw = document.getElementById("product-image").value.trim();
  const img = document.getElementById("admin-image-preview");
  const hint = document.getElementById("admin-preview-hint");
  const safe = safeImageUrl(raw, "");

  if (!safe) {
    img.hidden = true;
    img.removeAttribute("src");
    hint.textContent = raw
      ? "Use a valid http:// or https:// image URL."
      : "Preview appears here for valid http/https image URLs.";
    return;
  }

  img.src = safe;
  img.hidden = false;
  hint.textContent = "Image preview";
}

function resetForm() {
  editingId = null;
  document.getElementById("admin-product-form").reset();
  document.getElementById("admin-form-title").textContent = "Add a product";
  document.getElementById("admin-submit-btn").textContent = "Add Product";
  document.getElementById("admin-cancel-btn").hidden = true;
  showFormError("");
  updatePreview();
}

function startEdit(product) {
  editingId = product.id;
  document.getElementById("product-name").value = product.name;
  document.getElementById("product-category").value = product.category;
  document.getElementById("product-price").value = product.price;
  document.getElementById("product-stock").value = product.stock;
  document.getElementById("product-image").value = product.image;
  document.getElementById("admin-form-title").textContent = `Edit product #${product.id}`;
  document.getElementById("admin-submit-btn").textContent = "Save Changes";
  document.getElementById("admin-cancel-btn").hidden = false;
  showFormError("");
  updatePreview();
  document.getElementById("product-name").focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderProducts() {
  const count = document.getElementById("admin-product-count");
  const emptyState = document.getElementById("admin-empty-state");
  const table = document.getElementById("admin-products-table");
  const tbody = document.getElementById("admin-products-body");

  count.textContent = `${products.length} ${products.length === 1 ? "item" : "items"}`;

  if (!products.length) {
    tbody.innerHTML = "";
    table.hidden = true;
    emptyState.style.display = "flex";
    return;
  }

  emptyState.style.display = "none";
  table.hidden = false;

  tbody.innerHTML = products
    .map(
      (p) => `
      <tr>
        <td data-label="Product">
          <div class="admin-product-cell">
            <img src="${escapeHtml(safeImageUrl(p.image))}" alt="${escapeHtml(p.name)}" class="admin-thumb" loading="lazy" decoding="async" width="48" height="48" onerror="this.src='${FALLBACK_IMAGE}'">
            <div>
              <div class="admin-product-name">${escapeHtml(p.name)}</div>
              <div class="admin-product-id">ID #${Number(p.id)}</div>
            </div>
          </div>
        </td>
        <td data-label="Category">${escapeHtml(p.category)}</td>
        <td data-label="Price">₹${escapeHtml(p.price)}</td>
        <td data-label="Stock">
          <span class="admin-stock-badge ${p.stock === 0 ? "out" : p.stock <= 5 ? "low" : ""}">${Number(p.stock) === 0 ? "Out of stock" : `${Number(p.stock)} in stock`}</span>
        </td>
        <td data-label="Added">${escapeHtml(p.createdAt)}</td>
        <td data-label="Actions">
          <div class="admin-row-actions">
            <button type="button" class="btn-secondary admin-edit-btn" data-id="${Number(p.id)}" ${isBusy ? "disabled" : ""}>Edit</button>
            <button type="button" class="remove-btn admin-delete-btn" data-id="${Number(p.id)}" ${isBusy ? "disabled" : ""}>Delete</button>
          </div>
        </td>
      </tr>
    `,
    )
    .join("");

  tbody.querySelectorAll(".admin-edit-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = products.find((item) => item.id === Number(btn.dataset.id));
      if (target) startEdit(target);
    });
  });

  tbody.querySelectorAll(".admin-delete-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = products.find((item) => item.id === Number(btn.dataset.id));
      if (target) handleDelete(target);
    });
  });
}

function setBusy(nextBusy) {
  isBusy = nextBusy;
  document.getElementById("admin-submit-btn").disabled = nextBusy;
  document.getElementById("admin-cancel-btn").disabled = nextBusy;
  document.querySelectorAll(".admin-edit-btn, .admin-delete-btn").forEach((btn) => {
    btn.disabled = nextBusy;
  });
}

function showAccessDenied(message) {
  document.getElementById("admin-workspace").hidden = true;
  const denied = document.getElementById("admin-access-denied");
  denied.style.display = "flex";
  document.getElementById("admin-access-message").textContent =
    message || "Admin access is required to manage products.";
}

async function loadAdminProducts() {
  const loading = document.getElementById("admin-loading");
  loading.hidden = false;

  const res = await apiRequest("/admin/products");
  loading.hidden = true;

  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }

  if (res.status === 403) {
    showAccessDenied(res.message);
    return;
  }

  if (!res.ok) {
    showToast(res.message || "Could not load products.", "error");
    return;
  }

  document.getElementById("admin-access-denied").style.display = "none";
  document.getElementById("admin-workspace").hidden = false;
  products = Array.isArray(res.products) ? res.products : [];
  renderProducts();
}

async function handleSubmit(event) {
  event.preventDefault();
  if (isBusy) return;

  const name = document.getElementById("product-name").value.trim();
  const category = document.getElementById("product-category").value.trim();
  const priceRaw = document.getElementById("product-price").value;
  const stockRaw = document.getElementById("product-stock").value;
  const image = document.getElementById("product-image").value.trim();

  const price = Number(priceRaw);
  const stock = Number(stockRaw);

  if (!name) return showFormError("Enter a product name.");
  if (!category) return showFormError("Enter a category.");
  if (priceRaw === "" || !Number.isFinite(price) || price <= 0) return showFormError("Enter a positive price.");
  if (stockRaw === "" || !Number.isSafeInteger(stock) || stock < 0) {
    return showFormError("Stock must be a non-negative whole number.");
  }
  if (!safeImageUrl(image, "")) return showFormError("Enter a valid http:// or https:// image URL.");

  showFormError("");
  setBusy(true);

  const endpoint = editingId ? `/admin/products/${encodeURIComponent(editingId)}` : "/admin/products";
  const method = editingId ? "PUT" : "POST";
  const res = await apiRequest(endpoint, method, { name, category, price, stock, image });

  setBusy(false);

  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }

  if (res.status === 403) {
    showAccessDenied(res.message);
    return;
  }

  if (!res.ok) {
    const message = res.message || "Could not save product.";
    showFormError(message);
    showToast(message, "error");
    return;
  }

  showToast(res.message || (editingId ? "Product updated." : "Product added."), "success");
  resetForm();
  await loadAdminProducts();
}

async function handleDelete(product) {
  if (isBusy) return;
  if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) return;

  setBusy(true);
  const res = await apiRequest(`/admin/products/${encodeURIComponent(product.id)}`, "DELETE");
  setBusy(false);

  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }

  if (res.status === 403) {
    showAccessDenied(res.message);
    return;
  }

  if (!res.ok) {
    showToast(res.message || "Could not delete product.", "error");
    return;
  }

  if (editingId === product.id) resetForm();
  showToast(res.message || "Product deleted.", "success");
  await loadAdminProducts();
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("admin-product-form").addEventListener("submit", handleSubmit);
  document.getElementById("admin-cancel-btn").addEventListener("click", resetForm);
  document.getElementById("product-image").addEventListener("input", updatePreview);
  document.getElementById("admin-image-preview").addEventListener("error", (event) => {
    event.target.hidden = true;
    document.getElementById("admin-preview-hint").textContent = "Could not load image preview from that URL.";
  });
  loadAdminProducts();
});
