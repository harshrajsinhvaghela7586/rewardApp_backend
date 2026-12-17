// Users and policies carry private Cloudinary links. Clients must never receive them.
// We replace each link with the marker "protected" (still truthy, so "is uploaded?" checks keep working)
// and expose files only through short-lived download links.
const USER_FILE_FIELDS = ['rcFileUrl', 'previousPolicyUrl', 'aadhaarFrontUrl', 'aadhaarBackUrl', 'panUrl'];
const MARK = 'protected';

const plain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc ? { ...doc } : doc);

const sanitizeUser = (user) => {
  if (!user) return user;
  const o = plain(user);
  for (const f of USER_FILE_FIELDS) if (o[f]) o[f] = MARK;
  return o;
};

const sanitizePolicy = (policy) => {
  if (!policy) return policy;
  const o = plain(policy);
  if (o.policyFileUrl) o.policyFileUrl = MARK;
  delete o.cloudinaryPublicId;
  return o;
};

// Map of user document field -> short name used in download-link requests
const FILE_KEYS = {
  rc: 'rcFileUrl',
  previousPolicy: 'previousPolicyUrl',
  aadhaarFront: 'aadhaarFrontUrl',
  aadhaarBack: 'aadhaarBackUrl',
  pan: 'panUrl',
};

module.exports = { sanitizeUser, sanitizePolicy, USER_FILE_FIELDS, FILE_KEYS };
