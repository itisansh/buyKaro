import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { buildLoginUrl, formatPrice } from "../lib/utils.js";
import { SafeImage } from "../components/SafeImage.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { useCart } from "../context/CartContext.jsx";
import { useToast } from "../context/ToastContext.jsx";

export function ProductDetailPage() {
  const { id } = useParams();
  const { addItem } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    apiRequest(`/products/${encodeURIComponent(id)}`).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok || !res.productObj) {
        setError(res.message || "Product not found.");
        document.title = "Product Not Found — buyKaro.";
        return;
      }
      setProduct(res.productObj);
      document.title = `${res.productObj.name} — buyKaro.`;
    });

    return () => {
      active = false;
    };
  }, [id]);

  const handleAdd = async () => {
    if (!product || busy || Number(product.stock) === 0) return;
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

  if (loading) {
    return (
      <div className="grid gap-10 py-6 md:grid-cols-2">
        <div className="h-[340px] animate-pulse rounded-xl bg-[var(--surface-alt)] md:h-[460px]" />
        <div className="space-y-4 self-center">
          <div className="h-4 w-24 animate-pulse rounded bg-[var(--surface-alt)]" />
          <div className="h-12 w-3/4 animate-pulse rounded bg-[var(--surface-alt)]" />
          <div className="h-8 w-32 animate-pulse rounded bg-[var(--surface-alt)]" />
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <EmptyState
        icon={AlertCircle}
        message={error || "Product not found."}
        action={
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 rounded-full border border-[#292923] bg-[#eacbf9] px-5 py-2.5 text-xs font-semibold text-[#292923]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to shop
          </Link>
        }
      />
    );
  }

  const outOfStock = Number(product.stock) === 0;

  return (
    <div>
      <Link
        to="/shop"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to collection
      </Link>

      <section className="grid items-center gap-7 md:grid-cols-2 md:gap-14">
        <div className="overflow-hidden rounded-xl bg-[var(--surface-alt)]">
          <SafeImage
            src={product.image}
            alt={product.name}
            decoding="async"
            className="aspect-[4/3] w-full object-cover md:aspect-auto md:h-[460px]"
          />
        </div>

        <div>
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
            {product.category}
          </span>
          <h1 className="my-3 text-4xl leading-tight text-[var(--text)] md:my-4 md:text-5xl">
            {product.name}
          </h1>
          <p
            style={{ fontFamily: "var(--font-display)" }}
            className="mb-3 text-3xl text-[var(--text)] md:mb-4"
          >
            ₹{formatPrice(product.price)}
          </p>
          <p
            className={`mb-5 text-sm font-medium md:mb-6 ${
              outOfStock ? "text-[var(--danger-text)]" : "text-[var(--success-text)]"
            }`}
          >
            {outOfStock ? "Currently unavailable" : `${Number(product.stock)} in stock`}
          </p>
          <button
            type="button"
            disabled={outOfStock || busy}
            onClick={handleAdd}
            className="w-full rounded-md border border-[#292923] bg-[#eacbf9] px-6 py-3.5 text-sm font-semibold text-[#292923] transition-colors hover:bg-[#dfb4f3] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-[210px]"
          >
            {outOfStock ? "Out of stock" : busy ? "Adding..." : "Add to Cart"}
          </button>
          <p className="mt-8 border-t border-[var(--border)] pt-5 text-xs text-[var(--text-muted)]">
            Prices shown in INR. Final stock and totals are verified securely at checkout.
          </p>
        </div>
      </section>
    </div>
  );
}
