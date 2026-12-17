const jwt = require('jsonwebtoken');
const { env } = require('../config/env');

// Short-lived, single-purpose link tokens for downloading one private file.
// They are NOT login tokens: auth middleware rejects them, and the file route rejects login tokens.
const FILE_TOKEN_TTL = '2m';

const signFileToken = ({ kind, ownerId, field }) =>
  jwt.sign({ typ: 'file', kind, ownerId: String(ownerId), field }, env.jwt.secret, {
    expiresIn: FILE_TOKEN_TTL,
  });

const verifyFileToken = (token) => {
  const decoded = jwt.verify(token, env.jwt.secret);
  if (decoded.typ !== 'file') throw new Error('Not a file token');
  return decoded;
};

module.exports = { signFileToken, verifyFileToken };
