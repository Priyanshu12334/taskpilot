const User = require('../models/User');
const { recordChatJoinedAt, syncChatSocketAccess } = require('../utils/chatAccess');
const { getDemoUserFilter, isDemoUser } = require('../utils/demoData');
const { cleanupStaleDemoSandbox } = require('../services/demoSandbox');

// @desc    Promote a user to member (Full Access)
// @route   PUT /api/admin/promote-user/:id
// @access  Private/Admin
const promoteUser = async (req, res) => {
  try {
    const user = await User.findOne({ _id: req.params.id, ...getDemoUserFilter(req.user) });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Allow promotion from simpleUser, Pending, or Rejected
    const currentRole = user.role?.toLowerCase();
    if (!['simpleuser', 'pending', 'rejected'].includes(currentRole)) {
      return res.status(400).json({ message: 'User is already a member or admin.' });
    }

    user.role = 'member';
    user.status = 'active'; // Ensure they are active if they were rejected/blocked
    user.canAccessChat = true;
    recordChatJoinedAt(user);
    await user.save();
    await syncChatSocketAccess(req.app.get('io'), user);

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      canAccessChat: user.canAccessChat,
      purpose: user.purpose
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Block a user (Revoke Access)
// @route   PUT /api/admin/block-user/:id
// @access  Private/Admin
const blockUser = async (req, res) => {
  try {
    const user = await User.findOne({ _id: req.params.id, ...getDemoUserFilter(req.user) });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.role?.toLowerCase() === 'admin') {
      return res.status(400).json({ message: 'Cannot block an administrator.' });
    }

    user.status = 'blocked';
    await user.save();

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      message: 'User has been blocked successfully'
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Unblock a user (Restore Access)
// @route   PUT /api/admin/unblock-user/:id
// @access  Private/Admin
const unblockUser = async (req, res) => {
  try {
    const user = await User.findOne({ _id: req.params.id, ...getDemoUserFilter(req.user) });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.status = 'active';
    await user.save();

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      message: 'User has been unblocked successfully'
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get system stats for Admin Dashboard
// @route   GET /api/admin/stats
// @access  Private/Admin
const getAdminStats = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const scope = getDemoUserFilter(req.user);
    const totalUsers   = await User.countDocuments(scope);
    const blockedUsers = await User.countDocuments({ ...scope, status: 'blocked' });
    const simpleUsers  = await User.countDocuments({ 
      role: { $in: ['simpleUser', 'Pending'] }, ...scope
    });
    const members      = await User.countDocuments({ 
      role: { $in: ['member', 'Member'] }, ...scope
    });
    const admins       = await User.countDocuments({ 
      role: { $in: ['admin', 'Admin'] }, ...scope
    });

    res.json({
      totalUsers,
      blockedUsers,
      simpleUsers,
      members,
      admins
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  promoteUser,
  blockUser,
  unblockUser,
  getAdminStats,
};
