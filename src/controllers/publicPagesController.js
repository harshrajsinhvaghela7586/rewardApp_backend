const { env } = require('../config/env');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="index,follow"><title>${esc(title)}</title>
<style>
 body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.65;color:#1d2939;margin:0;background:#f6f8fb}
 main{max-width:760px;margin:0 auto;padding:28px 20px 60px;background:#fff;min-height:100vh}
 h1{font-size:28px;margin:8px 0 4px;color:#0b1f3a} h2{font-size:18px;margin:28px 0 6px;color:#0b1f3a}
 .muted{color:#667085;font-size:14px} a{color:#0f62e6} li{margin:4px 0}
 .box{border:1px solid #d0d5dd;background:#f9fafb;border-radius:10px;padding:14px 16px;margin:14px 0}
</style></head><body><main>${body}</main></body></html>`;

const company = () => esc(env.support.company);
const operatorLine = () =>
  env.support.operator
    ? `<p class="muted">${company()} is an app of <b>${esc(env.support.operator)}</b>${env.support.website && /^https?:\/\//i.test(env.support.website) ? ` &middot; <a href="${esc(env.support.website)}">${esc(env.support.website.replace(/^https?:\/\//i, ''))}</a>` : ''}.</p>`
    : '';
const contact = () =>
  env.support.email
    ? `<a href="mailto:${esc(env.support.email)}">${esc(env.support.email)}</a>`
    : 'the support contact shown on our Google Play listing';


// Wording about the retention period (taken from DELETED_DATA_RETENTION_DAYS)
const retentionDays = () => env.retention.days;
const retentionShort = () =>
  retentionDays() > 0
    ? `A restricted copy of your records is kept for ${retentionDays()} days (see below) and is then erased permanently.`
    : 'Your data is erased permanently.';
const retentionBox = () =>
  retentionDays() > 0
    ? `<b>What is kept, and for how long:</b> for legal, fraud-prevention, accounting and dispute purposes we keep a restricted, access-controlled copy of your profile, KYC documents, policy, reward and payout (bank) records for <b>${retentionDays()} days</b> after you delete the account. It is not visible in the app, is not used for marketing, and is erased permanently, including the stored documents, when the ${retentionDays()} days are over. Your password is never kept.`
    : '<b>What is kept:</b> nothing identifying; your data is erased permanently.';
const retentionPrivacy = () =>
  retentionDays() > 0
    ? `We keep your data while your account is active. When you delete your account your login and profile are removed at once. For legal, fraud-prevention, accounting and dispute purposes we then keep a restricted, access-controlled copy of your profile, KYC documents, policy, reward and payout (bank) records for ${retentionDays()} days, after which it is erased permanently together with the stored documents.`
    : 'We keep your data while your account is active. When you delete your account we permanently erase your profile, documents, policies and reward records.';

exports.privacyPolicy = (req, res) => {
  res.type('html').send(
    page(
      `${env.support.company} - Privacy Policy`,
      `<h1>Privacy Policy</h1><p class="muted">Applies to the ${company()} mobile app and admin service ("the Service").</p>${operatorLine()}

<h2>1. Who we are</h2>
<p>${company()} ("we"${env.support.operator ? `, operated by ${esc(env.support.operator)}` : ''}) provides an insurance cashback service. This policy explains what we collect, why, and the choices you have.</p>

<h2>2. Information we collect</h2>
<ul>
<li><b>Account details:</b> mobile number (used to log in with a one-time password), name, e-mail address, date of birth, and a password (stored only as a one-way hash).</li>
<li><b>Vehicle and policy details:</b> vehicle details, whether you hold a previous policy, and the policy document we upload for you.</li>
<li><b>Identity and vehicle documents you upload:</b> Aadhaar (front and back), PAN, vehicle registration certificate (RC) and your previous insurance policy.</li>
<li><b>Nominee details:</b> nominee name, relationship, date of birth and mobile number.</li>
<li><b>Referral and reward data:</b> referral code, referrals and reward (scratch card) history.</li>
<li><b>Bank details for cashback:</b> account holder name, bank account number, IFSC code and (optionally) UPI ID, which you enter so that we can pay your cashback. The account number and UPI ID are stored encrypted and are visible only to authorised staff who make the payment.</li>
<li><b>Technical data:</b> basic server logs such as IP address, needed to keep the service secure and prevent abuse.</li>
</ul>
<p>We do not collect your location, contacts, camera or microphone data. The app only reads the photos or files you choose to upload. If you switch on fingerprint or face unlock, it is handled entirely by your phone; we never receive your fingerprint or face data.</p>

<h2>3. How we use it</h2>
<ul>
<li>To verify you and keep your account secure.</li>
<li>To process your insurance application and issue your policy cashback rewards. Cashback is paid by the company from its bank account to your bank account, normally within 24 hours after the reward is issued.</li>
<li>To send you SMS messages about your account, such as login codes and reward notifications.</li>
<li>To prevent fraud and comply with legal obligations.</li>
</ul>
<p>We do not sell your personal information and we do not use it for advertising.</p>

<h2>4. Who we share it with</h2>
<p>Only service providers that help us run the Service, under confidentiality and security obligations: cloud hosting and database providers, a secure file-storage provider for your documents, and SMS and WhatsApp message providers. We may also disclose information when the law requires it.</p>

<h2>5. How your documents are protected</h2>
<p>Documents are stored privately. They can be opened only by you and by authorised staff, through short-lived secure links. Data is sent over encrypted (HTTPS) connections.</p>

<h2>6. How long we keep data</h2>
<p>${retentionPrivacy()}</p>

<h2>7. Your choices and rights</h2>
<ul>
<li><b>Delete your account and data:</b> in the app go to Profile, then "Delete my account". You can also request deletion on our <a href="/delete-account">account deletion page</a>.</li>
<li>You can ask to see or correct the information we hold about you by contacting us.</li>
</ul>

<h2>8. Children</h2>
<p>The Service is for adults aged 18 and over. We do not knowingly collect information from children.</p>

<h2>9. Changes</h2>
<p>If we change this policy we will update this page and the date below.</p>

<h2>10. Contact</h2>
<p>Questions or requests: ${contact()}.</p>
<p class="muted">Last updated: ${new Date().toISOString().slice(0, 10)}</p>`
    )
  );
};

exports.deleteAccountPage = (req, res) => {
  res.type('html').send(
    page(
      `${env.support.company} - Delete your account`,
      `<h1>Delete your account and data</h1>${operatorLine()}
<p>You can ask us to delete your ${company()} account and the personal data linked to it at any time.</p>

<h2>Option 1 - inside the app (fastest)</h2>
<ol><li>Open the app and sign in.</li><li>Go to <b>Profile</b>.</li><li>Tap <b>Delete my account</b> and confirm.</li></ol>
<p>Your account is closed immediately: you can no longer sign in and your profile disappears from the app. ${retentionShort()}</p>

<h2>Option 2 - by request (if you cannot open the app)</h2>
<p>Send a request from your registered mobile number or e-mail to ${contact()} with the subject <b>"Delete my account"</b> and the mobile number used in the app. We will confirm your identity and delete the account within 30 days.</p>

<div class="box"><b>What is removed at once:</b> your login and sessions, and your profile (name, mobile number, e-mail, date of birth), vehicle and nominee details, documents (Aadhaar, PAN, RC, previous policy), policy file and reward cards and bank details disappear from the app and from our staff panel.<br><br>
${retentionBox()}</div>

<p class="muted">See also our <a href="/privacy-policy">Privacy Policy</a>.</p>`
    )
  );
};
