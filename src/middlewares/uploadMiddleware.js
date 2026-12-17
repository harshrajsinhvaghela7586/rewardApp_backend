const multer = require('multer');
const { uploadPrivate, destroyByUrl } = require('../utils/cloudinaryFiles');

// ============================================================
// Uploads are parsed into memory first, so we can:
//   1. check the real file content (not just the type the client claims),
//   2. validate the form and the user BEFORE anything is sent to Cloudinary,
//   3. then store the files privately (type "authenticated").
// This leaves no orphan files behind when validation fails.
// ============================================================

const MAX_USER_FILE = 5 * 1024 * 1024;     // 5 MB
const MAX_POLICY_FILE = 10 * 1024 * 1024;  // 10 MB

// Real file type from the first bytes
const sniff = (buf) => {
  if (!buf || buf.length < 12) return null;
  if (buf.slice(0, 4).toString() === '%PDF') return 'application/pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
};

const USER_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const POLICY_TYPES = ['application/pdf'];

const makeFilter = (allowed, label) => (req, file, cb) => {
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new Error(`Only ${label} files are allowed`), false);
};

const parseDocuments = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_USER_FILE, files: 5 },
  fileFilter: makeFilter(USER_TYPES, 'PDF, JPG, PNG and WEBP'),
}).fields([
  { name: 'rc', maxCount: 1 },
  { name: 'policy', maxCount: 1 },
  { name: 'aadhaarFront', maxCount: 1 },
  { name: 'aadhaarBack', maxCount: 1 },
  { name: 'pan', maxCount: 1 },
]);

const parsePolicy = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_POLICY_FILE, files: 1 },
  fileFilter: makeFilter(POLICY_TYPES, 'PDF'),
}).single('policy');

// Turn multer / filter errors into clean 400 responses
const handleParse = (fn) => (req, res, next) => {
  fn(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      const message =
        err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : `Upload error: ${err.message}`;
      return res.status(400).json({ success: false, message });
    }
    if (err) return res.status(400).json({ success: false, message: err.message });
    next();
  });
};

const allFiles = (req) =>
  req.file ? [req.file] : Object.values(req.files || {}).flat();

// Rejects files whose real content does not match an allowed type
const checkContent = (allowed) => (req, res, next) => {
  for (const f of allFiles(req)) {
    const real = sniff(f.buffer);
    if (!real || !allowed.includes(real)) {
      return res.status(400).json({
        success: false,
        message: `"${f.originalname}" is not a valid ${allowed.includes('image/png') ? 'PDF or image' : 'PDF'} file`,
      });
    }
    f.detectedType = real;
  }
  next();
};

// Sends the parsed files to Cloudinary (private). Sets file.path / file.public_id like before.
const store = (folderFor) => async (req, res, next) => {
  const done = [];
  try {
    for (const f of allFiles(req)) {
      const isPdf = f.detectedType === 'application/pdf';
      const result = await uploadPrivate(f.buffer, {
        folder: folderFor(req),
        resource_type: 'auto',
        public_id: `${f.fieldname}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ...(isPdf ? {} : {}),
      });
      f.path = result.secure_url;
      f.public_id = result.public_id;
      f.filename = result.public_id;
      f.buffer = undefined; // free memory
      done.push(f);
    }
    next();
  } catch (err) {
    // roll back whatever already went up
    await Promise.all(done.map((f) => destroyByUrl(f.path)));
    next(err);
  }
};

// Delete files that were uploaded in this request (used when a later step fails)
const cleanupUploaded = async (req) => {
  await Promise.all(allFiles(req).filter((f) => f.path).map((f) => destroyByUrl(f.path)));
};

module.exports = {
  parseDocuments: handleParse(parseDocuments),
  checkUserContent: checkContent(USER_TYPES),
  storeDocuments: store((req) => `rewardapp/documents/${req.user.id}`),
  parsePolicy: handleParse(parsePolicy),
  checkPolicyContent: checkContent(POLICY_TYPES),
  storePolicy: store((req) => `rewardapp/policies/${req.params.userId}`),
  cleanupUploaded,
  // kept for backward compatibility with older imports
  uploadDocuments: handleParse(parseDocuments),
  uploadPolicy: handleParse(parsePolicy),
};
