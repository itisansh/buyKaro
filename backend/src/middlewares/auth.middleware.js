import User from "../models/user.model.js";

async function loadAuthenticatedUser(req) {
  const userId = req.session?.userId;
  if (!userId) return null;
  return User.findOne({ id: userId });
}

async function auth(req, res, next) {
  const user = await loadAuthenticatedUser(req);
  if (!user) return res.status(401).json({ ok: false, message: "Please log in first." });
  req.user = user;
  next();
}

export { loadAuthenticatedUser };
export default auth;
