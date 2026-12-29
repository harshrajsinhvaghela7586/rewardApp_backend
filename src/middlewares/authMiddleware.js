const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { env } = require('../config/env');
const { sessionIsLive } = require('../utils/sessions');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Authorization token required' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, env.jwt.secret);
    if (decoded.typ) throw new Error('Not a login token'); // download-link tokens cannot be used to log in

    const user = await User.findById(decoded.id).select('-__v');
    if (!user) {
      return res.status(401).json({ success: false, message: 'User not found' });
    }

    if (user.status === 'blocked') {
      return res.status(403).json({ success: false, message: 'Account is blocked' });
    }

    // New-style tokens belong to a login session: logging out or ending the session works immediately
    if (decoded.sid) {
      if (!(await sessionIsLive(decoded.sid, user._id))) {
        return res.status(401).json({ success: false, message: 'Session ended, please login again' });
      }
      req.sid = decoded.sid;
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token expired, please login again' });
    }
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
};

module.exports = { protect };
