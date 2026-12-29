const User = require('../models/User');
const Policy = require('../models/Policy');
const ScratchCard = require('../models/ScratchCard');
const OTP = require('../models/OTP');
const Session = require('../models/Session');
const ActivityLog = require('../models/ActivityLog');
const DeletedAccount = require('../models/DeletedAccount');
const BankAccount = require('../models/BankAccount');
const { env } = require('../config/env');
const { destroyByUrl } = require('./cloudinaryFiles');
const { USER_FILE_FIELDS } = require('./sanitize');

const SECRET_FIELDS = ['passwordHash', 'passwordFailedAttempts', 'passwordLockedUntil'];
const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : { ...doc });

/**
 * Deletes a customer's account (called by "Delete my account" in the app and by admin delete).
 *
 * Immediately: the login, sessions, OTP record, profile, policies and reward cards disappear from the app and
 * the admin panel, and the same mobile number can register again as a brand-new account.
 *
 * Retention: unless DELETED_DATA_RETENTION_DAYS=0, a restricted copy (profile, KYC, policies, reward cards) is
 * stored in the DeletedAccount collection and its files stay in private storage until purgeAt, then
 * purgeExpiredAccounts() erases both. Passwords and tokens are never copied.
 * Admin activity-log lines about the customer are kept for audit but stripped of personal details.
 */
async function eraseUser(user, { by = 'user' } = {}) {
  const [policies, cards, bank] = await Promise.all([
    Policy.find({ userId: user._id }),
    ScratchCard.find({ userId: user._id }),
    BankAccount.findOne({ userId: user._id }),
  ]);
  const days = env.retention.days;

  if (days > 0) {
    const snapshot = plain(user);
    SECRET_FIELDS.forEach((f) => delete snapshot[f]);
    // if the copy cannot be saved, nothing is deleted (an error is returned and the user can retry)
    await DeletedAccount.create({
      originalUserId: user._id,
      phone: user.phone,
      deletedBy: by,
      purgeAt: new Date(Date.now() + days * 86400000),
      user: snapshot,
      policies: policies.map(plain),
      scratchCards: cards.map(plain),
      bank: bank ? plain(bank) : null, // stays encrypted
    });
  } else {
    await Promise.all([
      ...USER_FILE_FIELDS.map((f) => destroyByUrl(user[f])),
      ...policies.map((p) => destroyByUrl(p.policyFileUrl)),
    ]);
  }

  await Promise.all([
    Policy.deleteMany({ userId: user._id }),
    ScratchCard.deleteMany({ userId: user._id }),
    BankAccount.deleteMany({ userId: user._id }),
    OTP.deleteMany({ phone: user.phone }),
    Session.deleteMany({ userId: user._id }),
    ActivityLog.updateMany({ targetUser: user._id }, { $set: { targetUser: null, description: 'Activity about a customer whose account was deleted' } }),
    User.updateMany({ referredBy: user._id }, { $set: { referredBy: null } }),
  ]);
  await User.deleteOne({ _id: user._id });
}

/** Erases archived records (and their stored files) whose retention time is over. Returns how many were erased. */
async function purgeExpiredAccounts(now = new Date()) {
  const due = await DeletedAccount.find({ purgeAt: { $lte: now } }).limit(200);
  let n = 0;
  for (const rec of due) {
    try {
      await Promise.all([
        ...USER_FILE_FIELDS.map((f) => destroyByUrl(rec.user && rec.user[f])),
        ...(rec.policies || []).map((p) => destroyByUrl(p && p.policyFileUrl)),
      ]);
      await DeletedAccount.deleteOne({ _id: rec._id });
      n += 1;
    } catch (err) {
      console.error('Purge of archived account failed (will retry):', err.message);
    }
  }
  if (n) console.log(`🧹 Erased ${n} archived account(s) after their retention period`);
  return n;
}

// Runs once at start-up and then every 24 hours
function startPurgeJob() {
  const run = () => purgeExpiredAccounts().catch((e) => console.error('Purge job error:', e.message));
  run();
  const timer = setInterval(run, 24 * 60 * 60 * 1000);
  if (timer.unref) timer.unref();
}

module.exports = { eraseUser, purgeExpiredAccounts, startPurgeJob };
