import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  AlertCircle,
  Check,
  ChevronRight,
  Minus,
  Plus,
  RefreshCw,
  ShoppingBag,
  WifiOff,
} from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { buildLoginUrl, formatPrice } from "../lib/utils.js";
import { SafeImage } from "../components/SafeImage.jsx";
import { ProductCard } from "../components/ProductCard.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SplitHeadline } from "@/components/motion/SplitHeadline.jsx";
import { useCart } from "../context/CartContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { gsap, ScrollTrigger, useGSAP } from "@/animations/gsapSetup.js";
import { GSAP_EASES, SPRING_PANEL, SPRING_POP } from "@/animations/motionTokens.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";
import { useFlyToCart } from "@/animations/FlyToCartContext.jsx";

const MAGNIFIER_SCALE = 1.45;
// GSAP orders translate before scale (`translate(...) scale(...)`), so overhang per side
// is (1.45 - 1) / 2 = 22.5% in container coords; 18% leaves a 4.5% safety margin.
// (If scale were applied before translate, the safe cap would be 22.5% / 1.45 ≈ 15.5%.)
const MAGNIFIER_MAX_SHIFT = 18;
const MAGNIFIER_INTENT_DELAY_MS = 100;

function upgradePdpImageUrl(url) {
  if (typeof url !== "string" || !url.trim()) return url;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return url;
    const isPexels =
      parsed.hostname === "images.pexels.com" || parsed.hostname.endsWith(".pexels.com");
    if (!isPexels) return url;
    if (parsed.searchParams.get("w") === "400") {
      parsed.searchParams.set("w", "900");
      return parsed.href;
    }
    return url;
  } catch {
    return url;
  }
}

function getStockBadgeMeta(stock) {
  const count = Number(stock) || 0;
  if (count <= 0) {
    return { variant: "destructive", label: "Out of stock", detail: "Currently unavailable" };
  }
  if (count <= 5) {
    return { variant: "warning", label: `Only ${count} left`, detail: `Low stock (${count} available)` };
  }
  return { variant: "success", label: `${count} in stock`, detail: `In stock (${count} available)` };
}

