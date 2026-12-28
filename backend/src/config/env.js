function isProduction() {
  return process.env.NODE_ENV === "production";
}

function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction(),
    maxAge: 24 * 60 * 60 * 1000,
    path: "/",
  };
}

function getClearSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction(),
    path: "/",
  };
}

function getChatDailyCap() {
  const raw = Number(process.env.CHAT_DAILY_CAP);
  return Number.isSafeInteger(raw) && raw > 0 ? raw : 500;
}

function getAllowedOrigins() {
  const origins = new Set();
  const add = (value) => {
    if (typeof value !== "string") return;
    const trimmed = value.trim().replace(/\/+$/, "");
    if (trimmed) origins.add(trimmed);
  };

  add(process.env.APP_URL);
  if (typeof process.env.CORS_ORIGIN === "string") {
    for (const part of process.env.CORS_ORIGIN.split(",")) add(part);
  }
  if (!isProduction()) {
    add("http://localhost:5173");
    add("http://127.0.0.1:5173");
  }
  return [...origins];
}

export {
  isProduction,
  getSessionCookieOptions,
  getClearSessionCookieOptions,
  getChatDailyCap,
  getAllowedOrigins,
};
