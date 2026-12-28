# buyKaro 🛒

A full-stack e-commerce web application built with a modular **Node.js + Express 5 + MongoDB (Mongoose)** backend and a **React 19 + Vite + React Router v7 + Tailwind CSS v4** frontend, deployed together on a single Render service.

## Project Structure

```text
buyKaro/
├── render.yaml                  # Single-service Render blueprint (builds frontend + runs backend)
├── backend/
│   ├── server.js                # Entrypoint outside src/ (loads .env, connects DB, graceful shutdown)
│   ├── package.json
│   ├── .env.example
│   ├── scripts/
│   │   └── seed.js              # Manual CLI seeding (`npm run seed` — never runs on boot)
│   ├── src/
│   │   ├── app.js               # Helmet (strict CSP), CORS, webhook raw route, sessions, routes, SPA fallback
│   │   ├── ai/                  # Dedicated AI chatbot modules
│   │   │   ├── index.js         # Barrel export
│   │   │   ├── prompt.js        # System prompt, constants, synonyms, stop words
│   │   │   ├── search.js        # Budget parser, tokenizer, bounded Mongo search, fallback reply
│   │   │   ├── guardrails.js    # History sanitizer + OWASP LLM reply validation
│   │   │   └── openrouter.js    # OpenRouter HTTP client (timeout + injectable fetch)
│   │   ├── config/
│   │   │   └── env.js           # Cookie options, allowed CORS origins, chat daily cap
│   │   ├── controllers/         # Thin HTTP handlers
│   │   ├── db/                  # Mongoose connect/disconnect (db.js) and starter seed logic (seed.js)
│   │   ├── middlewares/         # auth, async admin, error, rate-limit, Zod validate
│   │   ├── models/              # Mongoose schemas (User, Product, Order, Counter, RateLimit)
│   │   ├── routes/              # Express routers
│   │   ├── services/            # Razorpay, atomic stock reservation, order commit/cart sync
│   │   └── validators/          # Zod schemas
│   └── tests/                   # api, auth, chat (adversarial), and orders unit/HTTP tests
└── frontend/
    ├── index.html               # CSP-safe shell (no inline <script> or onerror=)
    ├── public/theme-init.js     # External dark-mode FOUC prevention script
    ├── vite.config.js           # React + Tailwind v4 plugins + `/api` proxy to :3000
    ├── package.json
    └── src/
        ├── main.jsx             # BrowserRouter + Theme/Toast/Auth/Cart providers
        ├── App.jsx              # Client routes (`/home`, `/shop`, `/products/:id`, `/cart`, `/orders`, `/login`, `/signup`, `/admin`)
        ├── index.css            # Tailwind CSS v4 + light/dark editorial tokens
        ├── lib/                 # api.js, utils.js, lazy razorpay.js loader
        ├── context/             # ThemeContext, ToastContext, AuthContext, CartContext
        ├── components/          # Layout, Navbar, FilterBar, ProductCard, SafeImage, chatbot/, admin/
        └── pages/               # HomePage, ProductDetailPage, CartPage, OrdersPage, LoginPage, SignupPage, AdminPage
```

## Key Features & Security Hardening

- **Auth & Sessions:** `express-session` persisted in MongoDB via `connect-mongo` (with `MemoryStore` fallback in DB-less unit tests), `bcrypt` password hashing (8–72 byte bounds), login timing equalisation, rate limiting, authenticated password change, and `Cache-Control: no-store` on private pages/APIs.
- **Payments & Inventory:** Razorpay checkout with 15-minute atomic stock reservation, `Idempotency-Key` support, timing-safe HMAC verification, raw-body webhook handler (reusing `RAZORPAY_KEY_SECRET`), partial cart subtraction, auto-refund fallback for expired sold-out orders, and frontend double-charge status polling.
- **Admin Catalog:** Role re-read from MongoDB per request, bounded pagination, optimistic concurrency (`expectedVersion`), ₹1 minimum price matching Razorpay, and a Change Password card.
- **AI Shopping Assistant:** OpenRouter integration under `backend/src/ai/` with persistent daily quota cap, bounded Mongo catalog query, stock-`0` honesty, strict reply guardrails, focus-trapped accessible modal, mobile `visualViewport` sheet, and human-tapped Add to Cart / Buy Now actions (OWASP LLM06).
- **Strict CSP & CORS:** Helmet `script-src 'self' https://checkout.razorpay.com` (zero `'unsafe-inline'`), `X-Powered-By` disabled, and configurable CORS with `credentials: true`.

## Setup Locally

```bash
# 1. Backend
cd backend
npm install
cp .env.example .env   # fill in MONGO_URI, SESSION_SECRET, optional OpenRouter & Razorpay keys
npm run dev

# 2. Frontend (separate terminal)
cd frontend
npm install
npm run dev            # opens http://localhost:5173 (proxies /api -> http://localhost:3000)
```

### Manual Database Seeding
`connectDB()` no longer auto-seeds on server boot. To populate a brand-new empty database with starter products:

```bash
cd backend
npm run seed
```

In production (`NODE_ENV=production`), demo accounts are skipped unless `SEED_DEMO_USERS=true` is explicitly set.

### Tests & Production Build

```bash
# Build React frontend into frontend/dist
cd frontend && npm run build

# Run backend tests (no DB required; e2e runs only when TEST_MONGO_URI is set)
cd backend && npm test
```

## Single-Service Render Deployment

You do **not** need to host the frontend separately. Configure Render with:
- **Root Directory:** *(empty — repo root)*
- **Build Command:** `npm --prefix frontend install --include=dev && npm --prefix frontend run build && npm --prefix backend install`
- **Start Command:** `npm --prefix backend start`
- **Build Filters:** `backend/**` and `frontend/**`

Required env vars: `NODE_ENV=production`, `MONGO_URI`, `SESSION_SECRET`. Optional: `APP_URL`, `CORS_ORIGIN`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `CHAT_DAILY_CAP`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (also reused for Razorpay webhook verification).

## API Routes

- **Auth:** `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/change-password`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Products:** `GET /api/products`, `GET /api/products/categories`, `GET /api/products/:id`
- **Cart** *(auth)*: `GET /api/cart`, `POST /api/cart/add`, `PUT /api/cart/update`, `DELETE /api/cart/remove/:productId`
- **Orders** *(auth, except raw-HMAC webhook)*: `POST /api/orders/razorpay/create`, `POST /api/orders/razorpay/verify`, `POST /api/orders/razorpay/failed`, `POST /api/orders/razorpay/webhook`, `GET /api/orders`, `GET /api/orders/:id`
- **Admin** *(admin role)*: `GET /api/admin/products`, `POST /api/admin/products`, `PUT /api/admin/products/:id`, `DELETE /api/admin/products/:id`
- **AI Chat:** `POST /api/chat`
