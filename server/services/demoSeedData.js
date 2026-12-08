const User = require('../models/User');
const Task = require('../models/Task');
const Message = require('../models/Message');

const taskDefinitions = [
  ['Refresh onboarding flow', 'Review the new member setup and polish the first run experience.', 'Completed', -2, ['member@demo.com', 'rohan@demo.com']],
  ['Update mobile task filters', 'Make status and assignee filters easier to use on small screens.', 'In Progress', 2, ['member@demo.com']],
  ['Plan next sprint priorities', 'Draft the shortlist of work for the upcoming sprint planning session.', 'Pending', 5, ['member@demo.com', 'ananya@demo.com']],
  ['Close overdue QA follow-ups', 'Verify the remaining regression checks and document any open issues.', 'Pending', -2, ['member@demo.com', 'rohan@demo.com']],
  ['Review support handoff guide', 'Confirm the escalation steps and add current response targets.', 'In Progress', 1, ['member@demo.com', 'ananya@demo.com']],
];

const messageDefinitions = [
  ['admin@demo.com', 'Hi Demo Member, how is the sprint work progressing? Let me know if anything is blocked.'],
  ['member@demo.com', 'Going well. The mobile filters are in progress, and I’m wrapping up the QA follow-ups.'],
];

const daysFromNow = (days) => new Date(Date.now() + days * 86400000);

const restoreSeededDemoTasksAndMessages = async () => {
  const users = await User.find({ email: { $in: [...new Set([
    ...messageDefinitions.map(([email]) => email),
    ...taskDefinitions.flatMap(([, , , , emails]) => emails),
    'admin@demo.com',
  ])] } });
  const usersByEmail = new Map(users.map((user) => [user.email.toLowerCase(), user]));
  const admin = usersByEmail.get('admin@demo.com');
  const member = usersByEmail.get('member@demo.com');
  if (!admin || !member) throw new Error('Demo Admin and Demo Member accounts are required to restore the demo sandbox.');
  const resolveUser = (email) => usersByEmail.get(email) || member;

  const now = Date.now();
  await Task.insertMany(taskDefinitions.map(([title, description, status, dueIn, assigneeEmails], index) => ({
    isDemo: true,
    isSeeded: true,
    user: admin._id,
    assignedBy: admin._id,
    assignedTo: assigneeEmails.map((email) => resolveUser(email)._id),
    assignedAt: daysFromNow(-8),
    title,
    description,
    status,
    dueDate: daysFromNow(dueIn),
    activityLog: [{ action: 'Task created', user: admin.name, userId: admin._id, timestamp: daysFromNow(-8) }],
    createdAt: new Date(now - (taskDefinitions.length - index) * 3600000),
  })));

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

  return { taskCount: taskDefinitions.length, messageCount: messageDefinitions.length };
};

module.exports = { restoreSeededDemoTasksAndMessages };
