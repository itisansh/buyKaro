import {
  cloneElement,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, animate, motion } from "motion/react";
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
import { SPRING_PANEL, SPRING_POP } from "@/animations/motionTokens.js";
import {
  useIsDesktopWidth,
  useReducedMotion,
} from "@/animations/useDeviceCapabilities.js";
import { useMagnetic } from "@/animations/useMagnetic.js";
import { useFlyToCart } from "@/animations/FlyToCartContext.jsx";
import { useLenis } from "@/animations/LenisProvider.jsx";
import WeatherToggle from "./motion/WeatherToggle.jsx";
import { RollingNumber } from "@/components/motion/RollingNumber.jsx";

function MagneticSlot({ children, maxPull = 3, strength = 0.22, enabled = true, className = "inline-flex" }) {
  const slotRef = useRef(null);
  useMagnetic(slotRef, { maxPull, strength, enabled });
  return (
    <span ref={slotRef} className={className}>
      {children}
    </span>
  );
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FIRST_FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const NAV_ITEM_CLASS =
  "relative isolate inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-medium leading-none text-foreground transition-colors";
const DISPLAY_FONT_STYLE = { fontFamily: "var(--font-display)" };

const ZERO_TRANSITION = { duration: 0 };
const LOGO_INITIAL = { rotate: -12, scale: 0.78 };
const LOGO_ANIMATE = { rotate: 0, scale: 1 };
const ICON_ANIMATE = { rotate: 0, scale: 1, opacity: 1 };
const SUN_INITIAL = { rotate: -90, scale: 0.5, opacity: 0 };
const SUN_EXIT = { rotate: 90, scale: 0.5, opacity: 0 };
const MOON_INITIAL = { rotate: 90, scale: 0.5, opacity: 0 };
const MOON_EXIT = { rotate: -90, scale: 0.5, opacity: 0 };
const ICON_REDUCED_EXIT = { opacity: 0 };
const ICON_REDUCED_TRANSITION = { duration: 0.08 };
const MOBILE_NAV_INITIAL = { opacity: 0, y: -12 };
const MOBILE_NAV_ANIMATE = { opacity: 1, y: 0 };
const MOBILE_NAV_EXIT = { opacity: 0, y: -10, transition: { duration: 0.16, ease: "easeIn" } };
const MOBILE_NAV_REDUCED_INITIAL = { opacity: 0 };
const MOBILE_NAV_REDUCED_ANIMATE = { opacity: 1 };
const MOBILE_NAV_REDUCED_EXIT = { opacity: 0, transition: { duration: 0.12 } };
const MOBILE_NAV_REDUCED_TRANSITION = { duration: 0.12 };

const mobileMenuListVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.03,
    },
  },
};

const mobileMenuItemVariants = {
  hidden: { opacity: 0, y: -6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SPRING_POP,
  },
};

