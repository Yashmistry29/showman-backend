const userServices = require('../services/userServices');
const jwt = require("jsonwebtoken");
const config = require("../config");

const getRequestData = (req) => ({
  ...req.body,
  ...req.query,
  ...req.params
});

const ACCESS_TOKEN_EXPIRES_IN_SECONDS = 15 * 60;

const createAccessToken = (userId) =>
  jwt.sign(
    { sub: userId },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS }
  );

const login = async (req, res) => {
  try {
    const credentials = getRequestData(req);

    if (
      !credentials ||
      typeof credentials.username !== "string" ||
      typeof credentials.password !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Username and password are required",
      });
    }

    const result = await userServices.Login(credentials);

    if (!result.success) {
      return res.status(result.statusCode || 401).json({
        success: false,
        message: result.message,
      });
    }

    const token = createAccessToken(result.userId);
    const refreshToken = await userServices.CreateRefreshSession(result.userId);

    return res.status(200).json({
      success: true,
      message: result.message,
      token,
      refreshToken,
      expiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to log in",
    });
  }
};

const signup = async (req, res, next) => {
  try {
    const resp = await userServices.Signup(getRequestData(req));
    const statusCode = resp.statusCode || (resp.success ? 201 : 500);
    return res.status(statusCode).send({
      success: resp.success,
      message: resp.message,
    });
  } catch (err) {
    return res.status(500).send({ success: false, message: err.message });
  }
};

const forgetPassword = async (req, res, next) => {
  try {
    const resp = await userServices.ForgetPassword(getRequestData(req));
    return res.status(resp.statusCode || (resp.success ? 200 : 500)).send({
      success: resp.success,
      message: resp.message,
    });
  } catch (err) {
    return res.status(500).send({ success: false, message: err.message });
  }
};

const signout = async (req, res) => {
  const refreshToken = req.body && req.body.refreshToken;

  if (typeof refreshToken !== "string") {
    return res.status(400).json({
      success: false,
      message: "Refresh token is required",
    });
  }

  try {
    const result = await userServices.RevokeRefreshToken(refreshToken);
    return res.status(result.statusCode || (result.success ? 200 : 500)).json({
      success: result.success,
      message: result.message,
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to sign out",
    });
  }
};

const refresh = async (req, res) => {
  const refreshToken = req.body && req.body.refreshToken;

  if (typeof refreshToken !== "string") {
    return res.status(400).json({
      success: false,
      message: "Refresh token is required",
    });
  }

  try {
    const session = await userServices.RotateRefreshToken(refreshToken);

    if (!session) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired refresh token",
      });
    }

    return res.status(200).json({
      success: true,
      token: createAccessToken(session.userId),
      refreshToken: session.refreshToken,
      expiresIn: ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to refresh session",
    });
  }
};

module.exports = {
  login,
  signup,
  forgetPassword,
  signout,
  refresh,
}