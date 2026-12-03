const { z } = require('zod');
const { passwordRule } = require('../auth/auth.validation');

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const pagination = {
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
};

exports.idParam = { params: z.object({ id: objectId }) };
exports.requestParam = { params: z.object({ requestId: objectId }) };
exports.usernameParam = { params: z.object({ username: z.string().trim().toLowerCase().min(3).max(30) }) };
exports.listQuery = { params: z.object({ id: objectId }), query: z.object(pagination) };

exports.updateProfile = {
  body: z
    .object({
      name: z.string().trim().min(2).max(60),
      username: z
        .string()
        .trim()
        .toLowerCase()
        .min(3)
        .max(30)
        .regex(/^[a-z0-9_.]+$/, 'Only letters, numbers, "_" and "."'),
      bio: z.string().trim().max(160),
      avatar: z.string().url().max(500),
    })
    .partial()
    .refine((b) => Object.keys(b).length > 0, 'Send at least one field'),
};

exports.search = {
  query: z.object({ q: z.string().trim().min(1).max(50), ...pagination }),
};

exports.suggestions = {
  query: z.object({ limit: pagination.limit }),
};

exports.settings = {
  body: z.object({ isPrivate: z.boolean() }),
};

exports.changePassword = {
  body: z.object({ currentPassword: z.string().optional(), newPassword: passwordRule }),
};
