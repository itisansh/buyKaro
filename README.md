# buyKaro 🛒

A full-stack e-commerce web application built with a clean, scalable Node.js + Express + MongoDB (Mongoose) backend and a responsive vanilla HTML/CSS/JS storefront.

## Project Structure

```text
buyKaro/
├── backend/
│   ├── src/
│   │   ├── controllers/   # Request handlers (auth, products, cart, orders, admin, chat)
│   │   ├── db/            # MongoDB connection (db.js) and model-based seeding (seed.js)
│   │   ├── middlewares/   # Auth, admin, and error/session middlewares
│   │   ├── models/        # Mongoose schemas (User, Product, Order, Counter)
│   │   ├── routes/        # Thin Express routers
│   │   ├── services/      # Business logic (Razorpay, order commit, AI chatbot + system prompt)
│   │   └── app.js         # Express app setup and route wiring
│   ├── tests/             # Unit, model, HTTP, and optional live MongoDB tests
│   ├── server.js          # Entry point (loads .env, connects DB, starts server)
│   ├── package.json
│   └── .env.example
└── public/                # Vanilla HTML, CSS, and ES-module JS storefront
```

## Features

- User signup, login, and logout with session-based authentication and bcrypt password hashing
- Role-based access control (`user` / `admin`) with `/admin` panel for product CRUD
- MongoDB persistence via Mongoose models (`User`, `Product`, `Order`, `Counter`) with idempotent startup seeding
- Product browsing with category filters, search, sorting, price range, and pagination
- Shopping cart synced against live product price and stock
- Razorpay test checkout with server-side HMAC-SHA256 signature verification (`crypto.timingSafeEqual`) and atomic stock decrements with rollback
- Order history with payment statuses (`paid`, `pending`, `failed`)
- AI shopping assistant chatbot (`/api/chat`) powered by OpenRouter with prompt-injection hardening, rate limiting, and deterministic catalog fallback
- Light/dark theme and responsive editorial UI

## Tech Stack

- **Backend:** Node.js, Express 5, Mongoose (MongoDB)
- **Auth:** express-session, bcrypt
- **Payments:** Razorpay (`razorpay` SDK + HMAC-SHA256 verification)
- **Chatbot:** OpenRouter (`fetch` + fallback catalog matcher, system prompt in `backend/src/services/chat.service.js`)
- **Frontend:** Vanilla HTML, CSS, ES-module JavaScript (served by Express on the same origin)

## Setup Locally

```bash
cd backend
npm install
cp .env.example .env
```

Fill in `backend/.env`:

```env
PORT=3000
SESSION_SECRET=your_long_random_secret
MONGO_URI=mongodb://127.0.0.1:27017/buykaro
OPENROUTER_API_KEY=
OPENROUTER_MODEL=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
APP_URL=http://localhost:3000
```

Start the server:

```bash
cd backend
npm start
```

> **Offline MongoDB (no Atlas / no separate install needed):** If `MONGO_URI` is left blank in `backend/.env` (outside `NODE_ENV=production`), `src/db/db.js` automatically starts a real local MongoDB server via `mongodb-memory-server` and persists your data to `backend/.mongodb-data/` (gitignored). The first run downloads the `mongod` binary once; after that it works completely offline. Whenever you set `MONGO_URI` (either MongoDB Atlas or a locally installed `mongod` at `mongodb://127.0.0.1:27017/buykaro`), the app uses that URI automatically.

Visit `http://localhost:3000`

Run tests (automatically spins up an isolated offline MongoDB):

```bash
cd backend
npm test
```

## API Routes

**Auth**
- `POST /api/auth/signup` — create a new user account
- `POST /api/auth/login` — authenticate and start a session
- `POST /api/auth/logout` — destroy the session and clear cookie
- `GET /api/auth/me` — return current user (`id`, `email`, `role`)

**Products**
- `GET /api/products` — list products (`search`, `category`, `sort`, `minPrice`, `maxPrice`, `page`, `limit`)
- `GET /api/products/:id` — get a single product

**Cart** *(requires login)*
- `GET /api/cart` — view current user's cart with live price and stock
- `POST /api/cart/add` — add item (`{ itemId }`)
- `PUT /api/cart/update` — update quantity (`{ itemId, quantity }`)
- `DELETE /api/cart/remove/:productId` — remove item

**Orders & Razorpay Checkout** *(requires login)*
- `POST /api/orders/razorpay/create` — validate cart & live stock, create Razorpay order, save `pending` order
- `POST /api/orders/razorpay/verify` — verify HMAC signature, atomically decrement stock, mark `paid`, clear cart
- `POST /api/orders/razorpay/failed` — record failed/cancelled payment while leaving cart intact
- `POST /api/orders` — returns `400` (direct unpaid checkout disabled)
- `GET /api/orders` — list current user's orders
- `GET /api/orders/:id` — get a single order owned by current user

**Admin** *(requires `role: "admin"`)*
- `GET /api/admin/products` — list all products
- `POST /api/admin/products` — create product
- `PUT /api/admin/products/:id` — update product
- `DELETE /api/admin/products/:id` — delete product

**Chatbot**
- `POST /api/chat` — shopping assistant (`{ message, history }`) returning `{ ok, reply, products }`

## Demo Logins

Seeded automatically on startup by `backend/src/db/seed.js` if not already present:

- **Admin:** username `admin` / password `password` (`role: "admin"`, access to `/admin`)
- **Normal user:** email `user@buykaro.demo` / password `user123` (`role: "user"`)

> **Security note:** Change or remove demo credentials before deploying to production.
