import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ReceiptText } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { buildLoginUrl, formatPrice } from "../lib/utils.js";
import { EmptyState } from "../components/EmptyState.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";

const STATUS_META = {
  paid: { label: "Paid", className: "bg-[var(--success-bg)] text-[var(--success-text)]" },
  pending: { label: "Pending payment", className: "bg-[var(--warning-bg)] text-[var(--warning-text)]" },
  failed: { label: "Payment failed", className: "bg-[var(--danger-bg)] text-[var(--danger-text)]" },
  expired: { label: "Expired", className: "bg-[var(--surface-alt)] text-[var(--text-muted)]" },
  refunded: { label: "Refunded", className: "bg-[var(--lilac-soft)] text-[var(--ink)]" },
};

export function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState({});

  useEffect(() => {
    document.title = "Your Orders — buyKaro.";
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate(buildLoginUrl("/orders"), { replace: true });
      return;
    }

    let active = true;
    setLoading(true);
    apiRequest("/orders").then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.status === 401) {
        navigate(buildLoginUrl("/orders"), { replace: true });
        return;
      }
      if (!res.ok) {
        showToast(res.message || "Could not load orders.", "error");
        return;
      }
      setOrders(Array.isArray(res.userOrders) ? res.userOrders : []);
    });

    return () => {
      active = false;
    };
  }, [user, authLoading, navigate, showToast]);

  const loadOrderDetail = async (orderId) => {
    setDetails((prev) => ({ ...prev, [orderId]: { loading: true } }));
    const res = await apiRequest(`/orders/${encodeURIComponent(orderId)}`);
    if (res.status === 401) return navigate(buildLoginUrl("/orders"));
    if (!res.ok) {
      setDetails((prev) => ({
        ...prev,
        [orderId]: { error: res.message || "Could not load order details." },
      }));
      return;
    }
    const order = res.order;
    const statusLabel = STATUS_META[order.status]?.label || "Pending payment";
    const itemCount = order.items.reduce((n, item) => n + item.quantity, 0);
    setDetails((prev) => ({
      ...prev,
      [orderId]: {
        text: `Order #${order.id} · ${statusLabel} · ${itemCount} ${itemCount === 1 ? "item" : "items"} · ₹${formatPrice(order.total)}`,
      },
    }));
  };

  return (
    <div>
      <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
        The good things you picked
      </span>
      <h1 className="my-3 text-4xl text-[var(--text)] md:text-5xl">
        Your <em>orders.</em>
      </h1>
      <p className="mb-8 text-sm text-[var(--text-muted)]">
        Revisit your favourites and track every order.
      </p>

      {loading ? (
        <div className="space-y-4">
          <div className="h-36 animate-pulse rounded-xl bg-[var(--surface-alt)]" />
          <div className="h-36 animate-pulse rounded-xl bg-[var(--surface-alt)]" />
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          message="You haven't placed any orders yet."
          action={
            <Link
              to="/shop"
              className="rounded-md border border-[#292923] bg-[#eacbf9] px-5 py-2.5 text-xs font-semibold text-[#292923]"
            >
              Start shopping ↗
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const meta = STATUS_META[order.status] || STATUS_META.pending;
            const detail = details[order.id];

            return (
              <article
                key={order.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-base font-semibold text-[var(--text)]">
                      Order #{Number(order.id)}
                    </h3>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${meta.className}`}>
                      {meta.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={detail?.loading}
                    onClick={() => loadOrderDetail(order.id)}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface-alt)] px-3.5 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                  >
                    {detail?.loading ? "Loading..." : "View order details ↗"}
                  </button>
                </div>

                {detail?.text && (
                  <p aria-live="polite" className="mt-2.5 text-xs text-[var(--text-muted)]">
                    {detail.text}
                  </p>
                )}
                {detail?.error && (
                  <p aria-live="polite" className="mt-2.5 text-xs text-[var(--danger-text)]">
                    {detail.error}
                  </p>
                )}

                <p className="mt-3 text-sm font-medium text-[var(--text)]">
                  Total: ₹{formatPrice(order.total)}
                </p>

                {order.razorpayPaymentId && (
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Payment ID: <code className="rounded bg-[var(--surface-alt)] px-1.5 py-0.5">{order.razorpayPaymentId}</code>
                  </p>
                )}
                {order.refundId && (
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Refund ID: <code className="rounded bg-[var(--surface-alt)] px-1.5 py-0.5">{order.refundId}</code>
                  </p>
                )}
                {(order.status === "failed" || order.status === "expired" || order.status === "refunded") &&
                  order.failureReason && (
                    <p className="mt-1 text-xs text-[var(--danger-text)]">{order.failureReason}</p>
                  )}

                <ul className="mt-4 divide-y divide-[var(--border-soft)] border-t border-[var(--border-soft)] pt-2 text-sm text-[var(--text-muted)]">
                  {order.items.map((item, idx) => (
                    <li key={`${item.id}-${idx}`} className="flex justify-between py-2">
                      <span>
                        {item.name} × {Number(item.quantity)}
                      </span>
                      <span className="text-[var(--text)]">
                        ₹{formatPrice(item.price * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
