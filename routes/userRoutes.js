const router = require("express").Router();
const { rateLimit } = require("express-rate-limit");
const requireAdmin = require("../middleware/requireAdmin");

const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many login attempts. Please try again later.",
  },
});

const {
  login,
  signup,
  forgetPassword,
  signout,
  refresh,
} = require("../controllers/userController");

// Legacy route: POST /user/login
// router.post("/login", login);
// Suggested new route: POST /user/sessions
router.post("/sessions", loginRateLimit, login);

// Legacy route: POST /user/signup
// router.post("/signup", signup);
// Suggested new route: POST /user/accounts
router.post("/accounts", requireAdmin, signup);

// Legacy route: POST /user/signout
// router.post("/signout", signout);
// Suggested new route: DELETE /user/sessions
router.delete("/sessions", signout);

// Legacy route: POST /user/forgetpassword
// router.post("/forgetpassword", forgetPassword);
// Suggested new route: POST /user/password-resets
router.post("/password-resets", forgetPassword);

router.post("/tokens/refresh", refresh);

module.exports = router;