const User = require('../models/User');

const TEAM_CHAT_ROOM = 'team-chat';
const getTeamChatRoom = (user) => user?.isDemo === true || user?.email?.toLowerCase()?.endsWith('@demo.com') ? 'demo-chat' : TEAM_CHAT_ROOM;

const hasTeamChatAccess = (user) => {
  const role = user?.role?.toLowerCase();
  const status = user?.status?.toLowerCase();

  if (!user || status === 'blocked' || status === 'pending' || role === 'rejected') return false;
  return ['admin', 'member'].includes(role) || user.canAccessChat === true;
};

const recordChatJoinedAt = (user) => {
  if (!user.chatJoinedAt) user.chatJoinedAt = new Date();
};

const ensurePendingChatJoinedAt = async (user) => {
  const role = user?.role?.toLowerCase();
  if (
    !user
    || ['admin', 'member'].includes(role)
    || user.canAccessChat !== true
    || user.chatJoinedAt
  ) {
    return user;
  }

  const updatedUser = await User.findOneAndUpdate(
    { _id: user._id, chatJoinedAt: null },
    { $set: { chatJoinedAt: new Date() } },
    { new: true }
  ).select('name role status canAccessChat chatJoinedAt profilePhotoUrl');

  return updatedUser || User.findById(user._id)
    .select('name role status canAccessChat chatJoinedAt profilePhotoUrl');
};

const syncChatSocketAccess = async (io, user) => {
  if (!io || !user?._id) return;

  const sockets = await io.in(`user:${user._id}`).fetchSockets();
  const canAccessChat = hasTeamChatAccess(user);
  const socketUser = {
    _id: user._id.toString(),
    name: user.name,
    role: user.role,
    status: user.status,
    canAccessChat: user.canAccessChat,
    chatJoinedAt: user.chatJoinedAt || null,
    profilePhotoUrl: user.profilePhotoUrl || '',
  };

  for (const socket of sockets) {
    socket.data.chatUser = socketUser;
    if (canAccessChat) {
      await socket.join(getTeamChatRoom(user));
      socket.emit('chatAccessChanged', {
        role: user.role,
        canAccessChat: user.canAccessChat,
      });
    } else {
      await socket.leave(TEAM_CHAT_ROOM);
      await socket.leave('demo-chat');
      socket.emit('chatAccessRevoked');
    }
  }
};

module.exports = {
  TEAM_CHAT_ROOM,
  getTeamChatRoom,
  hasTeamChatAccess,
  recordChatJoinedAt,
  ensurePendingChatJoinedAt,
  syncChatSocketAccess,
};
