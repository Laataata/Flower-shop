require('dotenv').config();
const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.MAIL_HOST,
  port: Number(process.env.MAIL_PORT) || 587,
  secure: String(process.env.MAIL_SECURE) === 'true',
  auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS }
});

console.log('User:', process.env.MAIL_USER);
console.log('Password length:', (process.env.MAIL_PASS || '').length, '(App password must be 16)');

transporter.verify()
  .then(() => console.log('✅ Login works'))
  .catch(err => console.error('❌', err.message));