export const Navbar = memo(function Navbar() {
  const { user, isAdmin, logout } = useAuth();
  const { itemCount } = useCart();
  const { theme, toggleTheme } = useTheme();
  const { lastLandingAt } = useFlyToCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOffset, setDrawerOffset] = useState(64);
  const [scrolled, setScrolled] = useState(() =>
    typeof window !== "undefined" ? window.scrollY > 16 : false,
  );
  const navigate = useNavigate();
  const location = useLocation();

  const reducedMotion = useReducedMotion();
  const isDesktopWidth = useIsDesktopWidth();
  const isMobile = !isDesktopWidth;
  const lenis = useLenis();

  const headerRef = useRef(null);
  const toggleBtnRef = useRef(null);
  const desktopCartRef = useRef(null);
  const mobileTopCartRef = useRef(null);
  const desktopBadgeRef = useRef(null);
  const mobileTopBadgeRef = useRef(null);
  const prevCountRef = useRef(itemCount);
  const prevLandingRef = useRef(lastLandingAt);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleScroll = () => {
      const next = window.scrollY > 16;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!isMobile && menuOpen) {
      setMenuOpen(false);
    }
  }, [isMobile, menuOpen]);

  // Pause Lenis, lock body scroll, and mark root attribute while mobile drawer is open
  useEffect(() => {
    if (!menuOpen || typeof document === "undefined") return undefined;

    const root = document.documentElement;
    root.setAttribute("data-nav-menu-open", "true");
    const prevOverflow = document.body.style.overflow;
    if (isMobile) {
      document.body.style.overflow = "hidden";
    }
    lenis?.stop();

    return () => {
      root.removeAttribute("data-nav-menu-open");
      if (isMobile) {
        document.body.style.overflow = prevOverflow;
      }
      lenis?.start();
    };
  }, [lenis, menuOpen, isMobile]);

  // Measure header bottom edge so mobile drawer max-height accounts for AnnouncementBar
  useLayoutEffect(() => {
    if (!menuOpen || !isMobile || typeof window === "undefined") return undefined;

    const updateOffset = () => {
      const bottom = headerRef.current?.getBoundingClientRect().bottom;
      if (typeof bottom === "number" && bottom > 0) {
        setDrawerOffset(Math.ceil(bottom));
      }
    };

    updateOffset();
    window.addEventListener("resize", updateOffset, { passive: true });
    return () => {
      window.removeEventListener("resize", updateOffset);
    };
  }, [menuOpen, isMobile]);

  // Dismiss mobile menu drawer on Escape / outside pointerdown and trap Tab focus inside #nav-links
  useEffect(() => {
    if (!menuOpen || typeof document === "undefined") return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        toggleBtnRef.current?.focus();
        return;
      }

      if (event.key === "Tab") {
        const drawer = headerRef.current?.querySelector("#nav-links");
        if (!drawer) return;
        const focusable = Array.from(
          drawer.querySelectorAll(FOCUSABLE_SELECTOR)
        ).filter((el) => el.getClientRects().length > 0);

        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !drawer.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !drawer.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    const handlePointerDown = (event) => {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [menuOpen]);

  // Move focus into the first focusable link/button inside #nav-links when mobile drawer opens
  useEffect(() => {
    if (!menuOpen || !isMobile || typeof window === "undefined") return undefined;

    const rafId = window.requestAnimationFrame(() => {
      const drawer = headerRef.current?.querySelector("#nav-links");
      const firstFocusable = drawer?.querySelector(FIRST_FOCUSABLE_SELECTOR);
      firstFocusable?.focus();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [menuOpen, isMobile]);

  // Clear any leftover inline transforms if reduced motion is enabled
  useEffect(() => {
    if (!reducedMotion) return;
    [
      desktopBadgeRef.current,
      mobileTopBadgeRef.current,
      desktopCartRef.current,
      mobileTopCartRef.current,
    ].forEach((el) => {
      if (el) el.style.transform = "";
    });
  }, [reducedMotion]);

  // Reusable badge scale pop (1 -> 1.38 -> 1)
  const pulseBadges = useCallback(() => {
    if (reducedMotion) return undefined;
    const targets = [desktopBadgeRef.current, mobileTopBadgeRef.current].filter(Boolean);
    if (targets.length === 0) return undefined;

    const controls = targets.map((target) =>
      animate(target, { scale: [1, 1.38, 1] }, { duration: 0.34, ease: "easeOut" })
    );

    return () => {
      controls.forEach((ctrl) => ctrl?.stop?.());
      targets.forEach((target) => {
        target.style.transform = "";
      });
    };
  }, [reducedMotion]);

  // Cart badge pop when itemCount changes
  useEffect(() => {
    if (prevCountRef.current === itemCount) return undefined;
    prevCountRef.current = itemCount;
    return pulseBadges();
  }, [itemCount, pulseBadges]);

  // Squash-and-stretch bounce on Cart icon wrappers + reinforced badge pop when fly-to-cart lands
  useEffect(() => {
    if (!lastLandingAt || prevLandingRef.current === lastLandingAt) return undefined;
    prevLandingRef.current = lastLandingAt;
    if (reducedMotion) return undefined;

    const iconTargets = [desktopCartRef.current, mobileTopCartRef.current].filter(Boolean);
    const controls = iconTargets.map((target) =>
      animate(
        target,
        {
          scaleX: [1, 1.22, 0.92, 1],
          scaleY: [1, 0.8, 1.12, 1],
        },
        { duration: 0.34, ease: "easeOut" }
      )
    );
    const cancelBadge = pulseBadges();

    return () => {
      controls.forEach((ctrl) => ctrl?.stop?.());
      iconTargets.forEach((target) => {
        target.style.transform = "";
      });
      cancelBadge?.();
    };
  }, [lastLandingAt, reducedMotion, pulseBadges]);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const handleToggleMenu = useCallback(() => setMenuOpen((prev) => !prev), []);
  const handleToggleTheme = useCallback(
    (event) => toggleTheme(event),
    [toggleTheme]
  );

  const handleLogout = useCallback(async () => {
    setMenuOpen(false);
    await logout();
    navigate("/login");
  }, [logout, navigate]);

  const isNavActive = useCallback(
    (path) => {
      const { pathname } = location;
      if (path === "/home") {
        return pathname === "/" || pathname === "/home" || pathname === "/shop";
      }
      return pathname === path || pathname.startsWith(`${path}/`);
    },
    [location],
  );

  const renderNavLinks = (inMobileDrawer) => {
    const getLinkClass = (active) =>
      `${NAV_ITEM_CLASS} ${
        active && inMobileDrawer
          ? "bg-[var(--lilac-soft)]"
          : !active
            ? "hover:bg-secondary"
            : ""
      }`.trim();

    const renderActivePill = (active) =>
      !inMobileDrawer && active ? (
        <motion.span
          layoutId="nav-active-pill"
          transition={reducedMotion ? ZERO_TRANSITION : SPRING_POP}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-[var(--lilac-soft)]"
        />
      ) : null;

    const wrapItem = (key, node, { magnetic = false, maxPull = 3 } = {}) => {
      if (inMobileDrawer) {
        return (
          <motion.div
            key={key}
            variants={reducedMotion ? undefined : mobileMenuItemVariants}
            className="flex flex-col"
          >
            {node}
          </motion.div>
        );
      }
      if (magnetic) {
        return (
          <MagneticSlot key={key} maxPull={maxPull} strength={0.24}>
            {node}
          </MagneticSlot>
        );
      }
      return cloneElement(node, { key });
    };

    const homeActive = isNavActive("/home");
    const cartActive = isNavActive("/cart");
    const ordersActive = isNavActive("/orders");
    const adminActive = isNavActive("/admin");
    const loginActive = isNavActive("/login");
    const signupActive = isNavActive("/signup");

    return (
      <>
        {wrapItem(
          "home",
          <Link
            to="/home"
            onClick={closeMenu}
            data-cursor="button"
            aria-current={homeActive ? "page" : undefined}
            className={getLinkClass(homeActive)}
          >
            {renderActivePill(homeActive)}
            <Home className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>Home</span>
          </Link>,
          { magnetic: true, maxPull: 3 }
        )}

        {wrapItem(
          "cart",
          <Link
            to="/cart"
            onClick={closeMenu}
            data-cart-target={inMobileDrawer ? undefined : "desktop"}
            data-cursor="button"
            aria-current={cartActive ? "page" : undefined}
            className={getLinkClass(cartActive)}
          >
            {renderActivePill(cartActive)}
            <span
              ref={inMobileDrawer ? undefined : desktopCartRef}
              className="inline-flex origin-center"
            >
              <ShoppingCart className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <span>Cart</span>
            {itemCount > 0 && (
              <span
                ref={inMobileDrawer ? undefined : desktopBadgeRef}
                className="inline-flex origin-center"
              >
                <Badge className="ml-0.5 h-5 min-w-[20px] px-1.5 py-0 text-[11px] font-semibold">
                  <RollingNumber value={itemCount} />
                  <span className="sr-only">
                    {itemCount === 1 ? " item in cart" : " items in cart"}
                  </span>
                </Badge>
              </span>
            )}
          </Link>,
          { magnetic: true, maxPull: 3.5 }
        )}

        {wrapItem(
          "orders",
          <Link
            to="/orders"
            onClick={closeMenu}
            data-cursor="button"
            aria-current={ordersActive ? "page" : undefined}
            className={getLinkClass(ordersActive)}
          >
            {renderActivePill(ordersActive)}
            <ReceiptText className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>Orders</span>
          </Link>,
          { magnetic: true, maxPull: 3 }
        )}

        {isAdmin &&
          wrapItem(
            "admin",
            <Link
              to="/admin"
              onClick={closeMenu}
              data-cursor="button"
              aria-current={adminActive ? "page" : undefined}
              className={getLinkClass(adminActive)}
            >
              {renderActivePill(adminActive)}
              <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>Admin</span>
            </Link>,
            { magnetic: true, maxPull: 3 }
          )}

        {!user ? (
          <>
            {wrapItem(
              "login",
              <Link
                to="/login"
                onClick={closeMenu}
                data-cursor="button"
                aria-current={loginActive ? "page" : undefined}
                className={getLinkClass(loginActive)}
              >
                {renderActivePill(loginActive)}
                <LogIn className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Login</span>
              </Link>,
              { magnetic: true, maxPull: 3 }
            )}
            {wrapItem(
              "signup",
              <Link
                to="/signup"
                onClick={closeMenu}
                data-cursor="button"
                aria-current={signupActive ? "page" : undefined}
                className={getLinkClass(signupActive)}
              >
                {renderActivePill(signupActive)}
                <UserPlus className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>Signup</span>
              </Link>,
              { magnetic: true, maxPull: 3 }
            )}
          </>
        ) : (
          wrapItem(
            "account",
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
                data-cursor="button"
                className="h-8 bg-card px-3.5 [&_svg]:size-3.5"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Logout</span>
              </Button>
            </div>
          )
        )}

        {inMobileDrawer
          ? wrapItem(
              "weather",
              <div className="mt-2 flex items-center justify-between border-t border-border pt-3">
                <span className="text-[13px] font-medium text-muted-foreground">
                  Weather effect
                </span>
                <WeatherToggle />
              </div>
            )
          : wrapItem(
              "weather",
              <WeatherToggle compact className="md:ml-1" />,
              { magnetic: true, maxPull: 3 }
            )}

        {wrapItem(
          "theme",
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={handleToggleTheme}
            aria-label="Toggle dark mode"
            data-cursor="button"
            className="mt-2 h-9 w-9 overflow-hidden rounded-full bg-card md:ml-1 md:mt-0"
          >
            <AnimatePresence mode="wait" initial={false}>
              {theme === "dark" ? (
                <motion.span
                  key="sun"
                  initial={reducedMotion ? false : SUN_INITIAL}
                  animate={ICON_ANIMATE}
                  exit={reducedMotion ? ICON_REDUCED_EXIT : SUN_EXIT}
                  transition={reducedMotion ? ICON_REDUCED_TRANSITION : SPRING_POP}
                  className="inline-flex items-center justify-center"
                >
                  <Sun className="h-4 w-4" aria-hidden="true" />
                </motion.span>
              ) : (
                <motion.span
                  key="moon"
                  initial={reducedMotion ? false : MOON_INITIAL}
                  animate={ICON_ANIMATE}
                  exit={reducedMotion ? ICON_REDUCED_EXIT : MOON_EXIT}
                  transition={reducedMotion ? ICON_REDUCED_TRANSITION : SPRING_POP}
                  className="inline-flex items-center justify-center"
                >
                  <Moon className="h-4 w-4" aria-hidden="true" />
                </motion.span>
              )}
            </AnimatePresence>
          </Button>,
          { magnetic: true, maxPull: 3 }
        )}
      </>
    );
  };

  return (
    <header
      ref={headerRef}
      data-site-header="true"
      className={`sticky top-0 ${menuOpen ? "z-50" : "z-30"} border-b border-border bg-background/95 backdrop-blur-sm transition-shadow duration-200${scrolled ? " shadow-sm" : ""}`}
    >
      <div className="mx-auto flex max-w-[1288px] items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-4">
        <MagneticSlot maxPull={3.5} strength={0.22} enabled={!isMobile}>
          <Link
            to="/home"
            onClick={closeMenu}
            data-cursor="button"
            className="inline-flex items-center gap-2.5 text-2xl font-semibold leading-none tracking-tight text-foreground"
          >
            <motion.span
              initial={reducedMotion ? false : LOGO_INITIAL}
              animate={LOGO_ANIMATE}
              transition={reducedMotion ? ZERO_TRANSITION : SPRING_POP}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-[#292923]"
            >
              <ShoppingBag className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
            </motion.span>
            <span style={DISPLAY_FONT_STYLE} className="leading-none">
              buyKaro<span className="font-bold">.</span>
            </span>
          </Link>
        </MagneticSlot>

        <div className="flex items-center gap-2 md:hidden">
          <Link
            to="/cart"
            onClick={closeMenu}
            data-cart-target="mobile"
            data-cursor="button"
            aria-label={
              itemCount > 0
                ? `Cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`
                : "Cart"
            }
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg bg-card text-foreground transition-colors hover:bg-secondary"
          >
            <span ref={mobileTopCartRef} className="inline-flex origin-center">
              <ShoppingCart className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            {itemCount > 0 && (
              <span
                ref={mobileTopBadgeRef}
                className="pointer-events-none absolute -right-1 -top-1 inline-flex origin-center"
              >
                <Badge
                  aria-hidden="true"
                  className="h-5 min-w-[20px] justify-center px-1 py-0 text-[10px] font-semibold"
                >
                  <RollingNumber value={itemCount} />
                </Badge>
              </span>
            )}
          </Link>

          <Button
            ref={toggleBtnRef}
            type="button"
            variant="secondary"
            size="icon"
            onClick={handleToggleMenu}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? "nav-links" : undefined}
            data-cursor="button"
            className="h-10 w-10 rounded-lg bg-card [&_svg]:size-5"
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
        </div>

        {!isMobile && (
          <nav
            id="nav-links"
            aria-label="Primary"
            className="hidden md:flex md:flex-row md:items-center md:gap-1"
          >
            {renderNavLinks(false)}
          </nav>
        )}
      </div>

      {isMobile && (
        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              id="nav-links"
              key="mobile-nav"
              aria-label="Primary"
              data-lenis-prevent
              style={{ maxHeight: `calc(100dvh - ${drawerOffset}px)` }}
              initial={reducedMotion ? MOBILE_NAV_REDUCED_INITIAL : MOBILE_NAV_INITIAL}
              animate={reducedMotion ? MOBILE_NAV_REDUCED_ANIMATE : MOBILE_NAV_ANIMATE}
              exit={reducedMotion ? MOBILE_NAV_REDUCED_EXIT : MOBILE_NAV_EXIT}
              transition={reducedMotion ? MOBILE_NAV_REDUCED_TRANSITION : SPRING_PANEL}
              className="absolute left-0 right-0 top-full z-50 overflow-y-auto border-b border-border bg-background p-4 shadow-md"
            >
              <motion.div
                variants={reducedMotion ? undefined : mobileMenuListVariants}
                initial={reducedMotion ? undefined : "hidden"}
                animate={reducedMotion ? undefined : "visible"}
                className="flex flex-col gap-1"
              >
                {renderNavLinks(true)}
              </motion.div>
            </motion.nav>
          )}
        </AnimatePresence>
      )}
    </header>
  );
});
