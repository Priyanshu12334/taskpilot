const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('./models/User');
const Task = require('./models/Task');
const Message = require('./models/Message');
const Chat = require('./models/Chat');
const ContactMessage = require('./models/ContactMessage');
const { restoreSeededDemoTasksAndMessages } = require('./services/demoSeedData');

dotenv.config();

const DEMO_PASSWORD = 'Demo@1234';
const userData = [
  ['Demo Admin', 'admin@demo.com', 'admin', 'active', true],
  ['Demo Member', 'member@demo.com', 'member', 'active', true],
  ['Rohan Sharma', 'rohan@demo.com', 'member', 'active', true],
  ['Ananya Verma', 'ananya@demo.com', 'member', 'active', true],
  ['Rohit Sharma', 'rohit@demo.com', 'simpleUser', 'pending', false],
  ['Priya Verma', 'priya@demo.com', 'simpleUser', 'pending', false],
];

const daysFromNow = (days) => new Date(Date.now() + days * 86400000);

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
      user.isDemo = true;
      user.canAccessChat = canAccessChat;
      user.purpose = '';
      await user.save();
      demoUsers.push(user);
    }

    // Reset only explicitly tagged demo records. Real records are never touched.
    await Promise.all([
      Task.deleteMany({ isDemo: true }),
      Message.deleteMany({ isDemo: true }),
      Chat.deleteMany({ isDemo: true }),
      ContactMessage.deleteMany({ isDemo: true }),
    ]);

    const member = demoUsers.find((user) => user.email === 'member@demo.com');
    const rohit = demoUsers.find((user) => user.email === 'rohit@demo.com');
    const priya = demoUsers.find((user) => user.email === 'priya@demo.com');
    await restoreSeededDemoTasksAndMessages();

    const supportTickets = [
      [member, 'Technical Issue', 'Task filters on mobile', 'Could we keep the selected status filter when returning from a task detail view?'],
      [rohit, 'Feedback', 'Team workload overview', 'A quick view of completed versus active work helps us plan handoffs. The new workload panel is useful.'],
      [priya, 'General Query', 'Demo workspace data', 'Can the demo workspace include a few sample support requests for onboarding walkthroughs?'],
    ];
    await ContactMessage.insertMany(supportTickets.map(([sender, queryType, subject, message], index) => ({
      isDemo: true,
      sender: sender._id,
      name: sender.name,
      email: sender.email,
      role: sender.role,
      queryType,
      subject,
      message,
      isRead: index === 1,
      status: index === 1 ? 'resolved' : 'pending',
      createdAt: daysFromNow(-index),
    })));

    console.log('Demo workspace seeded. Demo users use password Demo@1234.');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedDemo();
