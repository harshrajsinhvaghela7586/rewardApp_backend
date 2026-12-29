const router = require('express').Router();
const { adminProtect, superAdminOnly } = require('../middlewares/adminAuthMiddleware');
const User = require('../models/User');
const {
  parsePolicy,
  checkPolicyContent,
  storePolicy,
} = require('../middlewares/uploadMiddleware');
const fileController = require('../controllers/fileController');

// Make sure the user exists BEFORE anything is uploaded (no orphan files)
const ensureUserExists = async (req, res, next) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.userId)) {
      return res.status(400).json({ success: false, message: 'Invalid ID format' });
    }
    if (!(await User.exists({ _id: req.params.userId }))) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    next();
  } catch (err) {
    next(err);
  }
};
const { validate, schemas } = require('../middlewares/validate');

const adminAuthController       = require('../controllers/adminAuthController');
const adminUserController       = require('../controllers/adminUserController');
const adminPolicyController     = require('../controllers/adminPolicyController');
const adminScratchCardController= require('../controllers/adminScratchCardController');
const adminDashboardController  = require('../controllers/adminDashboardController');

// ── Auth (public) ──────────────────────────────────────────────
router.post('/login', validate(schemas.adminLogin), adminAuthController.login);

// ── Below this — Admin JWT required ───────────────────────────
router.use(adminProtect);

router.get('/me', adminAuthController.getMe);

// ── Dashboard ──────────────────────────────────────────────────
router.get('/dashboard', adminDashboardController.getDashboard);
router.get('/activity', adminDashboardController.getActivity);

// ── Users CRUD ─────────────────────────────────────────────────
router.get('/users',     adminUserController.getAllUsers);
router.get('/users/:id', adminUserController.getUserById);
router.post('/users',    validate(schemas.createUser), adminUserController.createUser);
router.put('/users/:id', validate(schemas.updateUser), adminUserController.updateUser);
router.delete('/users/:id', superAdminOnly, adminUserController.deleteUser);

// ── Policy ─────────────────────────────────────────────────────
router.get('/users/:userId/policy',    adminPolicyController.getUserPolicy);
router.post(
  '/users/:userId/policy',
  ensureUserExists,
  parsePolicy,
  checkPolicyContent,
  storePolicy,
  adminPolicyController.uploadPolicy
);
// Short-lived (2 min) download link for a private file: rc | previousPolicy | aadhaarFront | aadhaarBack | pan | policy
router.get('/users/:id/files/:field/link', fileController.adminFileLink);
router.delete('/users/:userId/policy', adminPolicyController.deletePolicy);

// ── Scratch Card / Reward ──────────────────────────────────────
router.get('/users/:userId/scratch-cards',  adminScratchCardController.getUserCards);
router.post(
  '/users/:userId/scratch-card',
  validate(schemas.issueReward),
  adminScratchCardController.issueReward
);

router.get('/users/:userId/bank', ensureUserExists, adminScratchCardController.getUserBank);
router.patch('/scratch-cards/:cardId/payout', validate(schemas.payout), adminScratchCardController.setPayout);

module.exports = router;
