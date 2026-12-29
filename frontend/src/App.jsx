import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { FlyToCartProvider } from "@/animations/FlyToCartContext.jsx";
import { WeatherProvider } from "./context/WeatherContext.jsx";
import { Layout } from "./components/Layout.jsx";
import { HomePage } from "./pages/HomePage.jsx";

const WeatherCanvas = lazy(() => import("./components/motion/WeatherCanvas.jsx"));
const FxOverlayCanvas = lazy(() => import("./components/motion/FxOverlayCanvas.jsx"));

const ProductDetailPage = lazy(() =>
  import("./pages/ProductDetailPage.jsx").then((m) => ({
    default: m.ProductDetailPage,
  })),
);
const CartPage = lazy(() =>
  import("./pages/CartPage.jsx").then((m) => ({ default: m.CartPage })),
);
const OrdersPage = lazy(() =>
  import("./pages/OrdersPage.jsx").then((m) => ({ default: m.OrdersPage })),
);
const LoginPage = lazy(() =>
  import("./pages/LoginPage.jsx").then((m) => ({ default: m.LoginPage })),
);
const SignupPage = lazy(() =>
  import("./pages/SignupPage.jsx").then((m) => ({ default: m.SignupPage })),
);
const AdminPage = lazy(() =>
  import("./pages/AdminPage.jsx").then((m) => ({ default: m.AdminPage })),
);

function RouteFallback() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="flex min-h-[45vh] items-center justify-center py-16"
    >
      <div className="flex flex-col items-center gap-3">
        <span
          className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--ink)] motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span className="text-xs font-medium tracking-wide text-[var(--text-muted)]">
          Loading…
        </span>
      </div>
    </div>
  );
}

function LazyRoute({ children }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <WeatherProvider>
        <FlyToCartProvider>
          <Suspense fallback={null}>
            <WeatherCanvas />
            <FxOverlayCanvas />
          </Suspense>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route path="/home" element={<HomePage isShop={false} />} />
              <Route path="/shop" element={<HomePage isShop={true} />} />
              <Route
                path="/products/:id"
                element={
                  <LazyRoute>
                    <ProductDetailPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/cart"
                element={
                  <LazyRoute>
                    <CartPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/orders"
                element={
                  <LazyRoute>
                    <OrdersPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/login"
                element={
                  <LazyRoute>
                    <LoginPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/signup"
                element={
                  <LazyRoute>
                    <SignupPage />
                  </LazyRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <LazyRoute>
                    <AdminPage />
                  </LazyRoute>
                }
              />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Route>
          </Routes>
        </FlyToCartProvider>
      </WeatherProvider>
    </MotionConfig>
  );
}
