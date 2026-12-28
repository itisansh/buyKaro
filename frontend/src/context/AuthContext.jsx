import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    const res = await apiRequest("/auth/me");
    if (res.ok && res.userWithoutPassword) {
      setUser(res.userWithoutPassword);
      setLoading(false);
      return res.userWithoutPassword;
    }
    setUser(null);
    setLoading(false);
    return null;
  }, []);

  useEffect(() => {
    refreshAuth();
    // Re-check auth if restored from bfcache after logout.
    const onPageShow = (event) => {
      if (event.persisted) refreshAuth();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [refreshAuth]);

  const login = useCallback(
    async (email, password) => {
      const res = await apiRequest("/auth/login", { method: "POST", body: { email, password } });
      if (res.ok) await refreshAuth();
      return res;
    },
    [refreshAuth],
  );

  const signup = useCallback(async (email, password) => {
    return apiRequest("/auth/signup", { method: "POST", body: { email, password } });
  }, []);

  const logout = useCallback(async () => {
    const res = await apiRequest("/auth/logout", { method: "POST" });
    setUser(null);
    return res;
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    return apiRequest("/auth/change-password", {
      method: "POST",
      body: { currentPassword, newPassword },
    });
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAdmin: user?.role === "admin",
      refreshAuth,
      login,
      signup,
      logout,
      changePassword,
    }),
    [user, loading, refreshAuth, login, signup, logout, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
