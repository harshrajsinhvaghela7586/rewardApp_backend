const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: [
        'USER_CREATED',
        'USER_UPDATED',
        'USER_DELETED',
        'POLICY_UPLOADED',
        'POLICY_DELETED',
        'SCRATCH_CARD_ISSUED',
        'SCRATCH_CARD_REDEEMED',
        'ADMIN_LOGIN',
        'OTP_SENT',
        'OTP_VERIFIED',
        'USER_BLOCKED',
        'USER_UNBLOCKED',
        'BANNER_CREATED',
        'BANNER_UPDATED',
        'BANNER_DELETED',
        'BANNER_TOGGLED',
        'REFERRAL_APPLIED',
        'ADMIN_LOGIN_LOCKED',
        'SMS_SENT',
        'SMS_FAILED',
        'BANK_DETAILS_SAVED',
        'BANK_DETAILS_VIEWED',
        'PAYOUT_MARKED_PAID',
        'PAYOUT_MARKED_PENDING',
      ],
      required: true,
    },
    description: { type: String },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    targetUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ action: 1, createdAt: -1 });

module.exports = mongoose.model('ActivityLog', activityLogSchema);
