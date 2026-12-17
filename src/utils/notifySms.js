const axios = require('axios');
const { env } = require('../config/env');
const ActivityLog = require('../models/ActivityLog');

/**
 * Sends a transactional SMS to a customer (2Factor "TSMS").
 * - Never throws: a failed SMS must never break issuing a reward / uploading a policy.
 * - Returns 'sent' | 'failed' | 'skipped' so the admin panel can show what happened.
 * - 'skipped' = not configured (SMS_NOTIFICATIONS / template / sender id missing).
 * The message text itself is defined by the DLT template registered with your SMS provider.
 */
async function notifySms({ user, template, vars = [], adminId, label }) {
  const cfg = env.sms;
  if (!cfg.enabled || !env.otp.apiKey || !cfg.senderId || !template || !user?.phone) return 'skipped';

  let status = 'failed';
  let detail = '';
  try {
    const body = new URLSearchParams({ From: cfg.senderId, To: `91${String(user.phone).slice(-10)}`, TemplateName: template });
    vars.slice(0, 5).forEach((v, i) => body.append(`VAR${i + 1}`, String(v)));
    const r = await axios.post(`https://2factor.in/API/V1/${env.otp.apiKey}/ADDON_SERVICES/SEND/TSMS`, body.toString(), {
      timeout: 6000,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    if (r.data && r.data.Status === 'Success') status = 'sent';
    else detail = String((r.data && r.data.Details) || 'provider refused').slice(0, 120);
  } catch (err) {
    detail = String(err.message || 'request failed').slice(0, 120);
  }

  try {
    await ActivityLog.create({
      action: status === 'sent' ? 'SMS_SENT' : 'SMS_FAILED',
      description: status === 'sent' ? `SMS (${label}) sent to ${user.phone}` : `SMS (${label}) to ${user.phone} failed: ${detail}`,
      performedBy: adminId,
      targetUser: user._id,
    });
  } catch (_) { /* logging must not break the request */ }
  if (status === 'failed') console.error(`SMS (${label}) failed: ${detail}`);
  return status;
}

module.exports = { notifySms };
