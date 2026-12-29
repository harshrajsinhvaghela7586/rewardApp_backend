const crypto = require('crypto');
const Session = require('../models/Session');
const { env } = require('../config/env');
const { generateAccessToken } = require('./generateToken');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const REUSE_GRACE_MS = 20 * 1000; // two requests racing with the same token are not an attack
const refreshExpiry = () => new Date(Date.now() + env.jwt.refreshDays * 24 * 60 * 60 * 1000);

const pack = (session, secret, userId) => ({
  token: generateAccessToken(userId, session._id), // kept under the old name so existing app versions keep working
  accessToken: generateAccessToken(userId, session._id),
  refreshToken: `${session._id}.${secret}`,
  expiresIn: env.jwt.accessMinutes * 60,
  refreshExpiresAt: session.expiresAt,
});

async function createSession(userId, deviceName = '') {
  const secret = crypto.randomBytes(40).toString('base64url');
  const session = await Session.create({
    userId,
    tokenHash: sha(secret),
    deviceName: String(deviceName || '').slice(0, 60),
    expiresAt: refreshExpiry(),
  });
  return pack(session, secret, userId);
}

const parse = (refreshToken) => {
  const [id, secret] = String(refreshToken || '').split('.');
  if (!/^[a-f0-9]{24}$/.test(id || '') || !secret || secret.length > 100) return null;
  return { id, secret };
};

// Returns { tokens, userId } or { error: 'invalid' | 'reuse' }
async function rotateSession(refreshToken) {
  const p = parse(refreshToken);
  if (!p) return { error: 'invalid' };
  const now = new Date();
  const newSecret = crypto.randomBytes(40).toString('base64url');
  const session = await Session.findOneAndUpdate(
    { _id: p.id, tokenHash: sha(p.secret), revokedAt: null, expiresAt: { $gt: now } },
    { $set: { tokenHash: sha(newSecret), prevTokenHash: sha(p.secret), prevRotatedAt: now, lastUsedAt: now, expiresAt: refreshExpiry() } },
    { new: true }
  );
  if (session) return { tokens: pack(session, newSecret, session.userId), userId: session.userId, session };

  // An old (already rotated) token was shown again: could be a stolen copy
  const old = await Session.findOne({ _id: p.id, prevTokenHash: sha(p.secret), revokedAt: null });
  if (old) {
    if (old.prevRotatedAt && now - old.prevRotatedAt > REUSE_GRACE_MS) {
      await Session.updateOne({ _id: old._id }, { $set: { revokedAt: now } });
    }
    return { error: 'reuse' };
  }
  return { error: 'invalid' };
}

async function revokeByRefreshToken(refreshToken) {
  const p = parse(refreshToken);
  if (!p) return false;
  const r = await Session.updateOne({ _id: p.id, tokenHash: sha(p.secret), revokedAt: null }, { $set: { revokedAt: new Date() } });
  return r.modifiedCount > 0;
}

const revokeAllForUser = (userId, exceptSid = null) =>
  Session.updateMany({ userId, revokedAt: null, ...(exceptSid ? { _id: { $ne: exceptSid } } : {}) }, { $set: { revokedAt: new Date() } });

const sessionIsLive = async (sid, userId) =>
  !!(await Session.exists({ _id: sid, userId, revokedAt: null, expiresAt: { $gt: new Date() } }));

module.exports = { createSession, rotateSession, revokeByRefreshToken, revokeAllForUser, sessionIsLive };
