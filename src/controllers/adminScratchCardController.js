const { notifySms } = require('../utils/notifySms');
const { env } = require('../config/env');
const ScratchCard = require('../models/ScratchCard');
const User = require('../models/User');
const BankAccount = require('../models/BankAccount');
const { decrypt } = require('../utils/bankCrypto');
const ActivityLog = require('../models/ActivityLog');

// POST /api/admin/users/:userId/scratch-card
exports.issueReward = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { amount, currency = 'INR' } = req.body;

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    if (user.status === 'blocked') {
      return res.status(400).json({ success: false, message: 'Cannot issue reward to a blocked user' });
    }

    const card = await ScratchCard.create({
      userId,
      amount,
      currency,
      issuedBy: req.admin._id,
    });

    await ActivityLog.create({
      action: 'SCRATCH_CARD_ISSUED',
      description: `Generated ₹${amount} card for ${user.email || user.phone}`,
      performedBy: req.admin._id,
      targetUser: userId,
    });

    const sms = await notifySms({
      user, template: env.sms.rewardTemplate, vars: [amount], adminId: req.admin._id, label: 'reward issued',
    });

    res.status(201).json({
      success: true,
      message: `₹${amount} scratch card issued to ${user.email || user.phone}`,
      card,
      sms,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/users/:userId/scratch-cards
exports.getUserCards = async (req, res, next) => {
  try {
    const cards = await ScratchCard.find({ userId: req.params.userId })
      .sort({ createdAt: -1 })
      .populate('issuedBy', 'name email');

    const totalIssued = cards.length;
    const totalAmount = cards.reduce((sum, c) => sum + c.amount, 0);
    const totalRedeemed = cards.filter((c) => c.isScratched).length;

    res.json({
      success: true,
      cards,
      stats: { totalIssued, totalAmount, totalRedeemed },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/users/:userId/bank  - full payout details, so the company can transfer the cashback. Every view is logged.
exports.getUserBank = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const user = await User.findById(req.params.userId).select('name phone email');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const b = await BankAccount.findOne({ userId: user._id });
    if (!b) return res.json({ success: true, bank: { saved: false } });

    let accountNumber = '';
    let upi = '';
    try {
      accountNumber = decrypt(b.accountEnc);
      upi = decrypt(b.upiEnc);
    } catch (e) {
      return res.status(500).json({ success: false, message: 'Saved bank details cannot be read (encryption key changed?)' });
    }
    await ActivityLog.create({
      action: 'BANK_DETAILS_VIEWED',
      description: `Viewed bank details of ${user.email || user.phone}`,
      performedBy: req.admin._id,
      targetUser: user._id,
    });
    res.json({
      success: true,
      bank: { saved: true, holderName: b.holderName, accountNumber, ifsc: b.ifsc, upi, updatedAt: b.updatedAt },
    });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/admin/scratch-cards/:cardId/payout   { status: 'paid'|'pending', reference? }
exports.setPayout = async (req, res, next) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.cardId)) {
      return res.status(400).json({ success: false, message: 'Invalid ID format' });
    }
    const card = await ScratchCard.findById(req.params.cardId);
    if (!card) return res.status(404).json({ success: false, message: 'Card not found' });
    const { status, reference } = req.body;

    card.payout = status === 'paid'
      ? { status: 'paid', paidAt: new Date(), reference: reference || '', paidBy: req.admin._id }
      : { status: 'pending' };
    await card.save();

    await ActivityLog.create({
      action: status === 'paid' ? 'PAYOUT_MARKED_PAID' : 'PAYOUT_MARKED_PENDING',
      description: `Payout of ₹${card.amount} marked ${status}${reference ? ` (ref ${reference})` : ''}`,
      performedBy: req.admin._id,
      targetUser: card.userId,
    });
    res.json({ success: true, card });
  } catch (err) {
    next(err);
  }
};
