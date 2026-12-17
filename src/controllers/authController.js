const OTP = require('../models/OTP');
const User = require('../models/User');
const ActivityLog = require('../models/ActivityLog');
const { generateOTP, sendOTPviaSMS, sendOTPviaWhatsApp } = require('../utils/sendOTP');
const { generateToken } = require('../utils/generateToken');
const { env } = require('../config/env');
const { getApplicationStatus } = require('../utils/profileStatus');
const { generateUniqueReferralCode, ensureReferralCode } = require('../utils/ensureReferralCode');
const { MAX_ATTEMPTS, LOCK_MINUTES, MAX_SENDS, hashOtp, safeEqual } = require('../utils/otpStore');

// Shared by send-otp and resend-otp
const issueOtp = async (req, res, next, { resend }) => {
  try {
    const { phone, via = 'sms' } = req.body;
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

    const otp = generateOTP();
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

    if (via === 'whatsapp') {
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

// POST /api/auth/verify-otp
exports.verifyOTP = async (req, res, next) => {
  try {
    const { phone, otp } = req.body;
    const now = new Date();

    const record = await OTP.findOne({ phone });

    if (!record) {
      return res.status(400).json({ success: false, message: 'OTP not found. Please request again.' });
    }

    if (record.lockedUntil && record.lockedUntil > now) {
      return res.status(429).json({
        success: false,
        message: 'Too many wrong attempts. Please try again after 15 minutes.',
      });
    }

    if (record.expiresAt < now) {
      await OTP.findOneAndDelete({ phone });
      return res.status(400).json({ success: false, message: 'OTP expired. Please request again.' });
    }

    if (!safeEqual(record.otp, hashOtp(phone, otp))) {
      // Atomic counter, so parallel guesses cannot dodge the limit
      const updated = await OTP.findOneAndUpdate({ phone }, { $inc: { attempts: 1 } }, { new: true });

      if (updated && updated.attempts >= MAX_ATTEMPTS) {
        const lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
        await OTP.updateOne({ phone }, { $set: { lockedUntil, expiresAt: lockedUntil } });
        return res.status(429).json({
          success: false,
          message: 'Too many wrong attempts. Please try again after 15 minutes.',
        });
      }

      const left = updated ? Math.max(MAX_ATTEMPTS - updated.attempts, 0) : 0;
      return res.status(400).json({
        success: false,
        message: `Invalid OTP. ${left} attempt${left === 1 ? '' : 's'} left.`,
      });
    }

    // Single use: only one parallel request can consume the OTP
    const consumed = await OTP.findOneAndDelete({ phone, otp: record.otp });
    if (!consumed) {
      return res.status(400).json({ success: false, message: 'OTP not found. Please request again.' });
    }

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
    const token = generateToken(user._id);

    await ActivityLog.create({
      action: 'OTP_VERIFIED',
      description: `OTP verified for phone: ${phone}`,
      targetUser: user._id,
    });

    res.json({
      success: true,
      message: 'OTP verified successfully',
      token,
      user: {
        id: user._id,
        phone: user.phone,
        name: user.name,
        email: user.email,
        isNewUser,
        isProfileComplete: application.isComplete,
      },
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
