const mongoose = require('mongoose');

/*
 * Restricted copy of a customer's records, kept for a limited time after the account was deleted
 * (legal, fraud-prevention, accounting and dispute purposes). It is NOT reachable from the app or the admin panel
 * and is erased automatically (together with the stored documents) when purgeAt has passed.
 */
const deletedAccountSchema = new mongoose.Schema(
  {
    originalUserId: { type: mongoose.Schema.Types.ObjectId, index: true },
    phone: { type: String, index: true },
    deletedBy: { type: String, enum: ['user', 'admin'], default: 'user' },
    deletedAt: { type: Date, default: Date.now },
    purgeAt: { type: Date, required: true, index: true },
    user: { type: mongoose.Schema.Types.Mixed },
    policies: { type: [mongoose.Schema.Types.Mixed], default: [] },
    bank: { type: mongoose.Schema.Types.Mixed, default: null }, // still encrypted
    scratchCards: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { minimize: false }
);

module.exports = mongoose.model('DeletedAccount', deletedAccountSchema);
