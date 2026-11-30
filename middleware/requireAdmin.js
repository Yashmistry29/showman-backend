const User = require("../models/userModel");

module.exports = async (req, res, next) => {
  const userId = req.user?.id;
  if (typeof userId !== "string" || !/^[a-f0-9]{24}$/i.test(userId)) {
    return res.status(401).json({
      success: false,
      message: "Invalid token",
    });
  }

  let account;
  try {
    account = await User.findById(userId).select("role").lean();
  } catch (error) {
    console.error("Unable to verify administrator access:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to verify administrator access",
    });
  }

  if (!account) {
    return res.status(401).json({
      success: false,
      message: "User account no longer exists",
    });
  }

  if (account.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Administrator access is required",
    });
  }

  return next();
};
