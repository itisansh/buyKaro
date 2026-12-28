import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { ShoppingBag, Trash2, Minus, Plus, ArrowUpRight } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { loadRazorpayScript } from "../lib/razorpay.js";
import { buildLoginUrl, createIdempotencyKey, formatPrice } from "../lib/utils.js";
import { EmptyState } from "../components/EmptyState.jsx";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { SPRING_POP } from "@/animations/motionTokens.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

function AnimatedRupeeTotal({ value, reducedMotion }) {
  const [display, setDisplay] = useState(() => ({
    value,
    showDecimals: Number.isFinite(value) && !Number.isInteger(value),
  }));
  const currentRef = useRef(value);

  useEffect(() => {
    if (reducedMotion || !Number.isFinite(value)) {
      currentRef.current = value;
      setDisplay({
        value,
        showDecimals: Number.isFinite(value) && !Number.isInteger(value),
      });
      return undefined;
    }

    const from = Number.isFinite(currentRef.current) ? currentRef.current : 0;
    const to = value;
    const hasDecimals = !Number.isInteger(from) || !Number.isInteger(to);
    if (Math.abs(to - from) < 0.005) {
      currentRef.current = to;
      setDisplay({ value: to, showDecimals: !Number.isInteger(to) });
      return undefined;
    }

    const duration = 250;
    const start = performance.now();
    let rafId = 0;

    const tick = (now) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const interpolated = from + (to - from) * eased;
      const next = progress >= 1 ? to : hasDecimals ? interpolated : Math.round(interpolated);
      currentRef.current = next;
      setDisplay({ value: next, showDecimals: hasDecimals });
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, reducedMotion]);

  const formatted = Number.isFinite(display.value)
    ? display.value.toLocaleString("en-IN", {
        minimumFractionDigits: display.showDecimals ? 2 : 0,
        maximumFractionDigits: display.showDecimals ? 2 : 0,
      })
    : formatPrice(display.value);

  return <span className="font-semibold tabular-nums">₹{formatted}</span>;
}

const qtyVariants = {
  enter: (direction) => ({
    y: direction >= 0 ? 12 : -12,
    opacity: 0,
  }),
  center: {
    y: 0,
    opacity: 1,
  },
  exit: (direction) => ({
    y: direction >= 0 ? -12 : 12,
    opacity: 0,
  }),
};

function QtyNumber({ value, direction, reducedMotion }) {
  const isPresent = useIsPresent();
  return (
    <motion.span
      custom={direction}
      variants={qtyVariants}
      initial={reducedMotion ? false : "enter"}
      animate="center"
      exit={reducedMotion ? undefined : "exit"}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      aria-hidden={!isPresent ? true : undefined}
      className="inline-block"
    >
      {Number(value)}
    </motion.span>
  );
}

