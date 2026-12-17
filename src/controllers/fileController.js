const User = require('../models/User');
const Policy = require('../models/Policy');
const { signFileToken, verifyFileToken } = require('../utils/fileTokens');
const { fetchableUrl } = require('../utils/cloudinaryFiles');
const { FILE_KEYS } = require('../utils/sanitize');

const linkFor = (req, token) =>
  `${req.protocol}://${req.get('host')}/api/files/${token}`;

// GET /api/user/files/:field/link   (logged-in user, own documents)
exports.myFileLink = async (req, res, next) => {
  try {
    const key = FILE_KEYS[req.params.field];
    if (!key || !req.user[key]) {
      return res.status(404).json({ success: false, message: 'File not found' });
    }
    const token = signFileToken({ kind: 'user', ownerId: req.user.id, field: req.params.field });
    res.json({ success: true, url: linkFor(req, token), expiresInSeconds: 120 });
  } catch (err) {
    next(err);
  }
};

// GET /api/admin/users/:id/files/:field/link   (admin)
exports.adminFileLink = async (req, res, next) => {
  try {
    const { id, field } = req.params;
    let exists = false;
    if (field === 'policy') {
      const policy = await Policy.findOne({ userId: id });
      exists = !!policy?.policyFileUrl;
    } else {
      const key = FILE_KEYS[field];
      const user = key ? await User.findById(id).select(key) : null;
      exists = !!user?.[key];
    }
    if (!exists) return res.status(404).json({ success: false, message: 'File not found' });

    const token = signFileToken({ kind: field === 'policy' ? 'policy' : 'user', ownerId: id, field });
    res.json({ success: true, url: linkFor(req, token), expiresInSeconds: 120 });
  } catch (err) {
    next(err);
  }
};

// GET /api/policy/my-policy/download-link   (logged-in user, own policy)
exports.myPolicyLink = async (req, res, next) => {
  try {
    const policy = await Policy.findOne({ userId: req.user.id, isActive: true });
    if (!policy?.policyFileUrl) {
      return res.status(404).json({ success: false, message: 'Policy document not found' });
    }
    const token = signFileToken({ kind: 'policy', ownerId: req.user.id, field: 'policy' });
    res.json({ success: true, url: linkFor(req, token), expiresInSeconds: 120 });
  } catch (err) {
    next(err);
  }
};

const EXT_TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// GET /api/files/:token   (public route, but only works with a valid 2-minute token)
exports.streamFile = async (req, res) => {
  let t;
  try {
    t = verifyFileToken(req.params.token);
  } catch {
    return res.status(401).json({ success: false, message: 'This download link is invalid or has expired' });
  }

  try {
    let url;
    let name;
    if (t.kind === 'policy') {
      const policy = await Policy.findOne({ userId: t.ownerId });
      url = policy?.policyFileUrl;
      name = policy?.policyFileName || 'policy.pdf';
    } else {
      const key = FILE_KEYS[t.field];
      const user = key ? await User.findById(t.ownerId).select(`${key} ${key.replace('Url', 'Name')}`) : null;
      url = user?.[key];
      name = user?.[key.replace('Url', 'Name')] || t.field;
    }
    if (!url) return res.status(404).json({ success: false, message: 'File not found' });

    const upstream = await fetch(fetchableUrl(url));
    if (!upstream.ok) return res.status(502).json({ success: false, message: 'Unable to fetch document' });

    const buf = Buffer.from(await upstream.arrayBuffer());
    const ext = (String(name).split('.').pop() || '').toLowerCase();
    const type =
      upstream.headers.get('content-type')?.startsWith('application/octet-stream') || !upstream.headers.get('content-type')
        ? EXT_TYPES[ext] || 'application/octet-stream'
        : upstream.headers.get('content-type');

    res.setHeader('Content-Type', type);
    res.setHeader('Content-Disposition', `inline; filename="${String(name).replace(/[^\w.\- ]/g, '_')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buf);
  } catch (err) {
    console.error('File stream error:', err.message);
    res.status(502).json({ success: false, message: 'Unable to fetch document' });
  }
};
