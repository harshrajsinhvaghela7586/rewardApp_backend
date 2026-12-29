const { eraseUser } = require('../utils/eraseUser');
const User = require('../models/User');
const Policy = require('../models/Policy');
const ScratchCard = require('../models/ScratchCard');
const BankAccount = require('../models/BankAccount');
const ActivityLog = require('../models/ActivityLog');
const { sanitizeUser, sanitizePolicy, USER_FILE_FIELDS } = require('../utils/sanitize');
const { destroyByUrl } = require('../utils/cloudinaryFiles');
const { generateUniqueReferralCode } = require('../utils/ensureReferralCode');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/admin/users?page=1&limit=10&search=sparsh&status=active
exports.getAllUsers = async (req, res, next) => {
  try {
    const { search = '', status } = req.query;
    // Safe paging: page >= 1, 1 <= limit <= 100
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);

    const query = {};
    const and = [];

    if (search) {
      const safe = escapeRegex(String(search).trim().slice(0, 100));
      query.$or = [
        { email: { $regex: safe, $options: 'i' } },
        { name: { $regex: safe, $options: 'i' } },
        { phone: { $regex: safe, $options: 'i' } },
      ];
    }

    if (status && ['active', 'inactive', 'blocked'].includes(String(status))) query.status = String(status);

    // ---- optional filters (all additive; omitting them keeps the old behaviour) ----
    if (req.query.verified === 'true') query.isVerified = true;
    if (req.query.verified === 'false') query.isVerified = false;

    const has = (f) => ({ [f]: { $nin: [null, ''], $exists: true } });
    const missing = (f) => ({ $or: [{ [f]: { $exists: false } }, { [f]: null }, { [f]: '' }] });
    if (req.query.kyc === 'complete' || req.query.kyc === 'incomplete') {
      const complete = {
        $and: [
          has('rcFileUrl'), has('aadhaarFrontUrl'), has('aadhaarBackUrl'), has('panUrl'),
          { $or: [{ claimedPrevious: 'no' }, has('previousPolicyUrl')] },
        ],
      };
      and.push(req.query.kyc === 'complete' ? complete : { $nor: [complete] });
    }

    if (req.query.policy === 'with' || req.query.policy === 'without') {
      const ids = await Policy.distinct('userId');
      and.push({ _id: req.query.policy === 'with' ? { $in: ids } : { $nin: ids } });
    }

    if (['pending', 'none', 'scratched'].includes(String(req.query.reward))) {
      const pendingIds = await ScratchCard.distinct('userId', { isScratched: false });
      const anyIds = await ScratchCard.distinct('userId');
      if (req.query.reward === 'pending') and.push({ _id: { $in: pendingIds } });
      else if (req.query.reward === 'none') and.push({ _id: { $nin: anyIds } });
      else {
        const pend = new Set(pendingIds.map(String));
        and.push({ _id: { $in: anyIds.filter((id) => !pend.has(String(id))) } });
      }
    }

    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;
    if ((from && !isNaN(from)) || (to && !isNaN(to))) {
      const range = {};
      if (from && !isNaN(from)) range.$gte = from;
      if (to && !isNaN(to)) { to.setHours(23, 59, 59, 999); range.$lte = to; }
      query.createdAt = range;
    }

    if (and.length) query.$and = and;

    const sortKey = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, name: { name: 1, createdAt: -1 } }[String(req.query.sort)] || { createdAt: -1 };

    const [total, users] = await Promise.all([
      User.countDocuments(query),
      User.find(query).sort(sortKey).skip((page - 1) * limit).limit(limit).select('-__v'),
    ]);

    // Reward statistics and policy for the users on this page, in two queries (not one request per user)
    const ids = users.map((u) => u._id);
    const [cardStats, policies] = await Promise.all([
      ScratchCard.aggregate([
        { $match: { userId: { $in: ids } } },
        {
          $group: {
            _id: '$userId',
            totalIssued: { $sum: 1 },
            totalAmount: { $sum: '$amount' },
            totalRedeemed: { $sum: { $cond: ['$isScratched', 1, 0] } },
          },
        },
      ]),
      Policy.find({ userId: { $in: ids } }),
    ]);
    const statsById = new Map(cardStats.map((c) => [String(c._id), c]));
    const policyById = new Map(policies.map((p) => [String(p.userId), p]));

    res.json({
      success: true,
      users: users.map((u) => {
        const stats = statsById.get(String(u._id));
        return {
          ...sanitizeUser(u),
          rewardStats: stats
            ? { totalIssued: stats.totalIssued, totalAmount: stats.totalAmount, totalRedeemed: stats.totalRedeemed }
            : { totalIssued: 0, totalAmount: 0, totalRedeemed: 0 },
          policy: sanitizePolicy(policyById.get(String(u._id))) || null,
        };
      }),
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/users/:id
exports.getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('-__v');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const policy = await Policy.findOne({ userId: user._id });
    const scratchCards = await ScratchCard.find({ userId: user._id }).sort({ createdAt: -1 });

    const bank = await BankAccount.findOne({ userId: user._id }).select('holderName ifsc accountLast4 updatedAt');
    const bankSummary = bank
      ? { saved: true, holderName: bank.holderName, ifsc: bank.ifsc, accountLast4: bank.accountLast4, updatedAt: bank.updatedAt }
      : { saved: false };

    res.json({ success: true, user: sanitizeUser(user), policy: sanitizePolicy(policy), scratchCards, bank: bankSummary });
  } catch (err) {
    next(err);
  }
};

