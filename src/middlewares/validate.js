const Joi = require('joi');

const validate = (schema) => (req, res, next) => {
  // Express 5 leaves req.body undefined for non-JSON/non-form requests
  if (!req.body || typeof req.body !== 'object') req.body = {};
  const { error } = schema.validate(req.body, { abortEarly: false });
  if (error) {
    const messages = error.details.map((d) => d.message).join(', ');
    // `fields` lets a client show each message under the right input (additive; `message` is unchanged)
    const fields = {};
    error.details.forEach((d) => { const k = d.path && d.path[0]; if (k !== undefined && !fields[k]) fields[k] = d.message; });
    return res.status(400).json({ success: false, message: messages, fields });
  }
  next();
};

// ── Auth Schemas ──────────────────────────────────
const sendOTPSchema = Joi.object({
  phone: Joi.string().pattern(/^[0-9]{10}$/).required().messages({
    'string.pattern.base': 'Enter a valid 10-digit phone number',
    'any.required': 'Phone number is required',
  }),
  via: Joi.string().valid('sms', 'whatsapp'),
});

const verifyOTPSchema = Joi.object({
  phone: Joi.string().pattern(/^[0-9]{10}$/).required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required().messages({
    'string.length': 'OTP must be 6 digits',
    'string.pattern.base': 'OTP must be numeric',
  }),
  deviceName: Joi.string().max(60).allow(''),
});

const pwd = Joi.string().min(1).max(200);
const loginPasswordSchema = Joi.object({
  phone: Joi.string().pattern(/^[0-9]{10}$/).required(),
  password: pwd.required(),
  deviceName: Joi.string().max(60).allow(''),
});
const refreshSchema = Joi.object({ refreshToken: Joi.string().max(200).required() });
const resetPasswordSchema = Joi.object({
  phone: Joi.string().pattern(/^[0-9]{10}$/).required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
  newPassword: pwd.required(),
  deviceName: Joi.string().max(60).allow(''),
});
const setPasswordSchema = Joi.object({ password: pwd.required(), currentPassword: pwd.allow('') });

const guestLoginSchema = Joi.object({
  phone: Joi.string().pattern(/^[0-9]{10}$/).required(),
});

// ── Profile Schema ────────────────────────────────
// The app sends the nominee's date of birth as dd/mm/yyyy; ISO dates (yyyy-mm-dd) are accepted too.
const nomineeDob = Joi.string().max(20).custom((value, helpers) => {
  let y, m, d;
  let match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (match) { d = +match[1]; m = +match[2]; y = +match[3]; }
  else if ((match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value))) { y = +match[1]; m = +match[2]; d = +match[3]; }
  else return helpers.error('date.nominee');
  const date = new Date(Date.UTC(y, m - 1, d));
  const real = date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  if (!real || y < 1900 || date > new Date()) return helpers.error('date.nominee');
  return value;
}).messages({ 'date.nominee': 'Enter a valid nominee date of birth' });

// Policyholder must be at least 18 years old (and not an impossible date)
const eighteenYearsAgo = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d;
};
const adultDob = Joi.date().min('1900-01-01').custom((value, helpers) => {
  if (value > eighteenYearsAgo()) return helpers.error('date.adult');
  return value;
}).messages({ 'date.adult': 'You must be at least 18 years old', 'date.base': 'Enter a valid date of birth' });

