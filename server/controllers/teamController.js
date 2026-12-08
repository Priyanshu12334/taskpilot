const User = require('../models/User');
const { getDemoUserFilter, isDemoUser } = require('../utils/demoData');
const { cleanupStaleDemoSandbox, ensureDemoUsersReset } = require('../services/demoSandbox');

const getTeamMembers = async (req, res) => {
  try {
    if (isDemoUser(req.user)) {
      await ensureDemoUsersReset();
      await cleanupStaleDemoSandbox();
    }
    const users = await User.find({
      role: { $in: ['admin', 'member', 'Admin', 'Member'] },
      status: { $ne: 'blocked' },
      ...getDemoUserFilter(req.user),
    })
      .select('_id name profilePhotoUrl role')
      .lean();

    res.json(users.map((user) => ({
      _id: user._id,
      name: user.name,
      image: user.profilePhotoUrl || '',
      role: user.role,
    })));
  } catch (error) {
    console.error('[team] Failed to fetch team members:', error);
    res.status(500).json({ message: 'Failed to fetch team members' });
  }
};

module.exports = { getTeamMembers };
