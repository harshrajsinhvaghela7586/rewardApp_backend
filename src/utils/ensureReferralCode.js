const User = require('../models/User');
const generateReferralCode = require('./generateReferralCode');

const generateUniqueReferralCode = async () => {
  for (let i = 0; i < 20; i++) {
    const code = generateReferralCode();
    if (!(await User.exists({ referralCode: code }))) return code;
  }
  throw new Error('Could not generate a unique referral code');
};

// Gives the user a referral code if they do not have one yet (guest/admin-created users).
const ensureReferralCode = async (user) => {
  if (!user.referralCode) {
    user.referralCode = await generateUniqueReferralCode();
    await user.save();
  }
  return user;
};

module.exports = { generateUniqueReferralCode, ensureReferralCode };
