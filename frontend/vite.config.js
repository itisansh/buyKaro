import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

function getNodeModulePackage(id) {
  const normalized = id.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/node_modules/");
  if (idx === -1) return null;
  const subPath = normalized.slice(idx + "/node_modules/".length);
  if (subPath.startsWith("@")) {
    const [scope, name] = subPath.split("/");
    return name ? `${scope}/${name}` : null;
  }
  return subPath.split("/")[0] || null;
}

const REACT_PACKAGES = new Set([
  "react",
  "react-dom",
  "scheduler",
  "react-router",
  "react-router-dom",
  "cookie",
  "set-cookie-parser",
]);

const THREE_PACKAGES = new Set(["three"]);

// Transitive deps exclusive to @react-three/fiber (scheduler lives in vendor-react)
const R3F_PACKAGES = new Set([
  "@react-three/fiber",
  "@babel/runtime",
  "base64-js",
  "buffer",
  "ieee754",
  "its-fine",
  "react-use-measure",
  "suspend-react",
  "use-sync-external-store",
  "zustand",
]);

const GSAP_PACKAGES = new Set(["gsap", "@gsap/react", "lenis"]);

const MOTION_PACKAGES = new Set([
  "motion",
  "framer-motion",
  "motion-dom",
  "motion-utils",
]);

const UI_PACKAGES = new Set([
  "lucide-react",
  "class-variance-authority",
  "clsx",
  "tailwind-merge",
  "react-remove-scroll",
  "react-remove-scroll-bar",
  "react-style-singleton",
  "use-callback-ref",
  "use-sidecar",
  "detect-node-es",
  "get-nonce",
  "tslib",
]);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    modulePreload: {
      // Defense-in-depth: never modulepreload lazy 3D chunks in index.html;
      // allow parallel preload when HeroCanvas dynamically imports HeroScene.
      resolveDependencies(_filename, deps, { hostType }) {
        if (hostType === "html") {
          return deps.filter(
            (dep) =>
              !dep.includes("vendor-three") &&
              !dep.includes("vendor-r3f") &&
              !dep.includes("HeroScene"),
          );
        }
        return deps;
      },
    },
    rollupOptions: {
      output: {
        // Split heavy vendor libraries into cacheable, cycle-free chunks while
        // keeping Three.js and R3F strictly lazy-loaded by HeroScene.
        manualChunks(id) {
          const pkg = getNodeModulePackage(id);
          if (!pkg) return undefined;
          if (REACT_PACKAGES.has(pkg)) return "vendor-react";
          if (THREE_PACKAGES.has(pkg)) return "vendor-three";
          if (R3F_PACKAGES.has(pkg)) return "vendor-r3f";
          if (GSAP_PACKAGES.has(pkg)) return "vendor-gsap";
          if (MOTION_PACKAGES.has(pkg)) return "vendor-motion";
          if (
            UI_PACKAGES.has(pkg) ||
            pkg.startsWith("@radix-ui/") ||
            pkg.startsWith("@floating-ui/")
          ) {
            return "vendor-ui";
          }
          return undefined;
        },
      },
    },
  },
});
