import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { SPRING_POP } from "@/animations/motionTokens.js";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";

const ALL_VALUE = "__all__";

const SORT_OPTIONS = [
  { value: ALL_VALUE, label: "Sort by" },
  { value: "low", label: "Price: Low to High" },
  { value: "high", label: "Price: High to Low" },
];

function parsePriceBound(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { empty: true, value: null, normalized: "" };
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return { error: "Enter a valid number." };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { error: "Enter a valid finite number." };
  }
  if (num < 0) {
    return { error: "Price cannot be negative." };
  }
  return { empty: false, value: num, normalized: trimmed };
}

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
  onClearAll,
}) {
  const reducedMotion = useReducedMotion();
  const [panelOpen, setPanelOpen] = useState(false);
  const [draftMin, setDraftMin] = useState(minPrice);
  const [draftMax, setDraftMax] = useState(maxPrice);
  const [priceError, setPriceError] = useState("");
  const minInputRef = useRef(null);
  const maxInputRef = useRef(null);

  useEffect(() => {
    setDraftMin(minPrice);
    setDraftMax(maxPrice);
  }, [minPrice, maxPrice]);

  const activeCount = (minPrice ? 1 : 0) + (maxPrice ? 1 : 0);
  const hasUnknownCategory = Boolean(category) && !categories.includes(category);

  const trimmedSearch = search?.trim() || "";
  const activeChips = [];
  if (trimmedSearch) {
    activeChips.push({
      id: "search",
      label: `Search: "${trimmedSearch}"`,
      removeLabel: `Remove search filter ${trimmedSearch}`,
      onRemove: () => onSearchChange(""),
    });
  }
  if (category) {
    activeChips.push({
      id: "category",
      label: `Category: ${category}`,
      removeLabel: `Remove category filter ${category}`,
      onRemove: () => onCategoryChange(""),
    });
  }
  if (minPrice) {
    activeChips.push({
      id: "minPrice",
      label: `Min: ₹${minPrice}`,
      removeLabel: `Remove minimum price filter ₹${minPrice}`,
      onRemove: () => (maxPrice ? onPriceApply("", maxPrice) : onPriceClear()),
    });
  }
  if (maxPrice) {
    activeChips.push({
      id: "maxPrice",
      label: `Max: ₹${maxPrice}`,
      removeLabel: `Remove maximum price filter ₹${maxPrice}`,
      onRemove: () => (minPrice ? onPriceApply(minPrice, "") : onPriceClear()),
    });
  }
  if (sort) {
    const sortLabel =
      sort === "low" ? "Low to High" : sort === "high" ? "High to Low" : sort;
    activeChips.push({
      id: "sort",
      label: `Sort: ${sortLabel}`,
      removeLabel: `Remove sort filter ${sortLabel}`,
      onRemove: () => onSortChange(""),
    });
  }

  const handlePopoverOpenChange = (open) => {
    setPanelOpen(open);
    if (open) {
      setDraftMin(minPrice);
      setDraftMax(maxPrice);
      setPriceError("");
    }
  };

  const handlePriceSubmit = (event) => {
    event.preventDefault();
    if (minInputRef.current?.validity?.badInput || maxInputRef.current?.validity?.badInput) {
      setPriceError("Enter valid numbers for min and max price.");
      return;
    }
    const minParsed = parsePriceBound(draftMin);
    if (minParsed.error) {
      setPriceError(minParsed.error);
      return;
    }
    const maxParsed = parsePriceBound(draftMax);
    if (maxParsed.error) {
      setPriceError(maxParsed.error);
      return;
    }
    if (!minParsed.empty && !maxParsed.empty && minParsed.value > maxParsed.value) {
      setPriceError("Min price cannot be greater than max price.");
      return;
    }
    setPriceError("");
    onPriceApply(minParsed.normalized, maxParsed.normalized);
    setPanelOpen(false);
  };

  const handleClearAll = () => {
    setDraftMin("");
    setDraftMax("");
    setPriceError("");
    setPanelOpen(false);
    if (typeof onClearAll === "function") {
      onClearAll();
      return;
    }
    onSearchChange("");
    onSortChange("");
    onCategoryChange("");
    onPriceClear();
  };

  const itemMotion = (delay) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] },
        };

  return (
    <section aria-label="Catalog filters" className="mb-7 space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
        <motion.div className="relative col-span-2 min-w-[200px] sm:flex-1" {...itemMotion(0)}>
          <button
            type="button"
            onClick={onSearchSubmit}
            aria-label="Search products"
            data-cursor="button"
            className="absolute left-1.5 top-1/2 inline-flex min-h-[36px] min-w-[36px] -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground active:scale-95"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
          <Input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSearchSubmit();
            }}
            placeholder="Search products..."
            aria-label="Search products"
            data-cursor="input"
            className="rounded-full bg-secondary pl-11 pr-10 [&::-webkit-search-cancel-button]:hidden"
          />
          <AnimatePresence initial={false}>
            {Boolean(search) && (
              <motion.button
                key="search-clear"
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                data-cursor="button"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.75 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.75 }}
                transition={reducedMotion ? { duration: 0 } : SPRING_POP}
                className="absolute right-1.5 top-1/2 inline-flex min-h-[32px] min-w-[32px] -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background/70 hover:text-foreground active:scale-95"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </motion.button>
            )}
          </AnimatePresence>
        </motion.div>

        <motion.div className="col-span-1 min-w-0" {...itemMotion(0.04)}>
          <Select
            value={sort || ALL_VALUE}
            onValueChange={(val) => onSortChange(val === ALL_VALUE ? "" : val)}
          >
            <SelectTrigger
              aria-label="Sort products"
              data-cursor="button"
              className="w-full min-w-0 px-2.5 text-xs transition-transform duration-150 active:scale-[0.97] sm:w-[185px] sm:px-4 sm:text-sm [&>span]:truncate"
            >
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent data-lenis-prevent>
              {SORT_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </motion.div>

        <motion.div className="col-span-1 min-w-0" {...itemMotion(0.08)}>
          <Select
            value={category || ALL_VALUE}
            onValueChange={(val) => onCategoryChange(val === ALL_VALUE ? "" : val)}
          >
            <SelectTrigger
              aria-label="Filter by category"
              data-cursor="button"
              className="w-full min-w-0 px-2.5 text-xs transition-transform duration-150 active:scale-[0.97] sm:w-[185px] sm:px-4 sm:text-sm [&>span]:truncate"
            >
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent data-lenis-prevent>
              <SelectItem value={ALL_VALUE}>All Categories</SelectItem>
              {hasUnknownCategory && (
                <SelectItem value={category}>{category}</SelectItem>
              )}
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </motion.div>

        <motion.div className="col-span-2 flex items-center gap-2 sm:col-span-1" {...itemMotion(0.12)}>
          <Popover open={panelOpen} onOpenChange={handlePopoverOpenChange}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant={activeCount > 0 ? "default" : "secondary"}
                size="pill"
                data-cursor="button"
                className={cn(
                  "h-11 flex-1 px-4 text-sm transition-transform duration-150 active:scale-[0.96] sm:flex-none",
                  activeCount === 0 && "font-medium",
                )}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span>Price Filters</span>
                <AnimatePresence mode="popLayout" initial={false}>
                  {activeCount > 0 && (
                    <motion.span
                      key={activeCount}
                      initial={reducedMotion ? false : { scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                      transition={reducedMotion ? { duration: 0 } : SPRING_POP}
                      className="ml-0.5 inline-flex"
                    >
                      <Badge className="h-5 min-w-[20px] bg-[#292923] px-1.5 py-0 text-[11px] text-[#ffffef]">
                        {activeCount}
                      </Badge>
                    </motion.span>
                  )}
                </AnimatePresence>
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              data-lenis-prevent
              className="w-[calc(100vw-2rem)] sm:w-64"
            >
              <form noValidate onSubmit={handlePriceSubmit}>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Price Range (₹)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <Input
                    ref={minInputRef}
                    type="number"
                    min="0"
                    step="any"
                    value={draftMin}
                    onChange={(e) => {
                      setDraftMin(e.target.value);
                      if (priceError) setPriceError("");
                    }}
                    placeholder="Min"
                    aria-label="Minimum price"
                    aria-invalid={Boolean(priceError)}
                    aria-describedby={priceError ? "price-filter-error" : undefined}
                    data-cursor="input"
                    className="h-10"
                  />
                  <Input
                    ref={maxInputRef}
                    type="number"
                    min="0"
                    step="any"
                    value={draftMax}
                    onChange={(e) => {
                      setDraftMax(e.target.value);
                      if (priceError) setPriceError("");
                    }}
                    placeholder="Max"
                    aria-label="Maximum price"
                    aria-invalid={Boolean(priceError)}
                    aria-describedby={priceError ? "price-filter-error" : undefined}
                    data-cursor="input"
                    className="h-10"
                  />
                </div>
                {priceError && (
                  <p
                    id="price-filter-error"
                    role="alert"
                    className="mt-2 text-xs font-medium text-destructive"
                  >
                    {priceError}
                  </p>
                )}
                <div className="mt-3.5 flex gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    data-cursor="button"
                    className="h-9 flex-1 transition-transform duration-150 active:scale-[0.96]"
                  >
                    Apply
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-cursor="button"
                    className="h-9 transition-transform duration-150 active:scale-[0.96]"
                    onClick={() => {
                      setDraftMin("");
                      setDraftMax("");
                      setPriceError("");
                      onPriceClear();
                      setPanelOpen(false);
                    }}
                  >
                    Clear
                  </Button>
                </div>
              </form>
            </PopoverContent>
          </Popover>
        </motion.div>
      </div>

      <AnimatePresence initial={false}>
        {activeChips.length > 0 && (
          <motion.div
            key="active-filter-chips"
            initial={reducedMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
            aria-label="Active filters"
            className="flex flex-wrap items-center gap-2"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {activeChips.map((chip) => (
                <motion.button
                  key={chip.id}
                  layout={!reducedMotion}
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={chip.removeLabel}
                  data-cursor="button"
                  initial={reducedMotion ? false : { opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.88 }}
                  transition={reducedMotion ? { duration: 0 } : SPRING_POP}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-[var(--lilac-soft)] px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-[var(--text)] active:scale-[0.96]"
                >
                  <span className="max-w-[180px] truncate">{chip.label}</span>
                  <X className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                </motion.button>
              ))}
            </AnimatePresence>

            {activeChips.length > 1 && (
              <motion.button
                key="clear-all-chips"
                layout={!reducedMotion}
                type="button"
                onClick={handleClearAll}
                data-cursor="button"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                transition={reducedMotion ? { duration: 0 } : SPRING_POP}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline active:scale-[0.96]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>Clear all</span>
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
