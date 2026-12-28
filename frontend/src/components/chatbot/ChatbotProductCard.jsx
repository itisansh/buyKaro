import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { SafeImage } from "../SafeImage.jsx";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCart } from "../../context/CartContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { buildLoginUrl, formatPrice, safeImageUrl } from "../../lib/utils.js";
import { useFlyToCart } from "@/animations/FlyToCartContext.jsx";
import { SPRING_POP } from "@/animations/motionTokens.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

// The shopper taps these buttons; the AI itself never adds, orders, or pays (OWASP LLM06).
export function ChatbotProductCard({ product, onClosePanel }) {
  const { addItem } = useCart();
  const { showToast } = useToast();
  const { triggerFly } = useFlyToCart();
  const { prefersReducedMotion } = useDeviceCapabilities();
  const navigate = useNavigate();
  const location = useLocation();
  const imgContainerRef = useRef(null);
  const mountedRef = useRef(true);
  const redirectTimerRef = useRef(null);
  const statusTimerRef = useRef(null);
  const [activeAction, setActiveAction] = useState(null);
  const [added, setAdded] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const busy = activeAction !== null;
  const inStock = Number(product.stock) > 0;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  const handleLinkClick = (e) => {
    const hadHistory = onClosePanel?.();
    if (hadHistory && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault();
      navigate(`/products/${product.id}`, { replace: true });
    }
  };

  const handleAction = async (buyNow) => {
    if (busy || !inStock) return;
    const action = buyNow ? "buy" : "add";
    setActiveAction(action);
    setAdded(false);
    setNeedsSignIn(false);

    const res = await addItem(product.id);
    if (!mountedRef.current) return;
    if (res.status === 401) {
      setNeedsSignIn(true);
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = setTimeout(() => {
        redirectTimerRef.current = null;
        const hadHistory = onClosePanel?.();
        navigate(buildLoginUrl(`${location.pathname}${location.search}`), {
          replace: Boolean(hadHistory),
        });
      }, 500);
      return;
    }
    if (res.ok !== true) {
      setActiveAction(null);
      showToast(res.message || "Could not add item to cart.", "error");
      return;
    }
    if (buyNow) {
      const hadHistory = onClosePanel?.();
      navigate("/cart", { replace: Boolean(hadHistory) });
      return;
    }
    const isMobile =
      typeof window !== "undefined" && !window.matchMedia("(min-width: 640px)").matches;
    const chatbotOpen =
      typeof document !== "undefined" &&
      document.documentElement.getAttribute("data-chatbot-open") === "true";
    const imgEl = imgContainerRef.current?.querySelector("img") || imgContainerRef.current;
    const flySrc = imgEl?.currentSrc || imgEl?.src || safeImageUrl(product.image);
    if (!prefersReducedMotion && !(isMobile && chatbotOpen) && imgEl && flySrc) {
      triggerFly?.(imgEl, flySrc);
    }
    setActiveAction(null);
    setAdded(true);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      if (!mountedRef.current) return;
      setAdded(false);
    }, 1500);
  };

  const addLabel = !inStock
    ? "Out of Stock"
    : needsSignIn && activeAction === "add"
      ? "Sign in"
      : activeAction === "add"
        ? "Adding..."
        : added
          ? "Added"
          : "Add to Cart";

  const buyLabel =
    needsSignIn && activeAction === "buy"
      ? "Sign in"
      : activeAction === "buy"
        ? "Opening..."
        : "Buy Now";

  const addAriaLabel = !inStock
    ? `${product.name} is out of stock`
    : needsSignIn && activeAction === "add"
      ? `Sign in to add ${product.name} to cart`
      : added
        ? `${product.name} added to cart`
        : `Add ${product.name} to cart`;

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={prefersReducedMotion ? { duration: 0.16 } : SPRING_POP}
    >
      <Card className="rounded-lg p-2.5">
        <Link
          to={`/products/${product.id}`}
          onClick={handleLinkClick}
          className="flex items-center gap-2.5 hover:opacity-90"
        >
          <div ref={imgContainerRef} className="h-11 w-11 shrink-0 overflow-hidden rounded-md bg-secondary">
            <SafeImage
              src={product.image}
              alt={product.name}
              width="44"
              height="44"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">{product.name}</p>
            <p className="text-[11px] text-muted-foreground">
              ₹{formatPrice(product.price)} · {inStock ? `${Number(product.stock)} in stock` : "Out of stock"}
            </p>
          </div>
        </Link>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!inStock || busy || added}
            onClick={() => handleAction(false)}
            aria-label={addAriaLabel}
            className="h-auto min-h-[34px] min-w-0 gap-1 overflow-hidden px-1.5 text-[10px] sm:h-7 sm:min-h-[28px] sm:px-2 sm:text-[11px] [&_svg]:size-3"
          >
            {added && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
            <span className="min-w-0 truncate">{addLabel}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!inStock || busy}
            onClick={() => handleAction(true)}
            aria-label={`Buy ${product.name} now`}
            className="h-auto min-h-[34px] min-w-0 overflow-hidden px-1.5 text-[10px] sm:h-7 sm:min-h-[28px] sm:px-2 sm:text-[11px]"
          >
            <span className="min-w-0 truncate">{buyLabel}</span>
          </Button>
          <Button
            asChild
            variant="secondary"
            size="sm"
            className="h-auto min-h-[34px] min-w-0 overflow-hidden bg-card px-1.5 text-[10px] text-muted-foreground hover:text-foreground sm:h-7 sm:min-h-[28px] sm:px-2 sm:text-[11px]"
          >
            <Link
              to={`/products/${product.id}`}
              onClick={handleLinkClick}
              aria-label={`View ${product.name}`}
            >
              <span className="min-w-0 truncate">View</span>
            </Link>
          </Button>
        </div>
      </Card>
    </motion.div>
  );
}
