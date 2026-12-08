const Task = require('../models/Task');
const Message = require('../models/Message');
const User = require('../models/User');
const { restoreSeededDemoTasksAndMessages } = require('./demoSeedData');

const DEMO_VISITOR_TASK_LIMIT = 15;
const DEMO_VISITOR_MESSAGE_LIMIT = 30;
const DEMO_VISITOR_MAX_AGE_MS = 30 * 60 * 1000;
const DEMO_USER_MODIFICATION_MAX_AGE_MS = 20 * 60 * 1000;
const RESETTABLE_DEMO_USER_EMAILS = ['rohit@demo.com', 'priya@demo.com'];

const demoVisitorTaskFilter = { isDemo: true, isSeeded: { $ne: true } };
const demoVisitorMessageFilter = { isDemo: true, isSeeded: { $ne: true } };

const staleSince = () => {
  const cutoff = new Date(Date.now() - DEMO_VISITOR_MAX_AGE_MS);
  return {
    $or: [
      { updatedAt: { $lt: cutoff } },
      { updatedAt: { $exists: false }, createdAt: { $lt: cutoff } },
    ],
  };
};

const expiredDemoUsersFilter = () => {
  const cutoff = new Date(Date.now() - DEMO_USER_MODIFICATION_MAX_AGE_MS);
  return {
    email: { $in: RESETTABLE_DEMO_USER_EMAILS },
    $and: [
      {
        $or: [
          { role: { $ne: 'simpleUser' } },
          { status: { $ne: 'pending' } },
          { canAccessChat: true },
        ],
      },
      {
        $or: [
          { demoModifiedAt: { $lt: cutoff } },
          { demoModifiedAt: { $exists: false }, updatedAt: { $lt: cutoff } },
          { demoModifiedAt: null, updatedAt: { $lt: cutoff } },
          { demoModifiedAt: { $exists: false }, updatedAt: { $exists: false }, createdAt: { $lt: cutoff } },
        ],
      },
    ],
  };
};

let demoUserResetInFlight = null;
const resetExpiredDemoUsers = async () => {
  if (demoUserResetInFlight) return demoUserResetInFlight;

  demoUserResetInFlight = (async () => {
    const expiredUsers = await User.find(expiredDemoUsersFilter()).select('_id email').lean();

    if (!expiredUsers.length) return { usersReset: 0, tasksReassigned: 0 };

    const member = await User.findOne({ email: 'member@demo.com' }).select('_id').lean();
    const expiredIds = expiredUsers.map((user) => user._id);
    const affectedTasks = await Task.find({ isDemo: true, assignedTo: { $in: expiredIds } });
    let tasksReassigned = 0;

    await User.updateMany(
      { _id: { $in: expiredIds } },
      { $set: { role: 'simpleUser', status: 'pending', canAccessChat: false, demoModifiedAt: null } }
    );

    for (const task of affectedTasks) {
      const assigneeIds = task.assignedTo.map((assigneeId) => assigneeId.toString());
      const hasExpiredAssignee = expiredIds.some((userId) => assigneeIds.includes(userId.toString()));
      const remainingAssignees = task.assignedTo.filter(
        (assigneeId) => !expiredIds.some((userId) => userId.equals(assigneeId))
      );
      if (hasExpiredAssignee && member && !remainingAssignees.some((id) => id.equals(member._id))) {
        remainingAssignees.push(member._id);
      }
      task.assignedTo = remainingAssignees;
      await task.save();
      tasksReassigned += 1;
    }

    return { usersReset: expiredUsers.length, tasksReassigned };
  })();

  try {
    return await demoUserResetInFlight;
  } finally {
    demoUserResetInFlight = null;
  }
};

const resetDemoSandbox = async () => {
  // Remove visitor records first, then remove tagged defaults so edited/deleted defaults can be restored.
  await Promise.all([
    Task.deleteMany(demoVisitorTaskFilter),
    Message.deleteMany(demoVisitorMessageFilter),
    Task.deleteMany({ isDemo: true, isSeeded: true }),
    Message.deleteMany({ isDemo: true, isSeeded: true }),
  ]);
  const restored = await restoreSeededDemoTasksAndMessages();
  await resetExpiredDemoUsers();
  return restored;
};

let cleanupInFlight = null;
const cleanupStaleDemoSandbox = async () => {
  if (cleanupInFlight) return cleanupInFlight;

  cleanupInFlight = (async () => {
    const [staleTask, staleMessage, stalePendingDemoUser] = await Promise.all([
      Task.exists({ ...demoVisitorTaskFilter, ...staleSince() }),
      Message.exists({ ...demoVisitorMessageFilter, ...staleSince() }),
      User.exists(expiredDemoUsersFilter()),
    ]);

    if (!staleTask && !staleMessage && !stalePendingDemoUser) {
      return { reset: false };
    }

    const restored = await resetDemoSandbox();
    return { reset: true, ...restored };
  })();

  try {
    return await cleanupInFlight;
  } finally {
    cleanupInFlight = null;
  }
};

module.exports = {
  DEMO_VISITOR_TASK_LIMIT,
  DEMO_VISITOR_MESSAGE_LIMIT,
  demoVisitorTaskFilter,
  demoVisitorMessageFilter,
  resetExpiredDemoUsers,
  ensureDemoUsersReset: resetExpiredDemoUsers,
  cleanupStaleDemoSandbox,
};
