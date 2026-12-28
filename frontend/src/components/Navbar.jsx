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
    "inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-alt)]";

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1288px] items-center justify-between gap-4 px-6 py-4">
        <Link to="/home" onClick={closeMenu} className="inline-flex items-center gap-2.5 text-2xl font-semibold tracking-tight text-[var(--text)]">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#eacbf9] text-[#292923]">
            <ShoppingBag className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span style={{ fontFamily: "var(--font-display)" }}>
            buyKaro<span className="font-bold">.</span>
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Toggle menu"
          aria-expanded={menuOpen}
          aria-controls="nav-links"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] md:hidden"
        >
          {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>

        <nav
          id="nav-links"
          className={`${
            menuOpen ? "flex" : "hidden"
          } absolute left-0 right-0 top-full flex-col gap-1 border-b border-[var(--border)] bg-[var(--bg)] p-4 md:static md:flex md:flex-row md:items-center md:gap-1 md:border-0 md:bg-transparent md:p-0`}
        >
          <Link to="/home" onClick={closeMenu} className={navItemClass}>
            <Home className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Home
          </Link>

          <Link to="/cart" onClick={closeMenu} className={`${navItemClass} relative`}>
            <ShoppingCart className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Cart
            {itemCount > 0 && (
              <span
                aria-label={`${itemCount} items in cart`}
                className="ml-0.5 inline-flex min-w-[20px] items-center justify-center rounded-full bg-[#eacbf9] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[#292923]"
              >
                {itemCount}
              </span>
            )}
          </Link>

          <Link to="/orders" onClick={closeMenu} className={navItemClass}>
            <ReceiptText className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            Orders
          </Link>

          {isAdmin && (
            <Link to="/admin" onClick={closeMenu} className={navItemClass}>
              <ShieldCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              Admin
            </Link>
          )}

          {!user ? (
            <>
              <Link to="/login" onClick={closeMenu} className={navItemClass}>
                <LogIn className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                Login
              </Link>
              <Link to="/signup" onClick={closeMenu} className={navItemClass}>
                <UserPlus className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                Signup
              </Link>
            </>
          ) : (
            <div className="flex flex-col gap-2 pt-2 md:ml-1 md:flex-row md:items-center md:pt-0">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="max-w-[140px] truncate">{user.email}</span>
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Logout
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="mt-2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] md:ml-1 md:mt-0"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}
