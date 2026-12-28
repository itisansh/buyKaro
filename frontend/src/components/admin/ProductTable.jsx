import { PackageOpen } from "lucide-react";
import { SafeImage } from "../SafeImage.jsx";
import { EmptyState } from "../EmptyState.jsx";
import { formatPrice } from "../../lib/utils.js";

export function ProductTable({ products, busy, onEdit, onDelete }) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl text-[var(--text)]">Catalog products</h2>
        <span className="text-xs font-medium text-[var(--text-muted)]">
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
            <thead className="border-b border-[var(--border)] bg-[var(--surface-alt)] text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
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
                const stockClass =
                  p.stock === 0
                    ? "bg-[var(--danger-bg)] text-[var(--danger-text)]"
                    : p.stock <= 5
                      ? "bg-[var(--warning-bg)] text-[var(--warning-text)]"
                      : "bg-[var(--success-bg)] text-[var(--success-text)]";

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
                          className="h-12 w-12 shrink-0 rounded-lg bg-[var(--surface-alt)] object-cover"
                        />
                        <div>
                          <div className="font-medium text-[var(--text)]">{p.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">ID #{Number(p.id)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-muted)]">{p.category}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text)]">₹{formatPrice(p.price)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${stockClass}`}>
                        {Number(p.stock) === 0 ? "Out of stock" : `${Number(p.stock)} in stock`}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">{p.createdAt}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onEdit(p)}
                          className="rounded-md border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onDelete(p)}
                          className="rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-1.5 text-xs font-medium text-[var(--danger-text)] disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
