import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api.js";
import { useAuth } from "./AuthContext.jsx";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async () => {
    if (!user) {
      setItems([]);
      return { ok: false, status: 401, cart: [] };
    }
    setLoading(true);
    const res = await apiRequest("/cart");
    setLoading(false);
    if (res.ok && Array.isArray(res.cart)) {
      setItems(res.cart);
    } else if (res.status === 401) {
      setItems([]);
    }
    return res;
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (user) refreshCart();
    else setItems([]);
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

  return (
    <CartContext.Provider value={{ items, itemCount, loading, refreshCart, addItem, updateItem, removeItem }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
