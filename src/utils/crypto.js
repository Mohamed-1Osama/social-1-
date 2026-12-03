const crypto = require('crypto');

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
const randomOtp = () => String(crypto.randomInt(100000, 1000000)); // 6 digits

// Constant-time comparison of two hex digests
const safeEqual = (a, b) => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

module.exports = { sha256, randomToken, randomOtp, safeEqual };
