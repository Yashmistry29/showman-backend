const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const user = require('../models/userModel');
const refreshSession = require('../models/refreshSessionModel');

const BCRYPT_ROUNDS = 12;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const hashRefreshToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const isRefreshToken = (token) =>
  typeof token === 'string' && /^[a-f0-9]{128}$/i.test(token);

const getAccountRole = (account) => account.role === 'admin' ? 'admin' : 'user';

exports.Login = async (body) => {
  if (
    !body ||
    typeof body.username !== 'string' ||
    !body.username.trim() ||
    typeof body.password !== 'string' ||
    !body.password
  ) {
    return { success: false, statusCode: 400, message: 'Username and password are required' };
  }

  const account = await user.findOne({ username: body.username });

  if (!account || !(await bcrypt.compare(body.password, account.password))) {
    return { success: false, statusCode: 401, message: "Invalid username or password" };
  }

  return {
    success: true,
    message: 'Login Successful',
    userId: account._id.toString(),
    role: getAccountRole(account),
  };
};

exports.Signup = async (body) => {
    try {
      if (
        !body ||
        typeof body.username !== 'string' ||
        !body.username.trim() ||
        typeof body.email !== 'string' ||
        !body.email.trim() ||
        typeof body.password !== 'string' ||
        !body.password ||
        typeof body.confirmPassword !== 'string' ||
        !body.confirmPassword
      ) {
        return {
          success: false,
          statusCode: 400,
          message: 'Username, email, password, and confirmation are required',
        };
      }

      if (body.password !== body.confirmPassword) {
        return { success: false, statusCode: 400, message: 'Passwords do not match' };
      } else {
        const data = {
          username: body.username,
          email: body.email,
          password: await bcrypt.hash(body.password, BCRYPT_ROUNDS),
        }
        await user.create(data);
        return { success: true, message: 'Signup Successful' };
      }
    } catch (err) {
      if (err.code === 11000) {
        return { success: false, statusCode: 409, message: 'Username or email already exists' };
      }
      if (err.name === 'ValidationError' || err.name === 'CastError') {
        return { success: false, statusCode: 400, message: err.message };
      }
      return { success: false, statusCode: 500, message: err.message };
    }
  }


exports.ForgetPassword = async (body) => {
  try {
    return { success: false, statusCode: 501, message: 'Password reset is not implemented' };
  } catch (err) {
    return { success: false, statusCode: 500, message: err.message };
  }
}

exports.CreateRefreshSession = async (userId) => {
  const token = crypto.randomBytes(64).toString('hex');

  await refreshSession.create({
    userId,
    tokenHash: hashRefreshToken(token),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });

  return token;
};

exports.RotateRefreshToken = async (token) => {
  if (!isRefreshToken(token)) {
    return null;
  }

  const now = new Date();
  const filter = {
    tokenHash: hashRefreshToken(token),
    expiresAt: { $gt: now },
  };
  const session = await refreshSession.findOne(filter);
  if (!session) {
    return null;
  }

  const account = await user.findById(session.userId).select('role');
  if (!account) {
    return null;
  }

  const nextToken = crypto.randomBytes(64).toString('hex');
  const rotatedSession = await refreshSession.findOneAndUpdate(
    filter,
    {
      $set: {
        tokenHash: hashRefreshToken(nextToken),
        expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
      },
    },
    { new: true }
  );

  if (!rotatedSession) {
    return null;
  }

  return {
    userId: rotatedSession.userId.toString(),
    role: getAccountRole(account),
    refreshToken: nextToken,
  };
};

exports.RevokeRefreshToken = async (token) => {
  if (!isRefreshToken(token)) {
    return { success: false, statusCode: 400, message: 'Invalid refresh token' };
  }

  await refreshSession.deleteOne({ tokenHash: hashRefreshToken(token) });
  return { success: true, message: 'Signed out' };
};
