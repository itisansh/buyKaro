function validate({ body, query, params } = {}) {
  return (req, res, next) => {
    req.validated = {};
    for (const [key, schema] of [
      ["params", params],
      ["query", query],
      ["body", body],
    ]) {
      if (!schema) continue;
      const result = schema.safeParse(req[key]);
      if (!result.success) {
        const message = result.error.issues[0]?.message || "Invalid request input.";
        return res.status(400).json({ ok: false, message });
      }
      req.validated[key] = result.data;
    }
    next();
  };
}

export { validate };
