/**
 * Creates the FIRST admin account. Safe to run more than once: it never deletes or changes
 * existing admins.
 *
 * Usage (set the values only for this one command, do not keep them in a file):
 *   ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='a-long-unique-password' ADMIN_NAME='Your Name' node seedadmin.js
 */
const mongoose = require('mongoose');
require('dotenv').config();

const Admin = require('./src/models/Admin');

async function seedAdmin() {
  try {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.DATABASE_URL;
    if (!mongoUri) throw new Error('MongoDB URI not found in .env');

    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || '';
    const name = (process.env.ADMIN_NAME || 'Admin').trim();

    if (!email || !password) {
      throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD for this command (see the comment at the top of this file).');
    }
    if (password.length < 12) {
      throw new Error('ADMIN_PASSWORD must be at least 12 characters.');
    }

    await mongoose.connect(mongoUri);
    console.log('✅ MongoDB connected');

    const existing = await Admin.findOne({ email });
    if (existing) {
      console.log(`ℹ️  An admin with email ${email} already exists. Nothing was changed.`);
    } else {
      await Admin.create({ name, email, password, role: 'super_admin', isActive: true });
      console.log(`✅ Super admin created: ${email}`);
      console.log('   Log in and keep the password in a password manager. It is not shown here.');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Failed to create admin:', error.message);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
}

seedAdmin();
