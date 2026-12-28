import auth from "./auth.middleware.js";

function admin(req, res, next) {
  auth(req, res, (err) => {
    if (err) return next(err);
    if (req.user.role !== "admin") {
      return res.status(403).json({ ok: false, message: "Admin access required." });
    }
    next();
  });
}

export default admin;
