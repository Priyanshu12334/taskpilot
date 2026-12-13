const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const dotenv = require('dotenv');
dotenv.config();

const connectDB = require('./config/db');
const { connectRedis } = require('./config/redis');
const authRoutes = require('./routes/authRoutes');
const taskRoutes = require('./routes/taskRoutes');
const userRoutes = require('./routes/userRoutes');
const supportRoutes = require('./routes/supportRoutes');
const { apiLimiter } = require('./middleware/rateLimiter');
const Message = require('./models/Message');
const Notification = require('./models/Notification');
const User = require('./models/User');
const { protect, teamChatAccess } = require('./middleware/authMiddleware');
const { isDemoUser, getDemoDataFilter } = require('./utils/demoData');
const {
  DEMO_VISITOR_MESSAGE_LIMIT,
  demoVisitorMessageFilter,
  cleanupStaleDemoSandbox,
  ensureDemoUsersReset,
  markDemoSandboxModified,
} = require('./services/demoSandbox');
const {
  TEAM_CHAT_ROOM,
  getTeamChatRoom,
  ensurePendingChatJoinedAt,
  hasTeamChatAccess
} = require('./utils/chatAccess');

const DEMO_CHAT_MESSAGE_TTL_MS = 12 * 60 * 1000;
const removeExpiredDemoChatMessages = () => Message.deleteMany({
  isDemo: true,
  isSeeded: { $ne: true },
  createdAt: { $lt: new Date(Date.now() - DEMO_CHAT_MESSAGE_TTL_MS) },
});

// Connect to the database
connectDB();
connectRedis();

const demoUserResetInterval = setInterval(() => {
  ensureDemoUsersReset().catch((error) => {
    console.error('[demo] Background user reset check failed:', error.message);
  });
}, 5 * 60 * 1000);
demoUserResetInterval.unref?.();

// Initialize the Express application
const allowedOrigins = [
  "http://localhost:3000",
  process.env.CLIENT_URL
];

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true
  }
});

const getSocketUser = (user) => ({
  _id: user._id.toString(),
  name: user.name,
  role: user.role,
  status: user.status,
  canAccessChat: user.canAccessChat,
  chatJoinedAt: user.chatJoinedAt || null,
  profilePhotoUrl: user.profilePhotoUrl || '',
});

const getCurrentChatUser = async (socket) => {
  const user = await User.findById(socket.data.userId)
    .select('name role status canAccessChat chatJoinedAt profilePhotoUrl isDemo email');

  if (!hasTeamChatAccess(user)) {
    await socket.leave(getTeamChatRoom(user));
    socket.emit('chatAccessRevoked');
    return null;
  }

  socket.data.chatUser = getSocketUser(user);
  await socket.join(getTeamChatRoom(user));
  return user;
};

const emitToEligibleChatSockets = async (event, payload, eventTime, excludeSocketId, room) => {
  const sockets = await io.in(room).fetchSockets();
  const userIds = [...new Set(sockets.map((socket) => socket.data.userId).filter(Boolean))];
  if (userIds.length === 0) return;

  const users = await User.find({ _id: { $in: userIds } })
    .select('name role status canAccessChat chatJoinedAt profilePhotoUrl isDemo email');
  const usersById = new Map(users.map((user) => [user._id.toString(), user]));

  for (const recipientSocket of sockets) {
    const recipient = usersById.get(recipientSocket.data.userId);
    if (!hasTeamChatAccess(recipient)) {
      await recipientSocket.leave(getTeamChatRoom(recipient));
      recipientSocket.emit('chatAccessRevoked');
      continue;
    }

    recipientSocket.data.chatUser = getSocketUser(recipient);
    const isAdmin = recipient.role?.toLowerCase() === 'admin';
    if (
      recipientSocket.id !== excludeSocketId
      && !isAdmin
      && recipient.chatJoinedAt
      && eventTime < recipient.chatJoinedAt
    ) {
      continue;
    }

    if (recipientSocket.id !== excludeSocketId) {
      recipientSocket.emit(event, payload);
    }
  }
};

const escapeMentionRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Best-effort @mention notifications for Team Chat. Never throws into senders.
const notifyMentionedUsers = async (sender, text) => {
  try {
    if (!sender?._id || !text || !text.includes('@')) return;

    const candidates = await User.find({
      _id: { $ne: sender._id },
      ...(isDemoUser(sender)
        ? { $or: [{ isDemo: true }, { email: /@demo\.com$/i }] }
        : { isDemo: { $ne: true }, email: { $not: /@demo\.com$/i } }),
    }).select('name role status isBlocked').lean();

    const mentionable = candidates.filter((person) => {
      const role = person?.role?.toLowerCase();
      const status = person?.status?.toLowerCase();
      return (role === 'admin' || role === 'member')
        && status !== 'pending'
        && status !== 'blocked'
        && person?.isBlocked !== true
        && Boolean(person?.name);
    });
    if (mentionable.length === 0) return;

    const names = [...new Set(mentionable.map(person => person.name))].sort((a, b) => b.length - a.length);
    const mentionPattern = new RegExp(`@(${names.map(escapeMentionRegExp).join('|')})(?![\\w])`, 'gi');
    const mentionedNames = new Set([...text.matchAll(mentionPattern)].map(match => match[1].toLowerCase()));
    if (mentionedNames.size === 0) return;

    const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 80);
    for (const person of mentionable) {
      if (!mentionedNames.has(person.name.toLowerCase())) continue;
      const notification = await Notification.create({
        user: person._id,
        sender: sender._id,
        message: `${sender.name} mentioned you in Team Chat: "${snippet}"`,
        type: 'mention',
      });
      const populated = await Notification.findById(notification._id)
        .populate('sender', 'name role status email profilePhotoUrl')
        .lean();
      io.emit(`notification_${person._id}`, populated || notification);
    }
  } catch (error) {
    console.error('Mention notification error:', error);
  }
};

const deleteChatMessageForUser = async (user, rawMessageId) => {
  const messageId = typeof rawMessageId === 'string' ? rawMessageId.trim() : String(rawMessageId || '').trim();
  if (!messageId) {
    return { status: 400, error: 'Message ID is required.' };
  }

  const demo = isDemoUser(user);
  if (demo) {
    await cleanupStaleDemoSandbox();
  }

  const isObjectId = mongoose.Types.ObjectId.isValid(messageId);
  let message = null;

  if (isObjectId) {
    message = await Message.findOne({
      $or: [{ _id: messageId }, ...(demo ? [{ clientMessageId: messageId }] : [])],
      ...getDemoDataFilter(user),
    });
  } else if (demo) {
    message = await Message.findOne({
      clientMessageId: messageId,
      isDemo: true,
    });
  } else {
    return { status: 400, error: 'Invalid message ID.' };
  }

  if (demo) {
    if (message) {
      await Message.deleteOne({ _id: message._id, isDemo: true });
    }
    await markDemoSandboxModified(user);

    const room = getTeamChatRoom(user);
    const emittedIds = new Set([messageId]);
    if (message?._id) emittedIds.add(message._id.toString());
    if (message?.clientMessageId) emittedIds.add(message.clientMessageId);

    for (const idToEmit of emittedIds) {
      await emitToEligibleChatSockets('messageDeleted', idToEmit, new Date(), undefined, room);
    }

    return {
      status: 200,
      deletedId: message?._id ? message._id.toString() : messageId,
    };
  }

  if (!message) {
    return { status: 404, error: 'Message not found.' };
  }

  const isAdmin = user.role?.toLowerCase() === 'admin';
  const joinedAt = user.chatJoinedAt;
  const isInVisibleHistory = isAdmin || !joinedAt || message.createdAt >= joinedAt;

  if (message.user.toString() !== user._id.toString() || !isInVisibleHistory) {
    return { status: 403, error: 'Not authorized to delete this message.' };
  }

  await Message.findOneAndDelete({
    _id: message._id,
    ...getDemoDataFilter(user),
  });
  await emitToEligibleChatSockets('messageDeleted', message._id.toString(), new Date(), undefined, getTeamChatRoom(user));

  return {
    status: 200,
    deletedId: message._id.toString(),
  };
};

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    let user = await User.findById(decoded.id)
      .select('name role status canAccessChat chatJoinedAt profilePhotoUrl isDemo email');
    if (!user || user.status?.toLowerCase() === 'blocked') {
      return next(new Error('Not authorized'));
    }
    if (hasTeamChatAccess(user)) {
      user = await ensurePendingChatJoinedAt(user);
    }
    if (!user) return next(new Error('Not authorized'));

    socket.data.userId = user._id.toString();
    socket.data.chatUser = getSocketUser(user);
    return next();
  } catch (error) {
    return next(new Error('Not authorized'));
  }
});

