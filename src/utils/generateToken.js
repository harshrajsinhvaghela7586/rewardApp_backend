const jwt = require('jsonwebtoken');

const { env } = require('../config/env');

const generateToken = (userId, expiresIn = env.jwt.expiresIn) => {
  return jwt.sign(
    { id: userId },
    env.jwt.secret,
    { expiresIn }
  );
};

// Short-lived customer access token. "sid" ties it to a login session so that logout / blocking works at once.
const generateAccessToken = (userId, sid) =>
  jwt.sign({ id: userId, sid: String(sid) }, env.jwt.secret, { expiresIn: `${env.jwt.accessMinutes}m` });

const generateAdminToken = (adminId) => {
  const expiresIn =
    env.jwt.adminExpiresIn ||
    env.jwt.expiresIn ||
    process.env.JWT_EXPIRES_IN ||
    '7d';

  return jwt.sign(
    { id: adminId },
    env.jwt.secret,
    { expiresIn }
  );
};

module.exports = {
  generateToken,
  generateAccessToken,
  generateAdminToken,
};