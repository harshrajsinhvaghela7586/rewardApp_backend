const crypto = require('crypto');

// Passwords are stored as scrypt hashes (built into Node, no extra package): scrypt$N$salt$hash
const N = 16384, KEYLEN = 64;
const scrypt = (pw, salt, n = N) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(pw, salt, KEYLEN, { N: n, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? reject(e) : resolve(k)))
  );

const hashPassword = async (password) => {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt);
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`;
};

const verifyPassword = async (password, stored) => {
  try {
    const [alg, n, salt, hash] = String(stored || '').split('$');
    if (alg !== 'scrypt') return false;
    const key = await scrypt(password, Buffer.from(salt, 'base64'), parseInt(n, 10));
    const expected = Buffer.from(hash, 'base64');
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
};

// Used when the phone number does not exist, so the answer takes the same time
const DUMMY = 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(KEYLEN).toString('base64');
const fakeVerify = (password) => verifyPassword(password, DUMMY).then(() => false);

// 8-64 characters, at least one UPPERCASE letter, one number and one special character
const PASSWORD_RULES_TEXT = 'Password must have at least 8 characters, one uppercase letter, one number and one special character';
const passwordProblem = (pw) => {
  if (typeof pw !== 'string') return 'Password is required';
  if (pw.length > 64) return 'Password can be at most 64 characters';
  if (pw.length < 8 || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) return PASSWORD_RULES_TEXT;
  return null;
};

module.exports = { hashPassword, verifyPassword, fakeVerify, passwordProblem };
