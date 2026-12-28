import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion, useIsPresent } from "motion/react";
import { SearchX, AlertCircle } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { HeroSection } from "../components/HeroSection.jsx";
import { FilterBar } from "../components/FilterBar.jsx";
import { ProductCard } from "../components/ProductCard.jsx";
import { Pagination } from "../components/Pagination.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { DividerSticker } from "@/components/motion/DividerSticker.jsx";
import { Button } from "@/components/ui/button";
import { useToast } from "../context/ToastContext.jsx";
import { gsap, ScrollTrigger, useGSAP, MOTION } from "@/animations/gsapSetup.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";
import { useLenis } from "@/animations/LenisProvider.jsx";
import { cn } from "@/lib/utils.js";

const PAGE_LIMIT = 8;

export function HomePage({ isShop = false }) {
  const { showToast } = useToast();
  const { prefersReducedMotion, isFinePointer } = useDeviceCapabilities();
  const lenis = useLenis();
  const isPresent = useIsPresent();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCategory = searchParams.get("category") || "";

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [page, setPage] = useState(1);
  const [pageDirection, setPageDirection] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useState("");
  const [category, setCategory] = useState(urlCategory);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  const requestIdRef = useRef(0);
  const abortRef = useRef(null);
  const shopHeaderRef = useRef(null);
  const catalogUnderlineRef = useRef(null);
  const gridLeanRef = useRef(null);

  const isPresentRef = useRef(isPresent);
  isPresentRef.current = isPresent;
  const categoryRef = useRef(category);
  categoryRef.current = category;

  // Sync external URL ?category= changes (e.g., PDP breadcrumb /shop?category=... or back/forward)
  useEffect(() => {
    if (!isPresent || categoryRef.current === urlCategory) return;
    setCategory(urlCategory);
    setPage(1);
    setPageDirection(0);
  }, [isPresent, urlCategory]);

  const scrollToCatalog = useCallback(() => {
    const target = document.getElementById("catalog-grid");
    if (lenis) {
      lenis.scrollTo(target || "#catalog-grid", { offset: -16 });
    } else {
      target?.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  }, [lenis, prefersReducedMotion]);

  const updateCategory = useCallback(
    (nextCategory) => {
      const normalized = nextCategory || "";
      setCategory(normalized);
      setPage(1);
      setPageDirection(0);

      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (normalized) next.set("category", normalized);
        else next.delete("category");
        return next;
      });
    },
    [setSearchParams],
  );

  const handleSelectCategory = useCallback(
    (nextCategory) => {
      updateCategory(nextCategory);
      scrollToCatalog();
    },
    [updateCategory, scrollToCatalog],
  );

  const handlePageChange = useCallback(
    (nextPage) => {
      if (nextPage === page) return;
      setPageDirection(nextPage > page ? 1 : -1);
      setPage(nextPage);
      scrollToCatalog();
    },
    [page, scrollToCatalog],
  );

  const handleClearAll = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setSort("");
    setMinPrice("");
    setMaxPrice("");
    updateCategory("");
  }, [updateCategory]);

  // Catalog heading eyebrow entrance + hand-drawn lavender SVG underline draw on scroll
  useGSAP(
    () => {
      const header = shopHeaderRef.current;
      const underlinePath = catalogUnderlineRef.current;
      if (!header || prefersReducedMotion) return undefined;

      if (isShop) {
        gsap.from(".bk-shop-heading-item", {
          y: 16,
          opacity: 0,
          duration: 0.45,
          stagger: 0.06,
          ease: MOTION.easeOut,
          clearProps: "transform,opacity",
        });
      }

      gsap.from(".bk-shop-heading-title", {
        y: 16,
        opacity: 0,
        duration: 0.5,
        stagger: 0.08,
        ease: MOTION.easeOut,
        clearProps: "transform,opacity",
        scrollTrigger: isShop
          ? undefined
          : {
              trigger: header,
              start: "top 86%",
              once: true,
            },
      });

      if (underlinePath && typeof underlinePath.getTotalLength === "function") {
        const length = underlinePath.getTotalLength();
        gsap.set(underlinePath, {
          strokeDasharray: length,
          strokeDashoffset: length,
        });
        gsap.to(underlinePath, {
          strokeDashoffset: 0,
          duration: 0.55,
          delay: isShop ? 0.18 : 0.25,
          ease: "power2.out",
          scrollTrigger: isShop
            ? undefined
            : {
                trigger: header,
                start: "top 86%",
                once: true,
              },
        });
      }

      return undefined;
    },
    { scope: shopHeaderRef, dependencies: [isShop, prefersReducedMotion], revertOnUpdate: true },
  );

  // Calibrated scroll-velocity skew lean on catalog grid wrapper (desktop pointer: fine only)
  useGSAP(
    () => {
      const gridEl = gridLeanRef.current;
      if (!gridEl || prefersReducedMotion || !isFinePointer) return undefined;

      const skewTo = gsap.quickTo(gridEl, "skewX", {
        duration: 0.45,
        ease: "power3.out",
      });

      let idleTimer = null;

      const trigger = ScrollTrigger.create({
        trigger: gridEl,
        start: "top bottom",
        end: "bottom top",
        onUpdate: (self) => {
          const velocity = self.getVelocity();
          if (Math.abs(velocity) >= 200) {
            const skew = gsap.utils.clamp(-1, 1, (velocity / 1200) * -1);
            skewTo(skew);
          }

          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(() => {
            idleTimer = null;
            skewTo(0);
          }, 160);
        },
        onLeave: () => skewTo(0),
        onLeaveBack: () => skewTo(0),
      });

      return () => {
        if (idleTimer) clearTimeout(idleTimer);
        trigger.kill();
        gsap.set(gridEl, { clearProps: "transform" });
      };
    },
    {
      dependencies: [prefersReducedMotion, isFinePointer, products.length > 0],
      revertOnUpdate: true,
    },
  );

  useEffect(() => {
    document.title = isShop ? "Shop — buyKaro." : "buyKaro.";
  }, [isShop]);

  useEffect(() => {
    let active = true;
    apiRequest("/products/categories").then((res) => {
      if (active && res.ok && Array.isArray(res.categories)) {
        setCategories(res.categories);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 300ms debounced search
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === searchQuery) return;
    const timer = setTimeout(() => {
      setSearchQuery(trimmed);
      setPage(1);
      setPageDirection(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, searchQuery]);

  const fetchProducts = useCallback(async () => {
    if (!isPresentRef.current) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++requestIdRef.current;

    setLoading(true);
    setError("");

    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_LIMIT) });
    if (searchQuery) params.set("search", searchQuery);
    if (sort) params.set("sort", sort);
    if (category) params.set("category", category);
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);

    const res = await apiRequest(`/products?${params.toString()}`, { signal: controller.signal });
    if (!isPresentRef.current || res.aborted || reqId !== requestIdRef.current) return;

    setLoading(false);
    if (!res.ok) {
      setProducts([]);
      setTotalPages(0);
      setError(res.message || "Could not load products.");
      showToast(res.message || "Could not load products.", "error");
      return;
    }

    setProducts(Array.isArray(res.productArray) ? res.productArray : []);
    setTotalPages(Number(res.totalPages) || 0);
  }, [page, searchQuery, sort, category, minPrice, maxPrice, showToast]);

  useEffect(() => {
    fetchProducts();
    return () => abortRef.current?.abort();
  }, [fetchProducts]);

  // Refresh ScrollTrigger measurements after product results commit to DOM
  useEffect(() => {
    if (loading || prefersReducedMotion) return undefined;
    const rafId = requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });
    return () => cancelAnimationFrame(rafId);
  }, [loading, products.length, error, prefersReducedMotion]);

  const showSkeletons = loading && products.length === 0;
  const showRefetchOverlay = loading && products.length > 0;
  const hasAnyFilter = Boolean(
    searchInput.trim() || searchQuery || sort || category || minPrice || maxPrice,
  );

  return (
    <div>
      {!isShop && (
        <>
          <HeroSection
            categories={categories}
            onSelectCategory={handleSelectCategory}
            activeCategory={category}
          />
          <div className="relative my-2 flex items-center justify-end pr-2 sm:my-3 sm:pr-6">
            <DividerSticker variant="starburst" className="scale-90 sm:scale-100" />
          </div>
        </>
      )}

      <div
        id="catalog-grid"
        ref={shopHeaderRef}
        className={`${isShop ? "mt-1" : "mt-3 sm:mt-5 md:mt-6"} mb-4 flex scroll-mt-4 items-end justify-between gap-4 sm:mb-6`}
      >
        <div>
          <span
            className={cn(
              "inline-block text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground",
              isShop && "bk-shop-heading-item",
            )}
          >
            A little something for you
          </span>
          <h2 className="mt-1.5 text-2xl text-foreground sm:mt-2 sm:text-3xl md:text-4xl">
            <span className="bk-shop-heading-title inline-block">Discover your</span>{" "}
            <span className="relative inline-block pb-1">
              <em className="bk-shop-heading-title relative z-10 inline-block">
                next favourite.
              </em>
              <svg
                viewBox="0 0 220 18"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-0.5 left-0 z-0 h-2.5 w-full sm:h-3"
              >
                <path
                  ref={catalogUnderlineRef}
                  d="M3 12.5C46 5.2 114 3.5 164 8.2C186 10.2 204 9.5 217 5.5"
                  stroke="var(--lilac)"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h2>
        </div>
        <div className="hidden items-center gap-3 md:flex">
          <DividerSticker variant="stamp" className="scale-90" />
          <span
            className={cn(
              "text-xs text-muted-foreground",
              isShop && "bk-shop-heading-item",
            )}
          >
            Thoughtful picks. Everyday prices.
          </span>
        </div>
      </div>

      <FilterBar
        search={searchInput}
        sort={sort}
        category={category}
        minPrice={minPrice}
        maxPrice={maxPrice}
        categories={categories}
        onSearchChange={setSearchInput}
        onSearchSubmit={() => {
          setSearchQuery(searchInput.trim());
          setPage(1);
          setPageDirection(0);
        }}
        onSortChange={(val) => {
          setSort(val);
          setPage(1);
          setPageDirection(0);
        }}
        onCategoryChange={updateCategory}
        onPriceApply={(min, max) => {
          setMinPrice(min);
          setMaxPrice(max);
          setPage(1);
          setPageDirection(0);
        }}
        onPriceClear={() => {
          setMinPrice("");
          setMaxPrice("");
          setPage(1);
          setPageDirection(0);
        }}
        onClearAll={handleClearAll}
      />

      {showSkeletons ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6 md:grid-cols-4 md:gap-x-5">
          {Array.from({ length: PAGE_LIMIT }).map((_, i) => (
            <div key={i} className="space-y-3 rounded-xl border border-border bg-card p-2 sm:p-2.5">
              <div className="aspect-[4/3] animate-pulse rounded-lg bg-secondary" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-secondary" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-secondary" />
              <div className="h-4 w-1/4 animate-pulse rounded bg-secondary" />
              <div className="h-9 w-full animate-pulse rounded-full bg-secondary sm:w-28" />
            </div>
          ))}
        </div>
      ) : error && products.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          message={error}
          action={
            <Button
              type="button"
              variant="secondary"
              size="pill"
              data-cursor="button"
              onClick={fetchProducts}
            >
              Retry
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={SearchX}
          message="No products found. Try adjusting your search or filters."
          action={
            hasAnyFilter ? (
              <Button
                type="button"
                variant="secondary"
                size="pill"
                data-cursor="button"
                onClick={handleClearAll}
              >
                Clear filters
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="relative overflow-x-clip">
            {showRefetchOverlay && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-3 left-0 right-0 z-20 h-0.5 overflow-hidden rounded-full bg-border"
              >
                {prefersReducedMotion ? (
                  <div className="h-full w-full rounded-full bg-[var(--lilac)] opacity-70" />
                ) : (
                  <motion.div
                    className="h-full w-1/3 rounded-full bg-[var(--lilac)]"
                    initial={{ x: "-100%" }}
                    animate={{ x: "400%" }}
                    transition={{ duration: 0.9, ease: "easeInOut", repeat: Infinity }}
                  />
                )}
              </div>
            )}

            <div
              ref={gridLeanRef}
              className={cn(
                "relative transition-opacity duration-200",
                showRefetchOverlay && "pointer-events-none opacity-60",
              )}
            >
              <motion.div
                key={`page-${page}`}
                initial={
                  prefersReducedMotion || pageDirection === 0
                    ? false
                    : { opacity: 0.65, x: pageDirection * 28 }
                }
                animate={{ opacity: 1, x: 0 }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { duration: 0.34, ease: [0.22, 1, 0.36, 1] }
                }
                className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6 md:grid-cols-4 md:gap-x-5"
              >
                {products.map((product, index) => (
                  <ProductCard key={product.id} product={product} index={index} />
                ))}
              </motion.div>
            </div>
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={handlePageChange}
          />
        </>
      )}
    </div>
  );
}
