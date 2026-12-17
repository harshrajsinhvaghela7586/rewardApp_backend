const router = require('express').Router();
const { protect } = require('../middlewares/authMiddleware');
const policyController = require('../controllers/policyController');
const fileController = require('../controllers/fileController');

router.get('/my-policy',               protect, policyController.getMyPolicy);
router.get('/my-scratch-card',         protect, policyController.getMyScratchCard);
router.post('/scratch',                protect, policyController.scratchCard);
router.get('/scratch-history',         protect, policyController.myScratchCardHistory);
// Short-lived link (2 min) to download the user's own policy PDF
router.get('/my-policy/download-link', protect, fileController.myPolicyLink);

module.exports = router;
