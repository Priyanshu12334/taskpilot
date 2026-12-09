const User = require('../models/User');
const { recordChatJoinedAt } = require('../utils/chatAccess');

const findUserById = async (id) => {
  // We explicitly select +password in case we need it for old password verification
  return await User.findById(id).select('+password');
};

const updateUserProfile = async (user, name, email) => {
  user.name = name || user.name;
  user.email = email || user.email;
  return await user.save();
};

const updateUserPassword = async (user, newPassword) => {
  user.password = newPassword;
  return await user.save();
};

const getAllUsers = async (scope = {}) => {
  return await User.find(scope).select('name email role canAccessChat purpose status isApproved profilePhotoUrl isDemo isDefaultDemo');
};

const getAssignableUsers = async (scope = {}) => {
  return await User.find({
    ...scope,
    role: { $in: ['member', 'Member', 'admin', 'Admin'] },
    status: { $nin: ['pending', 'blocked'] },
    isApproved: { $ne: false },
    isBlocked: { $ne: true }
  }).select('name email role canAccessChat purpose status isApproved profilePhotoUrl isDemo isDefaultDemo');
};

const updateUserRole = async (userId, role, scope = {}) => {
  const user = await User.findOne({ _id: userId, ...scope });
  if (!user) return null;
  const previousRole = user.role?.toLowerCase();
  user.role = role;
  user.isApproved = ['admin', 'member'].includes(role?.toLowerCase()) && user.status?.toLowerCase() === 'active';
  if (previousRole !== 'member' && role?.toLowerCase() === 'member') {
    recordChatJoinedAt(user);
  }
  return await user.save();
};

const updateUserChatAccess = async (userId, canAccessChat, scope = {}) => {
  const user = await User.findOne({ _id: userId, ...scope });
  if (!user) return null;
  user.canAccessChat = canAccessChat;
  if (canAccessChat && !['admin', 'member'].includes(user.role?.toLowerCase())) {
    recordChatJoinedAt(user);
  }
  return await user.save();
};

const createContactMessage = async (senderId, name, email, role, queryType, subject, message, isDemo = false) => {
  const ContactMessage = require('../models/ContactMessage');
  return await ContactMessage.create({
    sender: senderId,
    isDemo,
    name,
    email,
    role,
    queryType,
    subject,
    message,
    isRead: false,
    status: 'pending'
  });
};

const getContactMessages = async (filter = {}, page = 1, limit = 10, search = '', scope = {}) => {
  const ContactMessage = require('../models/ContactMessage');

  let matchQuery = { ...filter, ...scope };
  if (search && search.trim()) {
    matchQuery.$or = [
      { name: { $regex: search.trim(), $options: 'i' } },
      { email: { $regex: search.trim(), $options: 'i' } },
      { subject: { $regex: search.trim(), $options: 'i' } }
    ];
  }

  const skip = (page - 1) * limit;
  const total = await ContactMessage.countDocuments(matchQuery);
  const unreadCount = await ContactMessage.countDocuments({ ...scope, isRead: false });

  const messages = await ContactMessage.find(matchQuery)
    .populate('sender', 'name email role status profilePhotoUrl')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  return {
    messages,
    total,
    page,
    pages: Math.ceil(total / limit) || 1,
    unreadCount
  };
};

const getContactMessageById = async (messageId, scope = {}) => {
  const ContactMessage = require('../models/ContactMessage');
  return await ContactMessage.findOne({ _id: messageId, ...scope })
    .populate('sender', 'name email role status profilePhotoUrl');
};

const markContactMessageRead = async (messageId, isRead = true, scope = {}) => {
  const ContactMessage = require('../models/ContactMessage');
  return await ContactMessage.findOneAndUpdate(
    { _id: messageId, ...scope },
    { $set: { isRead } },
    { new: true }
  ).populate('sender', 'name email role status profilePhotoUrl');
};

const markContactMessageResolved = async (messageId, status = 'resolved', scope = {}) => {
  const ContactMessage = require('../models/ContactMessage');
  return await ContactMessage.findOneAndUpdate(
    { _id: messageId, ...scope },
    { $set: { status } },
    { new: true }
  ).populate('sender', 'name email role status profilePhotoUrl');
};

const deleteContactMessage = async (messageId, scope = {}) => {
  const ContactMessage = require('../models/ContactMessage');
  return await ContactMessage.findOneAndDelete({ _id: messageId, ...scope });
};

module.exports = {
  findUserById,
  updateUserProfile,
  updateUserPassword,
  getAllUsers,
  getAssignableUsers,
  updateUserRole,
  updateUserChatAccess,
  createContactMessage,
  getContactMessages,
  getContactMessageById,
  markContactMessageRead,
  markContactMessageResolved,
  deleteContactMessage
};
