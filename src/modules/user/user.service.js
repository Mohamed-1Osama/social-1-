const User = require('./user.model');
const Follow = require('./follow.model');
const AppError = require('../../utils/appError');
const { createSession, revokeAllUserTokens } = require('../../utils/tokens');

const PUBLIC_FIELDS = 'name username avatar bio isPrivate';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function getFollowStatus(viewerId, targetId) {
  if (String(viewerId) === String(targetId)) return 'self';
  const rel = await Follow.findOne({ follower: viewerId, following: targetId });
  return rel ? rel.status : 'none'; // none | pending | accepted
}

// A private profile can be viewed in full only by its owner and accepted followers
async function assertCanView(viewerId, target) {
  if (!target.isPrivate) return;
  const status = await getFollowStatus(viewerId, target._id);
  if (status !== 'self' && status !== 'accepted') throw new AppError('This account is private', 403);
}

// ---- Profile retrieval & updates ----
exports.getMe = async (userId) => {
  const user = await User.findById(userId);
  const [followers, following] = await Promise.all([
    Follow.countDocuments({ following: userId, status: 'accepted' }),
    Follow.countDocuments({ follower: userId, status: 'accepted' }),
  ]);
  return { ...user.toJSON(), followersCount: followers, followingCount: following };
};

exports.getProfile = async (viewerId, username) => {
  const user = await User.findOne({ username, isVerified: true });
  if (!user) throw new AppError('User not found', 404);

  const [followStatus, followers, following] = await Promise.all([
    getFollowStatus(viewerId, user._id),
    Follow.countDocuments({ following: user._id, status: 'accepted' }),
    Follow.countDocuments({ follower: user._id, status: 'accepted' }),
  ]);

  const canViewFull = !user.isPrivate || followStatus === 'self' || followStatus === 'accepted';
  return {
    id: user._id,
    username: user.username,
    name: user.name,
    avatar: user.avatar,
    isPrivate: user.isPrivate,
    bio: canViewFull ? user.bio : undefined,
    followersCount: followers,
    followingCount: following,
    followStatus,
    canViewFull,
  };
};

exports.updateProfile = async (userId, data) => {
  if (data.username) {
    const taken = await User.exists({ username: data.username, _id: { $ne: userId } });
    if (taken) throw new AppError('Username already taken', 409);
  }
  const user = await User.findById(userId);
  Object.assign(user, data);
  return user.save();
};

// ---- Follow / Unfollow ----
exports.follow = async (meId, targetId) => {
  if (String(meId) === String(targetId)) throw new AppError('You cannot follow yourself', 400);
  const target = await User.findById(targetId);
  if (!target || !target.isVerified) throw new AppError('User not found', 404);

  const existing = await Follow.findOne({ follower: meId, following: targetId });
  if (existing) {
    throw new AppError(existing.status === 'pending' ? 'Follow request already sent' : 'Already following', 409);
  }

  const status = target.isPrivate ? 'pending' : 'accepted';
  await Follow.create({ follower: meId, following: targetId, status });
  return status;
};

// Also cancels a pending request
exports.unfollow = async (meId, targetId) => {
  const result = await Follow.findOneAndDelete({ follower: meId, following: targetId });
  if (!result) throw new AppError('You are not following this user', 404);
};

async function listRelations(viewerId, targetId, direction, { page, limit, skip }) {
  const target = await User.findById(targetId);
  if (!target) throw new AppError('User not found', 404);
  await assertCanView(viewerId, target);

  const filter =
    direction === 'followers'
      ? { following: targetId, status: 'accepted' }
      : { follower: targetId, status: 'accepted' };
  const populateField = direction === 'followers' ? 'follower' : 'following';

  const [docs, total] = await Promise.all([
    Follow.find(filter).sort('-createdAt').skip(skip).limit(limit).populate(populateField, PUBLIC_FIELDS),
    Follow.countDocuments(filter),
  ]);
  return { users: docs.map((d) => d[populateField]).filter(Boolean), total, page, limit };
}
exports.getFollowers = (viewerId, targetId, p) => listRelations(viewerId, targetId, 'followers', p);
exports.getFollowing = (viewerId, targetId, p) => listRelations(viewerId, targetId, 'following', p);