// POST /api/admin/users
exports.createUser = async (req, res, next) => {
  try {
    const { name, phone, status } = req.body;
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : undefined;

    const existing = await User.findOne({ $or: [email ? { email } : null, { phone }].filter(Boolean) });
    if (existing) {
      return res.status(400).json({ success: false, message: 'User with this email or phone already exists' });
    }

    const user = await User.create({
      name,
      email,
      phone,
      status,
      isVerified: true,
      referralCode: await generateUniqueReferralCode(),
    });

    await ActivityLog.create({
      action: 'USER_CREATED',
      description: `User created: ${email || phone}`,
      performedBy: req.admin._id,
      targetUser: user._id,
    });

    res.status(201).json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
};

// PUT /api/admin/users/:id
exports.updateUser = async (req, res, next) => {
  try {
    const { name, phone, status, role } = req.body;
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : req.body.email;

    // Same uniqueness rules as create
    const clash = [];
    if (email) clash.push({ email });
    if (phone) clash.push({ phone });
    if (clash.length) {
      const other = await User.findOne({ _id: { $ne: req.params.id }, $or: clash });
      if (other) {
        return res.status(400).json({ success: false, message: 'User with this email or phone already exists' });
      }
    }

    const before = await User.findById(req.params.id).select('status');
    if (!before) return res.status(404).json({ success: false, message: 'User not found' });

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { name, email, phone, status, role },
      { new: true, runValidators: true, omitUndefined: true }
    ).select('-__v');

    let action = 'USER_UPDATED';
    if (status && status !== before.status) {
      if (status === 'blocked') action = 'USER_BLOCKED';
      else if (before.status === 'blocked') action = 'USER_UNBLOCKED';
    }

    await ActivityLog.create({
      action,
      description: `${action === 'USER_UPDATED' ? 'Updated details for' : action === 'USER_BLOCKED' ? 'Blocked' : 'Unblocked'}: ${user.email || user.phone}`,
      performedBy: req.admin._id,
      targetUser: user._id,
    });

    res.json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/admin/users/:id
exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    // Same rules as "Delete my account": login/profile removed now, restricted copy kept for the retention period
    await eraseUser(user, { by: 'admin' });

    await ActivityLog.create({
      action: 'USER_DELETED',
      description: `Deleted user: ${user.email || user.phone}`,
      performedBy: req.admin._id,
    });

    res.json({ success: true, message: 'User deleted successfully' });
  } catch (err) {
    next(err);
  }
};
