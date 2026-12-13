const ADMIN_ID = 'demo-admin-local';
const MEMBER_ID = 'demo-member-local';
const ROHIT_ID = 'demo-rohit-local';
export const DEMO_CHAT_STORAGE_KEY = 'taskpilot_demo_messages';
export const DEMO_DELETED_CHAT_STORAGE_KEY = 'taskpilot_demo_deleted_messages';
export const DEMO_CHAT_CLEARED_AT_KEY = 'taskpilot_demo_chat_cleared_at';
export const DEMO_CHAT_TTL_MS = 12 * 60 * 1000;
export const DEMO_SEED_VERSION = 'v2_2027';
const seedUsers = () => [
  { _id: ADMIN_ID, name: 'Demo Admin', email: 'admin@demo.com', role: 'admin', status: 'active', isApproved: true, isDemo: true, isDefaultDemo: true, canAccessChat: true },
  { _id: MEMBER_ID, name: 'Demo Member', email: 'member@demo.com', role: 'member', status: 'active', isApproved: true, isDemo: true, isDefaultDemo: true, canAccessChat: true },
  { _id: ROHIT_ID, name: 'Rohit Sharma', email: 'rohit@demo.com', role: 'simpleUser', status: 'pending', isApproved: false, isDemo: true, isDefaultDemo: true, canAccessChat: false },
];
const isoDay = days => new Date(Date.now() + days * 86400000).toISOString();
export const seededDemoChatMessages = () => {
  const adminTime = isoDay(-1);
  const memberTime = isoDay(0);
  return [
    { _id: 'demo-message-1', clientMessageId: 'demo-message-1', senderId: ADMIN_ID, senderName: 'Demo Admin', senderRole: 'admin', user: ADMIN_ID, name: 'Demo Admin', role: 'admin', text: 'Hi Demo Member, how is the sprint work progressing? Let me know if anything is blocked.', content: 'Hi Demo Member, how is the sprint work progressing? Let me know if anything is blocked.', isDemo: true, isSeeded: true, createdAt: adminTime, timestamp: adminTime },
    { _id: 'demo-message-2', clientMessageId: 'demo-message-2', senderId: MEMBER_ID, senderName: 'Demo Member', senderRole: 'member', user: MEMBER_ID, name: 'Demo Member', role: 'member', text: 'Going well. The mobile filters are in progress, and I’m wrapping up the QA follow-ups.', content: 'Going well. The mobile filters are in progress, and I’m wrapping up the QA follow-ups.', isDemo: true, isSeeded: true, createdAt: memberTime, timestamp: memberTime },
  ];
};
const normalizeDemoChatMessage = message => {
  const user = message?.user;
  const senderId = String(message?.senderId || user?._id || user || message?.sender?._id || '');
  const senderName = message?.senderName || message?.name || user?.name || message?.sender?.name || 'Demo Member';
  const senderRole = message?.senderRole || message?.role || user?.role || message?.sender?.role || (senderName === 'Demo Admin' ? 'admin' : 'member');
  const text = message?.text ?? message?.content ?? '';
  const rawCreatedAt = message?.createdAt || message?.timestamp;
  const parsedDate = rawCreatedAt ? new Date(rawCreatedAt) : null;
  const createdAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : new Date().toISOString();
  return {
    ...message,
    _id: message?._id || message?.clientMessageId || `demo-message-${Date.now()}-${Math.random()}`,
    clientMessageId: message?.clientMessageId || message?._id,
    senderId,
    senderName,
    senderRole,
    user: senderId,
    name: senderName,
    role: senderRole,
    text,
    content: text,
    isDemo: true,
    isSeeded: message?.isSeeded === true,
    createdAt,
    timestamp: message?.timestamp || createdAt,
  };
};
const getDemoMessageKey = (message) => {
  if (!message) return '';
  return message.isSeeded
    ? `seed:${message.senderName || message.name}:${message.text ?? message.content ?? ''}`
    : String(message.clientMessageId || message._id || '');
};

const readDeletedDemoMessageKeys = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(DEMO_DELETED_CHAT_STORAGE_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
};

