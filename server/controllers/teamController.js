const User = require('../models/User');
const { getDemoUserFilter, isDemoUser } = require('../utils/demoData');
const { cleanupStaleDemoSandbox } = require('../services/demoSandbox');

const getTeamMembers = async (req, res) => {
  try {
    if (isDemoUser(req.user)) {
      await cleanupStaleDemoSandbox();
    }
    const users = await User.find({
      role: { $in: ['admin', 'member', 'Admin', 'Member'] },
      status: { $nin: ['pending', 'blocked'] },
      isApproved: { $ne: false },
      isBlocked: { $ne: true },
      ...getDemoUserFilter(req.user),
    })
      .select('_id name profilePhotoUrl role status isApproved')
      .lean();

    res.json(users.map((user) => ({
      _id: user._id,
      name: user.name,
      image: user.profilePhotoUrl || '',
      role: user.role,
      status: user.status,
      isApproved: user.isApproved,
    })));
  } catch (error) {
    console.error('[team] Failed to fetch team members:', error);
    res.status(500).json({ message: 'Failed to fetch team members' });
  }
};

module.exports = { getTeamMembers };
