import User from "../models/user.model.js";

async function auth(req, res, next) {
  const userId = req.session?.userId;
  if (!userId) return res.status(401).json({ ok: false, message: "Please log in first." });

  const user = await User.findOne({ id: userId });
  if (!user) return res.status(401).json({ ok: false, message: "Please log in first." });

  req.user = user;
  next();
}

export default auth;
