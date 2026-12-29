import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "./AuthContext.jsx";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const inFlightRef = useRef(null);

  const refreshCart = useCallback(async () => {
    if (!user) {
      inFlightRef.current = null;
      setItems((prev) => (prev.length === 0 ? prev : []));
      return { ok: false, status: 401, cart: [] };
    }
    if (inFlightRef.current) {
      return inFlightRef.current;
    }
    setLoading(true);
    const promise = apiRequest("/cart")
      .then((res) => {
        if (inFlightRef.current !== promise) return res;
        if (res.ok && Array.isArray(res.cart)) {
          setItems(res.cart);
        } else if (res.status === 401) {
          setItems((prev) => (prev.length === 0 ? prev : []));
        }
        return res;
      })
      .finally(() => {
        if (inFlightRef.current === promise) {
          inFlightRef.current = null;
          setLoading(false);
        }
      });
    inFlightRef.current = promise;
    return promise;
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (user) {
      refreshCart();
    } else {
      inFlightRef.current = null;
      setItems((prev) => (prev.length === 0 ? prev : []));
    }
  }, [user, authLoading, refreshCart]);

  const addItem = useCallback(async (itemId) => {
    const res = await apiRequest("/cart/add", { method: "POST", body: { itemId: Number(itemId) } });
    if (res.ok && Array.isArray(res.cart)) setItems(res.cart);
    return res;
  }, []);

  const updateItem = useCallback(async (itemId, quantity) => {
    const res = await apiRequest("/cart/update", {
      method: "PUT",
      body: { itemId: Number(itemId), quantity: Number(quantity) },
    });
    if (res.ok && Array.isArray(res.cart)) setItems(res.cart);
    return res;
  }, []);

  const removeItem = useCallback(async (itemId) => {
    const res = await apiRequest(`/cart/remove/${encodeURIComponent(itemId)}`, { method: "DELETE" });
    if (res.ok && Array.isArray(res.cart)) setItems(res.cart);
    return res;
  }, []);

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
    [items],
  );

  const qtyById = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const id = Number(item?.id ?? item?.itemId);
      if (!Number.isFinite(id)) continue;
      map.set(id, (map.get(id) || 0) + (Number(item?.quantity) || 0));
    }
    return map;
  }, [items]);

  const value = useMemo(
    () => ({ items, itemCount, qtyById, loading, refreshCart, addItem, updateItem, removeItem }),
    [items, itemCount, qtyById, loading, refreshCart, addItem, updateItem, removeItem],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  return useContext(CartContext);
}
