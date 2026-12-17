/**
 * ONE-TIME migration: makes already-uploaded KYC documents and policy PDFs private.
 *
 * Old files were uploaded as public ("upload" type). This moves each one to the private
 * ("authenticated") type on Cloudinary and updates the saved link in the database.
 *
 * Run once, after deploying the new backend:   node scripts/migratePrivateFiles.js
 * Add --dry-run to only see what would change.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const cloudinary = require('../src/config/cloudinary');
const User = require('../src/models/User');
const Policy = require('../src/models/Policy');
const { parseCloudinaryUrl } = require('../src/utils/cloudinaryFiles');
const { USER_FILE_FIELDS } = require('../src/utils/sanitize');

const DRY = process.argv.includes('--dry-run');

const makePrivate = async (url) => {
  const p = parseCloudinaryUrl(url);
  if (!p || p.type !== 'upload') return null; // not Cloudinary, or already private
  if (DRY) return url;
  const res = await cloudinary.uploader.rename(p.publicId, p.publicId, {
    resource_type: p.resourceType,
    type: 'upload',
    to_type: 'authenticated',
    overwrite: true,
    invalidate: true,
  });
  return res.secure_url;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  let moved = 0, failed = 0;

  for await (const user of User.find({})) {
    let changed = false;
    for (const f of USER_FILE_FIELDS) {
      if (!user[f]) continue;
      try {
        const next = await makePrivate(user[f]);
        if (next) { if (!DRY) user[f] = next; changed = true; moved++; }
      } catch (e) { failed++; console.error(`user ${user._id} ${f}:`, e.message); }
    }
    if (changed && !DRY) await user.save();
  }

  for await (const policy of Policy.find({})) {
    try {
      const next = await makePrivate(policy.policyFileUrl);
      if (next) { if (!DRY) { policy.policyFileUrl = next; await policy.save(); } moved++; }
    } catch (e) { failed++; console.error(`policy ${policy._id}:`, e.message); }
  }

  console.log(`${DRY ? '[dry run] ' : ''}Files made private: ${moved}. Failed: ${failed}.`);
  await mongoose.disconnect();
})();
