/**
 * Shared motion tokens for buyKaro.
 * Source of truth: buykaro-funky-animation-plan.md Section 2 ("Shared Motion Language").
 */

export const SPRING_POP = {
  type: "spring",
  stiffness: 320,
  damping: 22,
  mass: 0.8,
};

export const SPRING_PANEL = {
  type: "spring",
  stiffness: 200,
  damping: 26,
};

export const SPRING_HOP = {
  type: "spring",
  stiffness: 420,
  damping: 18,
};

export const GSAP_EASES = {
  standard: "power3.out",
  reveal: "power4.out",
  pop: "back.out(1.4)",
  out: "power3.out",
};

export const DURATIONS = {
  micro: 0.2,
  microMin: 0.15,
  microMax: 0.24,
  reveal: 0.6,
  revealMin: 0.5,
  revealMax: 0.75,
  heroMax: 1.3,
  heroSettle: 1.25,
  card: 0.6,
  section: 0.7,
  routeExit: 0.16,
  routeEnter: 0.24,
};

export const STAGGERS = {
  tight: 0.055,
  base: 0.07,
  wide: 0.085,
  heroLine: 0.11,
  nav: 0.05,
};

export const NEO_SHADOW = {
  rest: "4px 4px 0 var(--lilac)",
  hover: "8px 8px 0 var(--lilac)",
  restInk: "4px 4px 0 var(--text)",
  hoverInk: "8px 8px 0 var(--text)",
};

export const HOVER_LIFT = {
  y: -6,
  pressScale: 0.96,
  shadowRest: NEO_SHADOW.rest,
  shadowHover: NEO_SHADOW.hover,
  shadowInkRest: NEO_SHADOW.restInk,
  shadowInkHover: NEO_SHADOW.hoverInk,
};

/**
 * Aggregated motion object preserving backward compatibility with existing callers
 * (Navbar, HomePage, useMagnetic) while exposing the full Phase 1+ token set.
 */
export const MOTION = {
  easeOut: GSAP_EASES.standard,
  easeReveal: GSAP_EASES.reveal,
  easePop: GSAP_EASES.pop,
  eases: GSAP_EASES,
  springPop: SPRING_POP,
  springPanel: SPRING_PANEL,
  springHop: SPRING_HOP,
  stagger: STAGGERS.base,
  staggers: STAGGERS,
  durations: DURATIONS,
  hoverLift: HOVER_LIFT,
  neoShadow: NEO_SHADOW,
};
