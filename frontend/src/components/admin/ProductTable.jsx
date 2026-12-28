import { PackageOpen } from "lucide-react";
import { SafeImage } from "../SafeImage.jsx";
import { EmptyState } from "../EmptyState.jsx";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPrice } from "../../lib/utils.js";

export function ProductTable({ products, busy, onEdit, onDelete }) {
  return (
    <Card className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl text-foreground">Catalog products</h2>
        <span className="text-xs font-medium text-muted-foreground">
          {products.length} {products.length === 1 ? "item" : "items"}
        </span>
      </div>

      {products.length === 0 ? (
        <EmptyState
          icon={PackageOpen}
          message="No products in the catalog yet. Add your first item above."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-secondary text-[10px] uppercase tracking-widest text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3">Added</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-soft)]">
              {products.map((p) => {
                const stockVariant =
                  p.stock === 0 ? "destructive" : p.stock <= 5 ? "warning" : "success";

                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={p.image}
                          alt={p.name}
                          width="48"
                          height="48"
                          loading="lazy"
                          decoding="async"
                          className="h-12 w-12 shrink-0 rounded-lg bg-secondary object-cover"
                        />
                        <div>
                          <div className="font-medium text-foreground">{p.name}</div>
                          <div className="text-[11px] text-muted-foreground">ID #{Number(p.id)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{p.category}</td>
                    <td className="px-4 py-3 font-medium text-foreground">₹{formatPrice(p.price)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={stockVariant}>
                        {Number(p.stock) === 0 ? "Out of stock" : `${Number(p.stock)} in stock`}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{p.createdAt}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => onEdit(p)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={busy}
                          onClick={() => onDelete(p)}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
