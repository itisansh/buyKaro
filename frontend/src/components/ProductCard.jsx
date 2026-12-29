import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Loader2, ShoppingBag } from "lucide-react";
import { SafeImage } from "./SafeImage.jsx";
import { TiltCard } from "@/components/motion/TiltCard.jsx";
import SnowCap from "@/components/motion/SnowCap.jsx";
import { Button } from "@/components/ui/button";
import { useCart } from "../context/CartContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useWeather } from "../context/WeatherContext.jsx";
import { useFlyToCart } from "@/animations/FlyToCartContext.jsx";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";
import { gsap } from "@/animations/gsapSetup.js";
import { buildLoginUrl, cn, formatPrice } from "../lib/utils.js";

const LOW_STOCK_THRESHOLD = 5;
const CARD_VIEWPORT = { once: true, amount: "some" };
const CARD_INITIAL = { opacity: 0, y: 28 };
const CARD_WHILE_IN_VIEW = { opacity: 1, y: 0 };
const CARD_EXIT = { opacity: 0, scale: 0.94 };
const CARD_REDUCED_EXIT = { opacity: 0 };
const CARD_REDUCED_TRANSITION = { duration: 0 };
const ADD_BURST_PALETTE = ["#eacbf9", "#ac6bd1", "#ffffef", "#dfb4f3", "#dbe2d1"];

