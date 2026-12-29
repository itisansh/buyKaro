import { useSyncExternalStore } from "react";

const OBSERVED_ATTRS = [
  "data-theme",
  "data-theme-transitioning",
  "data-nav-menu-open",
  "data-chatbot-open",
  "data-sticky-buy-bar",
];

const SERVER_SNAPSHOT = Object.freeze({
  theme: "light",
  themeTransitioning: false,
  modalOpen: false,
  stickyBuyBar: false,
  tabHidden: false,
});

function isAttrActive(root, attr) {
  const value = root.getAttribute(attr);
  return value !== null && value !== "false";
}

function readDomFlags() {
  if (typeof document === "undefined") return SERVER_SNAPSHOT;
  const root = document.documentElement;
  return {
    theme: root.getAttribute("data-theme") === "dark" ? "dark" : "light",
    themeTransitioning: isAttrActive(root, "data-theme-transitioning"),
    modalOpen:
      isAttrActive(root, "data-nav-menu-open") ||
      isAttrActive(root, "data-chatbot-open"),
    stickyBuyBar: isAttrActive(root, "data-sticky-buy-bar"),
    tabHidden: document.visibilityState === "hidden",
  };
}

function flagsEqual(a, b) {
  return (
    a.theme === b.theme &&
    a.themeTransitioning === b.themeTransitioning &&
    a.modalOpen === b.modalOpen &&
    a.stickyBuyBar === b.stickyBuyBar &&
    a.tabHidden === b.tabHidden
  );
}

const listeners = new Set();
let snapshot = SERVER_SNAPSHOT;
let observer = null;
let initialized = false;

function syncFlags() {
  const next = readDomFlags();
  if (flagsEqual(snapshot, next)) return;
  snapshot = next;
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function attach() {
  if (typeof document === "undefined" || observer) return;
  snapshot = readDomFlags();
  initialized = true;

  if (typeof MutationObserver === "function" && document.documentElement) {
    observer = new MutationObserver(syncFlags);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: OBSERVED_ATTRS,
    });
  }
  document.addEventListener("visibilitychange", syncFlags);
}

function detach() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", syncFlags);
  }
}

export function getDomFlags() {
  if (typeof document === "undefined") return SERVER_SNAPSHOT;
  if (!initialized || !observer) {
    const next = readDomFlags();
    if (!flagsEqual(snapshot, next)) {
      snapshot = next;
    }
    initialized = true;
  }
  return snapshot;
}

export function subscribeDomFlags(listener) {
  if (typeof listener !== "function") return () => {};
  if (listeners.size === 0) {
    attach();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detach();
    }
  };
}

export function useDomFlags() {
  return useSyncExternalStore(
    subscribeDomFlags,
    getDomFlags,
    () => SERVER_SNAPSHOT,
  );
}
