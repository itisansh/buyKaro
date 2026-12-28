import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { FlyToCartProvider } from "@/animations/FlyToCartContext.jsx";
import { WeatherProvider } from "./context/WeatherContext.jsx";
import { Layout } from "./components/Layout.jsx";
import { HomePage } from "./pages/HomePage.jsx";
import { ProductDetailPage } from "./pages/ProductDetailPage.jsx";
import { CartPage } from "./pages/CartPage.jsx";
import { OrdersPage } from "./pages/OrdersPage.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
import { SignupPage } from "./pages/SignupPage.jsx";
import { AdminPage } from "./pages/AdminPage.jsx";

const WeatherCanvas = lazy(() => import("./components/motion/WeatherCanvas.jsx"));
const FxOverlayCanvas = lazy(() => import("./components/motion/FxOverlayCanvas.jsx"));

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
              <Route path="/products/:id" element={<ProductDetailPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Route>
          </Routes>
        </FlyToCartProvider>
      </WeatherProvider>
    </MotionConfig>
  );
}