// ---- Follow requests (private accounts) ----
exports.getFollowRequests = async (meId, { page, limit, skip }) => {
  const filter = { following: meId, status: 'pending' };
  const [docs, total] = await Promise.all([
    Follow.find(filter).sort('-createdAt').skip(skip).limit(limit).populate('follower', PUBLIC_FIELDS),
    Follow.countDocuments(filter),
  ]);
  return { requests: docs.map((d) => ({ requestId: d._id, user: d.follower, createdAt: d.createdAt })), total, page, limit };
};

exports.acceptRequest = async (meId, requestId) => {
  const doc = await Follow.findOneAndUpdate(
    { _id: requestId, following: meId, status: 'pending' },
    { status: 'accepted' }
  );
  if (!doc) throw new AppError('Follow request not found', 404);
};

exports.rejectRequest = async (meId, requestId) => {
  const doc = await Follow.findOneAndDelete({ _id: requestId, following: meId, status: 'pending' });
  if (!doc) throw new AppError('Follow request not found', 404);
};

// ---- Search & suggestions ----
exports.search = async (meId, { q, page, limit, skip }) => {
  const safe = escapeRegex(q);
  const filter = {
    _id: { $ne: meId },
    isVerified: true,
    $or: [{ username: new RegExp(`^${safe}`, 'i') }, { name: new RegExp(safe, 'i') }],
  };
  const [users, total] = await Promise.all([
    User.find(filter).select(PUBLIC_FIELDS).sort('username').skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  return { users, total, page, limit };
};

// "People you may know": accounts followed by the people I follow (ranked by mutual count),
// then filled with the newest users
exports.getSuggestions = async (meId, limit = 10) => {
  const mine = await Follow.find({ follower: meId }).select('following status');
  const excludeIds = [meId, ...mine.map((r) => r.following)];
  const acceptedIds = mine.filter((r) => r.status === 'accepted').map((r) => r.following);

  const mutual = acceptedIds.length
    ? await Follow.aggregate([
        { $match: { follower: { $in: acceptedIds }, status: 'accepted', following: { $nin: excludeIds } } },
        { $group: { _id: '$following', mutualCount: { $sum: 1 } } },
        { $sort: { mutualCount: -1 } },
        { $limit: limit },
      ])
    : [];

  const mutualUsers = await User.find({ _id: { $in: mutual.map((m) => m._id) }, isVerified: true }).select(PUBLIC_FIELDS);
  const countById = new Map(mutual.map((m) => [String(m._id), m.mutualCount]));
  const result = mutualUsers
    .map((u) => ({ ...u.toJSON(), mutualCount: countById.get(String(u._id)) }))
    .sort((a, b) => b.mutualCount - a.mutualCount);

  if (result.length < limit) {
    const filler = await User.find({
      _id: { $nin: [...excludeIds, ...result.map((u) => u.id)] },
      isVerified: true,
    })
      .select(PUBLIC_FIELDS)
      .sort('-createdAt')
      .limit(limit - result.length);
    result.push(...filler.map((u) => ({ ...u.toJSON(), mutualCount: 0 })));
  }
  return result;
};

// ---- Account settings & privacy control ----
exports.updatePrivacy = async (userId, isPrivate) => {
  const user = await User.findById(userId);
  user.isPrivate = isPrivate;
  await user.save();
  // Switching to public: pending requests no longer make sense, accept them all
  if (!isPrivate) {
    await Follow.updateMany({ following: userId, status: 'pending' }, { status: 'accepted' });
  }
  return user;
};

exports.changePassword = async (userId, { currentPassword, newPassword }, meta) => {
  const user = await User.findById(userId).select('+password');
  if (user.password) {
    if (!currentPassword || !(await user.comparePassword(currentPassword))) {
      throw new AppError('Current password is incorrect', 401);
    }
  }
  user.password = newPassword;
  await user.save();

  await revokeAllUserTokens(userId); // end every other session
  return { user, ...(await createSession(userId, meta)) };
};
