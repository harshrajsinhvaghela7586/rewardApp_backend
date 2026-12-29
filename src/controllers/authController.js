const OTP = require('../models/OTP');
const User = require('../models/User');
const ActivityLog = require('../models/ActivityLog');
const { generateOTP, sendOTPviaSMS, sendOTPviaWhatsApp } = require('../utils/sendOTP');
const { createSession, rotateSession, revokeByRefreshToken, revokeAllForUser } = require('../utils/sessions');
const { hashPassword, verifyPassword, fakeVerify, passwordProblem } = require('../utils/password');
const { env } = require('../config/env');
const { getApplicationStatus } = require('../utils/profileStatus');
const { generateUniqueReferralCode, ensureReferralCode } = require('../utils/ensureReferralCode');
const { MAX_ATTEMPTS, LOCK_MINUTES, MAX_SENDS, hashOtp, safeEqual } = require('../utils/otpStore');

// Shared by send-otp and resend-otp
const issueOtp = async (req, res, next, { resend }) => {
  try {
    const { phone } = req.body;
    const via = req.body.via || env.otp.defaultChannel;
    const now = new Date();

    const existing = await OTP.findOne({ phone });

    if (existing && existing.lockedUntil && existing.lockedUntil > now) {
      return res.status(429).json({
        success: false,
        message: 'Too many wrong attempts. Please try again after 15 minutes.',
      });
    }

    // The send cap lives on the record, so calling send-otp again cannot reset it
    if (existing && existing.sendCount >= MAX_SENDS) {
      return res.status(429).json({
        success: false,
        message: 'Too many OTP requests. Please try again after 15 minutes.',
      });
    }

    const isReviewer = !!(env.reviewLogin && env.reviewLogin.phone === phone);
    const otp = isReviewer ? env.reviewLogin.otp : generateOTP();
    const expiresAt = new Date(Date.now() + env.otp.expiresIn * 60 * 1000);

    await OTP.findOneAndUpdate(
      { phone },
      {
        $set: { otp: hashOtp(phone, otp), expiresAt, lockedUntil: null },
        $inc: { sendCount: 1, resendCount: resend ? 1 : 0 },
        $setOnInsert: { attempts: 0 },
      },
      { upsert: true }
    );

    if (isReviewer) {
      // Play Store reviewer account: fixed code, no SMS is sent
    } else if (via === 'whatsapp') {
      await sendOTPviaWhatsApp(phone, otp);
    } else {
      await sendOTPviaSMS(phone, otp);
    }

    res.json({
      success: true,
      message: `OTP ${resend ? 'resent' : 'sent'} via ${via === 'whatsapp' ? 'WhatsApp' : 'SMS'}`,
      via,
      // Only when explicitly enabled on a non-production server
      ...(env.exposeOtp && !resend && { otp }),
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/send-otp
exports.sendOTP = (req, res, next) => issueOtp(req, res, next, { resend: false });

// POST /api/auth/resend-otp
exports.resendOTP = (req, res, next) => issueOtp(req, res, next, { resend: true });

// Checks an OTP and uses it up. Returns { ok: true } or { status, message } to send back.
const consumeOtp = async (phone, otp) => {
  const now = new Date();
  const record = await OTP.findOne({ phone });

  if (!record) return { status: 400, message: 'OTP not found. Please request again.' };

  if (record.lockedUntil && record.lockedUntil > now) {
    return { status: 429, message: 'Too many wrong attempts. Please try again after 15 minutes.' };
  }

  if (record.expiresAt < now) {
    await OTP.findOneAndDelete({ phone });
    return { status: 400, message: 'OTP expired. Please request again.' };
  }

  if (!safeEqual(record.otp, hashOtp(phone, otp))) {
    // Atomic counter, so parallel guesses cannot dodge the limit
    const updated = await OTP.findOneAndUpdate({ phone }, { $inc: { attempts: 1 } }, { new: true });

    if (updated && updated.attempts >= MAX_ATTEMPTS) {
      const lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
      await OTP.updateOne({ phone }, { $set: { lockedUntil, expiresAt: lockedUntil } });
      return { status: 429, message: 'Too many wrong attempts. Please try again after 15 minutes.' };
    }

    const left = updated ? Math.max(MAX_ATTEMPTS - updated.attempts, 0) : 0;
    return { status: 400, message: `Invalid OTP. ${left} attempt${left === 1 ? '' : 's'} left.` };
  }

  // Single use: only one parallel request can consume the OTP
  const consumed = await OTP.findOneAndDelete({ phone, otp: record.otp });
  if (!consumed) return { status: 400, message: 'OTP not found. Please request again.' };
  return { ok: true };
};

const userPayload = (user, extra = {}) => ({
  id: user._id,
  phone: user.phone,
  name: user.name,
  email: user.email,
  hasPassword: !!user.passwordSetAt,
  ...extra,
});

// POST /api/auth/verify-otp
exports.verifyOTP = async (req, res, next) => {
  try {
    const { phone, otp } = req.body;

    const check = await consumeOtp(phone, otp);
    if (!check.ok) return res.status(check.status).json({ success: false, message: check.message });

    let user = await User.findOne({ phone });
    const isNewUser = !user;

    if (user && user.status === 'blocked') {
      return res.status(403).json({
        success: false,
        message: 'Your account has been blocked. Please contact support.',
      });
    }

    if (!user) {
      user = await User.create({
        phone,
        isVerified: true,
        referralCode: await generateUniqueReferralCode(),
      });
    } else {
      user.isVerified = true;
      user.isGuest = false;
      await user.save();
    }

    await ensureReferralCode(user);

    const application = getApplicationStatus(user);
    const tokens = await createSession(user._id, req.body.deviceName);

    await ActivityLog.create({
      action: 'OTP_VERIFIED',
      description: `OTP verified for phone: ${phone}`,
      targetUser: user._id,
    });

    res.json({
      success: true,
      message: 'OTP verified successfully',
      ...tokens,
      user: userPayload(user, { isNewUser, isProfileComplete: application.isComplete }),
      application,
    });
  } catch (err) {
    next(err);
  }
};

const MAX_PASSWORD_TRIES = 5;
const PASSWORD_LOCK_MIN = 15;
const BAD_LOGIN = 'Invalid mobile number or password. New here, or forgot your password? Use the OTP option.';

// POST /api/auth/login-password
exports.loginPassword = async (req, res, next) => {
  try {
    const { phone, password } = req.body;
    const now = new Date();
    const user = await User.findOne({ phone }).select('+passwordHash +passwordFailedAttempts +passwordLockedUntil');

    // Unknown number or no password yet: same answer and same timing, so numbers cannot be probed
    if (!user || !user.passwordHash) {
      await fakeVerify(password);
      return res.status(401).json({ success: false, message: BAD_LOGIN });
    }

    if (user.passwordLockedUntil && user.passwordLockedUntil > now) {
      return res.status(429).json({ success: false, message: 'Too many wrong attempts. Please try again after 15 minutes, or log in with an OTP.' });
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      const updated = await User.findOneAndUpdate({ _id: user._id }, { $inc: { passwordFailedAttempts: 1 } }, { new: true }).select('+passwordFailedAttempts');
      if (updated && updated.passwordFailedAttempts >= MAX_PASSWORD_TRIES) {
        await User.updateOne({ _id: user._id }, { $set: { passwordLockedUntil: new Date(Date.now() + PASSWORD_LOCK_MIN * 60 * 1000), passwordFailedAttempts: 0 } });
        return res.status(429).json({ success: false, message: 'Too many wrong attempts. Please try again after 15 minutes, or log in with an OTP.' });
      }
      return res.status(401).json({ success: false, message: BAD_LOGIN });
    }

    if (user.status === 'blocked') {
      return res.status(403).json({ success: false, message: 'Your account has been blocked. Please contact support.' });
    }

    await User.updateOne({ _id: user._id }, { $set: { passwordFailedAttempts: 0, passwordLockedUntil: null } });

    const application = getApplicationStatus(user);
    const tokens = await createSession(user._id, req.body.deviceName);

    res.json({
      success: true,
      message: 'Logged in',
      ...tokens,
      user: userPayload(user, { isNewUser: false, isProfileComplete: application.isComplete }),
      application,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/refresh  - swaps a refresh token for a new access token AND a new refresh token
exports.refresh = async (req, res, next) => {
  try {
    const result = await rotateSession(req.body.refreshToken);
    if (result.error) {
      return res.status(401).json({ success: false, message: 'Session expired, please login again', code: 'SESSION_ENDED' });
    }
    const user = await User.findById(result.userId).select('status');
    if (!user) {
      await revokeByRefreshToken(result.tokens.refreshToken);
      return res.status(401).json({ success: false, message: 'Session expired, please login again', code: 'SESSION_ENDED' });
    }
    if (user.status === 'blocked') {
      await revokeByRefreshToken(result.tokens.refreshToken);
      return res.status(403).json({ success: false, message: 'Your account has been blocked. Please contact support.' });
    }
    res.json({ success: true, ...result.tokens });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/logout  - ends this phone's session (needs only the refresh token, so it works even if the access token expired)
exports.logout = async (req, res, next) => {
  try {
    await revokeByRefreshToken(req.body.refreshToken);
    res.json({ success: true, message: 'Logged out' });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/reset-password  - forgot password: prove the number with an OTP (sent with /send-otp), then choose a new password
exports.resetPassword = async (req, res, next) => {
  try {
    const { phone, otp, newPassword } = req.body;
    const problem = passwordProblem(newPassword);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const check = await consumeOtp(phone, otp);
    if (!check.ok) return res.status(check.status).json({ success: false, message: check.message });

    const user = await User.findOne({ phone });
    if (!user) return res.status(404).json({ success: false, message: 'No account found for this number. Please sign up with an OTP first.' });
    if (user.status === 'blocked') {
      return res.status(403).json({ success: false, message: 'Your account has been blocked. Please contact support.' });
    }

    user.passwordHash = await hashPassword(newPassword);
    user.passwordSetAt = new Date();
    user.passwordFailedAttempts = 0;
    user.passwordLockedUntil = null;
    user.isVerified = true;
    await user.save();

    await revokeAllForUser(user._id); // everyone is logged out everywhere, then this phone logs in again
    const application = getApplicationStatus(user);
    const tokens = await createSession(user._id, req.body.deviceName);
    await ActivityLog.create({ action: 'OTP_VERIFIED', description: 'Password reset with OTP', targetUser: user._id });

    res.json({
      success: true,
      message: 'Password changed',
      ...tokens,
      user: userPayload(user, { isNewUser: false, isProfileComplete: application.isComplete }),
      application,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/auth/guest-login
// Disabled: it issued a login token for any phone number without an OTP (account takeover).
// The mobile app never used it. Everyone must verify an OTP.
exports.guestLogin = (req, res) =>
  res.status(410).json({
    success: false,
    message: 'Guest login is no longer supported. Please log in with an OTP.',
  });
