const Admin = require('../models/Admin');
const ActivityLog = require('../models/ActivityLog');
const { generateAdminToken } = require('../utils/generateToken');

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

// POST /api/admin/login
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Password field select karo (select: false hai schema mein)
    const admin = await Admin.findOne({ email: String(email).toLowerCase() }).select('+password');
    if (!admin) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    if (admin.lockUntil && admin.lockUntil > new Date()) {
      return res.status(429).json({
        success: false,
        message: 'Too many failed attempts. This account is locked for 15 minutes.',
      });
    }

    if (!admin.isActive) {
      return res.status(403).json({ success: false, message: 'Account is deactivated' });
    }

    const isMatch = await admin.comparePassword(password);
    if (!isMatch) {
      // Atomic counter: parallel guesses cannot skip the limit
      const updated = await Admin.findByIdAndUpdate(
        admin._id,
        { $inc: { failedLoginAttempts: 1 } },
        { new: true }
      );
      if (updated.failedLoginAttempts >= MAX_FAILED_LOGINS) {
        await Admin.updateOne(
          { _id: admin._id },
          { $set: { lockUntil: new Date(Date.now() + LOCK_MINUTES * 60 * 1000), failedLoginAttempts: 0 } }
        );
        await ActivityLog.create({
          action: 'ADMIN_LOGIN_LOCKED',
          description: `Admin account locked after repeated failed logins: ${admin.email}`,
          performedBy: admin._id,
        });
      }
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    await Admin.updateOne({ _id: admin._id }, { $set: { failedLoginAttempts: 0, lockUntil: null } });

    const token = generateAdminToken(admin._id);

    await ActivityLog.create({
      action: 'ADMIN_LOGIN',
      description: `Admin logged in: ${admin.email}`,
      performedBy: admin._id,
    });

    res.json({
      success: true,
      token,
      admin: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/me
exports.getMe = async (req, res, next) => {
  try {
    res.json({ success: true, admin: req.admin });
  } catch (err) {
    next(err);
  }
};
