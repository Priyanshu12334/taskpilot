const Task = require('../models/Task');
const Message = require('../models/Message');
const User = require('../models/User');
const Chat = require('../models/Chat');
const Notification = require('../models/Notification');
const ContactMessage = require('../models/ContactMessage');
const { DEMO_SEED_VERSION, restoreSeededDemoTasks, restoreSeededDemoMessages, restoreSeededDemoTasksAndMessages } = require('./demoSeedData');
const { restoreSeededDemoSupportTickets } = require('./demoSupportSeedData');

const DEMO_VISITOR_TASK_LIMIT = 15;
const DEMO_VISITOR_MESSAGE_LIMIT = 30;
const DEMO_RESET_WINDOW_MS = 20 * 60 * 1000;
const DEFAULT_DEMO_EMAILS = ['admin@demo.com', 'member@demo.com', 'rohit@demo.com'];
const RESETTABLE_DEMO_USER_EMAILS = ['rohit@demo.com'];
const EXTRA_DEMO_USER_FILTER = {
  email: { $nin: DEFAULT_DEMO_EMAILS },
  $or: [{ isDemo: true }, { email: /@demo\.com$/i }],
};
const demoVisitorTaskFilter = { isDemo: true, isSeeded: { $ne: true } };
const demoVisitorMessageFilter = { isDemo: true, isSeeded: { $ne: true } };

// The first mutation in a clean sandbox starts its shared reset window. Further
// mutations do not extend it, so every demo record expires together.
const markDemoSandboxModified = async (user) => {
  if (!user?.isDemo && !user?.email?.toLowerCase()?.endsWith('@demo.com')) return null;
  return User.updateOne(
    { email: 'admin@demo.com', isDemo: true, $or: [{ demoResetStartedAt: null }, { demoResetStartedAt: { $exists: false } }] },
    { $set: { demoResetStartedAt: new Date() } }
  );
};

let resetInFlight = null;
const resetDemoSandbox = async () => {
  await Promise.all([
    Task.deleteMany({ isDemo: true }),
    Message.deleteMany({ isDemo: true }),
    Chat.deleteMany({ isDemo: true }),
    ContactMessage.deleteMany({ isDemo: true, isSeeded: { $ne: true } }),
    ContactMessage.updateMany(
      { isDemo: true, isSeeded: true },
      { $set: { status: 'pending', isRead: false, replies: [] } }
    ),
  ]);
  await ContactMessage.deleteMany({ isDemo: true, email: { $nin: DEFAULT_DEMO_EMAILS } });
  await User.updateMany(
    { email: { $in: DEFAULT_DEMO_EMAILS } },
    { $set: { isDemo: true, isDefaultDemo: true, demoModifiedAt: null, canAccessChat: false } }
  );
  await User.updateOne({ email: 'admin@demo.com' }, { $set: { role: 'admin', status: 'active', isApproved: true, canAccessChat: true, demoResetStartedAt: null, demoSeedVersion: DEMO_SEED_VERSION } });
  await User.updateOne({ email: 'member@demo.com' }, { $set: { role: 'member', status: 'active', isApproved: true, canAccessChat: true } });
  await User.updateMany(
    { email: { $in: RESETTABLE_DEMO_USER_EMAILS } },
    { $set: { role: 'simpleUser', status: 'pending', isApproved: false, canAccessChat: false } }
  );
  // Remove legacy demo accounts so the roster returns to the three defaults.
  await User.updateMany(
    { isDemo: true, email: { $nin: DEFAULT_DEMO_EMAILS } },
    { $set: { isDefaultDemo: false } }
  );
  await User.deleteMany({ isDemo: true, isDefaultDemo: { $ne: true } });
  const defaultUsers = await User.find({ email: { $in: DEFAULT_DEMO_EMAILS } }).select('_id').lean();
  await Notification.deleteMany({ user: { $in: defaultUsers.map(user => user._id) } });
  const restored = await restoreSeededDemoTasksAndMessages();
  await restoreSeededDemoSupportTickets();
  return restored;
};

