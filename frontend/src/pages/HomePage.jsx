import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SearchX, AlertCircle } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { FilterBar } from "../components/FilterBar.jsx";
import { ProductCard } from "../components/ProductCard.jsx";
import { Pagination } from "../components/Pagination.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { SafeImage } from "../components/SafeImage.jsx";
import { useToast } from "../context/ToastContext.jsx";

const PAGE_LIMIT = 8;
const HERO_IMAGE =
  "https://images.pexels.com/photos/112811/pexels-photo-112811.jpeg?auto=compress&cs=tinysrgb&w=800";

export function HomePage({ isShop = false }) {
  const { showToast } = useToast();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sort, setSort] = useState("");
  const [category, setCategory] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  const requestIdRef = useRef(0);
  const abortRef = useRef(null);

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
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchProducts = useCallback(async () => {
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
    if (res.aborted || reqId !== requestIdRef.current) return;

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

  return (
    <div>
      {!isShop && (
        <section
          aria-labelledby="hero-title"
          className="grid min-h-[370px] overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-alt)] md:grid-cols-[1.2fr_1fr]"
        >
          <div className="self-center px-7 py-10 md:px-12 md:py-12">
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
              The Everyday Collection
            </span>
            <h1 id="hero-title" className="my-4 text-5xl leading-[1.08] text-[var(--text)] md:text-7xl">
              Little finds.
              <br />
              <em>Better days.</em>
            </h1>
            <p className="text-[13px] leading-7 text-[var(--text-muted)]">
              For your desk, your wardrobe, and everything in between.
              <br />
              Find your next everyday favourite.
            </p>
            <Link
              to="/shop"
              className="mt-6 inline-flex items-center gap-8 rounded-md border border-[#292923] bg-[#eacbf9] px-5 py-3 text-[13px] font-semibold text-[#292923] transition-colors hover:bg-[#dfb4f3]"
            >
              Explore the collection <span>↗</span>
            </Link>
          </div>
          <div className="relative min-h-[240px] overflow-hidden bg-[#e7dfcd] dark:bg-[#85816f] md:min-h-[370px]">
            <span
              style={{ fontFamily: "var(--font-display)" }}
              className="absolute right-6 top-6 z-10 flex h-[108px] w-[108px] rotate-12 flex-col justify-center rounded-full bg-[#eacbf9] text-center text-base leading-tight text-[#292923] md:h-[122px] md:w-[122px] md:text-lg"
            >
              Made for
              <br />
              <em>your everyday.</em>
            </span>
            <SafeImage
              src={HERO_IMAGE}
              alt="A thoughtfully designed desk lamp"
              className="h-full w-full object-cover mix-blend-multiply dark:mix-blend-normal dark:opacity-90"
            />
            <span className="absolute bottom-5 left-6 bg-[#ffffef]/90 px-3 py-2 text-[9px] font-medium tracking-[0.15em] text-[#292923]">
              GOOD FINDS. GREAT POSSIBILITIES.
            </span>
          </div>
        </section>
      )}

      <div id="shop" className={`${isShop ? "mt-2" : "mt-11"} mb-6 flex items-end justify-between gap-4`}>
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
            A little something for you
          </span>
          <h2 className="mt-2 text-3xl text-[var(--text)] md:text-4xl">
            Discover your <em>next favourite.</em>
          </h2>
        </div>
        <span className="hidden text-xs text-[var(--text-muted)] md:inline">
          Thoughtful picks. Everyday prices.
        </span>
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
        }}
        onSortChange={(val) => {
          setSort(val);
          setPage(1);
        }}
        onCategoryChange={(val) => {
          setCategory(val);
          setPage(1);
        }}
        onPriceApply={(min, max) => {
          setMinPrice(min);
          setMaxPrice(max);
          setPage(1);
        }}
        onPriceClear={() => {
          setMinPrice("");
          setMaxPrice("");
          setPage(1);
        }}
      />

      {loading ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-x-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-3">
              <div className="h-[180px] animate-pulse rounded-lg bg-[var(--surface-alt)] sm:h-[235px]" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-[var(--surface-alt)]" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-[var(--surface-alt)]" />
            </div>
          ))}
        </div>
      ) : error ? (
        <EmptyState
          icon={AlertCircle}
          message={error}
          action={
            <button
              type="button"
              onClick={fetchProducts}
              className="rounded-full border border-[var(--border)] bg-[var(--surface-alt)] px-4 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Retry
            </button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={SearchX}
          message="No products found. Try adjusting your search or filters."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-x-6">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
