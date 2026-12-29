const BankAccount = require('../models/BankAccount');
const User = require('../models/User');
const ActivityLog = require('../models/ActivityLog');
const { encrypt, maskUpi } = require('../utils/bankCrypto');
const { verifyPassword } = require('../utils/password');

const MAX_TRIES = 5;
const LOCK_MINUTES = 15;

// What the app is allowed to see: never the full account number
const summary = (b) =>
  b
    ? { saved: true, holderName: b.holderName, accountLast4: b.accountLast4, ifsc: b.ifsc, upi: b.upiMasked || '', updatedAt: b.updatedAt }
    : { saved: false };

// GET /api/user/bank
exports.getMyBank = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, bank: summary(await BankAccount.findOne({ userId: req.user._id })) });
  } catch (err) {
    next(err);
  }
};

// PUT /api/user/bank  - first save needs nothing extra; changing saved details needs the account password
exports.saveMyBank = async (req, res, next) => {
  try {
    const { holderName, accountNumber, ifsc, upi, currentPassword } = req.body;
    const existing = await BankAccount.findOne({ userId: req.user._id });

    if (existing) {
      const user = await User.findById(req.user._id).select('+passwordHash +passwordFailedAttempts +passwordLockedUntil');
      if (user.passwordLockedUntil && user.passwordLockedUntil > new Date()) {
        return res.status(429).json({ success: false, message: 'Too many wrong passwords. Try again in a few minutes.' });
      }
      const ok = user.passwordHash && currentPassword && (await verifyPassword(currentPassword, user.passwordHash));
      if (!ok) {
        const tries = (user.passwordFailedAttempts || 0) + 1;
        const update = tries >= MAX_TRIES
          ? { passwordFailedAttempts: 0, passwordLockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) }
          : { passwordFailedAttempts: tries };
        await User.updateOne({ _id: user._id }, { $set: update });
        return res.status(400).json({ success: false, field: 'currentPassword', message: currentPassword ? 'Password is not correct' : 'Enter your password to change saved bank details' });
      }
      if (user.passwordFailedAttempts) await User.updateOne({ _id: user._id }, { $set: { passwordFailedAttempts: 0 } });
    }

    const doc = {
      userId: req.user._id,
      holderName: holderName.trim(),
      ifsc: ifsc.toUpperCase(),
      accountLast4: accountNumber.slice(-4),
      accountEnc: encrypt(accountNumber),
      upiEnc: upi ? encrypt(upi) : '',
      upiMasked: upi ? maskUpi(upi) : '',
    };
    const saved = await BankAccount.findOneAndUpdate({ userId: req.user._id }, doc, { upsert: true, new: true, setDefaultsOnInsert: true });

    await ActivityLog.create({
      action: 'BANK_DETAILS_SAVED',
      description: `${existing ? 'Updated' : 'Added'} bank details (account ending ${doc.accountLast4})`,
      targetUser: req.user._id,
    });

    res.json({ success: true, message: 'Bank details saved', bank: summary(saved) });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/user/bank
exports.deleteMyBank = async (req, res, next) => {
  try {
    await BankAccount.deleteOne({ userId: req.user._id });
    res.json({ success: true, message: 'Bank details removed' });
  } catch (err) {
    next(err);
  }
};
