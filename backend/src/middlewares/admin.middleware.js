import { loadAuthenticatedUser } from "./auth.middleware.js";

async function admin(req, res, next) {
  const user = await loadAuthenticatedUser(req);
  if (!user) return res.status(401).json({ ok: false, message: "Please log in first." });
  if (user.role !== "admin") {
    return res.status(403).json({ ok: false, message: "Admin access required." });
  }
  req.user = user;
  next();
}

export default admin;
