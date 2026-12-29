const mongoose = require('mongoose');

// One row per logged-in device. The refresh token itself is never stored, only its SHA-256 hash.
const sessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true },
  prevTokenHash: { type: String, default: null },
  prevRotatedAt: { type: Date, default: null },
  deviceName: { type: String, default: '', maxlength: 60 },
  createdAt: { type: Date, default: Date.now },
  lastUsedAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true, index: { expires: 60 * 60 * 24 * 7 } }, // removed a week after expiry
  revokedAt: { type: Date, default: null },
});

module.exports = mongoose.model('Session', sessionSchema);
