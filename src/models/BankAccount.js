const mongoose = require('mongoose');

// Payout (cashback) details of a customer. Kept in its own collection so that no normal user query can ever return it.
// The account number and UPI ID are stored encrypted (see utils/bankCrypto.js).
const bankAccountSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    holderName: { type: String, required: true, trim: true },
    ifsc: { type: String, required: true, uppercase: true, trim: true },
    accountLast4: { type: String, required: true },
    accountEnc: { type: String, required: true },
    upiEnc: { type: String, default: '' },
    upiMasked: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BankAccount', bankAccountSchema);