// Socket logic
io.on('connection', async (socket) => {
  let user;
  try {
    user = await User.findById(socket.data.userId)
      .select('name role status canAccessChat chatJoinedAt profilePhotoUrl isDemo email');
  } catch (error) {
    console.error('Socket connection setup error:', error);
    socket.disconnect(true);
    return;
  }
  if (!user || user.status?.toLowerCase() === 'blocked') {
    socket.disconnect(true);
    return;
  }

  await socket.join(`user:${user._id}`);
  if (hasTeamChatAccess(user)) await socket.join(getTeamChatRoom(user));
  await socket.join(user.isDemo === true || user.email?.endsWith('@demo.com') ? 'demo-support' : 'main-support');
  await socket.join(user.isDemo === true || user.email?.endsWith('@demo.com') ? 'demo-workspace' : 'main-workspace');
  console.log(`User connected: ${socket.id}`);

  socket.on('sendMessage', async (data) => {
    try {
      const sender = await getCurrentChatUser(socket);
      if (!sender || typeof data?.text !== 'string' || !data.text.trim()) return;

      if (isDemoUser(sender)) {
        await cleanupStaleDemoSandbox();
        await removeExpiredDemoChatMessages();
        const visitorMessageCount = await Message.countDocuments(demoVisitorMessageFilter);
        if (visitorMessageCount >= DEMO_VISITOR_MESSAGE_LIMIT) {
          socket.emit('demoMessageLimitReached', {
            message: `Demo workspaces allow up to ${DEMO_VISITOR_MESSAGE_LIMIT} visitor-created chat messages at a time.`,
          });
          return;
        }
      }

      const newMessage = await Message.create({
        user: sender._id,
        isDemo: isDemoUser(sender),
        isSeeded: false,
        name: sender.name,
        text: data.text.trim()
      });
      if (isDemoUser(sender)) await markDemoSandboxModified(sender);

      await emitToEligibleChatSockets('receiveMessage', {
        _id: newMessage._id,
        user: newMessage.user,
        name: newMessage.name,
        profilePhotoUrl: sender?.profilePhotoUrl || '',
        role: sender?.role || '',
        status: sender?.status,
        text: newMessage.text,
        content: newMessage.text,
        senderId: sender._id.toString(),
        senderName: sender.name,
        senderRole: sender.role || '',
        isDemo: isDemoUser(sender),
        isSeeded: false,
        clientMessageId: newMessage.clientMessageId || '',
        createdAt: newMessage.createdAt,
        timestamp: newMessage.createdAt
      }, newMessage.createdAt, undefined, getTeamChatRoom(sender));
      await notifyMentionedUsers(sender, newMessage.text);
    } catch (error) {
      console.error("Message save error:", error);
    }
  });

  socket.on('deleteMessage', async ({ messageId } = {}) => {
    try {
      const sender = await getCurrentChatUser(socket);
      if (!sender) return;
      await deleteChatMessageForUser(sender, messageId);
    } catch (error) {
      console.error("Message delete error:", error);
    }
  });

  socket.on('typing', async () => {
    try {
      const sender = await getCurrentChatUser(socket);
      if (sender) {
        await emitToEligibleChatSockets('userTyping', sender.name, new Date(), socket.id, getTeamChatRoom(sender));
      }
    } catch (error) {
      console.error("Typing notification error:", error);
    }
  });

  socket.on('stopTyping', async () => {
    try {
      const sender = await getCurrentChatUser(socket);
      if (sender) {
        await emitToEligibleChatSockets('userStopTyping', null, new Date(), socket.id, getTeamChatRoom(sender));
      }
    } catch (error) {
      console.error("Typing notification error:", error);
    }
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
  });
});

// Attach io to app so controllers can access it
app.set('io', io);

