import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldAlert, AlertCircle } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { buildLoginUrl } from "../lib/utils.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { EmptyState } from "../components/EmptyState.jsx";
import { ProductForm } from "../components/admin/ProductForm.jsx";
import { ProductTable } from "../components/admin/ProductTable.jsx";
import { ChangePasswordCard } from "../components/admin/ChangePasswordCard.jsx";

export function AdminPage() {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState("loading"); // loading | ready | denied | error
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Admin Panel — buyKaro.";
  }, []);

  const loadProducts = useCallback(async () => {
    setStatus("loading");
    setMessage("");
    const res = await apiRequest("/admin/products");
    if (res.status === 401) {
      navigate(buildLoginUrl("/admin"), { replace: true });
      return;
    }
    if (res.status === 403) {
      setStatus("denied");
      setMessage(res.message || "Admin access is required to manage products.");
      return;
    }
    if (!res.ok) {
      setStatus("error");
      setMessage(res.message || "Could not load catalog products.");
      return;
    }
    setProducts(Array.isArray(res.products) ? res.products : []);
    setStatus("ready");
  }, [navigate]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate(buildLoginUrl("/admin"), { replace: true });
      return;
    }
    loadProducts();
  }, [user, authLoading, loadProducts, navigate]);

  const handleSave = async (payload, editingId) => {
    setBusy(true);
    const res = await apiRequest(
      editingId ? `/admin/products/${encodeURIComponent(editingId)}` : "/admin/products",
      { method: editingId ? "PUT" : "POST", body: payload },
    );
    setBusy(false);

    if (res.status === 401) return navigate(buildLoginUrl("/admin"));
    if (res.status === 403) {
      setStatus("denied");
      setMessage(res.message || "Admin access required.");
      return res;
    }
    if (!res.ok) {
      showToast(res.message || "Could not save product.", "error");
      return res;
    }
    showToast(res.message || (editingId ? "Product updated." : "Product added."), "success");
    setEditing(null);
    await loadProducts();
    return res;
  };

  const handleDelete = async (product) => {
    if (busy) return;
    if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) return;

    setBusy(true);
    const res = await apiRequest(`/admin/products/${encodeURIComponent(product.id)}`, {
      method: "DELETE",
    });
    setBusy(false);

    if (res.status === 401) return navigate(buildLoginUrl("/admin"));
    if (res.status === 403) {
      setStatus("denied");
      setMessage(res.message || "Admin access required.");
      return;
    }
    if (!res.ok) {
      showToast(res.message || "Could not delete product.", "error");
      return;
    }
    if (editing?.id === product.id) setEditing(null);
    showToast(res.message || "Product deleted.", "success");
    await loadProducts();
  };

  return (
    <div className="space-y-6">
      <div>
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
          Store management
        </span>
        <h1 className="my-3 text-4xl text-[var(--text)] md:text-5xl">
          Admin <em>panel.</em>
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          Add, edit, or remove products in the MongoDB catalog.
        </p>
      </div>

      {status === "loading" && (
        <div className="space-y-4">
          <div className="h-56 animate-pulse rounded-xl bg-[var(--surface-alt)]" />
          <div className="h-64 animate-pulse rounded-xl bg-[var(--surface-alt)]" />
        </div>
      )}

      {status === "denied" && (
        <EmptyState
          icon={ShieldAlert}
          message={message}
          action={
            <Link
              to="/home"
              className="rounded-md border border-[#292923] bg-[#eacbf9] px-5 py-2.5 text-xs font-semibold text-[#292923]"
            >
              Back to store ↗
            </Link>
          }
        />
      )}

      {status === "error" && (
        <EmptyState
          icon={AlertCircle}
          message={message}
          action={
            <button
              type="button"
              onClick={loadProducts}
              className="rounded-full border border-[var(--border)] bg-[var(--surface-alt)] px-5 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Retry
            </button>
          }
        />
      )}

      {status === "ready" && (
        <>
          <ProductForm
            editingProduct={editing}
            busy={busy}
            onSave={handleSave}
            onCancel={() => setEditing(null)}
          />
          <ProductTable
            products={products}
            busy={busy}
            onEdit={(p) => {
              setEditing(p);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onDelete={handleDelete}
          />
          <ChangePasswordCard />
        </>
      )}
    </div>
  );
}
