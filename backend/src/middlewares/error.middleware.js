function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 24 * 60 * 60 * 1000,
    path: "/",
  };
}

function notFoundHandler(req, res) {
  res.status(404).json({ ok: false, message: "Route not found" });
}

function errorHandler(err, req, res, next) {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ ok: false, message: "Invalid JSON body." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ ok: false, message: "Request body is too large." });
  }
  console.error(err);
  res.status(500).json({ ok: false, message: "Internal Server Error" });
}

export { getSessionCookieOptions, notFoundHandler, errorHandler };
