const User = require('../models/User');
const Policy = require('../models/Policy');
const ScratchCard = require('../models/ScratchCard');
const ActivityLog = require('../models/ActivityLog');

// GET /api/admin/dashboard
exports.getDashboard = async (req, res, next) => {
  try {
    const [
      totalUsers,
      activeUsers,
      scratchCardsIssued,
      totalPolicies,
      recentActivity,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'active' }),
      ScratchCard.countDocuments(),
      Policy.countDocuments(),
      ActivityLog.find()
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('performedBy', 'name role')
        .populate('targetUser', 'email name phone'),
    ]);

    res.json({
      success: true,
      stats: {
        totalUsers,
        activeUsers,
        scratchCardsIssued,
        totalPolicies,
      },
      recentActivity,
      lastRefreshed: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/activity?page=&limit=&action=&search=&from=&to=
exports.getActivity = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const query = {};
    if (req.query.action && ActivityLog.schema.path('action').enumValues.includes(String(req.query.action))) {
      query.action = String(req.query.action);
    }
    if (req.query.search) {
      const safe = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.description = { $regex: safe, $options: 'i' };
    }
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;
    if ((from && !isNaN(from)) || (to && !isNaN(to))) {
      const range = {};
      if (from && !isNaN(from)) range.$gte = from;
      if (to && !isNaN(to)) { to.setHours(23, 59, 59, 999); range.$lte = to; }
      query.createdAt = range;
    }
    const [total, logs] = await Promise.all([
      ActivityLog.countDocuments(query),
      ActivityLog.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('performedBy', 'name role')
        .populate('targetUser', 'email name phone'),
    ]);
    res.json({ success: true, logs, pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
  } catch (err) {
    next(err);
  }
};
