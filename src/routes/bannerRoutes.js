const express = require('express');

const {
  adminProtect,
  superAdminOnly,
} = require('../middlewares/adminAuthMiddleware');

const bannerController = require('../controllers/bannerController');
const bannerUploadRaw = require('../middlewares/bannerUpload');
const multer = require('multer');

// Turns upload problems (wrong type, > 5 MB) into clean 400 errors instead of 500
const bannerUpload = {
  single: (field) => (req, res, next) =>
    bannerUploadRaw.single(field)(req, res, (err) => {
      if (!err) return next();
      const message =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'Image is too large. Maximum size is 5 MB.'
          : err.message;
      return res.status(400).json({ success: false, message });
    }),
};

const router = express.Router();

/* ================================================= */
/* PUBLIC */
/* ================================================= */

// Mobile app
router.get(
  '/',
  bannerController.getActiveBanners
);

/* ================================================= */
/* ADMIN */
/* ================================================= */

// Get all banners
router.get(
  '/admin',
  adminProtect,
  bannerController.getAllBanners
);

// Create banner
router.post(
  '/',
  adminProtect,
  bannerUpload.single('image'),
  bannerController.createBanner
);

// Update banner
router.put(
  '/:id',
  adminProtect,
  bannerUpload.single('image'),
  bannerController.updateBanner
);

// Activate / deactivate
router.patch(
  '/:id/toggle',
  adminProtect,
  bannerController.toggleBanner
);

// Delete banner
router.delete(
  '/:id',
  adminProtect,
  bannerController.deleteBanner
);

module.exports = router;