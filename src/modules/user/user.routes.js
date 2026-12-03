const router = require('express').Router();
const { protect } = require('../../middleware/auth');
const validate = require('../../middleware/validate');
const v = require('./user.validation');
const c = require('./user.controller');

router.use(protect);

// Static routes first, then dynamic ones
router.get('/me', c.getMe);
router.patch('/me', validate(v.updateProfile), c.updateMe);
router.patch('/me/settings', validate(v.settings), c.updateSettings);
router.patch('/me/password', validate(v.changePassword), c.changePassword);

router.get('/me/follow-requests', c.followRequests);
router.post('/me/follow-requests/:requestId/accept', validate(v.requestParam), c.acceptRequest);
router.delete('/me/follow-requests/:requestId', validate(v.requestParam), c.rejectRequest);

router.get('/search', validate(v.search), c.search);
router.get('/suggestions', validate(v.suggestions), c.suggestions);

router.post('/:id/follow', validate(v.idParam), c.follow);
router.delete('/:id/follow', validate(v.idParam), c.unfollow);
router.get('/:id/followers', validate(v.listQuery), c.followers);
router.get('/:id/following', validate(v.listQuery), c.following);

router.get('/:username', validate(v.usernameParam), c.getProfile);

module.exports = router;
