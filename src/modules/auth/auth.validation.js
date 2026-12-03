const { z } = require('zod');

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72)
  .regex(/[a-z]/, 'Password needs a lowercase letter')
  .regex(/[A-Z]/, 'Password needs an uppercase letter')
  .regex(/[0-9]/, 'Password needs a number');

const email = z.string().trim().toLowerCase().email();

exports.register = {
  body: z.object({
    name: z.string().trim().min(2).max(60),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(30)
      .regex(/^[a-z0-9_.]+$/, 'Only letters, numbers, "_" and "."'),
    email,
    password,
  }),
};

exports.verifyEmail = {
  query: z.object({ token: z.string().min(10), email }),
};

exports.emailOnly = { body: z.object({ email }) };

exports.login = {
  body: z.object({ email, password: z.string().min(1) }),
};

exports.refresh = {
  body: z.object({ refreshToken: z.string().optional() }).default({}),
};

exports.resetPassword = {
  body: z.object({
    email,
    otp: z.string().regex(/^\d{6}$/, 'OTP must be 6 digits'),
    newPassword: password,
  }),
};

exports.google = {
  body: z.object({ idToken: z.string().min(10) }),
};

exports.passwordRule = password;
