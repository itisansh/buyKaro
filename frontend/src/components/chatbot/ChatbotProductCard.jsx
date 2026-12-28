import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { SafeImage } from "../SafeImage.jsx";
import { useCart } from "../../context/CartContext.jsx";
import { buildLoginUrl, formatPrice } from "../../lib/utils.js";

// The shopper taps these buttons; the AI itself never adds, orders, or pays (OWASP LLM06).
export function ChatbotProductCard({ product, onCloseMobile }) {
  const { addItem } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [statusLabel, setStatusLabel] = useState(null);
  const [busy, setBusy] = useState(false);

  const inStock = Number(product.stock) > 0;

  const handleAction = async (buyNow) => {
    if (busy || !inStock) return;
    setBusy(true);
    setStatusLabel(buyNow ? "Opening..." : "Adding...");

    const res = await addItem(product.id);
    if (res.status === 401) {
      setStatusLabel("Login required");
      setTimeout(() => {
        onCloseMobile?.();
        navigate(buildLoginUrl(`${location.pathname}${location.search}`));
      }, 500);
      return;
    }
    if (!res.ok) {
      setStatusLabel(res.message || "Error");
      setTimeout(() => {
        setStatusLabel(null);
        setBusy(false);
      }, 1600);
      return;
    }
    if (buyNow) {
      onCloseMobile?.();
      navigate("/cart");
      return;
    }
    setStatusLabel("Added ✓");
    setTimeout(() => {
      setStatusLabel(null);
      setBusy(false);
    }, 1500);
  };

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
      <Link
        to={`/products/${product.id}`}
        onClick={onCloseMobile}
        className="flex items-center gap-2.5 hover:opacity-90"
      >
        <SafeImage
          src={product.image}
          alt={product.name}
          width="44"
          height="44"
          loading="lazy"
          decoding="async"
          className="h-11 w-11 shrink-0 rounded-md bg-[var(--surface-alt)] object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-[var(--text)]">{product.name}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            ₹{formatPrice(product.price)} · {inStock ? `${Number(product.stock)} in stock` : "Out of stock"}
          </p>
        </div>
      </Link>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          disabled={!inStock || busy}
          onClick={() => handleAction(false)}
          className="rounded-md border border-[var(--border)] bg-[var(--surface-alt)] px-2 py-1.5 text-[11px] font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
        >
          {statusLabel || (inStock ? "Add to Cart" : "Out of Stock")}
        </button>
        <button
          type="button"
          disabled={!inStock || busy}
          onClick={() => handleAction(true)}
          className="rounded-md border border-[#292923] bg-[#eacbf9] px-2 py-1.5 text-[11px] font-semibold text-[#292923] hover:bg-[#dfb4f3] disabled:opacity-50"
        >
          Buy Now
        </button>
        <Link
          to={`/products/${product.id}`}
          onClick={onCloseMobile}
          className="inline-flex items-center justify-center rounded-md border border-[var(--border)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
        >
          View
        </Link>
      </div>
    </div>
  );
}