const isDemoMessageDeleted = (message, deletedKeys) => {
  if (!message || !deletedKeys || deletedKeys.size === 0) return false;
  const id = message._id != null ? String(message._id) : '';
  const clientId = message.clientMessageId != null ? String(message.clientMessageId) : '';
  const seedKey = message.isSeeded
    ? `seed:${message.senderName || message.name}:${message.text ?? message.content ?? ''}`
    : '';
  return Boolean(
    (id && deletedKeys.has(id))
    || (clientId && deletedKeys.has(clientId))
    || (seedKey && deletedKeys.has(seedKey))
  );
};

export const deleteDemoChatMessage = (messageId, currentMessages = null) => {
  const targetId = String(messageId || '');
  if (!targetId) return currentMessages || readDemoChatMessages();
  const existing = Array.isArray(currentMessages) ? currentMessages : readDemoChatMessages();
  const deletedKeys = readDeletedDemoMessageKeys();
  deletedKeys.add(targetId);

  const matched = existing.find(
    (msg) => String(msg?._id) === targetId || String(msg?.clientMessageId) === targetId
  );
  if (matched) {
    if (matched._id != null) deletedKeys.add(String(matched._id));
    if (matched.clientMessageId != null) deletedKeys.add(String(matched.clientMessageId));
    if (matched.isSeeded) {
      deletedKeys.add(getDemoMessageKey(matched));
    }
  }

  try {
    localStorage.setItem(DEMO_DELETED_CHAT_STORAGE_KEY, JSON.stringify([...deletedKeys]));
  } catch { /* Storage may be unavailable. */ }

  const remaining = existing.filter(
    (msg) => String(msg?._id) !== targetId
      && String(msg?.clientMessageId) !== targetId
      && !isDemoMessageDeleted(msg, deletedKeys)
  );
  try {
    localStorage.setItem(DEMO_CHAT_STORAGE_KEY, JSON.stringify(remaining));
  } catch { /* Storage may be unavailable. */ }
  return remaining;
};

export const mergeDemoChatMessages = (...groups) => {
  const byKey = new Map();
  for (const message of groups.flat()) {
    if (!message) continue;
    const normalized = normalizeDemoChatMessage(message);
    const key = getDemoMessageKey(normalized);
    byKey.set(String(key), { ...(byKey.get(String(key)) || {}), ...normalized });
  }
  return [...byKey.values()].sort((first, second) => new Date(first.createdAt) - new Date(second.createdAt));
};
export const readDemoChatMessages = () => {
  let stored = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(DEMO_CHAT_STORAGE_KEY) || 'null');
    if (Array.isArray(parsed)) stored = parsed;
    else {
      const legacy = JSON.parse(localStorage.getItem('taskpilotDemoData') || 'null');
      if (Array.isArray(legacy?.messages)) stored = legacy.messages;
    }
  } catch { stored = []; }
  const now = Date.now();
  const deletedKeys = readDeletedDemoMessageKeys();
  const clearedAt = readDemoChatClearedAt();
  const fresh = stored.filter(message => {
    if (isDemoMessageDeleted(message, deletedKeys)) return false;
    if (message?.isSeeded === true) return true;
    const raw = message?.createdAt || message?.timestamp;
    const date = raw ? new Date(raw) : null;
    if (!date || Number.isNaN(date.getTime()) || now - date.getTime() > DEMO_CHAT_TTL_MS) return false;
    if (clearedAt && date.getTime() <= clearedAt) return false;
    return true;
  });
  const seeded = seededDemoChatMessages().filter(message => !isDemoMessageDeleted(message, deletedKeys));
  const merged = mergeDemoChatMessages(seeded, fresh);
  try { localStorage.setItem(DEMO_CHAT_STORAGE_KEY, JSON.stringify(merged)); } catch { /* Storage may be unavailable. */ }
  return merged;
};
export const writeDemoChatMessages = messages => {
  const deletedKeys = readDeletedDemoMessageKeys();
  const clearedAt = readDemoChatClearedAt();
  const fresh = (messages || []).filter(message => {
    if (isDemoMessageDeleted(message, deletedKeys)) return false;
    if (message?.isSeeded === true) return true;
    const date = new Date(message?.createdAt || message?.timestamp || '');
    if (Number.isNaN(date.getTime()) || Date.now() - date.getTime() > DEMO_CHAT_TTL_MS) return false;
    if (clearedAt && date.getTime() <= clearedAt) return false;
    return true;
  });
  const seeded = seededDemoChatMessages().filter(message => !isDemoMessageDeleted(message, deletedKeys));
  const merged = mergeDemoChatMessages(seeded, fresh);
  localStorage.setItem(DEMO_CHAT_STORAGE_KEY, JSON.stringify(merged));
  return merged;
};

