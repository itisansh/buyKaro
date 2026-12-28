import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { SafeImage } from "../SafeImage.jsx";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCart } from "../../context/CartContext.jsx";
import { buildLoginUrl, formatPrice } from "../../lib/utils.js";

// The shopper taps these buttons; the AI itself never adds, orders, or pays (OWASP LLM06).
export function ChatbotProductCard({ product, onCloseMobile }) {
  const { addItem } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [statusLabel, setStatusLabel] = useState(null);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);

  const inStock = Number(product.stock) > 0;

  const handleAction = async (buyNow) => {
    if (busy || !inStock) return;
    setBusy(true);
    setAdded(false);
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
    setAdded(true);
    setStatusLabel("Added");
    setTimeout(() => {
      setAdded(false);
      setStatusLabel(null);
      setBusy(false);
    }, 1500);
  };

  return (
    <Card className="rounded-lg p-2.5">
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
          className="h-11 w-11 shrink-0 rounded-md bg-secondary object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-foreground">{product.name}</p>
          <p className="text-[11px] text-muted-foreground">
            ₹{formatPrice(product.price)} · {inStock ? `${Number(product.stock)} in stock` : "Out of stock"}
          </p>
        </div>
      </Link>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!inStock || busy}
          onClick={() => handleAction(false)}
          className="h-7 gap-1 px-2 text-[11px] [&_svg]:size-3"
        >
          {added && <Check className="h-3 w-3" aria-hidden="true" />}
          <span>{statusLabel || (inStock ? "Add to Cart" : "Out of Stock")}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!inStock || busy}
          onClick={() => handleAction(true)}
          className="h-7 px-2 text-[11px]"
        >
          Buy Now
        </Button>
        <Button asChild variant="secondary" size="sm" className="h-7 bg-card px-2 text-[11px] text-muted-foreground hover:text-foreground">
          <Link to={`/products/${product.id}`} onClick={onCloseMobile}>
            View
          </Link>
        </Button>
      </div>
    </Card>
  );
}
