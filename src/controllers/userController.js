const { eraseUser } = require('../utils/eraseUser');
const { hashPassword, verifyPassword, passwordProblem } = require('../utils/password');
const { revokeAllForUser } = require('../utils/sessions');
const User = require('../models/User');
const { getApplicationStatus } = require('../utils/profileStatus');
const { destroyByUrl } = require('../utils/cloudinaryFiles');
const { sanitizeUser } = require('../utils/sanitize');
const { cleanupUploaded } = require('../middlewares/uploadMiddleware');
const ActivityLog = require('../models/ActivityLog');

// GET /api/user/me
exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id)
      .select('-__v');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const application = getApplicationStatus(user);

    res.json({
      success: true,
      user: { ...sanitizeUser(user), hasPassword: !!user.passwordSetAt },
      application,
    });
  } catch (err) {
    next(err);
  }
};


exports.applyReferral = async (req, res, next) => {
  try {
    const { referralCode } = req.body;

    if (!referralCode?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Referral code is required',
      });
    }

    const currentUser = await User.findById(req.user.id);

    if (!currentUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (currentUser.referredBy) {
      return res.status(400).json({
        success: false,
        message: 'Referral code has already been applied',
      });
    }

    const code = referralCode
      .trim()
      .toUpperCase();

    const referrer = await User.findOne({
      referralCode: code,
    });

    if (!referrer) {
      return res.status(404).json({
        success: false,
        message: 'Invalid referral code',
      });
    }

    if (
      String(referrer._id) ===
      String(currentUser._id)
    ) {
      return res.status(400).json({
        success: false,
        message: 'You cannot use your own referral code',
      });
    }

    if (referrer.status === 'blocked' || referrer.status === 'inactive') {
      return res.status(400).json({
        success: false,
        message: 'This referral code is not valid',
      });
    }

    // No circular referrals (A used B's code and now B uses A's code)
    if (referrer.referredBy && String(referrer.referredBy) === String(currentUser._id)) {
      return res.status(400).json({
        success: false,
        message: 'This referral code cannot be used',
      });
    }

    currentUser.referredBy = referrer._id;
    currentUser.referralPrompted = true;

    await currentUser.save();

    await ActivityLog.create({
      action: 'REFERRAL_APPLIED',
      description: `Referral ${code} applied by ${currentUser.phone}`,
      targetUser: currentUser._id,
    });

    return res.json({
      success: true,
      message: 'Referral code applied successfully',
    });
  } catch (err) {
    next(err);
  }
};

