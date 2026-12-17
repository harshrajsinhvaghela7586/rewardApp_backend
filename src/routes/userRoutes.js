const router = require('express').Router();

const { protect } = require('../middlewares/authMiddleware');
const {
  parseDocuments,
  checkUserContent,
  storeDocuments,
} = require('../middlewares/uploadMiddleware');
const { validate, schemas } = require('../middlewares/validate');
const userController = require('../controllers/userController');
const fileController = require('../controllers/fileController');

router.get('/me', protect, userController.getMe);

router.post('/apply-referral', protect, userController.applyReferral);
router.post('/skip-referral', protect, userController.skipReferral);

// Order matters: parse -> check real file type -> validate form -> only then upload to Cloudinary
router.post(
  '/profile',
  protect,
  parseDocuments,
  checkUserContent,
  validate(schemas.profile),
  storeDocuments,
  userController.submitProfile
);

router.patch('/profile', protect, validate(schemas.patchProfile), userController.updateProfile);

// Short-lived link to one of the user's own documents
router.get('/files/:field/link', protect, fileController.myFileLink);

module.exports = router;
