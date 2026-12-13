const Chat = require('../models/Chat');
const Task = require('../models/Task');
const User = require('../models/User');
const { isDemoUser, getDemoDataFilter } = require('../utils/demoData');
const { cleanupStaleDemoSandbox, ensureDemoUsersReset, markDemoSandboxModified } = require('../services/demoSandbox');

// @desc    Send a message for a specific task
// @route   POST /api/chat/send
// @access  Private
const sendMessage = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const { taskId, message } = req.body;

    if (!taskId || !message) {
      return res.status(400).json({ message: 'Task ID and message are required' });
    }

    const task = await Task.findOne({ _id: taskId, ...getDemoDataFilter(req.user) });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    // Permission Check: Admin OR Assigned User
    const isAdmin = req.user.role?.toLowerCase() === 'admin';
    const isAssigned = (Array.isArray(task.assignedTo) ? task.assignedTo : [task.assignedTo])
      .some(assignee => (assignee?._id || assignee)?.toString() === req.user._id.toString());

    if (!isAdmin && !isAssigned) {
      return res.status(403).json({ message: 'Not allowed: You must be an Admin or the assigned user to chat here.' });
    }

    const chatMessage = await Chat.create({
      taskId,
      isDemo: isDemoUser(req.user),
      sender: req.user._id,
      message
    });
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);

    // Populate sender info for frontend
    const populatedMessage = await Chat.findById(chatMessage._id).populate('sender', 'name profilePhotoUrl role status');

    res.status(201).json(populatedMessage);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all messages for a specific task
// @route   GET /api/chat/:taskId
// @access  Private
const getMessages = async (req, res) => {
  try {
    if (isDemoUser(req.user)) {
      await ensureDemoUsersReset();
      await cleanupStaleDemoSandbox();
    }
    const { taskId } = req.params;

    const task = await Task.findOne({ _id: taskId, ...getDemoDataFilter(req.user) });
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    // Permission Check: Admin OR Assigned User
    const isAdmin = req.user.role?.toLowerCase() === 'admin';
    const isAssigned = (Array.isArray(task.assignedTo) ? task.assignedTo : [task.assignedTo])
      .some(assignee => (assignee?._id || assignee)?.toString() === req.user._id.toString());

    if (!isAdmin && !isAssigned) {
      return res.status(403).json({ message: 'Not allowed: Access to this chat is restricted.' });
    }

    const demoUserIds = !isDemoUser(req.user)
      ? await User.find({ $or: [{ isDemo: true }, { email: /@demo\.com$/i }] }).distinct('_id')
      : [];
    const messages = await Chat.find({
      taskId,
      ...getDemoDataFilter(req.user),
      ...(!isDemoUser(req.user) && demoUserIds.length ? { sender: { $nin: demoUserIds } } : {}),
    })
      .populate('sender', 'name profilePhotoUrl role status isDemo email')
      .sort({ createdAt: 1 });

    const filteredMessages = isDemoUser(req.user)
      ? messages
      : messages.filter((msg) => !isDemoUser(msg.sender));

    res.status(200).json(Array.isArray(filteredMessages) ? filteredMessages : []);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getTeamChatRoom = require('../utils/chatAccess').getTeamChatRoom;

// @desc    Clear all chat messages (Admin only)
// @route   DELETE /api/chat/clear
// @access  Private/Admin
const clearChat = async (req, res) => {
  try {
    const isDemo = isDemoUser(req.user);
    
    if (isDemo) {
      await cleanupStaleDemoSandbox();
    }

    // Delete all messages for the workspace (demo or real)
    const deleteResult = await Chat.deleteMany(getDemoDataFilter(req.user));
    if (isDemo) await markDemoSandboxModified(req.user);

    // Emit socket event to all connected clients in the workspace
    const io = req.app.get('io');
    const workspace = isDemo ? 'demo-workspace' : 'main-workspace';
    if (io) {
      io.to(workspace).emit('chatCleared');
    }

    res.status(200).json({ 
      message: 'Chat history cleared successfully', 
      deletedCount: deleteResult.deletedCount 
    });
  } catch (error) {
    console.error('[clearChat] Error:', error);
    res.status(500).json({ message: 'Failed to clear chat history' });
  }
};

module.exports = {
  sendMessage,
  getMessages,
  clearChat
};
