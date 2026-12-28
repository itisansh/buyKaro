import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ShoppingBag,
  Home,
  ShoppingCart,
  ReceiptText,
  ShieldCheck,
  LogIn,
  UserPlus,
  User,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";
import { useTheme } from "../context/ThemeContext.jsx";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function Navbar() {
  const { user, isAdmin, logout } = useAuth();
  const { itemCount } = useCart();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const closeMenu = () => setMenuOpen(false);

  const handleLogout = async () => {
    closeMenu();
    await logout();
    navigate("/login");
  };

  const navItemClass =
    "inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-medium leading-none text-foreground transition-colors hover:bg-secondary";

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1288px] items-center justify-between gap-4 px-6 py-4">
        <Link
          to="/home"
          onClick={closeMenu}
          className="inline-flex items-center gap-2.5 text-2xl font-semibold leading-none tracking-tight text-foreground"
        >
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-[#292923]">
            <ShoppingBag className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span style={{ fontFamily: "var(--font-display)" }} className="leading-none">
            buyKaro<span className="font-bold">.</span>
          </span>
        </Link>

        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Toggle menu"
          aria-expanded={menuOpen}
          aria-controls="nav-links"
          className="h-10 w-10 rounded-lg bg-card md:hidden [&_svg]:size-5"
        >
          {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </Button>

        <nav
          id="nav-links"
          className={`${
            menuOpen ? "flex" : "hidden"
          } absolute left-0 right-0 top-full flex-col gap-1 border-b border-border bg-background p-4 md:static md:flex md:flex-row md:items-center md:gap-1 md:border-0 md:bg-transparent md:p-0`}
        >
          <Link to="/home" onClick={closeMenu} className={navItemClass}>
            <Home className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>Home</span>
          </Link>

          <Link to="/cart" onClick={closeMenu} className={`${navItemClass} relative`}>
            <ShoppingCart className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>Cart</span>
            {itemCount > 0 && (
              <Badge
                aria-label={`${itemCount} items in cart`}
                className="ml-0.5 h-5 min-w-[20px] px-1.5 py-0 text-[11px] font-semibold"
              >
                {itemCount}
              </Badge>
            )}
          </Link>

          <Link to="/orders" onClick={closeMenu} className={navItemClass}>
            <ReceiptText className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>Orders</span>
          </Link>

          {isAdmin && (
            <Link to="/admin" onClick={closeMenu} className={navItemClass}>
              <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>Admin</span>
            </Link>
          )}

          {!user ? (
            <>
              <Link to="/login" onClick={closeMenu} className={navItemClass}>
                <LogIn className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Login</span>
              </Link>
              <Link to="/signup" onClick={closeMenu} className={navItemClass}>
                <UserPlus className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Signup</span>
              </Link>
            </>
          ) : (
            <div className="flex flex-col gap-2 pt-2 md:ml-1 md:flex-row md:items-center md:pt-0">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1.5 text-xs leading-none text-muted-foreground">
                <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-[140px] truncate">{user.email}</span>
              </span>
              <Button
                type="button"
                variant="secondary"
                size="pill"
                onClick={handleLogout}
                className="h-8 bg-card px-3.5 [&_svg]:size-3.5"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Logout</span>
              </Button>
            </div>
          )}

          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="mt-2 rounded-full bg-card md:ml-1 md:mt-0"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </nav>
      </div>
    </header>
  );
}
