import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { SafeImage } from "./SafeImage.jsx";
import { useCart } from "../context/CartContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { buildLoginUrl, formatPrice } from "../lib/utils.js";

export function ProductCard({ product }) {
  const { addItem } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);

  const outOfStock = Number(product.stock) === 0;

  const handleAdd = async () => {
    if (busy || outOfStock) return;
    setBusy(true);
    const res = await addItem(product.id);
    setBusy(false);

    if (res.status === 401) {
      showToast("Please log in to add items to your cart.", "info");
      navigate(buildLoginUrl(`${location.pathname}${location.search}`));
      return;
    }
    if (res.ok) showToast("Added to cart.", "success");
    else showToast(res.message || "Could not add to cart.", "error");
  };

  return (
    <article className="group flex flex-col transition-transform duration-200 hover:-translate-y-0.5">
      <Link to={`/products/${product.id}`} className="mb-4 block overflow-hidden rounded-lg bg-[var(--surface-alt)]">
        <SafeImage
          src={product.image}
          alt={product.name}
          loading="lazy"
          decoding="async"
          width="300"
          height="240"
          className="h-[180px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] sm:h-[235px]"
        />
      </Link>
      <h3 className="text-sm font-semibold tracking-tight text-[var(--text)]">
        <Link to={`/products/${product.id}`} className="hover:underline">
          {product.name}
        </Link>
      </h3>
      <p className="mt-1 text-[15px] text-[var(--text)]">₹{formatPrice(product.price)}</p>
      <p className="mb-3.5 mt-0.5 text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
        {product.category}
      </p>
      <button
        type="button"
        disabled={outOfStock || busy}
        onClick={handleAdd}
        className="mt-auto w-fit rounded-full border border-[var(--text)] bg-transparent px-4.5 py-2 text-xs font-medium text-[var(--text)] transition-colors hover:border-[#292923] hover:bg-[#eacbf9] hover:text-[#292923] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-[var(--text)]"
      >
        {outOfStock ? "Out of stock" : busy ? "Adding..." : "Add to Cart"}
      </button>
    </article>
  );
}
