import { apiRequest } from "./api.js";
import { showToast } from "./toast.js";
import { escapeHtml } from "./escape.js";

function formatPrice(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  return num.toFixed(2).replace(/\.00$/, "");
}

async function loadCart() {
  const res = await apiRequest("/cart");
  const tbody = document.getElementById("cart-items");
  const emptyMsg = document.getElementById("cart-empty-message");
  const totalSpan = document.getElementById("cart-total");

  if (res.status === 401) {
    window.location.href = "/login";
    return false;
  }

  if (!res.ok) { showToast(res.message || "Could not load your cart.", "error"); return false; }
  const checkoutBtn = document.getElementById("checkout-btn");
  if (!res.cart || res.cart.length === 0) {
    checkoutBtn.disabled = true;
    tbody.innerHTML = "";
    emptyMsg.style.display = "flex";
    totalSpan.textContent = "0";
    return true;
  }

  emptyMsg.style.display = "none";

  let total = 0;
  let hasIssues = false;
  tbody.innerHTML = res.cart
    .map((item) => {
      const isUnavailable = item.available === false;
      const isOutOfStock = !isUnavailable && item.stock === 0;
      const exceedsStock = !isUnavailable && item.stock > 0 && item.quantity > item.stock;
      if (isUnavailable || isOutOfStock || exceedsStock) hasIssues = true;

      const subtotal = isUnavailable ? 0 : item.price * item.quantity;
      if (!isUnavailable) total += subtotal;

      let statusNote = "";
      if (isUnavailable) statusNote = `<span class="cart-item-note">Unavailable — removed from store</span>`;
      else if (isOutOfStock) statusNote = `<span class="cart-item-note">Out of stock</span>`;
      else if (exceedsStock) statusNote = `<span class="cart-item-note">Only ${Number(item.stock)} left in stock</span>`;

      return `
      <tr class="${isUnavailable ? "cart-row-unavailable" : ""}">
        <td data-label="Product">${escapeHtml(item.name)}${statusNote}</td>
        <td data-label="Price">${isUnavailable ? "—" : `₹${escapeHtml(formatPrice(item.price))}`}</td>
        <td data-label="Quantity">
          <input type="number" class="qty-input" data-id="${Number(item.id)}"
                 value="${Number(item.quantity)}" min="1" max="${Math.max(1, Number(item.stock) || 1)}" ${isUnavailable || isOutOfStock ? "disabled" : ""}>
        </td>
        <td data-label="Subtotal">${isUnavailable ? "Unavailable" : `₹${formatPrice(subtotal)}`}</td>
        <td data-label=""><button class="remove-btn" data-id="${Number(item.id)}">Remove</button></td>
      </tr>
    `;
    })
    .join("");

  totalSpan.textContent = formatPrice(total);
  checkoutBtn.disabled = hasIssues;

  document.querySelectorAll(".qty-input").forEach((input) => {
    input.addEventListener("change", () =>
      updateQuantity(input.dataset.id, input.value),
    );
  });

  document.querySelectorAll(".remove-btn").forEach((btn) => {
    btn.addEventListener("click", () => removeItem(btn.dataset.id));
  });
  return true;
}

async function updateQuantity(itemId, quantity) {
  const res = await apiRequest("/cart/update", "PUT", {
    itemId: Number(itemId),
    quantity: Number(quantity),
  });

  if (!res.ok) {
    showToast(res.message || "Could not update quantity.", "error");
  }
  loadCart();
}

async function removeItem(itemId) {
  const res = await apiRequest(`/cart/remove/${itemId}`, "DELETE");

  if (!res.ok) {
    showToast(res.message || "Could not remove item.", "error");
  }
  loadCart();
}

async function markPaymentFailed(razorpayOrderId, reason) {
  if (!razorpayOrderId) return;
  await apiRequest("/orders/razorpay/failed", "POST", {
    razorpay_order_id: razorpayOrderId,
    reason,
  });
}

async function checkout() {
  const button = document.getElementById("checkout-btn");
  button.disabled = true;

  const res = await apiRequest("/orders/razorpay/create", "POST");
  if (res.status === 401) {
    window.location.href = "/login";
    return;
  }

  if (!res.ok) {
    showToast(res.message || "Could not start payment.", "error");
    const loaded = await loadCart();
    if (!loaded) button.disabled = false;
    return;
  }

  if (typeof window.Razorpay !== "function") {
    await markPaymentFailed(res.razorpayOrder?.id, "Razorpay Checkout failed to load.");
    showToast("Could not load Razorpay Checkout. Your cart is still intact — please try again.", "error");
    button.disabled = false;
    return;
  }

  let paymentCompleted = false;
  let paymentFailed = false;
  try {
    const rzp = new window.Razorpay({
      key: res.keyId,
      amount: res.razorpayOrder.amount,
      currency: res.razorpayOrder.currency,
      name: "buyKaro.",
      description: `Order #${res.orderObj.id}`,
      order_id: res.razorpayOrder.id,
      theme: { color: "#292923" },
      handler: async (paymentResponse) => {
        paymentCompleted = true;
        const verifyRes = await apiRequest("/orders/razorpay/verify", "POST", {
          razorpay_order_id: paymentResponse.razorpay_order_id,
          razorpay_payment_id: paymentResponse.razorpay_payment_id,
          razorpay_signature: paymentResponse.razorpay_signature,
        });

        if (verifyRes.ok) {
          showToast(verifyRes.message || "Payment verified! Order placed successfully.", "success");
          setTimeout(() => {
            window.location.href = "/orders";
          }, 700);
        } else {
          showToast(verifyRes.message || "Payment verification failed. Your cart is intact.", "error");
          const loaded = await loadCart();
          if (!loaded) button.disabled = false;
        }
      },
      modal: {
        ondismiss: async () => {
          if (paymentCompleted) return;
          if (!paymentFailed) {
            await markPaymentFailed(res.razorpayOrder.id, "Payment cancelled by user.");
            showToast("Payment cancelled. Your cart is still intact.", "info");
          }
          button.disabled = false;
        },
      },
    });

    rzp.on("payment.failed", async (resp) => {
      if (paymentCompleted) return;
      paymentFailed = true;
      const reason = resp?.error?.description || "Payment failed.";
      await markPaymentFailed(res.razorpayOrder.id, reason);
      showToast(`Payment failed: ${reason} Close the payment window to try again.`, "error");
    });

    rzp.open();
  } catch (err) {
    await markPaymentFailed(res.razorpayOrder?.id, err?.message || "Could not open Razorpay Checkout.");
    showToast("Could not open Razorpay Checkout. Your cart is still intact — please try again.", "error");
    button.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadCart();
  document.getElementById("checkout-btn").addEventListener("click", checkout);
});
