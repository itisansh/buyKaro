import { useEffect, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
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

const ALL_VALUE = "__all__";

const SORT_OPTIONS = [
  { value: ALL_VALUE, label: "Sort by" },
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

  useEffect(() => {
    setDraftMin(minPrice);
    setDraftMax(maxPrice);
  }, [minPrice, maxPrice]);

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
          className="absolute left-3.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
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
          className="rounded-full bg-secondary pl-10 pr-4"
        />
      </div>

      <Select
        value={sort || ALL_VALUE}
        onValueChange={(val) => onSortChange(val === ALL_VALUE ? "" : val)}
      >
        <SelectTrigger aria-label="Sort products" className="col-span-1 sm:w-[185px]">
          <SelectValue placeholder="Sort by" />
        </SelectTrigger>
        <SelectContent>
          {SORT_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={category || ALL_VALUE}
        onValueChange={(val) => onCategoryChange(val === ALL_VALUE ? "" : val)}
      >
        <SelectTrigger aria-label="Filter by category" className="col-span-1 sm:w-[185px]">
          <SelectValue placeholder="All Categories" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_VALUE}>All Categories</SelectItem>
          {categories.map((cat) => (
            <SelectItem key={cat} value={cat}>
              {cat}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="col-span-2 sm:col-span-1">
        <Popover open={panelOpen} onOpenChange={setPanelOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant={activeCount > 0 ? "default" : "secondary"}
              size="pill"
              className={cn("h-11 w-full px-4 text-sm sm:w-auto", activeCount === 0 && "font-medium")}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Price Filters</span>
              {activeCount > 0 && (
                <Badge className="ml-0.5 h-5 min-w-[20px] bg-[#292923] px-1.5 text-[11px] text-[#ffffef]">
                  {activeCount}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[calc(100vw-2rem)] sm:w-64">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Price Range (₹)
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                type="number"
                min="0"
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                placeholder="Min"
                aria-label="Minimum price"
                className="h-10"
              />
              <Input
                type="number"
                min="0"
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                placeholder="Max"
                aria-label="Maximum price"
                className="h-10"
              />
            </div>
            <div className="mt-3.5 flex gap-2">
              <Button
                type="button"
                size="sm"
                className="h-9 flex-1"
                onClick={() => {
                  onPriceApply(draftMin, draftMax);
                  setPanelOpen(false);
                }}
              >
                Apply
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-9"
                onClick={() => {
                  setDraftMin("");
                  setDraftMax("");
                  onPriceClear();
                  setPanelOpen(false);
                }}
              >
                Clear
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </section>
  );
}
