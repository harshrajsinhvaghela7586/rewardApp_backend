const mongoose = require('mongoose');

const scratchCardSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    amount: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR' },
    isScratched: { type: Boolean, default: false },
    scratchedAt: { type: Date },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      required: true,
    },
    notificationSent: { type: Boolean, default: false },
    // Cashback payout to the customer's bank account (done by the company, normally within 24 hours of issue)
    payout: {
      status: { type: String, enum: ['pending', 'paid'], default: 'pending' },
      paidAt: { type: Date },
      reference: { type: String, trim: true, maxlength: 60 },
      paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    },
  },
  { timestamps: true }
);

scratchCardSchema.index({ userId: 1, isScratched: 1 });
scratchCardSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('ScratchCard', scratchCardSchema);
