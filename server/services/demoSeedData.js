const User = require('../models/User');
const Task = require('../models/Task');
const Message = require('../models/Message');
const DEMO_SEED_VERSION = 'v2_2027';

const taskDefinitions = [
  ['Refresh onboarding flow', 'Review the new member setup and polish the first run experience.', 'Completed', '2027-06-15T00:00:00.000Z', ['admin@demo.com', 'member@demo.com']],
  ['Update mobile task filters', 'Make status and assignee filters easier to use on small screens.', 'In Progress', '2027-06-28T00:00:00.000Z', ['admin@demo.com', 'member@demo.com']],
  ['Plan next sprint priorities', 'Draft the shortlist of work for the upcoming sprint planning session.', 'Pending', '2027-07-12T00:00:00.000Z', ['admin@demo.com', 'member@demo.com']],
];

const messageDefinitions = [
  ['admin@demo.com', 'Hi Demo Member, how is the sprint work progressing? Let me know if anything is blocked.'],
  ['member@demo.com', 'Going well. The mobile filters are in progress, and I’m wrapping up the QA follow-ups.'],
];

const daysFromNow = (days) => new Date(Date.now() + days * 86400000);
const getUsersByEmail = async (emails) => {
  const users = await User.find({ email: { $in: [...new Set(emails)] } });
  return new Map(users.map((user) => [user.email.toLowerCase(), user]));
};

const restoreSeededDemoTasks = async () => {
  const usersByEmail = await getUsersByEmail([
    ...taskDefinitions.flatMap(([, , , , emails]) => emails),
    'admin@demo.com',
  ]);
  const admin = usersByEmail.get('admin@demo.com');
  const member = usersByEmail.get('member@demo.com');
  if (!admin || !member) throw new Error('Demo Admin and Demo Member accounts are required to restore the demo sandbox.');
  const resolveUser = (email) => usersByEmail.get(email) || member;

  const now = Date.now();
  await Task.insertMany(taskDefinitions.map(([title, description, status, dueDate, assigneeEmails], index) => ({
    isDemo: true,
    isSeeded: true,
    user: admin._id,
    assignedBy: admin._id,
    assignedTo: assigneeEmails.map((email) => resolveUser(email)._id),
    assignedAt: daysFromNow(-8),
    title,
    description,
    status,
    dueDate: new Date(dueDate),
    activityLog: [{ action: 'Task created', user: admin.name, userId: admin._id, timestamp: daysFromNow(-8) }],
    createdAt: new Date(now - (taskDefinitions.length - index) * 3600000),
  })));
  return { taskCount: taskDefinitions.length };
};

const restoreSeededDemoMessages = async () => {
  const usersByEmail = await getUsersByEmail(messageDefinitions.map(([email]) => email));
  const member = usersByEmail.get('member@demo.com');
  if (!usersByEmail.get('admin@demo.com') || !member) throw new Error('Demo Admin and Demo Member accounts are required to restore the demo sandbox.');
  const resolveUser = (email) => usersByEmail.get(email) || member;
  const now = Date.now();
  await Message.insertMany(messageDefinitions.map(([email, text], index) => {
    const sender = resolveUser(email);
    return {
      isDemo: true,
      isSeeded: true,
      user: sender._id,
      name: sender.name,
      text,
      createdAt: new Date(now - (messageDefinitions.length - index) * 3600000),
    };
  }));

  return { messageCount: messageDefinitions.length };
};

const restoreSeededDemoTasksAndMessages = async () => {
  const [tasks, messages] = await Promise.all([
    restoreSeededDemoTasks(),
    restoreSeededDemoMessages(),
  ]);
  return { ...tasks, ...messages };
};

module.exports = { DEMO_SEED_VERSION, restoreSeededDemoTasks, restoreSeededDemoMessages, restoreSeededDemoTasksAndMessages };
