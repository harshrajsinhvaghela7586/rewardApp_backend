const crypto = require('crypto');

/*
 * AES-256-GCM encryption for customers' bank details.
 * Key: BANK_ENCRYPTION_KEY (64 hex characters or 32 bytes in base64). If it is not set, a key is derived from
 * JWT_SECRET so the feature still works - but then changing JWT_SECRET would make saved bank details unreadable,
 * so set a dedicated BANK_ENCRYPTION_KEY in production and back it up safely.
 * Stored format: v1.<iv>.<tag>.<cipher>  (all base64url)
 */
let cached = null;
let warned = false;

function getKey() {
  if (cached) return cached;
  const raw = process.env.BANK_ENCRYPTION_KEY;
  if (raw) {
    let key = null;
    if (/^[0-9a-fA-F]{64}$/.test(raw)) key = Buffer.from(raw, 'hex');
    else {
      const b = Buffer.from(raw, 'base64');
      if (b.length === 32) key = b;
    }
    if (!key) throw new Error('BANK_ENCRYPTION_KEY must be 64 hex characters (or 32 bytes in base64)');
    cached = key;
  } else {
    if (!warned) {
      console.warn('⚠️  BANK_ENCRYPTION_KEY is not set - deriving the bank-details key from JWT_SECRET. Set a dedicated key in production.');
      warned = true;
    }
    cached = crypto.createHash('sha256').update('vinsure-bank-details:' + (process.env.JWT_SECRET || '')).digest();
  }
  return cached;
}

const b64 = (b) => b.toString('base64url');

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const enc = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return ['v1', b64(iv), b64(cipher.getAuthTag()), b64(enc)].join('.');
}

function decrypt(payload) {
  if (!payload) return '';
  const [v, iv, tag, enc] = String(payload).split('.');
  if (v !== 'v1' || !iv || !tag || !enc) throw new Error('Unreadable encrypted value');
  const d = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64url')), d.final()]).toString('utf8');
}

const maskUpi = (upi) => {
  if (!upi) return '';
  const [name, host] = String(upi).split('@');
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(name.length - 2, 2))}@${host || ''}`;
};

module.exports = { encrypt, decrypt, maskUpi };
