const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const Task = require('./models/Task');
const Message = require('./models/Message');
const Chat = require('./models/Chat');
const ContactMessage = require('./models/ContactMessage');
const { DEMO_SEED_VERSION, restoreSeededDemoTasksAndMessages } = require('./services/demoSeedData');
const { restoreSeededDemoSupportTickets } = require('./services/demoSupportSeedData');

dotenv.config();

const DEMO_PASSWORD = 'Demo@1234';
const userData = [
  ['Demo Admin', 'admin@demo.com', 'admin', 'active', true],
  ['Demo Member', 'member@demo.com', 'member', 'active', true],
  ['Rohit Sharma', 'rohit@demo.com', 'simpleUser', 'pending', false],
];

async function seedDemo() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/collab-app');
    const demoUsers = [];
    for (const [name, email, role, status, canAccessChat] of userData) {
      const storedUser = await User.collection.findOne({ email });
      if (storedUser && storedUser.isDemo !== true && storedUser.isDemo !== undefined) {
        throw new Error(`Refusing to modify non-demo account ${email}.`);
      }
      const user = storedUser ? await User.findById(storedUser._id) : new User({ email });
      user.name = name;
      user.password = DEMO_PASSWORD;
      user.role = role;
      user.status = status;
      user.isApproved = status === 'active';
      user.isDemo = true;
      user.isDefaultDemo = true;
      user.canAccessChat = canAccessChat;
      if (email === 'admin@demo.com') user.demoSeedVersion = DEMO_SEED_VERSION;
      user.purpose = '';
      await user.save();
      demoUsers.push(user);
    }

    await User.updateMany(
      { isDemo: true, email: { $nin: userData.map(([, email]) => email) } },
      { $set: { isDefaultDemo: false } }
    );

    // Reset only explicitly tagged demo records. Real records are never touched.
    await Promise.all([
      Task.deleteMany({ isDemo: true }),
      Message.deleteMany({ isDemo: true }),
      Chat.deleteMany({ isDemo: true }),
      ContactMessage.deleteMany({ isDemo: true }),
    ]);
    await User.deleteMany({ isDemo: true, isDefaultDemo: { $ne: true } });

    await restoreSeededDemoTasksAndMessages();
    await restoreSeededDemoSupportTickets();

    console.log('Demo workspace seeded. Demo users use password Demo@1234.');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedDemo();
