import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Github, Linkedin, Mail } from "lucide-react";
import { gsap, useGSAP } from "@/animations/gsapSetup.js";
import { GSAP_EASES, SPRING_HOP, SPRING_POP } from "@/animations/motionTokens.js";
import { useLenis } from "@/animations/LenisProvider.jsx";
import {
  useIsFinePointer,
  useReducedMotion,
} from "@/animations/useDeviceCapabilities.js";

const WORDMARK_LETTERS = ["b", "u", "y", "K", "a", "r", "o", "."];
const BACK_TO_TOP_THRESHOLD = 600;

const letterHopVariants = {
  rest: { y: 0, rotate: 0, transition: SPRING_HOP },
  hover: (tilt) => ({ y: -8, rotate: tilt, transition: SPRING_HOP }),
};

function isOverlayBlockingBackToTop() {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  const stickyBarOpen = root.getAttribute("data-sticky-buy-bar") === "true";
  const chatbotOpen = root.getAttribute("data-chatbot-open") === "true";
  return stickyBarOpen || chatbotOpen;
}

export function Footer() {
  const footerRef = useRef(null);
  const lenis = useLenis();
  const reducedMotion = useReducedMotion();
  const isFinePointer = useIsFinePointer();
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(isOverlayBlockingBackToTop);

  // Scroll-reveal letters rising from behind bottom mask (once)
  useGSAP(
    () => {
      if (reducedMotion || !footerRef.current) return undefined;

      const letters = gsap.utils.toArray(
        ".bk-footer-letter-rise",
        footerRef.current
      );
      if (letters.length === 0) return undefined;

      gsap.from(letters, {
        yPercent: 112,
        opacity: 0,
        duration: 0.65,
        stagger: 0.04,
        ease: GSAP_EASES.reveal,
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: footerRef.current,
          start: "top bottom",
          once: true,
        },
      });

      return undefined;
    },
    { scope: footerRef, dependencies: [reducedMotion], revertOnUpdate: true }
  );

  // Show floating Back-to-Top pill after scrolling 600px
  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const handleScroll = () => {
      setShowBackToTop(window.scrollY > BACK_TO_TOP_THRESHOLD);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Auto-hide Back-to-Top whenever sticky buy bar or chatbot is open so buttons never stack at 360px
  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    const root = document.documentElement;
    const sync = () => {
      setOverlayOpen(isOverlayBlockingBackToTop());
    };

    sync();
    if (typeof MutationObserver === "undefined") return undefined;

    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-sticky-buy-bar", "data-chatbot-open"],
    });
    return () => observer.disconnect();
  }, []);

  const handleBackToTop = () => {
    if (lenis) {
      lenis.scrollTo(0);
    } else if (typeof window !== "undefined") {
      window.scrollTo({
        top: 0,
        behavior: reducedMotion ? "auto" : "smooth",
      });
    }
  };

  const enableLetterHop = !reducedMotion && isFinePointer;

  return (
    <>
      <footer
        ref={footerRef}
        className="mt-auto overflow-hidden border-t border-[var(--border)] bg-[var(--bg)] px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-6 text-center text-xs text-[var(--text-muted)] sm:px-6 sm:pb-8 sm:pt-10"
      >
        {/* Giant editorial bouncy wordmark */}
        <div
          role="img"
          aria-label="buyKaro."
          className="mx-auto mb-6 flex max-w-[1288px] select-none items-end justify-center sm:mb-8"
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(3.2rem, 12vw, 10rem)",
            lineHeight: 0.96,
            letterSpacing: "-0.04em",
          }}
        >
          {WORDMARK_LETTERS.map((letter, idx) => {
            const isPeriod = letter === ".";
            const tilt = idx % 2 === 0 ? 2.5 : -2.5;
            return (
              <motion.span
                key={`${letter}-${idx}`}
                aria-hidden="true"
                initial="rest"
                animate="rest"
                whileHover={enableLetterHop ? "hover" : undefined}
                className="inline-block overflow-hidden pb-[0.26em] pt-4"
              >
                <span className="bk-footer-letter-rise inline-block">
                  <motion.span
                    custom={tilt}
                    variants={letterHopVariants}
                    className={
                      isPeriod
                        ? "inline-block font-semibold text-[var(--color-ring)]"
                        : "inline-block text-[var(--text)]"
                    }
                  >
                    {letter}
                  </motion.span>
                </span>
              </motion.span>
            );
          })}
        </div>

        <p>Built by Ansh Kumar Vishwakarma</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <a
            href="https://github.com/itisansh"
            target="_blank"
            rel="noopener noreferrer"
            data-cursor="button"
            className="inline-flex items-center gap-1.5 leading-none hover:text-foreground hover:underline"
          >
            <Github className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>GitHub</span>
          </a>
          <a
            href="https://www.linkedin.com/in/ansh-kumar-vishwakarma-326987328/"
            target="_blank"
            rel="noopener noreferrer"
            data-cursor="button"
            className="inline-flex items-center gap-1.5 leading-none hover:text-foreground hover:underline"
          >
            <Linkedin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>LinkedIn</span>
          </a>
          <a
            href="mailto:itsokayansh@gmail.com"
            data-cursor="button"
            className="inline-flex items-center gap-1.5 leading-none hover:text-foreground hover:underline"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Email</span>
          </a>
        </div>
      </footer>

      {/* Floating Back-to-Top pill positioned bottom-left (opposite Chatbot FAB), hidden while sticky buy bar or chatbot is open */}
      <AnimatePresence>
        {showBackToTop && !overlayOpen && (
          <motion.button
            key="back-to-top"
            type="button"
            onClick={handleBackToTop}
            aria-label="Back to top"
            data-cursor="button"
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.75, y: 14 }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.75, y: 12 }
            }
            transition={reducedMotion ? { duration: 0.14 } : SPRING_POP}
            whileHover={reducedMotion ? undefined : { y: -2 }}
            whileTap={reducedMotion ? undefined : { scale: 0.94 }}
            className="bk-btt-slot fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 inline-flex min-h-[36px] items-center gap-1.5 rounded-full border-[1.5px] border-[var(--text)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold leading-none text-[var(--text)] shadow-[4px_4px_0_var(--lilac)] transition-colors hover:bg-[var(--lilac-soft)] sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] sm:left-6 sm:px-3.5"
          >
            <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Top</span>
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}
