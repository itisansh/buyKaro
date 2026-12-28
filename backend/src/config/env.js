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

export {
  isProduction,
  getSessionCookieOptions,
  getClearSessionCookieOptions,
  getChatDailyCap,
};
