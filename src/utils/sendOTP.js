const axios = require('axios');
const { env } = require('../config/env');

const generateOTP = () =>
  Math.floor(100000 + Math.random() * 900000).toString();

const fail = (msg) => {
  const e = new Error(msg);
  e.expose = true;
  return e;
};

const to91 = (phone) => `91${String(phone).slice(-10)}`;

/** OTP by SMS through MSG91 (OTP template approved on DLT). */
const sendOTPviaSMS = async (phone, otp) => {
  const { authKey, otpTemplateId } = env.msg91;
  if (!authKey || !otpTemplateId) {
    console.error('SMS OTP error: MSG91_AUTH_KEY / MSG91_OTP_TEMPLATE_ID not set');
    throw fail('Failed to send SMS OTP. Please try again.');
  }
  try {
    const r = await axios.post('https://control.msg91.com/api/v5/otp', null, {
      timeout: 10000,
      headers: { authkey: authKey, 'Content-Type': 'application/json' },
      params: { template_id: otpTemplateId, mobile: to91(phone), otp, otp_expiry: env.otp.expiresIn, realTimeResponse: 1 },
    });
    if (!r.data || String(r.data.type).toLowerCase() !== 'success') {
      throw new Error(`SMS failed: ${(r.data && r.data.message) || 'provider refused'}`);
    }
    console.log(`✅ SMS OTP sent to ${phone}`);
    return true;
  } catch (err) {
    console.error('❌ SMS OTP error:', err.message);
    throw fail('Failed to send SMS OTP. Please try again.');
  }
};

/** OTP on WhatsApp through the Meta WhatsApp Cloud API; falls back to SMS if WhatsApp is not set up or fails. */
const sendOTPviaWhatsApp = async (phone, otp) => {
  const { token, phoneNumberId, template, language, apiVersion } = env.whatsapp;
  try {
    if (!token || !phoneNumberId || !template) throw new Error('WhatsApp is not configured');
    const r = await axios.post(
      `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        to: to91(phone),
        type: 'template',
        template: {
          name: template,
          language: { code: language },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: otp }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: otp }] },
          ],
        },
      },
      { timeout: 10000, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
    );
    if (!r.data || !Array.isArray(r.data.messages) || !r.data.messages[0] || !r.data.messages[0].id) {
      throw new Error('WhatsApp failed: no message id returned');
    }
    console.log(`✅ WhatsApp OTP sent to ${phone}`);
    return true;
  } catch (err) {
    const detail = (err.response && err.response.data && err.response.data.error && err.response.data.error.message) || err.message;
    console.error('❌ WhatsApp OTP error:', detail);
    console.log('⚠️  Falling back to SMS...');
    return await sendOTPviaSMS(phone, otp);
  }
};

module.exports = { generateOTP, sendOTPviaSMS, sendOTPviaWhatsApp };
