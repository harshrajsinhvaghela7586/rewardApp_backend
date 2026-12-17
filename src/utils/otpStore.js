const crypto = require('crypto');
const { env } = require('../config/env');

const MAX_ATTEMPTS = 5;          // wrong guesses before the phone is locked
const LOCK_MINUTES = 15;         // lock duration after too many wrong guesses
const MAX_SENDS = 4;             // 1 send + 3 resends while the OTP record is alive

const hashOtp = (phone, otp) =>
  crypto.createHmac('sha256', env.jwt.secret).update(`${phone}:${otp}`).digest('hex');

const safeEqual = (a, b) => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

module.exports = { MAX_ATTEMPTS, LOCK_MINUTES, MAX_SENDS, hashOtp, safeEqual };
