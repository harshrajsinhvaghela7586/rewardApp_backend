const Policy = require('../models/Policy');
const ScratchCard = require('../models/ScratchCard');
const ActivityLog = require('../models/ActivityLog');
const User = require('../models/User');
const { sanitizePolicy } = require('../utils/sanitize');

// GET /api/policy/my-policy
exports.getMyPolicy = async (req, res, next) => {
  try {
    const policy = await Policy.findOne({ userId: req.user.id, isActive: true });

    if (!policy) {
      return res.status(404).json({
        success: false,
        message: 'Policy not yet uploaded. Please wait for admin to upload your policy.',
      });
    }

    res.json({ success: true, policy: sanitizePolicy(policy) });
  } catch (err) {
    next(err);
  }
};

// Card shape sent to the app. The amount stays hidden until the card is scratched.
const publicCard = (card) => ({
  id: card._id,
  amount: card.isScratched ? card.amount : null,
  currency: card.currency,
  isIssued: true,
  isScratched: card.isScratched,
  createdAt: card.createdAt,
  issuedAt: card.createdAt,
  scratchedAt: card.scratchedAt || null,
  payoutStatus: card.isScratched ? (card.payout && card.payout.status) || 'pending' : null,
});

// GET /api/policy/my-scratch-card
// Returns the oldest card that is still waiting to be scratched; if none, the latest scratched one.
exports.getMyScratchCard = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');

    let card = await ScratchCard.findOne({ userId: req.user.id, isScratched: false }).sort({ createdAt: 1 });
    if (!card) card = await ScratchCard.findOne({ userId: req.user.id }).sort({ createdAt: -1 });

    if (!card) {
      return res.status(404).json({ success: false, message: 'No scratch card available' });
    }

    const pending = await ScratchCard.countDocuments({ userId: req.user.id, isScratched: false });

    return res.status(200).json({ success: true, card: publicCard(card), pendingCount: pending });
  } catch (err) {
    next(err);
  }
};

// POST /api/policy/scratch   (optional body: { cardId })
// One atomic update: the card flips to "scratched" only if it is still unscratched,
// so parallel requests can never pay the same card twice.
exports.scratchCard = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');

    const filter = { userId: req.user.id, isScratched: false };
    const cardId = req.body && req.body.cardId;
    if (cardId) {
      if (!/^[a-f\d]{24}$/i.test(String(cardId))) {
        return res.status(400).json({ success: false, message: 'Invalid card id' });
      }
      filter._id = cardId;
    }

    const card = await ScratchCard.findOneAndUpdate(
      filter,
      { $set: { isScratched: true, scratchedAt: new Date() } },
      { sort: { createdAt: 1 }, new: true }
    );

    if (!card) {
      return res.status(404).json({ success: false, message: 'No scratch card available' });
    }

    await ActivityLog.create({
      action: 'SCRATCH_CARD_REDEEMED',
      description: `User redeemed ₹${card.amount} scratch card`,
      targetUser: req.user.id,
    });

    return res.status(200).json({
      success: true,
      card: publicCard(card),
      amount: card.amount,
      currency: card.currency,
      message: `🎉 Congratulations! You won ₹${card.amount} cashback!`,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/policy/scratch-history  (all cards, newest first; unscratched amounts hidden)
exports.myScratchCardHistory = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');

    const cards = await ScratchCard.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .select('_id amount currency isScratched scratchedAt createdAt payout');

    return res.status(200).json({
      success: true,
      cards: cards.map((c) => ({
        _id: c._id,
        amount: c.isScratched ? c.amount : null,
        currency: c.currency,
        isScratched: c.isScratched,
        scratchedAt: c.scratchedAt,
        createdAt: c.createdAt,
        payoutStatus: c.isScratched ? (c.payout && c.payout.status) || 'pending' : null,
      })),
      count: cards.length,
      pendingCount: cards.filter((c) => !c.isScratched).length,
    });
  } catch (err) {
    next(err);
  }
};