export function CartPage() {
  const { user, loading: authLoading } = useAuth();
  const { items, loading: cartLoading, refreshCart, updateItem, removeItem } = useCart();
  const { showToast } = useToast();
  const { prefersReducedMotion } = useDeviceCapabilities();
  const navigate = useNavigate();

  const [cartReady, setCartReady] = useState(false);
  const [busyRowId, setBusyRowId] = useState(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [qtyDirections, setQtyDirections] = useState({});
  const idempotencyKeyRef = useRef(null);
  const mountedRef = useRef(true);
  const pendingRedirectRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pendingRedirectRef.current) {
        clearTimeout(pendingRedirectRef.current);
        pendingRedirectRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    document.title = "Your Cart — buyKaro.";
  }, []);

  useEffect(() => {
    if (authLoading) return undefined;
    if (!user) {
      navigate(buildLoginUrl("/cart"), { replace: true });
      return undefined;
    }
    let cancelled = false;
    refreshCart().then((res) => {
      if (cancelled) return;
      if (res.status === 401) navigate(buildLoginUrl("/cart"), { replace: true });
      else setCartReady(true);
    });
    return () => {
      cancelled = true;
    };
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

  const handleQuantityChange = async (itemId, rawValue, direction = 1) => {
    const qty = Number(rawValue);
    if (!Number.isSafeInteger(qty) || qty < 1 || busyRowId !== null) return;
    setQtyDirections((prev) => ({ ...prev, [itemId]: direction }));
    setBusyRowId(itemId);
    const res = await updateItem(itemId, qty);
    if (!mountedRef.current) return;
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
    if (!mountedRef.current) return;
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
    if (!mountedRef.current) return;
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
    if (!mountedRef.current) return;

    if (res.status === 401) {
      navigate(buildLoginUrl("/cart"));
      return;
    }

    if (!res.ok) {
      showToast(res.message || "Could not start payment.", "error");
      await refreshCart();
      if (!mountedRef.current) return;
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
            if (!mountedRef.current) return;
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
            if (!mountedRef.current) return;
            showToast("Payment confirmed! Redirecting to your orders.", "success");
            navigate("/orders");
            return;
          }

          if (!serverStatus || serverStatus === "pending") {
            if (!mountedRef.current) return;
            showToast(
              "Payment received — confirming your order. Check your Orders page before paying again.",
              "info",
              5000,
            );
            if (pendingRedirectRef.current) clearTimeout(pendingRedirectRef.current);
            pendingRedirectRef.current = setTimeout(() => {
              pendingRedirectRef.current = null;
              if (mountedRef.current) navigate("/orders");
            }, 2000);
            return;
          }

          // Server explicitly confirmed failed / expired / refunded.
          idempotencyKeyRef.current = null;
          if (!mountedRef.current) return;
          showToast(verifyRes.message || "Payment could not be completed.", "error");
          await refreshCart();
          if (!mountedRef.current) return;
          setCheckingOut(false);
        },
        modal: {
          ondismiss: async () => {
            if (paymentCompleted) return;
            if (!paymentFailed) {
              await markPaymentFailed(res.razorpayOrder.id, "Payment cancelled by user.");
              idempotencyKeyRef.current = null;
              if (!mountedRef.current) return;
              showToast("Payment cancelled. Your cart is still intact.", "info");
            }
            if (!mountedRef.current) return;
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
        if (!mountedRef.current) return;
        showToast(`Payment failed: ${reason} Close the payment window to try again.`, "error");
      });

      rzp.open();
    } catch (err) {
      await markPaymentFailed(res.razorpayOrder?.id, err?.message || "Could not open Razorpay Checkout.");
      idempotencyKeyRef.current = null;
      if (!mountedRef.current) return;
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
        <div className="h-44 animate-pulse rounded-xl bg-secondary" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          message="Your cart is empty."
          action={
            <Button asChild className="[&_svg]:size-3.5">
              <Link to="/shop">
                <span>Browse collection</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          }
        />
      ) : (
        <>
        <Card className="overflow-hidden">
          <div role="table" aria-label="Shopping cart items" className="w-full text-left text-sm">
            <div role="rowgroup">
              <div
                role="row"
                className="hidden border-b border-border bg-secondary px-5 py-4 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,0.9fr)_120px] md:items-center md:gap-4"
              >
                <span role="columnheader">Product</span>
                <span role="columnheader">Price</span>
                <span role="columnheader">Quantity</span>
                <span role="columnheader">Subtotal</span>
                <span role="columnheader" className="text-right">
                  <span className="sr-only">Actions</span>
                </span>
              </div>
            </div>

            <div role="rowgroup">
              <AnimatePresence>
                {items.map((item, index) => {
                  const isUnavailable = item.available === false;
                  const isOutOfStock = !isUnavailable && item.stock === 0;
                  const exceedsStock = !isUnavailable && item.stock > 0 && item.quantity > item.stock;
                  const rowBusy = busyRowId === item.id;
                  const subtotal = isUnavailable ? 0 : item.price * item.quantity;
                  const qtyDirection = qtyDirections[item.id] ?? 1;

                  return (
                    <motion.div
                      key={item.id}
                      role="row"
                      initial={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, y: 12 }
                      }
                      animate={{ opacity: isUnavailable ? 0.7 : 1, y: 0, height: "auto" }}
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0, transition: { duration: 0.15 } }
                          : {
                              opacity: 0,
                              height: 0,
                              transition: {
                                height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                                opacity: { duration: 0.16 },
                              },
                            }
                      }
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.18 }
                          : {
                              opacity: { duration: 0.26, delay: Math.min(index * 0.04, 0.16) },
                              y: { duration: 0.32, delay: Math.min(index * 0.04, 0.16), ease: [0.22, 1, 0.36, 1] },
                            }
                      }
                      className="group overflow-hidden"
                    >
                      <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-soft)] px-5 py-4 group-first:border-t-0 md:grid-cols-[minmax(0,2fr)_minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,0.9fr)_120px] md:items-center md:gap-4">
                        <div role="cell" className="min-w-0 break-words font-medium text-foreground">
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
                        </div>

                        <div role="cell" className="flex items-center justify-between text-muted-foreground md:block">
                          <span aria-hidden="true" className="text-[11px] uppercase tracking-wider md:hidden">Price</span>
                          <span>{isUnavailable ? "—" : `₹${formatPrice(item.price)}`}</span>
                        </div>

                        <div role="cell" className="flex items-center justify-between md:block">
                          <span aria-hidden="true" className="text-[11px] uppercase tracking-wider text-muted-foreground md:hidden">
                            Quantity
                          </span>
                          <div className="inline-flex items-center overflow-hidden rounded-lg border border-border bg-background">
                            <motion.div
                              whileTap={
                                prefersReducedMotion || isUnavailable || isOutOfStock || rowBusy || checkingOut || item.quantity <= 1
                                  ? undefined
                                  : { scale: 0.86 }
                              }
                              transition={SPRING_POP}
                            >
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={isUnavailable || isOutOfStock || rowBusy || checkingOut || item.quantity <= 1}
                                aria-label={`Decrease quantity for ${item.name}`}
                                onClick={() => handleQuantityChange(item.id, item.quantity - 1, -1)}
                                className="h-9 w-9 rounded-none [&_svg]:size-3.5"
                              >
                                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </motion.div>

                            <span
                              role="status"
                              aria-live="polite"
                              className="relative inline-flex h-9 min-w-[2.25rem] items-center justify-center overflow-hidden px-2 text-center text-sm font-medium leading-none text-foreground tabular-nums"
                            >
                              <span className="sr-only">Quantity for {item.name}: </span>
                              <AnimatePresence mode="popLayout" initial={false} custom={qtyDirection}>
                                <QtyNumber
                                  key={Number(item.quantity)}
                                  value={item.quantity}
                                  direction={qtyDirection}
                                  reducedMotion={prefersReducedMotion}
                                />
                              </AnimatePresence>
                            </span>

                            <motion.div
                              whileTap={
                                prefersReducedMotion ||
                                isUnavailable ||
                                isOutOfStock ||
                                rowBusy ||
                                checkingOut ||
                                item.quantity >= Number(item.stock)
                                  ? undefined
                                  : { scale: 0.86 }
                              }
                              transition={SPRING_POP}
                            >
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={
                                  isUnavailable ||
                                  isOutOfStock ||
                                  rowBusy ||
                                  checkingOut ||
                                  item.quantity >= Number(item.stock)
                                }
                                aria-label={`Increase quantity for ${item.name}`}
                                onClick={() => handleQuantityChange(item.id, item.quantity + 1, 1)}
                                className="h-9 w-9 rounded-none [&_svg]:size-3.5"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </motion.div>
                          </div>
                        </div>

                        <div role="cell" className="flex items-center justify-between font-medium text-foreground md:block">
                          <span aria-hidden="true" className="text-[11px] uppercase tracking-wider text-muted-foreground md:hidden">
                            Subtotal
                          </span>
                          <span className="tabular-nums">
                            {isUnavailable ? "Unavailable" : `₹${formatPrice(subtotal)}`}
                          </span>
                        </div>

                        <div role="cell" className="flex justify-end">
                          <motion.div
                            whileTap={prefersReducedMotion || rowBusy || checkingOut ? undefined : { scale: 0.94 }}
                            transition={SPRING_POP}
                          >
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={rowBusy || checkingOut}
                              aria-label={`Remove ${item.name} from cart`}
                              onClick={() => handleRemove(item.id)}
                              className="gap-1.5 [&_svg]:size-3.5"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{rowBusy ? "Removing..." : "Remove"}</span>
                            </Button>
                          </motion.div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        </Card>

        <Card className="mt-6 flex flex-col items-end justify-between gap-4 bg-secondary p-6 sm:flex-row sm:items-center">
          <p className="text-lg font-medium text-foreground">
            Total: <AnimatedRupeeTotal value={total} reducedMotion={prefersReducedMotion} />
          </p>
          <motion.div
            whileTap={
              prefersReducedMotion || !cartReady || items.length === 0 || hasIssues || checkingOut
                ? undefined
                : { scale: 0.96 }
            }
            transition={SPRING_POP}
          >
            <Button
              type="button"
              id="checkout-btn"
              size="lg"
              disabled={!cartReady || items.length === 0 || hasIssues || checkingOut}
              onClick={handleCheckout}
            >
              {checkingOut ? "Processing..." : "Pay with Razorpay"}
            </Button>
          </motion.div>
        </Card>
        </>
      )}
    </div>
  );
}
