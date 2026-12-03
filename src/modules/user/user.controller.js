const catchAsync = require('../../utils/catchAsync');
const getPagination = require('../../utils/pagination');
const service = require('./user.service');
const { setRefreshCookie } = require('../../utils/tokens');

const ok = (res, data, status = 200) => res.status(status).json({ status: 'success', data });

exports.getMe = catchAsync(async (req, res) => ok(res, { user: await service.getMe(req.user._id) }));

exports.updateMe = catchAsync(async (req, res) =>
  ok(res, { user: await service.updateProfile(req.user._id, req.body) })
);

exports.getProfile = catchAsync(async (req, res) =>
  ok(res, { user: await service.getProfile(req.user._id, req.params.username) })
);

exports.follow = catchAsync(async (req, res) => {
  const status = await service.follow(req.user._id, req.params.id);
  res.status(201).json({
    status: 'success',
    message: status === 'pending' ? 'Follow request sent' : 'Followed',
    data: { followStatus: status },
  });
});

exports.unfollow = catchAsync(async (req, res) => {
  await service.unfollow(req.user._id, req.params.id);
  res.json({ status: 'success', message: 'Unfollowed' });
});

exports.followers = catchAsync(async (req, res) =>
  ok(res, await service.getFollowers(req.user._id, req.params.id, getPagination(req.query)))
);

exports.following = catchAsync(async (req, res) =>
  ok(res, await service.getFollowing(req.user._id, req.params.id, getPagination(req.query)))
);

exports.followRequests = catchAsync(async (req, res) =>
  ok(res, await service.getFollowRequests(req.user._id, getPagination(req.query)))
);

exports.acceptRequest = catchAsync(async (req, res) => {
  await service.acceptRequest(req.user._id, req.params.requestId);
  res.json({ status: 'success', message: 'Request accepted' });
});

exports.rejectRequest = catchAsync(async (req, res) => {
  await service.rejectRequest(req.user._id, req.params.requestId);
  res.json({ status: 'success', message: 'Request rejected' });
});

exports.search = catchAsync(async (req, res) =>
  ok(res, await service.search(req.user._id, { q: req.query.q, ...getPagination(req.query) }))
);

exports.suggestions = catchAsync(async (req, res) =>
  ok(res, { users: await service.getSuggestions(req.user._id, req.query.limit) })
);

exports.updateSettings = catchAsync(async (req, res) =>
  ok(res, { user: await service.updatePrivacy(req.user._id, req.body.isPrivate) })
);

exports.changePassword = catchAsync(async (req, res) => {
  const { accessToken, refreshToken } = await service.changePassword(req.user._id, req.body, {
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  setRefreshCookie(res, refreshToken);
  ok(res, { accessToken, refreshToken });
});
