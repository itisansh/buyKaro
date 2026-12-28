import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PackageOpen, Trash2 } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { loadRazorpayScript } from "../lib/razorpay.js";
import { buildLoginUrl, createIdempotencyKey, formatPrice } from "../lib/utils.js";
import { EmptyState } from "../components/EmptyState.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";
import { useToast } from "../context/ToastContext.jsx";

export function CartPage() {
  const { user, loading: authLoading } = useAuth();
  const { items, loading: cartLoading, refreshCart, updateItem, removeItem } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [cartReady, setCartReady] = useState(false);
  const [busyRowId, setBusyRowId] = useState(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const idempotencyKeyRef = useRef(null);

  useEffect(() => {
    document.title = "Your Cart — buyKaro.";
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate(buildLoginUrl("/cart"), { replace: true });
      return;
    }
    refreshCart().then((res) => {
      if (res.status === 401) navigate(buildLoginUrl("/cart"), { replace: true });
      else setCartReady(true);
    });
  }, [user, authLoading, refreshCart, navigate]);

  // Reset checkout idempotency key whenever cart contents change.
  const cartSignature = useMemo(
    () => items.map((i) => `${i.id}:${i.quantity}:${i.price}`).join("|"),
    [items],
  );
  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [cartSignature]);

  const { total, hasIssues } = useMemo(() => {
    let sum = 0;
    let issues = false;
    for (const item of items) {
      const isUnavailable = item.available === false;
      const isOutOfStock = !isUnavailable && item.stock === 0;
      const exceedsStock = !isUnavailable && item.stock > 0 && item.quantity > item.stock;
      if (isUnavailable || isOutOfStock || exceedsStock) issues = true;
      if (!isUnavailable) sum += item.price * item.quantity;
    }
    return { total: sum, hasIssues: issues };
  }, [items]);

  const handleQuantityChange = async (itemId, rawValue) => {
    const qty = Number(rawValue);
    if (!Number.isSafeInteger(qty) || qty < 1 || busyRowId !== null) return;
    setBusyRowId(itemId);
    const res = await updateItem(itemId, qty);
    setBusyRowId(null);
    if (res.status === 401) return navigate(buildLoginUrl("/cart"));
    if (!res.ok) {
      showToast(res.message || "Could not update quantity.", "error");
      refreshCart();
    }
  };

  const handleRemove = async (itemId) => {
    if (busyRowId !== null) return;
    setBusyRowId(itemId);
    const res = await removeItem(itemId);
    setBusyRowId(null);
    if (res.status === 401) return navigate(buildLoginUrl("/cart"));
    if (!res.ok) {
      showToast(res.message || "Could not remove item.", "error");
      refreshCart();
    }
  };

  const markPaymentFailed = async (razorpayOrderId, reason) => {
    if (!razorpayOrderId) return;
    await apiRequest("/orders/razorpay/failed", {
      method: "POST",
      body: { razorpay_order_id: razorpayOrderId, reason },
    });
  };

  const handleCheckout = async () => {
    if (checkingOut || !cartReady || items.length === 0 || hasIssues) return;
    setCheckingOut(true);

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey();
    }

    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded) {
      showToast("Could not load Razorpay Checkout. Your cart is still intact — please try again.", "error");
      setCheckingOut(false);
      return;
    }

    const res = await apiRequest("/orders/razorpay/create", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKeyRef.current },
      body: { idempotencyKey: idempotencyKeyRef.current },
    });

    if (res.status === 401) {
      navigate(buildLoginUrl("/cart"));
      return;
    }

    if (!res.ok) {
      showToast(res.message || "Could not start payment.", "error");
      await refreshCart();
      setCheckingOut(false);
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
          const verifyRes = await apiRequest("/orders/razorpay/verify", {
            method: "POST",
            body: {
              razorpay_order_id: paymentResponse.razorpay_order_id,
              razorpay_payment_id: paymentResponse.razorpay_payment_id,
              razorpay_signature: paymentResponse.razorpay_signature,
            },
          });

          if (verifyRes.ok) {
            idempotencyKeyRef.current = null;
            await refreshCart();
            showToast(verifyRes.message || "Payment verified! Order placed successfully.", "success");
            navigate("/orders");
            return;
          }

          // Double-charge guard: poll order status before ever re-enabling Pay.
          const statusRes = await apiRequest(`/orders/${encodeURIComponent(res.orderObj.id)}`);
          const serverStatus = statusRes.ok ? statusRes.order?.status : null;

          if (serverStatus === "paid") {
            idempotencyKeyRef.current = null;
            await refreshCart();
            showToast("Payment confirmed! Redirecting to your orders.", "success");
            navigate("/orders");
            return;
          }

          if (!serverStatus || serverStatus === "pending") {
            showToast(
              "Payment received — confirming your order. Check your Orders page before paying again.",
              "info",
              5000,
            );
            setTimeout(() => navigate("/orders"), 2000);
            return;
          }

          // Server explicitly confirmed failed / expired / refunded.
          idempotencyKeyRef.current = null;
          showToast(verifyRes.message || "Payment could not be completed.", "error");
          await refreshCart();
          setCheckingOut(false);
        },
        modal: {
          ondismiss: async () => {
            if (paymentCompleted) return;
            if (!paymentFailed) {
              await markPaymentFailed(res.razorpayOrder.id, "Payment cancelled by user.");
              idempotencyKeyRef.current = null;
              showToast("Payment cancelled. Your cart is still intact.", "info");
            }
            setCheckingOut(false);
          },
        },
      });

      rzp.on("payment.failed", async (resp) => {
        if (paymentCompleted) return;
        paymentFailed = true;
        idempotencyKeyRef.current = null;
        const reason = resp?.error?.description || "Payment failed.";
        await markPaymentFailed(res.razorpayOrder.id, reason);
        showToast(`Payment failed: ${reason} Close the payment window to try again.`, "error");
      });

      rzp.open();
    } catch (err) {
      await markPaymentFailed(res.razorpayOrder?.id, err?.message || "Could not open Razorpay Checkout.");
      idempotencyKeyRef.current = null;
      showToast("Could not open Razorpay Checkout. Your cart is still intact — please try again.", "error");
      setCheckingOut(false);
    }
  };

  return (
    <div>
      <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
        Your everyday finds
      </span>
      <h1 className="my-3 text-4xl text-[var(--text)] md:text-5xl">
        Your shopping <em>bag.</em>
      </h1>
      <p className="mb-8 text-sm text-[var(--text-muted)]">A few good things, all in one place.</p>

      {!cartReady && (authLoading || cartLoading) ? (
        <div className="h-44 animate-pulse rounded-xl bg-[var(--surface-alt)]" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={PackageOpen}
          message="Your cart is empty."
          action={
            <Link
              to="/shop"
              className="rounded-md border border-[#292923] bg-[#eacbf9] px-5 py-2.5 text-xs font-semibold text-[#292923] hover:bg-[#dfb4f3]"
            >
              Browse collection ↗
            </Link>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border)] bg-[var(--surface-alt)] text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                <tr>
                  <th className="px-5 py-4">Product</th>
                  <th className="px-5 py-4">Price</th>
                  <th className="px-5 py-4">Quantity</th>
                  <th className="px-5 py-4">Subtotal</th>
                  <th className="px-5 py-4 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {items.map((item) => {
                  const isUnavailable = item.available === false;
                  const isOutOfStock = !isUnavailable && item.stock === 0;
                  const exceedsStock = !isUnavailable && item.stock > 0 && item.quantity > item.stock;
                  const rowBusy = busyRowId === item.id;
                  const subtotal = isUnavailable ? 0 : item.price * item.quantity;

                  return (
                    <tr key={item.id} className={isUnavailable ? "opacity-70" : ""}>
                      <td className="px-5 py-4 font-medium text-[var(--text)]">
                        <div>{item.name}</div>
                        {isUnavailable && (
                          <span className="text-xs text-[var(--danger-text)]">
                            Unavailable — removed from store
                          </span>
                        )}
                        {isOutOfStock && (
                          <span className="text-xs text-[var(--danger-text)]">Out of stock</span>
                        )}
                        {exceedsStock && (
                          <span className="text-xs text-[var(--warning-text)]">
                            Only {Number(item.stock)} left in stock
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-[var(--text-muted)]">
                        {isUnavailable ? "—" : `₹${formatPrice(item.price)}`}
                      </td>
                      <td className="px-5 py-4">
                        <div className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)]">
                          <button
                            type="button"
                            disabled={isUnavailable || isOutOfStock || rowBusy || checkingOut || item.quantity <= 1}
                            aria-label={`Decrease quantity for ${item.name}`}
                            onClick={() => handleQuantityChange(item.id, item.quantity - 1)}
                            className="flex h-9 w-9 items-center justify-center text-base font-medium text-[var(--text)] hover:bg-[var(--surface-alt)] disabled:opacity-40"
                          >
                            −
                          </button>
                          <span
                            aria-label={`Quantity for ${item.name}`}
                            className="min-w-[2.25rem] px-2 text-center text-sm font-medium text-[var(--text)]"
                          >
                            {Number(item.quantity)}
                          </span>
                          <button
                            type="button"
                            disabled={
                              isUnavailable ||
                              isOutOfStock ||
                              rowBusy ||
                              checkingOut ||
                              item.quantity >= Number(item.stock)
                            }
                            aria-label={`Increase quantity for ${item.name}`}
                            onClick={() => handleQuantityChange(item.id, item.quantity + 1)}
                            className="flex h-9 w-9 items-center justify-center text-base font-medium text-[var(--text)] hover:bg-[var(--surface-alt)] disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="px-5 py-4 font-medium text-[var(--text)]">
                        {isUnavailable ? "Unavailable" : `₹${formatPrice(subtotal)}`}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          disabled={rowBusy || checkingOut}
                          onClick={() => handleRemove(item.id)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-1.5 text-xs font-medium text-[var(--danger-text)] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {rowBusy ? "Removing..." : "Remove"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-col items-end justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] p-6 sm:flex-row sm:items-center">
        <p className="text-lg font-medium text-[var(--text)]">
          Total: <span className="font-semibold">₹{formatPrice(total)}</span>
        </p>
        <button
          type="button"
          id="checkout-btn"
          disabled={!cartReady || items.length === 0 || hasIssues || checkingOut}
          onClick={handleCheckout}
          className="rounded-md border border-[#292923] bg-[#eacbf9] px-7 py-3 text-sm font-semibold text-[#292923] transition-colors hover:bg-[#dfb4f3] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {checkingOut ? "Processing..." : "Pay with Razorpay"}
        </button>
      </div>
    </div>
  );
}
