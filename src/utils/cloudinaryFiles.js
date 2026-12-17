const cloudinary = require('../config/cloudinary');

/**
 * Helpers for private (authenticated) Cloudinary files.
 *
 * KYC documents (Aadhaar, PAN, RC) and policy PDFs are uploaded with type "authenticated",
 * so they cannot be opened with a plain link. The backend hands out short-lived links
 * (see utils/fileTokens.js) and streams the file only to a logged-in owner or admin.
 */

const URL_RE = /\/(image|raw|video)\/(upload|authenticated|private)\/(?:s--[^/]+--\/)?(?:[^/]*,[^/]*\/)?(?:v\d+\/)?(.+)$/;

// Parse any Cloudinary delivery URL into its parts. Returns null if it is not a Cloudinary URL.
const parseCloudinaryUrl = (url) => {
  if (!url || typeof url !== 'string') return null;
  const m = url.split('?')[0].match(URL_RE);
  if (!m) return null;
  const [, resourceType, type, rest] = m;
  let publicId = decodeURIComponent(rest);
  let format;
  if (resourceType !== 'raw') {
    const dot = publicId.lastIndexOf('.');
    if (dot > publicId.lastIndexOf('/')) {
      format = publicId.slice(dot + 1);
      publicId = publicId.slice(0, dot);
    }
  }
  return { resourceType, type, publicId, format };
};

// Delete a stored file given its URL (works for old public files and new private ones).
const destroyByUrl = async (url) => {
  const parsed = parseCloudinaryUrl(url);
  if (!parsed) return;
  try {
    await cloudinary.uploader.destroy(parsed.publicId, {
      resource_type: parsed.resourceType,
      type: parsed.type,
      invalidate: true,
    });
  } catch (err) {
    console.error('Cloudinary delete failed:', err.message);
  }
};

// Server-side URL used to fetch a file from Cloudinary. Never sent to clients.
const fetchableUrl = (url) => {
  const parsed = parseCloudinaryUrl(url);
  if (!parsed || parsed.type === 'upload') return url; // legacy public file
  return cloudinary.url(parsed.publicId, {
    resource_type: parsed.resourceType,
    type: parsed.type,
    format: parsed.format,
    sign_url: true,
    secure: true,
  });
};

// Upload a buffer privately. Resolves with the Cloudinary result.
const uploadPrivate = (buffer, options) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { type: 'authenticated', ...options },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(buffer);
  });

module.exports = { parseCloudinaryUrl, destroyByUrl, fetchableUrl, uploadPrivate };
