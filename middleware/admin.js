import { users } from "../data/users.js";

export default function admin(req, res, next) {
  const user = users.find(user => user.id === req.session.userId);
  if (!user) return res.status(401).json({ ok: false, message: "Please log in first." });
  if (user.role !== "admin") return res.status(403).json({ ok: false, message: "Admin access required." });
  req.user = user;
  next();
}
