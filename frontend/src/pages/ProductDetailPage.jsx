import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { buildLoginUrl, formatPrice } from "../lib/utils.js";
import { SafeImage } from "../components/SafeImage.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { Button } from "@/components/ui/button";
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
        <div className="h-[340px] animate-pulse rounded-xl bg-secondary md:h-[460px]" />
        <div className="space-y-4 self-center">
          <div className="h-4 w-24 animate-pulse rounded bg-secondary" />
          <div className="h-12 w-3/4 animate-pulse rounded bg-secondary" />
          <div className="h-8 w-32 animate-pulse rounded bg-secondary" />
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
          <Button asChild size="pill" className="[&_svg]:size-3.5">
            <Link to="/shop">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to shop</span>
            </Link>
          </Button>
        }
      />
    );
  }

  const outOfStock = Number(product.stock) === 0;

  return (
    <div>
      <Link
        to="/shop"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium leading-none text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Back to collection</span>
      </Link>

      <section className="grid items-center gap-7 md:grid-cols-2 md:gap-14">
        <div className="overflow-hidden rounded-xl bg-secondary">
          <SafeImage
            src={product.image}
            alt={product.name}
            decoding="async"
            className="aspect-[4/3] w-full object-cover md:aspect-auto md:h-[460px]"
          />
        </div>

        <div>
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            {product.category}
          </span>
          <h1 className="my-3 text-4xl leading-tight text-foreground md:my-4 md:text-5xl">
            {product.name}
          </h1>
          <p
            style={{ fontFamily: "var(--font-display)" }}
            className="mb-3 text-3xl text-foreground md:mb-4"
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
          <Button
            type="button"
            size="lg"
            disabled={outOfStock || busy}
            onClick={handleAdd}
            className="w-full sm:w-auto sm:min-w-[210px]"
          >
            {outOfStock ? "Out of stock" : busy ? "Adding..." : "Add to Cart"}
          </Button>
          <p className="mt-8 border-t border-border pt-5 text-xs text-muted-foreground">
            Prices shown in INR. Final stock and totals are verified securely at checkout.
          </p>
        </div>
      </section>
    </div>
  );
}
