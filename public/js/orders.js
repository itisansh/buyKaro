import { showToast } from "./toast.js";
import { apiRequest } from "./api.js";
import { escapeHtml } from "./escape.js";

const STATUS_LABELS = {
  paid: "Paid",
  pending: "Pending payment",
  failed: "Payment failed",
};

function formatPrice(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  return num.toFixed(2).replace(/\.00$/, "");
}

async function loadOrders() {
  const res = await apiRequest("/orders");
  const container = document.getElementById("orders-list");
  const noOrdersMsg = document.getElementById("no-orders-message");

  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }

  if (!res.ok) { showToast(res.message || "Could not load orders.", "error"); return; }
  if (!res.userOrders || res.userOrders.length === 0) {
    container.innerHTML = "";
    noOrdersMsg.style.display = "flex";
    return;
  }

  noOrdersMsg.style.display = "none";

  container.innerHTML = res.userOrders
    .map(
      (order) => {
        const statusKey = STATUS_LABELS[order.status] ? order.status : "pending";
        const statusLabel = STATUS_LABELS[statusKey];
        const paymentMeta = order.razorpayPaymentId
          ? `<p class="order-meta">Payment ID: <code>${escapeHtml(order.razorpayPaymentId)}</code></p>`
          : order.status === "failed" && order.failureReason
            ? `<p class="order-meta order-meta-error">${escapeHtml(order.failureReason)}</p>`
            : "";

        return `
    <div class="order-card">
      <div class="order-card-head">
        <div class="order-card-title">
          <h3>Order #${Number(order.id)}</h3>
          <span class="order-status-badge status-${statusKey}">${escapeHtml(statusLabel)}</span>
        </div>
        <button class="order-detail-btn btn-secondary" data-id="${Number(order.id)}">View order details ↗</button>
      </div>
      <p class="order-meta order-detail-summary" aria-live="polite" hidden></p>
      <p>Total: ₹${escapeHtml(formatPrice(order.total))}</p>
      ${paymentMeta}
      <ul>
        ${order.items
          .map(
            (item) =>
              `<li>${escapeHtml(item.name)} x ${Number(item.quantity)} — ₹${escapeHtml(formatPrice(item.price * item.quantity))}</li>`,
          )
          .join("")}
      </ul>
    </div>
  `;
      },
    )
    .join("");
}

document.addEventListener("DOMContentLoaded", loadOrders);

document.addEventListener("click", async (event) => {
  const button = event.target.closest(".order-detail-btn");
  if (!button) return;
  const card = button.closest(".order-card");
  const detailEl = card?.querySelector(".order-detail-summary");
  button.disabled = true;
  const res = await apiRequest(`/orders/${encodeURIComponent(button.dataset.id)}`);
  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }
  button.disabled = false;
  if (!detailEl) return;
  detailEl.hidden = false;
  if (!res.ok) {
    detailEl.classList.add("order-meta-error");
    detailEl.textContent = res.message || "Could not load order details. Try again.";
    return;
  }
  detailEl.classList.remove("order-meta-error");
  const statusLabel = STATUS_LABELS[res.order.status] || "Pending payment";
  const itemCount = res.order.items.reduce((n, item) => n + item.quantity, 0);
  detailEl.textContent = `Order #${res.order.id} · ${statusLabel} · ${itemCount} ${itemCount === 1 ? "item" : "items"} · ₹${formatPrice(res.order.total)}`;
});