// Middleware
app.use(cors({
  origin: function(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true
})); // Allow cross-origin requests (e.g., from our React frontend)
app.use(express.json()); // Allow parsing of incoming JSON payloads
app.use('/api', apiLimiter); // Apply general API rate limiting to all /api endpoints

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/user', userRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/team', require('./routes/teamRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/chat', require('./routes/chatRoutes'));

// Simple message fetch API strictly for chat initialization
app.get('/api/messages', protect, teamChatAccess, async (req, res) => {
  try {
    const isDemo = isDemoUser(req.user);
    if (isDemo) {
      await cleanupStaleDemoSandbox();
      await removeExpiredDemoChatMessages();
    }
    const demoUserIds = !isDemo
      ? await User.find({ $or: [{ isDemo: true }, { email: /@demo\.com$/i }] }).distinct('_id')
      : [];
    // Limits payload conservatively; for real users match both isDemo: false and legacy docs missing isDemo.
    const query = isDemo
      ? { isDemo: true }
      : {
          isDemo: { $ne: true },
          ...(demoUserIds.length ? { user: { $nin: demoUserIds } } : {}),
        };
    if (!isDemo && req.user.role?.toLowerCase() !== 'admin' && req.user.chatJoinedAt) {
      query.createdAt = { $gte: req.user.chatJoinedAt };
    }
    // Filter messages created after user's chatClearedAt (per-user clear)
    if (!isDemo && req.user.chatClearedAt) {
      const clearedAt = new Date(req.user.chatClearedAt);
      if (query.createdAt) {
        // Merge with existing createdAt filter (e.g., chatJoinedAt)
        const existingGte = query.createdAt.$gte;
        query.createdAt = { $gte: new Date(Math.max(existingGte.getTime(), clearedAt.getTime())) };
      } else {
        query.createdAt = { $gte: clearedAt };
      }
    }
    const messages = await Message.find(query)
      .populate('user', 'profilePhotoUrl role status isDemo email')
      .sort({ createdAt: -1 })
      .limit(100);
    const filteredMessages = isDemo
      ? messages
      : messages.filter((message) => !isDemoUser(message.user));
    res.status(200).json(filteredMessages.reverse().map((message) => {
      const senderId = (message.user?._id || message.user || '').toString();
      return {
        _id: message._id,
        user: message.user?._id || message.user || null,
        name: message.name,
        profilePhotoUrl: message.user?.profilePhotoUrl || '',
        role: message.user?.role || '',
        status: message.user?.status,
        senderId,
        senderName: message.name,
        senderRole: message.user?.role || '',
        text: message.text,
        content: message.text,
        isDemo: message.isDemo === true,
        isSeeded: message.isSeeded === true,
        clientMessageId: message.clientMessageId || '',
        createdAt: message.createdAt,
        timestamp: message.createdAt,
      };
    }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/messages', protect, teamChatAccess, async (req, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) return res.status(400).json({ message: 'Message text is required.' });
    const demo = isDemoUser(req.user);
    if (demo) {
      await cleanupStaleDemoSandbox();
      await removeExpiredDemoChatMessages();
      if (req.body?.clientMessageId) {
        const existing = await Message.findOne({ isDemo: true, clientMessageId: req.body.clientMessageId });
        if (existing) return res.status(200).json({
          _id: existing._id,
          clientMessageId: existing.clientMessageId,
          senderId: existing.user.toString(),
          senderName: existing.name,
          senderRole: req.user.role || '',
          user: existing.user,
          name: existing.name,
          role: req.user.role || '',
          text: existing.text,
          content: existing.text,
          isDemo: true,
          isSeeded: existing.isSeeded === true,
          createdAt: existing.createdAt,
          timestamp: existing.createdAt,
        });
      }
      const visitorMessageCount = await Message.countDocuments(demoVisitorMessageFilter);
      if (visitorMessageCount >= DEMO_VISITOR_MESSAGE_LIMIT) {
        return res.status(429).json({ message: `Demo workspaces allow up to ${DEMO_VISITOR_MESSAGE_LIMIT} visitor-created chat messages at a time.` });
      }
    }

    const created = await Message.create({
      user: req.user._id,
      name: req.user.name,
      text,
      isDemo: demo,
      isSeeded: false,
      clientMessageId: demo ? (req.body.clientMessageId || '') : '',
    });
    if (demo) await markDemoSandboxModified(req.user);
    const payload = {
      _id: created._id,
      clientMessageId: created.clientMessageId,
      senderId: req.user._id.toString(),
      senderName: req.user.name,
      senderRole: req.user.role || '',
      user: req.user._id,
      name: req.user.name,
      profilePhotoUrl: req.user.profilePhotoUrl || '',
      role: req.user.role || '',
      status: req.user.status,
      text: created.text,
      content: created.text,
      isDemo: demo,
      isSeeded: false,
      createdAt: created.createdAt,
      timestamp: created.createdAt,
    };
    await emitToEligibleChatSockets('receiveMessage', payload, created.createdAt, undefined, getTeamChatRoom(req.user));
    await notifyMentionedUsers(req.user, created.text);
    return res.status(201).json(payload);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.delete('/api/messages/:id', protect, teamChatAccess, async (req, res) => {
  try {
    const result = await deleteChatMessageForUser(req.user, req.params.id);
    if (result.error) {
      return res.status(result.status).json({ message: result.error });
    }
    return res.status(200).json({ success: true, deletedId: result.deletedId });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

// Per-user clear chat (like WhatsApp) - updates user's chatClearedAt timestamp
app.patch('/api/chat/clear', protect, teamChatAccess, async (req, res) => {
  try {
    const isDemo = isDemoUser(req.user);
    
    // Update user's chatClearedAt to now
    await User.findByIdAndUpdate(req.user._id, { chatClearedAt: new Date() });
    if (isDemo) await markDemoSandboxModified(req.user);

    res.status(200).json({ 
      message: 'Chat cleared from your view',
      clearedAt: new Date()
    });
  } catch (error) {
    console.error('[clearChatPerUser] Error:', error);
    res.status(500).json({ message: 'Failed to clear chat' });
  }
});

// A simple test route to ensure server is running
app.get('/', (req, res) => {
  res.send('Collaboration App API is running...');
});


// Health check endpoint for UptimeRobot service and frontend cold-start wake ping
app.all("/api/health", (req, res) => {
  res.status(200).json({
    ok: true,
    status: "online",
    message: "TaskPilot backend is running",
  });
});


// Error Middleware 
app.use(notFound);
app.use(errorHandler);

// Set port from environment variable or default to 5000
const PORT = process.env.PORT || 5000;


server.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});
