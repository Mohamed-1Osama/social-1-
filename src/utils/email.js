const nodemailer = require('nodemailer');
const { smtp, env } = require('../config/env');

let transporter;
if (smtp.host) {
  transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  });
}

async function sendEmail({ to, subject, text }) {
  // No SMTP configured: print the email so you can copy links/OTPs while developing
  if (!transporter) {
    if (env !== 'production') {
      console.log(`\n--- EMAIL (dev) ---\nTo: ${to}\nSubject: ${subject}\n${text}\n-------------------\n`);
    }
    return;
  }
  await transporter.sendMail({ from: smtp.from, to, subject, text });
}

module.exports = sendEmail;
