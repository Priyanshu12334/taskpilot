const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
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
const User = require('./models/User');
const { protect, teamChatAccess } = require('./middleware/authMiddleware');
const { isDemoUser, getDemoDataFilter } = require('./utils/demoData');
const {
  DEMO_VISITOR_MESSAGE_LIMIT,
  demoVisitorMessageFilter,
  cleanupStaleDemoSandbox,
  ensureDemoUsersReset,
} = require('./services/demoSandbox');
const {
  TEAM_CHAT_ROOM,
  getTeamChatRoom,
  ensurePendingChatJoinedAt,
  hasTeamChatAccess
} = require('./utils/chatAccess');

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

      await emitToEligibleChatSockets('receiveMessage', {
        _id: newMessage._id,
        user: newMessage.user,
        name: newMessage.name,
        profilePhotoUrl: sender?.profilePhotoUrl || '',
        role: sender?.role || '',
        status: sender?.status,
        text: newMessage.text,
        timestamp: newMessage.createdAt
      }, newMessage.createdAt, undefined, getTeamChatRoom(sender));
    } catch (error) {
      console.error("Message save error:", error);
    }
  });

  socket.on('deleteMessage', async ({ messageId }) => {
    try {
      const sender = await getCurrentChatUser(socket);
      if (!sender) return;

      const message = await Message.findOne({ _id: messageId, isDemo: sender.isDemo === true || sender.email?.endsWith('@demo.com') });
      const isAdmin = sender.role?.toLowerCase() === 'admin';
      const joinedAt = sender.chatJoinedAt;
      const isInVisibleHistory = isAdmin || !joinedAt || message?.createdAt >= joinedAt;
      if (
        message
        && message.user.toString() === sender._id.toString()
        && isInVisibleHistory
      ) {
        await Message.findOneAndDelete({
          _id: messageId,
          ...getDemoDataFilter(sender),
        });
        await emitToEligibleChatSockets('messageDeleted', messageId, new Date(), undefined, getTeamChatRoom(sender));
      }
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
    if (isDemoUser(req.user)) {
      await ensureDemoUsersReset();
      await Message.deleteMany({
        isDemo: true,
        isSeeded: { $ne: true },
        createdAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) },
      });
    }
    // Limits payload conservatively
    const query = { isDemo: isDemoUser(req.user) ? true : { $ne: true } };
    if (req.user.role?.toLowerCase() !== 'admin' && req.user.chatJoinedAt) {
      query.createdAt = { $gte: req.user.chatJoinedAt };
    }
    const messages = await Message.find(query).populate('user', 'profilePhotoUrl role status').sort({ createdAt: -1 }).limit(100);
    res.status(200).json(messages.reverse().map((message) => ({
      _id: message._id,
      user: message.user?._id || message.user,
      name: message.name,
      profilePhotoUrl: message.user?.profilePhotoUrl || '',
      role: message.user?.role || '',
      status: message.user?.status,
      text: message.text,
      createdAt: message.createdAt,
    })));
  } catch (error) {
    res.status(500).json({ message: error.message });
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