const resetDemoSandboxIfExpired = async () => {
  if (resetInFlight) return resetInFlight;
  resetInFlight = (async () => {
    await User.updateMany(
      EXTRA_DEMO_USER_FILTER,
      { $set: { isDefaultDemo: false } }
    );
    await User.deleteMany({ ...EXTRA_DEMO_USER_FILTER, isDefaultDemo: { $ne: true } });
    await ContactMessage.deleteMany({ isDemo: true, email: { $nin: DEFAULT_DEMO_EMAILS } });
    await User.updateOne(
      { email: 'admin@demo.com' },
      { $set: { isDemo: true, isDefaultDemo: true, role: 'admin', status: 'active', isApproved: true, canAccessChat: true } }
    );
    await User.updateOne(
      { email: 'member@demo.com' },
      { $set: { isDemo: true, isDefaultDemo: true, role: 'member', status: 'active', isApproved: true, canAccessChat: true } }
    );
    await User.updateOne(
      { email: 'rohit@demo.com' },
      { $set: { isDemo: true, isDefaultDemo: true, role: 'simpleUser', status: 'pending', isApproved: false, canAccessChat: false } }
    );
    const staleBefore = new Date(Date.now() - DEMO_RESET_WINDOW_MS);
    await ContactMessage.deleteMany({
      isDemo: true,
      isSeeded: { $ne: true },
      $or: [
        { updatedAt: { $lt: staleBefore } },
        { updatedAt: { $exists: false }, createdAt: { $lt: staleBefore } },
      ],
    });
    await restoreSeededDemoSupportTickets();
    await User.updateMany(
      {
        email: { $in: DEFAULT_DEMO_EMAILS },
        $or: [{ isDemo: { $ne: true } }, { isDefaultDemo: { $ne: true } }],
      },
      { $set: { isDemo: true, isDefaultDemo: true } }
    );
    const [admin, member] = await Promise.all([
      User.findOne({ email: 'admin@demo.com', isDemo: true }).select('_id demoResetStartedAt demoSeedVersion').lean(),
      User.findOne({ email: 'member@demo.com', isDemo: true }).select('_id').lean(),
    ]);
    const startedAt = admin?.demoResetStartedAt ? new Date(admin.demoResetStartedAt).getTime() : null;
    const expectedTasks = new Map([
      ['Refresh onboarding flow', ['Completed', '2027-06-15T00:00:00.000Z']],
      ['Update mobile task filters', ['In Progress', '2027-06-28T00:00:00.000Z']],
      ['Plan next sprint priorities', ['Pending', '2027-07-12T00:00:00.000Z']],
    ]);
    let seededTasks = await Task.find({ isDemo: true, isSeeded: true }).select('title status dueDate assignedTo').lean();
    const needsSeedVersionMigration = admin?.demoSeedVersion !== DEMO_SEED_VERSION;
    if (needsSeedVersionMigration && admin?._id) {
      const hasAllDefaultTasks = seededTasks.length === expectedTasks.size
        && [...expectedTasks.keys()].every(title => seededTasks.some(task => task.title === title));
      if (hasAllDefaultTasks) {
        await Promise.all([...expectedTasks].map(([title, [, dueDate]]) => Task.updateMany(
          { isDemo: true, isSeeded: true, title },
          { $set: { dueDate: new Date(dueDate) } }
        )));
      } else {
        await Task.deleteMany({ isDemo: true, isSeeded: true });
        await restoreSeededDemoTasks();
      }
      await User.updateOne({ _id: admin._id }, { $set: { demoSeedVersion: DEMO_SEED_VERSION } });
      seededTasks = await Task.find({ isDemo: true, isSeeded: true }).select('title status dueDate assignedTo').lean();
    }
    if (!startedAt && admin?._id && member?._id) {
      const adminId = admin._id.toString();
      const memberId = member._id.toString();
      const seededTasksMatch = seededTasks.length === 3 && seededTasks.every(task => {
        const assigneeIds = (Array.isArray(task.assignedTo) ? task.assignedTo : [task.assignedTo])
          .map(assignee => assignee?.toString());
        const expected = expectedTasks.get(task.title);
        const parsedDueDate = task.dueDate ? new Date(task.dueDate) : null;
        const dueDate = parsedDueDate && !Number.isNaN(parsedDueDate.getTime()) ? parsedDueDate.toISOString() : '';
        return Boolean(expected)
          && task.status === expected[0]
          && dueDate === expected[1]
          && assigneeIds.length === 2
          && assigneeIds.includes(adminId)
          && assigneeIds.includes(memberId);
      });
      if (!seededTasksMatch) {
        await Task.deleteMany({ isDemo: true, isSeeded: true });
        await restoreSeededDemoTasks();
      }
      const seededMessageCount = await Message.countDocuments({ isDemo: true, isSeeded: true });
      if (seededMessageCount === 0) {
        await restoreSeededDemoMessages();
      }
    }
    if (!startedAt || Date.now() <= startedAt + DEMO_RESET_WINDOW_MS) return { reset: false };
    const restored = await resetDemoSandbox();
    return { reset: true, ...restored };
  })();
  try { return await resetInFlight; }
  finally { resetInFlight = null; }
};

const cleanupStaleDemoSandbox = resetDemoSandboxIfExpired;
const resetExpiredDemoUsers = resetDemoSandboxIfExpired;

module.exports = {
  DEMO_VISITOR_TASK_LIMIT,
  DEMO_VISITOR_MESSAGE_LIMIT,
  DEMO_RESET_WINDOW_MS,
  DEFAULT_DEMO_EMAILS,
  demoVisitorTaskFilter,
  demoVisitorMessageFilter,
  markDemoSandboxModified,
  resetDemoSandboxIfExpired,
  resetExpiredDemoUsers,
  ensureDemoUsersReset: resetDemoSandboxIfExpired,
  cleanupStaleDemoSandbox,
};
