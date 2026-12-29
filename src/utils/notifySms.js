const axios = require('axios');
const { env } = require('../config/env');
const ActivityLog = require('../models/ActivityLog');

/**
 * Sends a transactional SMS to a customer through MSG91 (Flow API, DLT-approved template).
 * - Never throws: a failed SMS must never break issuing a reward / uploading a policy.
 * - Returns 'sent' | 'failed' | 'skipped' so the admin panel can show what happened.
 * - 'skipped' = not configured (SMS_NOTIFICATIONS / template / sender id missing).
 * The message text itself is defined by the DLT template registered with your SMS provider.
 */
async function notifySms({ user, template, vars = [], adminId, label }) {
  const cfg = env.sms;
  if (!cfg.enabled || !env.msg91.authKey || !template || !user?.phone) return 'skipped';

  let status = 'failed';
  let detail = '';
  try {
    const recipient = { mobiles: `91${String(user.phone).slice(-10)}` };
    vars.slice(0, 5).forEach((v, i) => { recipient[`VAR${i + 1}`] = String(v); });
    const body = { template_id: template, recipients: [recipient] };
    if (cfg.senderId) body.sender = cfg.senderId;
    const r = await axios.post('https://control.msg91.com/api/v5/flow', body, {
      timeout: 6000,
      headers: { authkey: env.msg91.authKey, 'Content-Type': 'application/json', accept: 'application/json' },
    });
    if (r.data && String(r.data.type).toLowerCase() === 'success') status = 'sent';
    else detail = String((r.data && r.data.message) || 'provider refused').slice(0, 120);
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
