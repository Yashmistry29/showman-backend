const jwt = require("jsonwebtoken");
const config = require("../config");

const publicRoutes = new Set([
  "POST /user/sessions",
  "POST /user/accounts",
  "POST /user/password-resets",
  "POST /user/tokens/refresh",
  "DELETE /user/sessions",
  "GET /api-docs",
  "GET /api-docs.json",
  "GET /favicon.ico",
  "GET /"
]);

module.exports = (req, res, next) => {
  const route = `${req.method.toUpperCase()} ${req.path.toLowerCase()}`;

  if (
    publicRoutes.has(route) ||
    req.path.toLowerCase() === "/api-docs.json" ||
    req.path.toLowerCase().startsWith("/api-docs/")
  ) {
    return next();
  }

  const match = req.get("authorization")?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      message: "A valid Bearer token is required",
    });
  }

  let payload;

  try {
    payload = jwt.verify(match[1], config.jwtSecret, {
      algorithms: ["HS256"],
    });
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }

  if (typeof payload === "string" || typeof payload.sub !== "string") {
    return res.status(401).json({
      success: false,
      message: "Invalid token",
    });
  }

  req.user = { id: payload.sub };
  return next();
};