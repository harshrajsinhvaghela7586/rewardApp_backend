const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require("@exortek/express-mongo-sanitize");

const errorHandler = require('./middlewares/errorHandler');
const routes = require('./routes/index');
const { env } = require('./config/env');

const app = express();

// Behind Render/other proxies every request arrives from the proxy's address.
// Without this all users share ONE rate-limit counter. TRUST_PROXY=1 means "one proxy in front".
app.set('trust proxy', env.trustProxy);

// ── Security Headers ───────────────────────────────────────────
app.use(helmet());

// ── CORS ───────────────────────────────────────────────────────
app.use(
  cors({
    origin: function (origin, callback) {
      const allowed = [
        process.env.FRONTEND_URL || 'http://localhost:3000',
        process.env.ADMIN_PANEL_URL || 'http://localhost:3001',
        'https://reward-app-admin.vercel.app',
      ];

      if (!origin || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },

    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    allowedHeaders: [
      'Content-Type',
      'Authorization',
    ],

    credentials: true,
  })
);

// ── Logger ─────────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'production') app.use(morgan('dev'));

// ── Body Parser ────────────────────────────────────────────────
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// ── NoSQL Injection Prevention ─────────────────────────────────
app.use(mongoSanitize());

// ── Global Rate Limiter ────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { success: false, message: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', globalLimiter);

// ── OTP Rate Limiter ───────────────────────────────────────────
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { success: false, message: 'Too many OTP requests. Try again after 15 minutes.' },
});
app.use('/api/auth/send-otp',   otpLimiter);
app.use('/api/auth/resend-otp', otpLimiter);

// ── OTP verify limiter (per IP; each phone also has its own 5-attempt lock) ──
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many attempts. Try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/auth/verify-otp', verifyLimiter);
// Password login / reset: per IP here, and each account also locks after 5 wrong passwords
app.use('/api/auth/login-password', verifyLimiter);
app.use('/api/auth/reset-password', verifyLimiter);

// Refresh: generous (the app refreshes every few minutes while in use) but not unlimited
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: { success: false, message: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/auth/refresh', refreshLimiter);

// Bank details: sensitive, so a tighter per-IP limit (changing saved details also needs the account password)
const bankLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many attempts. Try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/user/bank', bankLimiter);

// ── Admin login limiter (per IP; each admin account also locks after 5 wrong passwords) ──
const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many login attempts. Try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/admin/login', adminLoginLimiter);

// ── Health Check ───────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// ── Public pages required by Google Play (privacy policy + account deletion) ──
const publicPages = require('./controllers/publicPagesController');
app.get('/privacy-policy', publicPages.privacyPolicy);
app.get('/delete-account', publicPages.deleteAccountPage);

// ── All Routes (index se aayenge) ─────────────────────────────
app.use('/api', routes);

// ── 404 Handler ────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found` });
});

// ── Global Error Handler ───────────────────────────────────────
app.use(errorHandler);

module.exports = app;