exports.skipReferral = async (req, res, next) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.user.id,
      {
        referralPrompted: true,
      },
      {
        new: true,
      }
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    return res.json({
      success: true,
      message: 'Referral skipped',
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/user/profile
exports.submitProfile = async (req, res, next) => {
  try {
    const body = req.body || {};
    const {
      name,
      email,
      dob,
      claimedPrevious,
      vehicleDetails,
      nomineeName,
      nomineeRelationship,
      nomineeDob,
      nomineeMobile,
    } = body;

    const userId = req.user.id;

    const claimed =
      claimedPrevious === 'yes' ? 'yes' : claimedPrevious === 'no' ? 'no' : null;

    if (!claimed) {
      await cleanupUploaded(req);
      return res.status(400).json({
        success: false,
        message: 'Please specify whether you have claimed your previous insurance.',
      });
    }

    const hasPolicy = claimed === 'yes';

    const update = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      dob: new Date(dob),
      claimedPrevious: claimed,
      hasPreviousPolicy: hasPolicy,
    };

    if (vehicleDetails !== undefined && vehicleDetails !== null) {
      update.vehicleDetails = String(vehicleDetails).trim();
    }

    // Replace a stored file: remember the old link so it can be deleted after the update succeeds
    const oldFiles = [];
    const replaceFile = (field, urlKey, nameKey, previousUrl) => {
      const file = req.files?.[field]?.[0];
      if (!file) return;
      if (previousUrl) oldFiles.push(previousUrl);
      update[urlKey] = file.path;
      update[nameKey] = file.originalname;
    };

    replaceFile('rc', 'rcFileUrl', 'rcFileName', req.user.rcFileUrl);
    replaceFile('policy', 'previousPolicyUrl', 'previousPolicyFileName', req.user.previousPolicyUrl);
    replaceFile('aadhaarFront', 'aadhaarFrontUrl', 'aadhaarFrontFileName', req.user.aadhaarFrontUrl);
    replaceFile('aadhaarBack', 'aadhaarBackUrl', 'aadhaarBackFileName', req.user.aadhaarBackUrl);
    replaceFile('pan', 'panUrl', 'panFileName', req.user.panUrl);

    // If the user answered NO, the old insurance document is no longer needed
    if (!hasPolicy) {
      if (req.user.previousPolicyUrl && !update.previousPolicyUrl) oldFiles.push(req.user.previousPolicyUrl);
      update.previousPolicyUrl = '';
      update.previousPolicyFileName = '';
    }

    // Nominee: only touch the fields that were actually sent, so a partial re-submit never erases it
    if (nomineeName !== undefined) update.nomineeName = String(nomineeName || '').trim();
    if (nomineeRelationship !== undefined) update.nomineeRelationship = String(nomineeRelationship || '').trim();
    if (nomineeDob !== undefined) update.nomineeDob = nomineeDob || null;
    if (nomineeMobile !== undefined) update.nomineeMobile = String(nomineeMobile || '').trim();

    let user;
    try {
      user = await User.findByIdAndUpdate(userId, update, { new: true, runValidators: true }).select('-__v');
    } catch (dbErr) {
      await cleanupUploaded(req);
      throw dbErr;
    }

    if (!user) {
      await cleanupUploaded(req);
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Old files are removed only after the new data is safely saved
    await Promise.all(oldFiles.map((url) => destroyByUrl(url)));

    const application = getApplicationStatus(user);

    return res.json({
      success: true,
      message: 'Profile submitted successfully. Our representative will contact you shortly.',
      user: sanitizeUser(user),
      application,
    });
  } catch (err) {
    next(err);
  }
};


exports.updateProfile = async (req, res, next) => {
  try {
    const { name, email } = req.body || {};

    if (!name?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Name is required',
      });
    }

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Email is required',
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      {
        name: name.trim(),
        email: email.trim().toLowerCase(),
      },
      {
        new: true,
        runValidators: true,
      }
    ).select('-__v');

    return res.json({
      success: true,
      message: 'Profile updated successfully',
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};
// DELETE /api/user/me   body: { confirm: "DELETE" }
// Google Play requires apps with accounts to let people delete the account and its data.
exports.deleteMyAccount = async (req, res, next) => {
  try {
    if (!req.body || req.body.confirm !== 'DELETE') {
      return res.status(400).json({ success: false, message: 'Please confirm by sending confirm: "DELETE".' });
    }
    await eraseUser(req.user, { by: 'user' });
    res.json({ success: true, message: 'Your account and data have been deleted.' });
  } catch (err) {
    next(err);
  }
};


// POST /api/user/set-password
// First time: no current password needed (the user just proved the number with an OTP).
// Changing: the current password is required, and every other phone is logged out.
exports.setPassword = async (req, res, next) => {
  try {
    const { password, currentPassword } = req.body;
    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const user = await User.findById(req.user._id).select('+passwordHash');
    if (user.passwordHash) {
      if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
        return res.status(400).json({ success: false, message: 'Current password is not correct' });
      }
    }

    user.passwordHash = await hashPassword(password);
    user.passwordSetAt = new Date();
    await user.save();
    await revokeAllForUser(user._id, req.sid || null);

    res.json({ success: true, message: 'Password saved', hasPassword: true });
  } catch (err) {
    next(err);
  }
};

// POST /api/user/logout-all  - ends every login of this user, including this one
exports.logoutAll = async (req, res, next) => {
  try {
    await revokeAllForUser(req.user._id);
    res.json({ success: true, message: 'Logged out everywhere' });
  } catch (err) {
    next(err);
  }
};