export const ProductCard = memo(function ProductCard({ product, index = 0 }) {
  const { items, qtyById, addItem } = useCart();
  const { showToast } = useToast();
  const { reducedMotion, emitBurst } = useWeather();
  const { triggerFly } = useFlyToCart();
  const { prefersReducedMotion, isFinePointer } = useDeviceCapabilities();
  const navigate = useNavigate();
  const location = useLocation();

  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const imgRef = useRef(null);
  const addBtnRef = useRef(null);
  const recoilRef = useRef(null);
  const recoilDirRef = useRef(1);
  const addedTimerRef = useRef(null);
  const mountedRef = useRef(true);

  const isReducedMotion = prefersReducedMotion || reducedMotion;

  const { stock, outOfStock, lowStock, snowTargetId, productId } = useMemo(() => {
    const parsedStock = Number(product.stock);
    const isOut = !Number.isFinite(parsedStock) || parsedStock <= 0;
    return {
      stock: parsedStock,
      outOfStock: isOut,
      lowStock: !isOut && parsedStock <= LOW_STOCK_THRESHOLD,
      snowTargetId: String(product._id || product.id || product.slug || product.name),
      productId: Number(product.id),
    };
  }, [product._id, product.id, product.slug, product.name, product.stock]);

  const qtyInCart = useMemo(() => {
    if (qtyById instanceof Map) return qtyById.get(productId) || 0;
    if (!Array.isArray(items)) return 0;
    const match = items.find((item) => Number(item.id) === productId);
    return Number(match?.quantity) || 0;
  }, [qtyById, items, productId]);

  const maxInCart = !outOfStock && qtyInCart >= stock;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (addedTimerRef.current) {
        clearTimeout(addedTimerRef.current);
        addedTimerRef.current = null;
      }
      if (recoilRef.current) {
        gsap.killTweensOf(recoilRef.current);
      }
    };
  }, []);

  const handleSnowballRecoil = useCallback(
    (screenX) => {
      const el = recoilRef.current;
      if (!el || isReducedMotion) return;

      let dir = recoilDirRef.current;
      if (typeof screenX === "number") {
        const rect = el.getBoundingClientRect();
        dir = screenX >= rect.left + rect.width * 0.5 ? 1 : -1;
      } else {
        recoilDirRef.current = -recoilDirRef.current;
      }

      gsap.killTweensOf(el, "y,rotation");
      gsap.to(el, {
        y: 4,
        rotation: dir * 0.8,
        duration: 0.08,
        ease: "power2.out",
        onComplete: () => {
          if (!recoilRef.current) return;
          gsap.to(el, {
            y: 0,
            rotation: 0,
            duration: 0.36,
            ease: "elastic.out(1, 0.45)",
            clearProps: "transform",
          });
        },
      });
    },
    [isReducedMotion],
  );

  const handleAdd = useCallback(async () => {
    if (busy || outOfStock || maxInCart) return;
    setBusy(true);
    const res = await addItem(product.id);
    if (!mountedRef.current) return;
    setBusy(false);

    if (res.status === 401) {
      showToast("Please log in to add items to your cart.", "info");
      navigate(buildLoginUrl(`${location.pathname}${location.search}`));
      return;
    }

    if (res.ok === true) {
      showToast("Added to cart.", "success");
      setAdded(true);
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
      addedTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setAdded(false);
      }, 1400);
      const rect = addBtnRef.current?.getBoundingClientRect();
      if (rect && !isReducedMotion) {
        emitBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, {
          count: 10,
          palette: ADD_BURST_PALETTE,
          kind: "confetti",
        });
      }
      triggerFly(imgRef.current, product.image);
      return;
    }

    showToast(res.message || "Could not add to cart.", "error");
  }, [
    busy,
    outOfStock,
    maxInCart,
    addItem,
    product.id,
    product.image,
    showToast,
    navigate,
    location.pathname,
    location.search,
    isReducedMotion,
    emitBurst,
    triggerFly,
  ]);

  const enterDelay = prefersReducedMotion ? 0 : Math.min(index, 7) * 0.055;
  const cardTransition = useMemo(
    () =>
      prefersReducedMotion
        ? CARD_REDUCED_TRANSITION
        : {
            opacity: { duration: 0.35, delay: enterDelay, ease: "easeOut" },
            y: { duration: 0.45, delay: enterDelay, ease: [0.22, 1, 0.36, 1] },
          },
    [prefersReducedMotion, enterDelay],
  );

  return (
    <motion.article
      data-snow-target="card"
      initial={prefersReducedMotion ? false : CARD_INITIAL}
      whileInView={CARD_WHILE_IN_VIEW}
      exit={prefersReducedMotion ? CARD_REDUCED_EXIT : CARD_EXIT}
      viewport={CARD_VIEWPORT}
      transition={cardTransition}
      className="h-full"
    >
      <div ref={recoilRef} className="relative h-full">
        <TiltCard
        maxTilt={4.5}
        lift={-6}
        className="group/card flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card p-2 sm:p-2.5"
      >
        <div className="relative z-[15] mb-3 aspect-[4/3] w-full overflow-hidden rounded-lg bg-secondary">
          <Link
            to={`/products/${product.id}`}
            tabIndex={-1}
            aria-hidden="true"
            data-cursor="product"
            className="block h-full w-full"
          >
            <SafeImage
              ref={imgRef}
              src={product.image}
              alt={product.name}
              loading="lazy"
              decoding="async"
              width="400"
              height="300"
              className={cn(
                "h-full w-full object-cover",
                isFinePointer &&
                  !prefersReducedMotion &&
                  "transition-transform duration-500 ease-out group-hover/card:scale-[1.04]",
                outOfStock && "opacity-65 grayscale",
              )}
            />
          </Link>

          {/* Real stock badge: shown ONLY when out of stock or stock <= 5 */}
          {outOfStock ? (
            <span className="pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center rounded-full bg-[var(--text)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--bg)]">
              Out of stock
            </span>
          ) : lowStock ? (
            <span className="pointer-events-none absolute right-2 top-2 z-10 inline-flex items-center rounded-full border border-[var(--warning-text)]/25 bg-[var(--warning-bg)] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--warning-text)]">
              Only {stock} left
            </span>
          ) : null}
        </div>

        <div className="relative z-[15] flex flex-1 flex-col px-0.5">
          <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {product.category}
          </p>

          <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 tracking-tight text-foreground">
            <Link
              to={`/products/${product.id}`}
              data-cursor="button"
              className="rounded-sm hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            >
              {product.name}
            </Link>
          </h3>

          <div className="mb-3 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-[15px] font-semibold tabular-nums text-foreground">
              ₹{formatPrice(product.price)}
            </p>
            {qtyInCart > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--lilac-soft)] px-2 py-0.5 text-[10px] font-semibold leading-none text-[var(--ink)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--ring)]" aria-hidden="true" />
                In cart ({qtyInCart})
              </span>
            )}
          </div>

          <Button
            ref={addBtnRef}
            type="button"
            variant="outline"
            size="pill"
            disabled={outOfStock || maxInCart || busy}
            onClick={handleAdd}
            data-cursor="button"
            aria-label={
              outOfStock
                ? `${product.name} is out of stock`
                : maxInCart
                  ? `Maximum quantity of ${product.name} already in cart`
                  : added
                    ? `${product.name} added to cart`
                    : `Add ${product.name} to cart`
            }
            className={cn(
              "group/add relative mt-auto h-9 w-full overflow-hidden border-[var(--border)] px-3 transition-[transform,background-color,border-color,color] duration-150 motion-reduce:transition-none active:scale-[0.96] sm:w-fit sm:px-4",
              !outOfStock &&
                !maxInCart &&
                !busy &&
                !added &&
                (prefersReducedMotion
                  ? "hover:border-[var(--text)] hover:bg-[var(--lilac)] hover:text-[#23231f]"
                  : "hover:border-[var(--text)] hover:bg-transparent hover:text-[#23231f]"),
              added && "border-[var(--text)] bg-[var(--lilac)] text-[#23231f]",
            )}
          >
            {!outOfStock && !maxInCart && !busy && !added && !prefersReducedMotion && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 origin-left scale-x-0 bg-[var(--lilac)] transition-transform duration-300 ease-out group-hover/add:scale-x-100"
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
              {outOfStock ? (
                "Out of stock"
              ) : maxInCart ? (
                "Max in cart"
              ) : added ? (
                <>
                  <svg
                    viewBox="0 0 16 16"
                    className="h-3.5 w-3.5 shrink-0"
                    fill="none"
                    aria-hidden="true"
                  >
                    <motion.path
                      d="M3.2 8.4L6.4 11.6L12.8 4.8"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={isReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={
                        isReducedMotion
                          ? { duration: 0 }
                          : { duration: 0.26, ease: "easeOut" }
                      }
                    />
                  </svg>
                  <span>Added</span>
                </>
              ) : busy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span>Adding...</span>
                </>
              ) : (
                <>
                  <ShoppingBag
                    className={cn(
                      "h-3.5 w-3.5",
                      !prefersReducedMotion &&
                        "transition-transform duration-200 group-hover/add:-translate-y-0.5 group-hover/add:-rotate-6",
                    )}
                    aria-hidden="true"
                  />
                  <span>Add to Cart</span>
                </>
              )}
            </span>
          </Button>
        </div>
      </TiltCard>
      <SnowCap
        targetId={snowTargetId}
        targetRef={recoilRef}
        onRecoil={handleSnowballRecoil}
      />
      </div>
    </motion.article>
  );
});