export const readDemoChatClearedAt = () => {
  try {
    const stored = sessionStorage.getItem(DEMO_CHAT_CLEARED_AT_KEY);
    return stored ? parseInt(stored, 10) : null;
  } catch {
    return null;
  }
};

export const writeDemoChatClearedAt = (timestamp) => {
  try {
    sessionStorage.setItem(DEMO_CHAT_CLEARED_AT_KEY, String(timestamp));
  } catch { /* Storage may be unavailable. */ }
};

export const clearDemoChatClearedAt = () => {
  try {
    sessionStorage.removeItem(DEMO_CHAT_CLEARED_AT_KEY);
  } catch { /* Storage may be unavailable. */ }
};

const emitDemoSandboxReset = () => {
  if (typeof window !== 'undefined') window.setTimeout(() => window.dispatchEvent(new Event('demoSandboxReset')), 0);
};
const seededData = () => {
  const users = seedUsers();
  const definitions = [
    ['Refresh onboarding flow', 'Review the new member setup and polish the first run experience.', 'Completed', '2027-06-15T00:00:00.000Z', [ADMIN_ID, MEMBER_ID]],
    ['Update mobile task filters', 'Make status and assignee filters easier to use on small screens.', 'In Progress', '2027-06-28T00:00:00.000Z', [ADMIN_ID, MEMBER_ID]],
    ['Plan next sprint priorities', 'Draft the shortlist of work for the upcoming sprint planning session.', 'Pending', '2027-07-12T00:00:00.000Z', [ADMIN_ID, MEMBER_ID]],
  ];
  const now = Date.now();
  const tasks = definitions.map(([title, description, status, due, ids], index) => ({
    _id: `demo-task-${index + 1}`, isDemo: true, isSeeded: true, title, description, status,
    user: users[0], assignedBy: users[0], assignedTo: ids.map(id => users.find(user => user._id === id)),
    assignedAt: isoDay(-8), dueDate: new Date(due).toISOString(), createdAt: new Date(now - (3 - index) * 3600000).toISOString(), activityLog: []
  }));
  const supportTickets = [
    { _id: 'demo-support-1', isDemo: true, isSeeded: true, sender: users[1], name: users[1].name, email: users[1].email, role: users[1].role, queryType: 'Technical Issue', subject: 'Task filters on mobile', message: 'Could we keep the selected status filter when returning from a task detail view?', isRead: false, status: 'pending', replies: [], createdAt: isoDay(-2) },
    { _id: 'demo-support-2', isDemo: true, isSeeded: true, sender: users[2], name: users[2].name, email: users[2].email, role: users[2].role, queryType: 'Feedback', subject: 'Team workload overview', message: 'A quick view of completed versus active work helps us plan handoffs. The new workload panel is useful.', isRead: false, status: 'pending', replies: [], createdAt: isoDay(-1) },
  ];
  return { users, tasks, supportTickets, demoResetDeadline: null, demoSeedVersion: DEMO_SEED_VERSION };
};
export const startLocalDemo = role => {
  const data = readDemoData() || seededData();
  const me = data.users.find(user => user.role === role);
  localStorage.setItem('taskpilotDemoData', JSON.stringify(data));
  readDemoChatMessages();
  return { ...me, token: 'demo-local-token', isDemo: true, chatJoinedAt: new Date().toISOString() };
};
export const readDemoData = () => {
  try {
    const data = JSON.parse(localStorage.getItem('taskpilotDemoData') || 'null');
    if (!data) {
      const session = JSON.parse(localStorage.getItem('userInfo') || 'null');
      if (!session?.isDemo) return null;
      const clean = seededData();
      localStorage.setItem('taskpilotDemoData', JSON.stringify(clean));
      return clean;
    }
    const defaultEmails = ['admin@demo.com', 'member@demo.com', 'rohit@demo.com'];
    const hasAllDefaults = defaultEmails
      .every(email => data.users?.some(user => user.email === email && user.isDefaultDemo === true));
    const hasUnexpectedUsers = data.users?.some(user => !defaultEmails.includes(user.email?.toLowerCase()));
    const expectedUsers = [
      ['admin@demo.com', 'admin', 'active'],
      ['member@demo.com', 'member', 'active'],
      ['rohit@demo.com', 'simpleuser', 'pending'],
    ];
    const hasChangedDefaults = expectedUsers.some(([email, role, status]) => {
      const user = data.users?.find(entry => entry.email?.toLowerCase() === email);
      return user?.role?.toLowerCase() !== role || user?.status?.toLowerCase() !== status;
    });
    if (!hasAllDefaults || hasUnexpectedUsers || hasChangedDefaults || !Array.isArray(data.supportTickets) || !Object.prototype.hasOwnProperty.call(data, 'demoResetDeadline')) {
      const clean = seededData();
      localStorage.setItem('taskpilotDemoData', JSON.stringify(clean));
      emitDemoSandboxReset();
      return clean;
    }
    if (data.demoSeedVersion !== DEMO_SEED_VERSION) {
      const cleanSeedTasks = seededData().tasks;
      data.tasks = [...cleanSeedTasks, ...(data.tasks || []).filter(task => task.isSeeded !== true)];
      data.demoSeedVersion = DEMO_SEED_VERSION;
      localStorage.setItem('taskpilotDemoData', JSON.stringify(data));
      emitDemoSandboxReset();
    }
    const hasActiveResetWindow = data.demoResetDeadline && Date.now() <= data.demoResetDeadline;
    const seededTasks = Array.isArray(data.tasks) ? data.tasks.filter(task => task.isSeeded === true) : [];
    const expectedTaskDates = new Map([
      ['Refresh onboarding flow', ['Completed', '2027-06-15T00:00:00.000Z']],
      ['Update mobile task filters', ['In Progress', '2027-06-28T00:00:00.000Z']],
      ['Plan next sprint priorities', ['Pending', '2027-07-12T00:00:00.000Z']],
    ]);
    const seedAssignmentsMatch = seededTasks.length === 3 && seededTasks.every(task => {
      const assignees = Array.isArray(task.assignedTo) ? task.assignedTo : [task.assignedTo];
      const ids = assignees.map(assignee => typeof assignee === 'object' ? assignee?._id : assignee);
      const expected = expectedTaskDates.get(task.title);
      const parsedDueDate = task.dueDate ? new Date(task.dueDate) : null;
      const dueDate = parsedDueDate && !Number.isNaN(parsedDueDate.getTime()) ? parsedDueDate.toISOString() : '';
      return Boolean(expected)
        && task.status === expected[0]
        && dueDate === expected[1]
        && ids.length === 2
        && ids.includes(ADMIN_ID)
        && ids.includes(MEMBER_ID);
    });
    const hasBackendSyncedTasks = seededTasks.some(task => !String(task?._id || '').startsWith('demo-task-'));
    if (!hasActiveResetWindow && !hasBackendSyncedTasks && !seedAssignmentsMatch) {
      const cleanTasks = seededData().tasks;
      data.tasks = [...cleanTasks, ...(data.tasks || []).filter(task => task.isSeeded !== true)];
      localStorage.setItem('taskpilotDemoData', JSON.stringify(data));
    }
    if (data.demoResetDeadline && Date.now() > data.demoResetDeadline) {
      const clean = seededData();
      localStorage.setItem('taskpilotDemoData', JSON.stringify(clean));
      localStorage.removeItem(DEMO_DELETED_CHAT_STORAGE_KEY);
      localStorage.removeItem(DEMO_CHAT_STORAGE_KEY);
      const session = JSON.parse(localStorage.getItem('userInfo') || 'null');
      const defaultUser = clean.users.find(user => user.email === session?.email);
      if (session?.isDemo && defaultUser) localStorage.setItem('userInfo', JSON.stringify({ ...defaultUser, token: session.token, isDemo: true, chatJoinedAt: session.chatJoinedAt }));
      emitDemoSandboxReset();
      return clean;
    }
    return data;
  } catch { return null; }
};
export const markDemoModified = data => {
  const next = data || readDemoData() || seededData();
  if (!next.demoResetDeadline) next.demoResetDeadline = Date.now() + 20 * 60 * 1000;
  localStorage.setItem('taskpilotDemoData', JSON.stringify(next));
  return next;
};
export const ensureDemoDataFresh = () => readDemoData();
