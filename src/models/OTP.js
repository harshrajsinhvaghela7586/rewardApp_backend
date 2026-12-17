const mongoose = require('mongoose');

const otpSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true },
  // SHA-256 hash of the OTP (never stored in plain text)
  otp: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  // How many times an OTP was sent for this phone while the record lives
  sendCount: { type: Number, default: 1 },
  resendCount: { type: Number, default: 0 },
  // Wrong guesses so far; after MAX the phone is locked
  attempts: { type: Number, default: 0 },
  lockedUntil: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('OTP', otpSchema);