const profileSchema = Joi.object({
  name: Joi.string().pattern(/^[A-Za-z .'-]{2,60}$/).required().messages({
    'string.pattern.base': 'Name can contain letters, spaces, apostrophes and dots only',
  }),
  email: Joi.string().email().required(),
  dob: adultDob.required(),
  claimedPrevious: Joi.string().valid('yes', 'no').required(),
  hasPreviousPolicy: Joi.boolean().required(),
  vehicleDetails: Joi.string().max(500).allow('', null),
  nomineeName: Joi.string().pattern(/^[A-Za-z .'-]{2,60}$/).allow('', null),
  nomineeRelationship: Joi.string().max(50).allow('', null),
  nomineeDob: nomineeDob.allow('', null),
  nomineeMobile: Joi.string().pattern(/^[0-9]{10}$/).allow('', null),
});

const patchProfileSchema = Joi.object({
  name: Joi.string().pattern(/^[A-Za-z .'-]{2,60}$/).required().messages({
    'string.pattern.base': 'Name can contain letters, spaces, apostrophes and dots only',
  }),
  email: Joi.string().email().required(),
});

// ── Bank (payout) details ─────────────────────────
const bankSchema = Joi.object({
  holderName: Joi.string().trim().pattern(/^[A-Za-z .'-]{2,60}$/).required().messages({
    'string.pattern.base': 'Account holder name can contain letters, spaces, apostrophes and dots only (2-60 characters)',
    'string.empty': 'Account holder name is required',
    'any.required': 'Account holder name is required',
  }),
  accountNumber: Joi.string().trim().pattern(/^[0-9]{9,18}$/).required().messages({
    'string.pattern.base': 'Account number must be 9 to 18 digits',
    'string.empty': 'Account number is required',
    'any.required': 'Account number is required',
  }),
  confirmAccountNumber: Joi.string().trim().valid(Joi.ref('accountNumber')).required().messages({
    'any.only': 'Account numbers do not match',
    'string.empty': 'Re-enter the account number',
    'any.required': 'Re-enter the account number',
  }),
  ifsc: Joi.string().trim().uppercase().pattern(/^[A-Z]{4}0[A-Z0-9]{6}$/).required().messages({
    'string.pattern.base': 'Enter a valid 11-character IFSC code (example: SBIN0001234)',
    'string.empty': 'IFSC code is required',
    'any.required': 'IFSC code is required',
  }),
  upi: Joi.string().trim().pattern(/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}$/).allow('', null).messages({
    'string.pattern.base': 'Enter a valid UPI ID (example: name@bank)',
  }),
  currentPassword: Joi.string().max(200).allow('', null),
});

const payoutSchema = Joi.object({
  status: Joi.string().valid('pending', 'paid').required(),
  reference: Joi.string().trim().max(60).allow('', null),
});

// ── Admin Schemas ─────────────────────────────────
const adminLoginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
});

const createUserSchema = Joi.object({
  name: Joi.string().min(2).max(50).required(),
  email: Joi.string().email().allow('', null),
  phone: Joi.string().pattern(/^[0-9]{10}$/).required(),
  status: Joi.string().valid('active', 'inactive', 'blocked').default('active'),
});

const updateUserSchema = Joi.object({
  name: Joi.string().min(2).max(50),
  email: Joi.string().email(),
  phone: Joi.string().pattern(/^[0-9]{10}$/),
  status: Joi.string().valid('active', 'inactive', 'blocked'),
  role: Joi.string().valid('user'),
});

const issueRewardSchema = Joi.object({
  amount: Joi.number().min(1).max(100000).required().messages({
    'number.min': 'Amount must be at least 1',
    'number.max': 'Amount cannot exceed 1,00,000',
    'any.required': 'Reward amount is required',
  }),
  currency: Joi.string().valid('INR').default('INR'),
});

module.exports = {
  validate,
  schemas: {
    sendOTP: sendOTPSchema,
    loginPassword: loginPasswordSchema,
    refresh: refreshSchema,
    resetPassword: resetPasswordSchema,
    setPassword: setPasswordSchema,
    verifyOTP: verifyOTPSchema,
    guestLogin: guestLoginSchema,
    profile: profileSchema,
    patchProfile: patchProfileSchema,
    adminLogin: adminLoginSchema,
    createUser: createUserSchema,
    updateUser: updateUserSchema,
    issueReward: issueRewardSchema,
    bank: bankSchema,
    payout: payoutSchema,
  },
};
