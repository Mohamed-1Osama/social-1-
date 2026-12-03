const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { sha256, randomToken } = require('../../utils/crypto');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
      match: [/^[a-z0-9_.]+$/, 'username may contain only letters, numbers, "_" and "."'],
    },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, select: false }, // absent for Google-only accounts
    provider: { type: String, enum: ['local', 'google'], default: 'local' },
    googleId: { type: String, unique: true, sparse: true },
    avatar: { type: String },
    bio: { type: String, maxlength: 160, default: '' },

    // Account settings & privacy
    isPrivate: { type: Boolean, default: false },

    // Email verification
    isVerified: { type: Boolean, default: false },
    emailVerificationToken: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },

    // Password reset (OTP)
    passwordResetOtp: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    passwordResetAttempts: { type: Number, default: 0, select: false },

    passwordChangedAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  this.password = await bcrypt.hash(this.password, 12);
  if (!this.isNew) this.passwordChangedAt = new Date(Date.now() - 1000);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

// Returns the raw token (sent by email); only its hash is stored
userSchema.methods.createEmailVerificationToken = function () {
  const raw = randomToken();
  this.emailVerificationToken = sha256(raw);
  this.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return raw;
};

userSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    delete ret.password;
    delete ret.googleId;
    delete ret.emailVerificationToken;
    delete ret.emailVerificationExpires;
    delete ret.passwordResetOtp;
    delete ret.passwordResetExpires;
    delete ret.passwordResetAttempts;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
