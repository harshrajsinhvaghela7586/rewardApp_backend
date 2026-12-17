require('dotenv').config();

const requiredEnvVars = [
  'MONGO_URI',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
  'OTP_API_KEY',           // ye pehle se tha
  'OTP_SMS_TEMPLATE',      // naya
  'OTP_WHATSAPP_TEMPLATE', // naya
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
  },

 otp: {
    apiKey: process.env.OTP_API_KEY,
    smsTemplate: process.env.OTP_SMS_TEMPLATE || 'OTP1',
    whatsappTemplate: process.env.OTP_WHATSAPP_TEMPLATE || 'OTP1',
    expiresIn: parseInt(process.env.OTP_EXPIRES_IN) || 5, // minutes
  },

  // Customer notification SMS (2Factor transactional SMS, needs a DLT-approved template)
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