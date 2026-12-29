require('dotenv').config();

const requiredEnvVars = [
  'MONGO_URI',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
];

// Startup pe check karo — koi bhi missing ho toh server band
const validateEnv = () => {
  const missing = requiredEnvVars.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    console.error('❌ Missing required environment variables:');
    missing.forEach((key) => console.error(`   - ${key}`));
    process.exit(1);
  }

  if (!process.env.NODE_ENV) {
    console.warn('⚠️  NODE_ENV is not set. Treating the server as PRODUCTION (safe default). Set NODE_ENV=production on your host.');
  }
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    console.warn('⚠️  JWT_SECRET is shorter than 32 characters. Use a long random secret.');
  }

  if (!process.env.MSG91_AUTH_KEY && !(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID)) {
    console.warn('⚠️  No OTP provider configured (set WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID and/or MSG91_AUTH_KEY). Customers will not be able to receive OTPs.');
  }

  console.log('✅ All environment variables loaded');
};

const env = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  // Safe by default: anything other than an explicit "development" or "test" is treated as production.
  // (Previously an unset NODE_ENV counted as development and leaked OTPs and stack traces.)
  isDev: ['development', 'test'].includes(process.env.NODE_ENV),
  // OTP is only ever echoed back in the API response when this is explicitly switched on AND not production.
  exposeOtp:
    ['development', 'test'].includes(process.env.NODE_ENV) &&
    process.env.EXPOSE_OTP_IN_RESPONSE === 'true',
  trustProxy: process.env.TRUST_PROXY === undefined ? 1 : Number(process.env.TRUST_PROXY),

  mongo: {
    uri: process.env.MONGO_URI,
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    // Customer login = short access token + long refresh token (sliding, rotated on every use)
    accessMinutes: Math.min(Math.max(parseInt(process.env.ACCESS_TOKEN_MINUTES) || 30, 5), 24 * 60),
    refreshDays: Math.min(Math.max(parseInt(process.env.REFRESH_TOKEN_DAYS) || 30, 1), 365),
  },

 otp: {
    expiresIn: parseInt(process.env.OTP_EXPIRES_IN) || 5, // minutes
    // Which channel is used when the app does not ask for one: whatsapp (SMS is the automatic fallback) or sms
    defaultChannel: process.env.OTP_DEFAULT_CHANNEL === 'sms' ? 'sms' : 'whatsapp',
  },

  // Optional fixed test login for Google Play reviewers (they cannot receive a real SMS).
  // Both must be set; it only ever applies to this one phone number. Leave unset in normal use.
  reviewLogin: /^[0-9]{10}$/.test(process.env.REVIEW_LOGIN_PHONE || '') && /^[0-9]{6}$/.test(process.env.REVIEW_LOGIN_OTP || '')
    ? { phone: process.env.REVIEW_LOGIN_PHONE, otp: process.env.REVIEW_LOGIN_OTP }
    : null,

  support: {
    email: process.env.SUPPORT_EMAIL || '',
    company: process.env.COMPANY_NAME || 'Vinsure',
    operator: process.env.OPERATOR_NAME || '',
    website: process.env.APP_WEBSITE || '',
  },

  // WhatsApp OTP: Meta WhatsApp Cloud API (approved AUTHENTICATION template with a code button)
  whatsapp: {
    token: process.env.WHATSAPP_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    template: process.env.WHATSAPP_OTP_TEMPLATE,
    language: process.env.WHATSAPP_TEMPLATE_LANG || 'en',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
  },

  // SMS: MSG91 (needs a DLT-approved template). Used for the OTP SMS fallback and customer notification SMS.
  msg91: {
    authKey: process.env.MSG91_AUTH_KEY,
    otpTemplateId: process.env.MSG91_OTP_TEMPLATE_ID,
  },

  // What happens to a customer's records after the account is deleted (in the app or by an admin):
  // the login and profile disappear at once; a restricted copy is kept this many days, then erased for good.
  // 0 = erase everything immediately.
  retention: {
    days: Math.min(3650, Math.max(0, Number.isFinite(parseInt(process.env.DELETED_DATA_RETENTION_DAYS, 10)) ? parseInt(process.env.DELETED_DATA_RETENTION_DAYS, 10) : 365)),
  },

  // Customer notification SMS (reward issued / policy uploaded) via MSG91
  sms: {
    enabled: process.env.SMS_NOTIFICATIONS === 'true',
    senderId: process.env.SMS_SENDER_ID,
    rewardTemplate: process.env.SMS_TEMPLATE_REWARD,
    policyTemplate: process.env.SMS_TEMPLATE_POLICY,
  },

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
};

module.exports = { env, validateEnv };