function formatCreatedAt(value) {
  if (!value || typeof value !== "string") return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function ProductDetailPage() {
  const { id } = useParams();
  const { items, addItem, updateItem } = useCart();
  const { showToast } = useToast();
  const { triggerFly } = useFlyToCart();
  const { prefersReducedMotion, isFinePointer, isDesktopWidth } = useDeviceCapabilities();
  const navigate = useNavigate();
  const location = useLocation();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null); // { kind: "not_found" | "network", message: string }
  const [retryCount, setRetryCount] = useState(0);

  const [relatedProducts, setRelatedProducts] = useState([]);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [isChatbotOpen, setIsChatbotOpen] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("data-chatbot-open") === "true"
      : false,
  );
  const [isNavMenuOpen, setIsNavMenuOpen] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("data-nav-menu-open") === "true"
      : false,
  );

  const pageRef = useRef(null);
  const imageFrameRef = useRef(null);
  const imageParallaxRef = useRef(null);
  const mainCtaRef = useRef(null);
  const addedTimerRef = useRef(null);
  const mountedRef = useRef(true);
  const activeIdRef = useRef(id);
  const isCtaPassedRef = useRef(false);
  const isFooterVisibleRef = useRef(false);
  const entranceSettledRef = useRef(prefersReducedMotion);
  const onEntranceSettledRef = useRef(null);

  const canMagnify = isFinePointer && isDesktopWidth && !prefersReducedMotion;

  const cartItem = product
    ? items.find((item) => Number(item.id) === Number(product.id))
    : null;
  const inCartQty = cartItem ? Number(cartItem.quantity) || 0 : 0;
  const maxStock = product ? Number(product.stock) || 0 : 0;
  const outOfStock = maxStock === 0;
  const remainingStock = Math.max(0, maxStock - inCartQty);
  const maxInCart = !outOfStock && inCartQty >= maxStock;
  const qtyCap = Math.max(1, remainingStock);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    };
  }, []);

  // Reset stale async/add-state when navigating to another product id.
  useEffect(() => {
    activeIdRef.current = id;
    if (addedTimerRef.current) {
      clearTimeout(addedTimerRef.current);
      addedTimerRef.current = null;
    }
    setBusy(false);
    setAdded(false);
  }, [id]);

  // Clamp selected quantity when remainingStock shrinks.
  useEffect(() => {
    setQty((prev) => Math.min(prev, Math.max(1, remainingStock)));
  }, [remainingStock]);

  // Fetch product details with AbortController and split 404 vs retryable errors.
  useEffect(() => {
    const controller = new AbortController();
    setProduct(null);
    setRelatedProducts((prev) => (prev.length === 0 ? prev : []));
    setQty(1);
    setAdded(false);
    setError(null);
    setLoading(true);

    apiRequest(`/products/${encodeURIComponent(id)}`, { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted || res.aborted) return;
      setLoading(false);

      if (res.ok && res.productObj) {
        setProduct(res.productObj);
        document.title = `${res.productObj.name} — buyKaro.`;
        return;
      }

      if (res.status === 404 || (res.ok && !res.productObj)) {
        setError({ kind: "not_found", message: res.message || "Product not found." });
        document.title = "Product Not Found — buyKaro.";
        return;
      }

      setError({
        kind: res.status === 0 ? "network" : "server",
        message: res.message || "Could not load this product. Please try again.",
      });
      document.title = "Error Loading Product — buyKaro.";
    });

    return () => {
      controller.abort();
    };
  }, [id, retryCount]);

  // Fetch real related products from the same category (exclude current id, cap at 4).
  useEffect(() => {
    if (!product?.category) {
      setRelatedProducts((prev) => (prev.length === 0 ? prev : []));
      return undefined;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      category: product.category,
      limit: "5",
    });

    apiRequest(`/products?${params.toString()}`, { signal: controller.signal }).then((res) => {
      if (controller.signal.aborted || res.aborted) return;
      if (!res.ok || !Array.isArray(res.productArray)) {
        setRelatedProducts((prev) => (prev.length === 0 ? prev : []));
        return;
      }
      const filtered = res.productArray
        .filter((item) => Number(item.id) !== Number(product.id))
        .slice(0, 4);
      setRelatedProducts(filtered);
    });

    return () => {
      controller.abort();
    };
  }, [product?.id, product?.category]);

  // Refresh ScrollTrigger positions once related products render.
  useEffect(() => {
    if (relatedProducts.length === 0) return;
    const idRaf = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });
    return () => cancelAnimationFrame(idRaf);
  }, [relatedProducts]);

  // One-shot choreographed entrance timeline (<= 0.9s), isolated from viewport resize.
  useGSAP(
    () => {
      if (!product || prefersReducedMotion) {
        entranceSettledRef.current = true;
        onEntranceSettledRef.current?.();
        return undefined;
      }

      entranceSettledRef.current = false;

      const tl = gsap.timeline({
        defaults: { ease: GSAP_EASES.standard, clearProps: "transform,opacity,clipPath" },
        onComplete: () => {
          entranceSettledRef.current = true;
          onEntranceSettledRef.current?.();
        },
      });

      tl.from(".pdp-breadcrumb", { y: 8, opacity: 0, duration: 0.35 }, 0)
        .fromTo(
          ".pdp-image-reveal",
          { clipPath: "inset(10% 0% 0% 0% round 0.75rem)" },
          {
            clipPath: "inset(0% 0% 0% 0% round 0.75rem)",
            duration: 0.65,
            ease: GSAP_EASES.reveal,
          },
          0.02,
        )
        .from(
          ".pdp-image-settle",
          { scale: 1.08, duration: 0.78, ease: GSAP_EASES.reveal },
          0.02,
        )
        .from(".pdp-eyebrow", { y: 10, opacity: 0, duration: 0.35 }, 0.08)
        .from(".pdp-price", { y: 12, scale: 0.94, opacity: 0, duration: 0.4, ease: GSAP_EASES.pop }, 0.24)
        .from(".pdp-buy-step", { y: 12, opacity: 0, duration: 0.34, stagger: 0.05 }, 0.28)
        .from(".pdp-spec-row", { y: 10, opacity: 0, duration: 0.28, stagger: 0.04 }, 0.38);

      return undefined;
    },
    { scope: pageRef, dependencies: [id, product?.id, prefersReducedMotion], revertOnUpdate: true },
  );

  // Subtle desktop scroll scrub on the sticky image column (split so resize never replays entrance).
  useGSAP(
    () => {
      if (!product || prefersReducedMotion || !isDesktopWidth) return undefined;
      if (!imageParallaxRef.current || !imageFrameRef.current) return undefined;

      gsap.fromTo(
        imageParallaxRef.current,
        { yPercent: -5 },
        {
          yPercent: 5,
          ease: "none",
          scrollTrigger: {
            trigger: pageRef.current,
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        },
      );

      return undefined;
    },
    { scope: pageRef, dependencies: [id, product?.id, prefersReducedMotion, isDesktopWidth], revertOnUpdate: true },
  );

  // Pointer: fine hover magnifier using gsap.quickTo (capped at ~1.45x).
  useEffect(() => {
    const frame = imageFrameRef.current;
    if (!canMagnify || !frame || !product) {
      return undefined;
    }

    const imgEl = frame.querySelector("img");
    if (!imgEl) return undefined;

    const scaleTo = gsap.quickTo(imgEl, "scale", { duration: 0.35, ease: "power3.out" });
    const xTo = gsap.quickTo(imgEl, "xPercent", { duration: 0.35, ease: "power3.out" });
    const yTo = gsap.quickTo(imgEl, "yPercent", { duration: 0.35, ease: "power3.out" });

    let intentTimer = null;
    let isZoomed = false;
    let isHovering = false;
    let cachedRect = null;
    let lastPointer = null;
    let willChangeTimer = null;

    const clearIntentTimer = () => {
      if (intentTimer) {
        clearTimeout(intentTimer);
        intentTimer = null;
      }
    };

    const clearWillChangeTimer = () => {
      if (willChangeTimer) {
        clearTimeout(willChangeTimer);
        willChangeTimer = null;
      }
    };

    const invalidateRect = () => {
      cachedRect = null;
    };

    const getFrameRect = () => {
      if (!cachedRect) {
        cachedRect = frame.getBoundingClientRect();
      }
      return cachedRect;
    };

    const addBoundsListeners = () => {
      window.addEventListener("scroll", invalidateRect, { passive: true, capture: true });
      window.addEventListener("resize", invalidateRect, { passive: true });
    };

    const removeBoundsListeners = () => {
      window.removeEventListener("scroll", invalidateRect, true);
      window.removeEventListener("resize", invalidateRect);
    };

    const applyPan = (clientX, clientY) => {
      const rect = getFrameRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
      const ny = Math.min(Math.max((clientY - rect.top) / rect.height, 0), 1);
      xTo((0.5 - nx) * 2 * MAGNIFIER_MAX_SHIFT);
      yTo((0.5 - ny) * 2 * MAGNIFIER_MAX_SHIFT);
    };

    const engageZoom = () => {
      if (!isHovering) return;
      isZoomed = true;
      imgEl.style.willChange = "transform";
      scaleTo(MAGNIFIER_SCALE);
      if (lastPointer) applyPan(lastPointer.x, lastPointer.y);
    };

    const handleEnter = (event) => {
      if (event.pointerType === "touch") return;
      clearWillChangeTimer();
      clearIntentTimer();
      onEntranceSettledRef.current = null;
      cachedRect = frame.getBoundingClientRect();
      if (!isHovering) {
        isHovering = true;
        addBoundsListeners();
      }
      lastPointer = { x: event.clientX, y: event.clientY };
      intentTimer = setTimeout(() => {
        intentTimer = null;
        if (!entranceSettledRef.current) {
          onEntranceSettledRef.current = () => {
            onEntranceSettledRef.current = null;
            if (isHovering && !isZoomed) engageZoom();
          };
          return;
        }
        engageZoom();
      }, MAGNIFIER_INTENT_DELAY_MS);
    };

    const handleMove = (event) => {
      if (event.pointerType === "touch") return;
      lastPointer = { x: event.clientX, y: event.clientY };
      if (!isZoomed) return;
      applyPan(event.clientX, event.clientY);
    };

    const handleLeave = () => {
      clearIntentTimer();
      onEntranceSettledRef.current = null;
      lastPointer = null;
      cachedRect = null;
      if (isHovering) {
        isHovering = false;
        removeBoundsListeners();
      }
      if (isZoomed) {
        isZoomed = false;
        scaleTo(1);
        xTo(0);
        yTo(0);
        clearWillChangeTimer();
        willChangeTimer = setTimeout(() => {
          imgEl.style.willChange = "auto";
          willChangeTimer = null;
        }, 380);
      } else {
        imgEl.style.willChange = "auto";
      }
    };

    frame.addEventListener("pointerenter", handleEnter);
    frame.addEventListener("pointermove", handleMove);
    frame.addEventListener("pointerleave", handleLeave);
    frame.addEventListener("pointercancel", handleLeave);
    window.addEventListener("blur", handleLeave);

    return () => {
      clearIntentTimer();
      clearWillChangeTimer();
      onEntranceSettledRef.current = null;
      if (isHovering) {
        isHovering = false;
        removeBoundsListeners();
      }
      cachedRect = null;
      isZoomed = false;
      lastPointer = null;
      frame.removeEventListener("pointerenter", handleEnter);
      frame.removeEventListener("pointermove", handleMove);
      frame.removeEventListener("pointerleave", handleLeave);
      frame.removeEventListener("pointercancel", handleLeave);
      window.removeEventListener("blur", handleLeave);
      gsap.killTweensOf(imgEl);
      gsap.set(imgEl, { clearProps: "transform" });
      imgEl.style.willChange = "auto";
    };
  }, [canMagnify, product?.id]);

  // Mobile sticky buy bar: IntersectionObserver on main CTA & footer.
  useEffect(() => {
    if (!product || isDesktopWidth) {
      setShowStickyBar(false);
      isCtaPassedRef.current = false;
      isFooterVisibleRef.current = false;
      return undefined;
    }

    const ctaEl = mainCtaRef.current;
    if (!ctaEl || typeof IntersectionObserver === "undefined") return undefined;

    const syncBar = () => {
      setShowStickyBar(isCtaPassedRef.current && !isFooterVisibleRef.current);
    };

    const ctaObserver = new IntersectionObserver(
      ([entry]) => {
        // Show only after the main CTA has scrolled above the viewport.
        isCtaPassedRef.current = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        syncBar();
      },
      { threshold: 0 },
    );
    ctaObserver.observe(ctaEl);

    const footerEl = document.querySelector("footer");
    let footerObserver = null;
    if (footerEl) {
      footerObserver = new IntersectionObserver(
        ([entry]) => {
          isFooterVisibleRef.current = entry.isIntersecting;
          syncBar();
        },
        { threshold: 0.05 },
      );
      footerObserver.observe(footerEl);
    }

    return () => {
      ctaObserver.disconnect();
      footerObserver?.disconnect();
    };
  }, [product, isDesktopWidth]);

  // Auto-hide mobile sticky buy bar whenever Chatbot sheet or mobile nav menu is open.
  useEffect(() => {
    const root = document.documentElement;
    const syncOverlayState = () => {
      setIsChatbotOpen(root.getAttribute("data-chatbot-open") === "true");
      setIsNavMenuOpen(root.getAttribute("data-nav-menu-open") === "true");
    };
    syncOverlayState();

    if (typeof MutationObserver === "undefined") return undefined;
    const observer = new MutationObserver(syncOverlayState);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-chatbot-open", "data-nav-menu-open"],
    });
    return () => observer.disconnect();
  }, []);

  const isStickyBarVisible =
    showStickyBar && Boolean(product) && !isDesktopWidth && !isChatbotOpen && !isNavMenuOpen;

  // Expose mobile sticky buy bar state so Footer Back-to-Top, Chatbot FAB & Toasts lift cleanly.
  useEffect(() => {
    if (isStickyBarVisible) {
      document.documentElement.dataset.stickyBuyBar = "true";
    } else {
      delete document.documentElement.dataset.stickyBuyBar;
    }
    return () => {
      delete document.documentElement.dataset.stickyBuyBar;
    };
  }, [isStickyBarVisible]);

  const handleImageLoad = useCallback(() => {
    ScrollTrigger.refresh();
  }, []);

  const handleAdd = async (quantityToAdd = qty) => {
    if (!product || busy || outOfStock || maxInCart) return;

    const requestId = activeIdRef.current;
    const prevInCartQty = inCartQty;
    const productId = product.id;
    const productImage = product.image;

    setBusy(true);
    const addRes = await addItem(productId);
    if (!mountedRef.current || activeIdRef.current !== requestId) return;

    if (addRes.status === 401) {
      setBusy(false);
      showToast("Please log in to add items to your cart.", "info");
      navigate(buildLoginUrl(`${location.pathname}${location.search}`));
      return;
    }

    if (!addRes.ok) {
      setBusy(false);
      showToast(addRes.message || "Could not add to cart.", "error");
      return;
    }

    const updatedCartItem = Array.isArray(addRes.cart)
      ? addRes.cart.find((item) => Number(item.id) === Number(productId))
      : null;
    const baseQty = updatedCartItem
      ? Number(updatedCartItem.quantity) || prevInCartQty + 1
      : prevInCartQty + 1;
    const serverBeforeAdd = updatedCartItem ? Math.max(0, baseQty - 1) : prevInCartQty;
    let addedDelta = Math.max(1, baseQty - serverBeforeAdd);
    let partialError = null;

    // If user chose qty > 1, adjust via existing updateItem using server-returned cart count.
    if (quantityToAdd > 1) {
      const targetQty = Math.min(baseQty + (quantityToAdd - 1), maxStock);
      if (targetQty > baseQty) {
        const updateRes = await updateItem(productId, targetQty);
        if (!mountedRef.current || activeIdRef.current !== requestId) return;

        if (updateRes.status === 401) {
          setBusy(false);
          showToast("Please log in to add items to your cart.", "info");
          navigate(buildLoginUrl(`${location.pathname}${location.search}`));
          return;
        }
        if (updateRes.ok) {
          const finalCartItem = Array.isArray(updateRes.cart)
            ? updateRes.cart.find((item) => Number(item.id) === Number(productId))
            : null;
          const finalQty = finalCartItem ? Number(finalCartItem.quantity) || targetQty : targetQty;
          addedDelta = Math.max(1, finalQty - serverBeforeAdd);
        } else {
          partialError = updateRes.message || "stock limit reached.";
          // Refetch fresh product stock after partial add failure.
          apiRequest(`/products/${encodeURIComponent(requestId)}`).then((fresh) => {
            if (!mountedRef.current || activeIdRef.current !== requestId) return;
            if (fresh.ok && fresh.productObj) {
              setProduct(fresh.productObj);
            }
          });
        }
      }
    }

    setBusy(false);

    if (partialError) {
      showToast(
        `Added ${addedDelta} to cart, but could not add more: ${partialError}`,
        "error",
      );
      return;
    }

    showToast(
      addedDelta > 1 ? `Added ${addedDelta} to cart.` : "Added to cart.",
      "success",
    );

    setAdded(true);
    if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    addedTimerRef.current = setTimeout(() => {
      if (mountedRef.current && activeIdRef.current === requestId) setAdded(false);
    }, 1400);

    const imgEl = imageFrameRef.current?.querySelector("img") || imageFrameRef.current;
    const flySrc = imgEl?.currentSrc || imgEl?.src || productImage;
    if (!prefersReducedMotion && imgEl && flySrc) {
      triggerFly?.(imgEl, flySrc);
    }
  };

  if (loading) {
    return (
      <div className="py-4">
        <div className="mb-6 h-4 w-56 animate-pulse rounded bg-secondary" />
        <div className="grid gap-7 md:grid-cols-2 md:gap-14">
          <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-secondary md:aspect-auto md:h-[460px]" />
          <div className="space-y-4 self-center">
            <div className="h-3.5 w-24 animate-pulse rounded bg-secondary" />
            <div className="h-12 w-3/4 animate-pulse rounded bg-secondary" />
            <div className="h-8 w-32 animate-pulse rounded bg-secondary" />
            <div className="h-6 w-28 animate-pulse rounded-full bg-secondary" />
            <div className="h-12 w-full animate-pulse rounded-md bg-secondary sm:w-52" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    const isOfflineError = error?.kind === "network";
    const isRetryableError = isOfflineError || error?.kind === "server";
    return (
      <EmptyState
        icon={isOfflineError ? WifiOff : AlertCircle}
        message={error?.message || "Product not found."}
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            {isRetryableError && (
              <Button
                type="button"
                size="pill"
                onClick={() => setRetryCount((n) => n + 1)}
                className="[&_svg]:size-3.5"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            )}
            <Button
              asChild
              variant={isRetryableError ? "secondary" : "default"}
              size="pill"
              className="[&_svg]:size-3.5"
            >
              <Link to="/shop">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to shop</span>
              </Link>
            </Button>
          </div>
        }
      />
    );
  }

  const stockMeta = getStockBadgeMeta(maxStock);
  const categoryHref = `/shop?category=${encodeURIComponent(product.category || "")}`;
  const formattedCreatedAt = formatCreatedAt(product.createdAt);
  const pdpImageUrl = upgradePdpImageUrl(product.image);

  return (
    <div ref={pageRef} className="pb-16 md:pb-0">
      <nav aria-label="Breadcrumb" className="pdp-breadcrumb mb-6">
        <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <li>
            <Link to="/shop" className="font-medium hover:text-foreground hover:underline underline-offset-4">
              Shop
            </Link>
          </li>
          {product.category && (
            <>
              <li aria-hidden="true" className="text-muted-foreground/60">
                <ChevronRight className="h-3.5 w-3.5" />
              </li>
              <li>
                <Link
                  to={categoryHref}
                  className="font-medium hover:text-foreground hover:underline underline-offset-4"
                >
                  {product.category}
                </Link>
              </li>
            </>
          )}
          <li aria-hidden="true" className="text-muted-foreground/60">
            <ChevronRight className="h-3.5 w-3.5" />
          </li>
          <li aria-current="page" className="max-w-[220px] truncate text-foreground sm:max-w-sm">
            {product.name}
          </li>
        </ol>
      </nav>

      <section className="grid items-start gap-7 md:grid-cols-2 md:gap-14">
        <div className="md:sticky md:top-28 self-start">
          <div
            ref={imageFrameRef}
            data-cursor="product"
            className={`pdp-image-reveal relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-secondary md:aspect-auto md:h-[460px] ${
              canMagnify ? "cursor-zoom-in" : ""
            }`}
          >
            <div
              ref={imageParallaxRef}
              className="absolute inset-x-0 -top-[6%] h-[112%] w-full"
            >
              <div className="pdp-image-settle h-full w-full">
                <SafeImage
                  src={pdpImageUrl}
                  alt={product.name}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  onLoad={handleImageLoad}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="self-start md:py-2">
          <span className="pdp-eyebrow inline-block text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            {product.category}
          </span>

          <SplitHeadline
            as="h1"
            className="my-3 text-4xl leading-tight text-foreground md:my-4 md:text-5xl"
            triggerOnScroll={false}
            delay={0.08}
            duration={0.52}
            stagger={0.05}
          >
            {product.name}
          </SplitHeadline>

          <p
            style={{ fontFamily: "var(--font-display)" }}
            className="pdp-price mb-4 text-3xl text-foreground md:mb-5"
          >
            ₹{formatPrice(product.price)}
          </p>

          <div className="pdp-buy-step mb-5 flex flex-wrap items-center gap-3">
            <Badge variant={stockMeta.variant}>{stockMeta.label}</Badge>
            {inCartQty > 0 && (
              <Link
                to="/cart"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground underline underline-offset-4 hover:text-[var(--ink)]"
              >
                <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>In cart ({inCartQty}) · View cart</span>
              </Link>
            )}
          </div>

          <div className="pdp-buy-step flex flex-col gap-3 sm:flex-row sm:items-center">
            {!outOfStock && (
              <div
                role="group"
                aria-label="Choose quantity"
                className="inline-flex h-12 w-fit items-center overflow-hidden rounded-md border border-border bg-background"
              >
                <motion.div
                  whileTap={prefersReducedMotion || maxInCart || qty <= 1 || busy ? undefined : { scale: 0.86 }}
                  transition={SPRING_POP}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={maxInCart || qty <= 1 || busy}
                    aria-label="Decrease quantity"
                    onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                    className="h-12 w-11 rounded-none [&_svg]:size-3.5"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </motion.div>
                <span
                  aria-live="polite"
                  className="min-w-[2.5rem] px-2 text-center text-sm font-medium tabular-nums text-foreground"
                >
                  {qty}
                </span>
                <motion.div
                  whileTap={prefersReducedMotion || maxInCart || qty >= qtyCap || busy ? undefined : { scale: 0.86 }}
                  transition={SPRING_POP}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={maxInCart || qty >= qtyCap || busy}
                    aria-label="Increase quantity"
                    onClick={() => setQty((prev) => Math.min(qtyCap, prev + 1))}
                    className="h-12 w-11 rounded-none [&_svg]:size-3.5"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </motion.div>
              </div>
            )}

            <motion.div
              ref={mainCtaRef}
              whileTap={prefersReducedMotion || outOfStock || maxInCart || busy ? undefined : { scale: 0.96 }}
              transition={SPRING_POP}
              className="w-full sm:w-auto sm:min-w-[210px]"
            >
              <Button
                type="button"
                size="lg"
                disabled={outOfStock || maxInCart || busy}
                onClick={() => handleAdd(qty)}
                className="group relative w-full overflow-hidden border-[#292923] bg-primary text-primary-foreground hover:bg-primary"
              >
                {!prefersReducedMotion && !outOfStock && !maxInCart && !busy && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 origin-left scale-x-0 bg-[var(--lilac-hover)] transition-transform duration-300 ease-out group-hover:scale-x-100"
                  />
                )}
                <span className="relative z-10 inline-flex items-center justify-center gap-2">
                  <AnimatePresence mode="wait" initial={false}>
                    {added ? (
                      <motion.span
                        key="added"
                        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.16 }}
                        className="inline-flex items-center gap-1.5"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Added</span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key={outOfStock ? "oos" : maxInCart ? "max" : busy ? "busy" : "idle"}
                        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.16 }}
                      >
                        {outOfStock ? "Out of stock" : maxInCart ? "Max in cart" : busy ? "Adding..." : "Add to Cart"}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              </Button>
            </motion.div>
          </div>

          <div className="mt-8 border-t border-border pt-6">
            <h2
              style={{ fontFamily: "var(--font-body)" }}
              className="pdp-spec-row mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground"
            >
              Product Details
            </h2>
            <dl className="divide-y divide-[var(--border-soft)] rounded-xl border border-border bg-card">
              <div className="pdp-spec-row flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <dt className="text-muted-foreground">Category</dt>
                <dd className="font-medium text-foreground">
                  {product.category ? (
                    <Link to={categoryHref} className="hover:underline underline-offset-4">
                      {product.category}
                    </Link>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div className="pdp-spec-row flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <dt className="text-muted-foreground">Availability</dt>
                <dd className="font-medium text-foreground">{stockMeta.detail}</dd>
              </div>
              <div className="pdp-spec-row flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <dt className="text-muted-foreground">Item</dt>
                <dd className="font-medium tabular-nums text-foreground">#{Number(product.id)}</dd>
              </div>
              {formattedCreatedAt && (
                <div className="pdp-spec-row flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <dt className="text-muted-foreground">Added</dt>
                  <dd className="font-medium text-foreground">{formattedCreatedAt}</dd>
                </div>
              )}
            </dl>
          </div>

          <p className="pdp-spec-row mt-6 text-xs text-muted-foreground">
            Prices shown in INR. Final stock and totals are verified securely at checkout.
          </p>
        </div>
      </section>

      {relatedProducts.length > 0 && (
        <section className="mt-14 border-t border-border pt-10 md:mt-20">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                More from {product.category}
              </span>
              <h2 className="mt-1.5 text-3xl text-foreground md:text-4xl">
                You might also <em>like.</em>
              </h2>
            </div>
            <Link
              to={categoryHref}
              className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-[var(--ink)]"
            >
              View all in {product.category}
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {relatedProducts.map((item, idx) => (
              <ProductCard key={item.id} product={item} index={idx} />
            ))}
          </div>
        </section>
      )}

      {/* Mobile sticky buy bar (< 768px): portaled to body so page transforms never trap fixed positioning. */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isStickyBarVisible && (
              <motion.div
                role="region"
                aria-label="Quick purchase bar"
                initial={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { y: "100%", opacity: 0 }}
                transition={prefersReducedMotion ? { duration: 0.16 } : SPRING_PANEL}
                className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-[var(--surface)]/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-md md:hidden"
              >
                <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs text-muted-foreground">{product.name}</p>
                    <p
                      style={{ fontFamily: "var(--font-display)" }}
                      className="text-xl leading-tight text-foreground"
                    >
                      ₹{formatPrice(product.price)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="lg"
                    disabled={outOfStock || maxInCart || busy}
                    onClick={() => handleAdd(qty)}
                    className="h-11 shrink-0 gap-1.5 px-5"
                  >
                    {added ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>Added</span>
                      </>
                    ) : (
                      <span>
                        {outOfStock
                          ? "Out of stock"
                          : maxInCart
                            ? "Max in cart"
                            : busy
                              ? "Adding..."
                              : qty > 1
                                ? `Add ${qty} to Cart`
                                : "Add to Cart"}
                      </span>
                    )}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
