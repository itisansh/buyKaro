import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { safeImageUrl } from "../../lib/utils.js";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const EMPTY_FORM = {
  name: "",
  category: "",
  price: "",
  stock: "",
  image: "",
};

const CATEGORY_SUGGESTIONS = [
  "Electronics",
  "Footwear",
  "Clothing",
  "Furniture",
  "Kitchen",
  "Accessories",
  "Stationery",
  "Fitness",
  "Home",
  "Office",
];

export function ProductForm({ editingProduct, busy, onSave, onCancel }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState("");
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    setError("");
    setPreviewFailed(false);
    if (editingProduct) {
      setForm({
        name: editingProduct.name ?? "",
        category: editingProduct.category ?? "",
        price: String(editingProduct.price ?? ""),
        stock: String(editingProduct.stock ?? ""),
        image: editingProduct.image ?? "",
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [editingProduct]);

  const previewUrl = safeImageUrl(form.image.trim(), "");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;

    const name = form.name.trim();
    const category = form.category.trim();
    const price = Number(form.price);
    const stock = Number(form.stock);
    const image = form.image.trim();

    if (!name) return setError("Enter a product name.");
    if (!category) return setError("Enter a category.");
    if (form.price === "" || !Number.isFinite(price) || price < 1) {
      return setError("Price must be at least ₹1.");
    }
    if (form.stock === "" || !Number.isSafeInteger(stock) || stock < 0) {
      return setError("Stock must be a non-negative whole number.");
    }
    if (!safeImageUrl(image, "")) {
      return setError("Enter a valid http:// or https:// image URL.");
    }

    setError("");
    const payload = { name, category, price, stock, image };
    if (editingProduct && typeof editingProduct.version === "number") {
      payload.expectedVersion = editingProduct.version;
    }

    const res = await onSave(payload, editingProduct?.id ?? null);
    if (res?.ok) {
      setForm(EMPTY_FORM);
      setPreviewFailed(false);
    } else if (res?.message) {
      setError(res.message);
    }
  };

  return (
    <Card className="p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="text-2xl text-foreground">
          {editingProduct ? `Edit product #${editingProduct.id}` : "Add a product"}
        </h2>
        {editingProduct && (
          <Button
            type="button"
            variant="secondary"
            size="pill"
            disabled={busy}
            onClick={onCancel}
            className="h-8 px-4"
          >
            Cancel edit
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs leading-snug text-[var(--danger-text)]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="product-name">Product name</Label>
          <Input
            id="product-name"
            type="text"
            maxLength={120}
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="e.g. Ceramic Desk Planter"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="product-category">Category</Label>
          <Input
            id="product-category"
            type="text"
            maxLength={60}
            list="category-suggestions"
            value={form.category}
            onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
            placeholder="e.g. Home"
          />
          <datalist id="category-suggestions">
            {CATEGORY_SUGGESTIONS.map((cat) => (
              <option key={cat} value={cat} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="product-price">Price (₹)</Label>
          <Input
            id="product-price"
            type="number"
            min="1"
            step="any"
            value={form.price}
            onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
            placeholder="e.g. 699"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="product-stock">Stock</Label>
          <Input
            id="product-stock"
            type="number"
            min="0"
            step="1"
            value={form.stock}
            onChange={(e) => setForm((prev) => ({ ...prev, stock: e.target.value }))}
            placeholder="e.g. 25"
          />
        </div>

        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="product-image">Image URL (http:// or https://)</Label>
          <Input
            id="product-image"
            type="url"
            value={form.image}
            onChange={(e) => {
              setPreviewFailed(false);
              setForm((prev) => ({ ...prev, image: e.target.value }));
            }}
            placeholder="https://images.pexels.com/..."
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 md:col-span-2">
          <Button type="submit" disabled={busy} className="px-6">
            {busy ? "Saving..." : editingProduct ? "Save Changes" : "Add Product"}
          </Button>

          <div className="flex items-center gap-3">
            {previewUrl && !previewFailed && (
              <img
                src={previewUrl}
                alt="Image preview"
                onError={() => setPreviewFailed(true)}
                className="h-12 w-12 rounded-lg border border-border object-cover"
              />
            )}
            <span className="text-xs text-muted-foreground">
              {previewFailed
                ? "Could not load image preview from that URL."
                : previewUrl
                  ? "Image preview"
                  : "Preview appears here for valid http/https URLs."}
            </span>
          </div>
        </div>
      </form>
    </Card>
  );
}
