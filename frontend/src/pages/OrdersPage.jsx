import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ReceiptText, ArrowUpRight } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { buildLoginUrl, formatPrice } from "../lib/utils.js";
import { EmptyState } from "../components/EmptyState.jsx";
import { Reveal } from "@/components/motion/Reveal.jsx";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";

const STATUS_META = {
  paid: { label: "Paid", variant: "success" },
  pending: { label: "Pending payment", variant: "warning" },
  failed: { label: "Payment failed", variant: "destructive" },
  expired: { label: "Expired", variant: "secondary" },
  refunded: { label: "Refunded", variant: "lilac" },
};

export function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState({});
  const detailControllersRef = useRef(new Map());

  useEffect(() => {
    const controllers = detailControllersRef.current;
    return () => {
      controllers.forEach((controller) => controller.abort());
      controllers.clear();
    };
  }, []);

  useEffect(() => {
    document.title = "Your Orders — buyKaro.";
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate(buildLoginUrl("/orders"), { replace: true });
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    apiRequest("/orders", { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted || res.aborted) return;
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
      controller.abort();
    };
  }, [user, authLoading, navigate, showToast]);

  const loadOrderDetail = async (orderId) => {
    const prevController = detailControllersRef.current.get(orderId);
    if (prevController) prevController.abort();
    const controller = new AbortController();
    detailControllersRef.current.set(orderId, controller);

    setDetails((prev) => ({ ...prev, [orderId]: { loading: true } }));
    const res = await apiRequest(`/orders/${encodeURIComponent(orderId)}`, {
      signal: controller.signal,
    });
    if (detailControllersRef.current.get(orderId) === controller) {
      detailControllersRef.current.delete(orderId);
    }
    if (controller.signal.aborted || res.aborted) return;
    if (res.status === 401) return navigate(buildLoginUrl("/orders"), { replace: true });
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
      <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        The good things you picked
      </span>
      <h1 className="my-3 text-4xl text-foreground md:text-5xl">
        Your <em>orders.</em>
      </h1>
      <p className="mb-8 text-sm text-muted-foreground">
        Revisit your favourites and track every order.
      </p>

      {loading ? (
        <div className="space-y-4">
          <div className="h-36 animate-pulse rounded-xl bg-secondary" />
          <div className="h-36 animate-pulse rounded-xl bg-secondary" />
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          message="You haven't placed any orders yet."
          action={
            <Button asChild className="[&_svg]:size-3.5">
              <Link to="/shop">
                <span>Start shopping</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order, index) => {
            const meta = STATUS_META[order.status] || STATUS_META.pending;
            const detail = details[order.id];

            return (
              <Reveal key={order.id} delay={Math.min(index * 0.04, 0.16)} duration={0.35} y={20}>
                <Card className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-base font-semibold leading-none text-foreground">
                        Order #{Number(order.id)}
                      </h3>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="pill"
                      disabled={detail?.loading}
                      aria-label={
                        detail?.loading
                          ? `Loading details for order #${Number(order.id)}`
                          : `View order details for order #${Number(order.id)}`
                      }
                      onClick={() => loadOrderDetail(order.id)}
                      className="h-8 px-3.5 [&_svg]:size-3.5"
                    >
                      <span>{detail?.loading ? "Loading..." : "View order details"}</span>
                      {!detail?.loading && <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />}
                    </Button>
                  </div>

                  {detail?.text && (
                    <p aria-live="polite" className="mt-2.5 text-xs text-muted-foreground">
                      {detail.text}
                    </p>
                  )}
                  {detail?.error && (
                    <p aria-live="polite" className="mt-2.5 text-xs text-[var(--danger-text)]">
                      {detail.error}
                    </p>
                  )}

                  <p className="mt-3 text-sm font-medium text-foreground">
                    Total: ₹{formatPrice(order.total)}
                  </p>

                  {order.razorpayPaymentId && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Payment ID: <code className="rounded bg-secondary px-1.5 py-0.5">{order.razorpayPaymentId}</code>
                    </p>
                  )}
                  {order.refundId && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Refund ID: <code className="rounded bg-secondary px-1.5 py-0.5">{order.refundId}</code>
                    </p>
                  )}
                  {(order.status === "failed" || order.status === "expired" || order.status === "refunded") &&
                    order.failureReason && (
                      <p className="mt-1 text-xs text-[var(--danger-text)]">{order.failureReason}</p>
                    )}

                  <ul className="mt-4 divide-y divide-[var(--border-soft)] border-t border-[var(--border-soft)] pt-2 text-sm text-muted-foreground">
                    {order.items.map((item, idx) => (
                      <li key={`${item.id}-${idx}`} className="flex justify-between py-2">
                        <span>
                          {item.name} × {Number(item.quantity)}
                        </span>
                        <span className="text-foreground">
                          ₹{formatPrice(item.price * item.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
