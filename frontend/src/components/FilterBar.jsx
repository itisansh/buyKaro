import { useEffect, useRef, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { CustomSelect } from "./Select.jsx";

const SORT_OPTIONS = [
  { value: "", label: "Sort by" },
  { value: "low", label: "Price: Low to High" },
  { value: "high", label: "Price: High to Low" },
];

export function FilterBar({
  search,
  sort,
  category,
  minPrice,
  maxPrice,
  categories,
  onSearchChange,
  onSearchSubmit,
  onSortChange,
  onCategoryChange,
  onPriceApply,
  onPriceClear,
}) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [draftMin, setDraftMin] = useState(minPrice);
  const [draftMax, setDraftMax] = useState(maxPrice);
  const wrapRef = useRef(null);

  useEffect(() => {
    setDraftMin(minPrice);
    setDraftMax(maxPrice);
  }, [minPrice, maxPrice]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setPanelOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setPanelOpen(false);
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const categoryOptions = [
    { value: "", label: "All Categories" },
    ...categories.map((cat) => ({ value: cat, label: cat })),
  ];

  const activeCount = (minPrice ? 1 : 0) + (maxPrice ? 1 : 0);

  return (
    <section
      aria-label="Catalog filters"
      className="mb-7 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3"
    >
      <div className="relative col-span-2 min-w-[200px] sm:flex-1">
        <button
          type="button"
          onClick={onSearchSubmit}
          aria-label="Search products"
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSearchSubmit();
          }}
          placeholder="Search products..."
          aria-label="Search products"
          className="h-11 w-full rounded-full border border-[var(--border)] bg-[var(--surface-alt)] pl-10 pr-4 text-sm text-[var(--text)] placeholder:text-[var(--text-faint)]"
        />
      </div>

      <CustomSelect
        value={sort}
        options={SORT_OPTIONS}
        placeholder="Sort by"
        ariaLabel="Sort products"
        onChange={onSortChange}
        className="col-span-1 sm:w-[185px]"
      />

      <CustomSelect
        value={category}
        options={categoryOptions}
        placeholder="All Categories"
        ariaLabel="Filter by category"
        onChange={onCategoryChange}
        className="col-span-1 sm:w-[185px]"
      />

      <div ref={wrapRef} className="relative col-span-2 sm:col-span-1">
        <button
          type="button"
          onClick={() => setPanelOpen((prev) => !prev)}
          aria-expanded={panelOpen}
          aria-controls="price-filter-panel"
          className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors sm:w-auto ${
            activeCount > 0
              ? "border-[#292923] bg-[#eacbf9] text-[#292923]"
              : "border-[var(--border)] bg-[var(--surface-alt)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Price Filters
          {activeCount > 0 && (
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#292923] px-1 text-[11px] text-[#ffffef]">
              {activeCount}
            </span>
          )}
        </button>

        {panelOpen && (
          <div
            id="price-filter-panel"
            className="absolute left-0 top-full z-40 mt-2 w-full max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-lg sm:left-auto sm:right-0 sm:w-64"
          >
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Price Range (₹)
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min="0"
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                placeholder="Min"
                aria-label="Minimum price"
                className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
              />
              <input
                type="number"
                min="0"
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                placeholder="Max"
                aria-label="Maximum price"
                className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
              />
            </div>
            <div className="mt-3.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onPriceApply(draftMin, draftMax);
                  setPanelOpen(false);
                }}
                className="flex-1 rounded-lg border border-[#292923] bg-[#eacbf9] px-3 py-2 text-xs font-semibold text-[#292923] hover:bg-[#dfb4f3]"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftMin("");
                  setDraftMax("");
                  onPriceClear();
                  setPanelOpen(false);
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
