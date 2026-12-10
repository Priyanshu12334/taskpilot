import axios from 'axios';
import { readDemoData, readDemoChatMessages, writeDemoChatMessages, mergeDemoChatMessages, deleteDemoChatMessage, markDemoModified } from '../utils/demoSession';

const configuredApiUrl =
  import.meta.env.MODE === 'development'
    ? 'http://localhost:5000'
    : import.meta.env.VITE_API_URL || 'https://taskpilot-server.onrender.com';
const API = configuredApiUrl.replace(/\/+$/, '').replace(/\/api$/i, '');

const api = axios.create({
  baseURL: API + '/api',
  timeout: 75000,
  withCredentials: true,
});

const COLD_START_RETRY_DELAY_MS = 5000;

export const isColdStartError = (error) => {
  if (!error || axios.isCancel(error) || error.code === 'ERR_CANCELED') {
    return false;
  }
  if (!error.response) {
    return true;
  }
  return [502, 503, 504].includes(error.response.status);
};

let hasSentWakePing = false;

export const wakeServer = () => {
  if (hasSentWakePing || typeof fetch === 'undefined') return;
  hasSentWakePing = true;
  fetch(`${API}/api/health`, {
    method: 'GET',
    cache: 'no-store',
  }).catch(() => {});
};

api.interceptors.request.use(
  (config) => {
    const userInfo = localStorage.getItem('userInfo');
    if (userInfo) {
      try {
        const parsed = JSON.parse(userInfo);
        if (parsed?.token) config.headers.Authorization = `Bearer ${parsed.token}`;
        if (parsed?.token === 'demo-local-token' && !config.demoBackend) {
          config.adapter = async request => {
            const data = readDemoData() || { users: [], tasks: [] };
            const path = (request.url || '').replace(/^.*\/api/, '').split('?')[0];
            const method = (request.method || 'get').toLowerCase();
            const body = typeof request.data === 'string' ? JSON.parse(request.data || '{}') : (request.data || {});
            let result = {};
            const startOfToday = () => {
              const today = new Date();
              today.setHours(0, 0, 0, 0);
              return today;
            };
            const isTaskAssignedToUser = (task, targetUserId) => {
              if (!targetUserId) return false;
              const assignees = Array.isArray(task?.assignedTo)
                ? task.assignedTo
                : task?.assignedTo ? [task.assignedTo] : [];
              return assignees.some(member => String(member?._id || member) === String(targetUserId));
            };
            const statsFor = tasks => {
              const today = startOfToday();
              return {
                total: tasks.length,
                pending: tasks.filter(t => t.status === 'Pending').length,
                completed: tasks.filter(t => t.status === 'Completed').length,
                inProgress: tasks.filter(t => t.status === 'In Progress').length,
                overdue: tasks.filter(t => t.status !== 'Completed' && t.dueDate && new Date(t.dueDate) < today).length
              };
            };
            const isActiveApprovedTeamUser = person => ['admin', 'member'].includes(person?.role?.toLowerCase()) && person?.status?.toLowerCase() === 'active' && person?.isApproved !== false;
            if (path === '/tasks' && method === 'get') {
              const me = JSON.parse(localStorage.getItem('userInfo') || '{}');
              const isAdmin = me?.role?.toLowerCase() === 'admin';
              const params = request.params || {};
              const wantsAllTasks = params.scope === 'all';
              let tasks = [...data.tasks];

              if (!wantsAllTasks || !isAdmin) {
                tasks = tasks.filter(task => isTaskAssignedToUser(task, me?._id || me?.id));
              } else if (params.assignedTo) {
                tasks = tasks.filter(task => isTaskAssignedToUser(task, params.assignedTo));
              }

              const stats = statsFor(tasks);
              const today = startOfToday();

              if (params.status && params.status !== 'All') {
                if (params.status === 'Unassigned' && wantsAllTasks && isAdmin) {
                  tasks = tasks.filter(task => (Array.isArray(task.assignedTo) ? task.assignedTo.length === 0 : !task.assignedTo));
                } else if (params.status === 'Overdue') {
                  tasks = tasks.filter(task => task.status !== 'Completed' && task.dueDate && new Date(task.dueDate) < today);
                } else {
                  tasks = tasks.filter(task => task.status === params.status);
                }
              }
              if (params.search) {
                const normalizedSearch = params.search.toLowerCase();
                tasks = tasks.filter(task => {
                  const assignees = Array.isArray(task.assignedTo) ? task.assignedTo : task.assignedTo ? [task.assignedTo] : [];
                  const assigneeText = assignees.map(person => `${person?.name || ''} ${person?.email || ''}`).join(' ');
                  return `${task.title || ''} ${task.description || ''} ${assigneeText}`.toLowerCase().includes(normalizedSearch);
                });
              }
              if (params.sort === 'oldest') {
                tasks.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
              } else {
                tasks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
              }
              const page = Number(params.page || 1), limit = Number(params.limit || 5);
              result = { tasks: tasks.slice((page - 1) * limit, page * limit), stats, totalPages: Math.max(1, Math.ceil(tasks.length / limit)) };
            } else if (path === '/tasks' && method === 'post') {
              const me = JSON.parse(localStorage.getItem('userInfo') || '{}');
              const requestedAssigneeIds = Array.isArray(body.assignedTo)
                ? body.assignedTo
                : body.assignedTo ? [body.assignedTo] : [];
              const task = { ...body, _id: `demo-task-${Date.now()}`, isDemo: true, user: me, assignedBy: me, assignedTo: requestedAssigneeIds.map(id => data.users.find(user => String(user._id) === String(id))).filter(Boolean), createdAt: new Date().toISOString(), dueDate: body.dueDate || new Date().toISOString(), activityLog: [] };
              data.tasks.unshift(task); result = task;
            } else if (path.startsWith('/tasks/') && method === 'put') {
              const id = path.split('/')[2], task = data.tasks.find(item => String(item._id) === String(id));
              if (task) { Object.assign(task, body); if (body.assignedTo !== undefined) task.assignedTo = (Array.isArray(body.assignedTo) ? body.assignedTo : []).map(uid => data.users.find(user => String(user._id) === String(uid))).filter(Boolean); }
              result = task || {};
            } else if (path.startsWith('/tasks/') && method === 'delete') {
              data.tasks = data.tasks.filter(item => String(item._id) !== String(path.split('/')[2])); result = { success: true };
            } else if (path === '/tasks/weekly-activity') {
              const me = JSON.parse(localStorage.getItem('userInfo') || '{}');
              const scopedTasks = data.tasks.filter(task => isTaskAssignedToUser(task, me?._id || me?.id));
              const days = Array.from({ length: 7 }, (_, index) => {
                const date = startOfToday();
                date.setDate(date.getDate() - (6 - index));
                return { date, day: date.toLocaleDateString('en-US', { weekday: 'short' }), count: 0 };
              });
              scopedTasks.forEach(task => {
                const activityDate = task.createdAt ? new Date(task.createdAt) : null;
                if (!activityDate || Number.isNaN(activityDate.getTime())) return;
                const day = days.find(entry => entry.date.toDateString() === activityDate.toDateString());
                if (day) day.count += 1;
              });
              result = days.map(({ day, count }) => ({ day, count }));
            } else if (path === '/tasks/team-analytics') {
              const today = startOfToday();
              result = { stats: statsFor(data.tasks), workload: data.users.filter(isActiveApprovedTeamUser).map(person => {
                const assignedTasks = data.tasks.filter(task => isTaskAssignedToUser(task, person._id));
                const completed = assignedTasks.filter(task => task.status === 'Completed').length;
                return { ...person, assigned: assignedTasks.length, pending: assignedTasks.filter(task => task.status === 'Pending').length, inProgress: assignedTasks.filter(task => task.status === 'In Progress').length, completed, overdue: assignedTasks.filter(task => task.status !== 'Completed' && task.dueDate && new Date(task.dueDate) < today).length, progress: assignedTasks.length ? Math.round(completed / assignedTasks.length * 100) : 0 };
              }) };
            }
            else if (path === '/user/assignable') result = data.users.filter(isActiveApprovedTeamUser);
            else if (path === '/user/all') result = data.users;
            else if (path === '/team') result = data.users.filter(isActiveApprovedTeamUser).map(person => ({ _id: person._id, name: person.name, image: person.profilePhotoUrl || '', role: person.role, status: person.status, isApproved: person.isApproved }));
            else if (/^\/user\/[^/]+\/role$/.test(path) && method === 'patch') {
              const id = path.split('/')[2], target = data.users.find(user => user._id === id);
              if (target) target.role = body.role;
              result = target || {};
            } else if (/^\/user\/[^/]+\/chat-access$/.test(path) && method === 'patch') {
              const id = path.split('/')[2], target = data.users.find(user => user._id === id);
              if (target) target.canAccessChat = body.canAccessChat;
              result = target || {};
            }
            else if (/^\/admin\/(promote-user|block-user|unblock-user)\/[^/]+$/.test(path) && ['put', 'patch'].includes(method)) {
              const [, action, id] = path.match(/^\/admin\/(promote-user|block-user|unblock-user)\/([^/]+)$/) || [];
              const target = data.users.find(user => user._id === id);
              if (target) {
                if (action === 'promote-user') { target.role = 'member'; target.status = 'active'; target.canAccessChat = true; }
                if (action === 'block-user' && target.role?.toLowerCase() !== 'admin') target.status = 'blocked';
                if (action === 'unblock-user') target.status = 'active';
              }
              result = target || {};
            }
            else if (path === '/admin/stats') result = { totalUsers: data.users.length, totalTasks: data.tasks.length };
            else if (path === '/support' && method === 'get') {
              let tickets = [...(data.supportTickets || [])];
              const params = request.params || {};
              if (params.queryType && params.queryType !== 'All') tickets = tickets.filter(ticket => ticket.queryType === params.queryType);
              if (params.status === 'Unread') tickets = tickets.filter(ticket => !ticket.isRead);
              else if (params.status === 'Read') tickets = tickets.filter(ticket => ticket.isRead);
              else if (params.status === 'Resolved') tickets = tickets.filter(ticket => ticket.status === 'resolved');
              else if (params.status === 'Pending') tickets = tickets.filter(ticket => ticket.status === 'pending');
              if (params.search) tickets = tickets.filter(ticket => `${ticket.name} ${ticket.email} ${ticket.subject}`.toLowerCase().includes(params.search.toLowerCase()));
              const allTickets = data.supportTickets || [];
              const page = Number(params.page || 1), limit = Number(params.limit || 10);
              result = { success: true, messages: tickets.slice((page - 1) * limit, page * limit), pages: Math.max(1, Math.ceil(tickets.length / limit)), total: tickets.length, unreadCount: allTickets.filter(ticket => !ticket.isRead).length };
            }
            else if (path === '/support' && method === 'post') {
              const me = JSON.parse(localStorage.getItem('userInfo') || '{}');
              const ticket = { _id: `demo-support-${Date.now()}`, isDemo: true, isSeeded: false, sender: me, name: body.name, email: body.email, role: me.role, queryType: body.queryType || 'General Query', subject: body.subject, message: body.message, isRead: false, status: 'pending', replies: [], createdAt: new Date().toISOString() };
              data.supportTickets.push(ticket); result = { success: true, data: ticket, message: 'Your message has been submitted successfully.' };
            }
            else if (/^\/support\/[^/]+\/reply$/.test(path) && method === 'post') {
              const id = path.split('/')[2], ticket = data.supportTickets.find(item => item._id === id);
              if (ticket) { ticket.replies ||= []; const me = JSON.parse(localStorage.getItem('userInfo') || '{}'); ticket.replies.push({ sender: me._id, name: me.name, role: me.role, message: body.message, createdAt: new Date().toISOString() }); }
              result = { success: Boolean(ticket), data: ticket };
            }
            else if (/^\/support\/[^/]+\/read$/.test(path) && method === 'patch') {
              const ticket = data.supportTickets.find(item => item._id === path.split('/')[2]);
              if (ticket) ticket.isRead = typeof body.isRead === 'boolean' ? body.isRead : true;
              result = { success: Boolean(ticket), data: ticket };
            }
            else if (/^\/support\/[^/]+\/resolve$/.test(path) && method === 'patch') {
              const ticket = data.supportTickets.find(item => item._id === path.split('/')[2]);
              if (ticket) ticket.status = body.status || 'resolved';
              result = { success: Boolean(ticket), data: ticket };
            }
            else if (/^\/support\/[^/]+$/.test(path) && method === 'delete') {
              const id = path.split('/')[2]; data.supportTickets = data.supportTickets.filter(item => item._id !== id); result = { success: true, message: 'Support message deleted successfully' };
            }
            else if (/^\/support\/[^/]+$/.test(path) && method === 'get') {
              const ticket = data.supportTickets.find(item => item._id === path.split('/')[2]); result = { success: Boolean(ticket), data: ticket };
            }
            else if (path === '/messages' && method === 'get') result = readDemoChatMessages();
            else if (path === '/messages' && method === 'post') {
              const me = JSON.parse(localStorage.getItem('userInfo') || '{}');
              const now = new Date().toISOString();
              const clientMessageId = body.clientMessageId || `demo-message-${Date.now()}`;
              const msg = { _id: clientMessageId, clientMessageId, senderId: me._id, senderName: me.name, senderRole: me.role, user: me._id, name: me.name, role: me.role, text: body.text, content: body.text, isDemo: true, isSeeded: false, syncStatus: 'pending', createdAt: now, timestamp: now };
              result = mergeDemoChatMessages(readDemoChatMessages(), [msg]).find(message => message.clientMessageId === clientMessageId);
              writeDemoChatMessages(mergeDemoChatMessages(readDemoChatMessages(), [result]));
            }
            else if (/^\/messages\/[^/]+$/.test(path) && method === 'delete') {
              const deletedId = decodeURIComponent(path.split('/')[2] || '');
              deleteDemoChatMessage(deletedId);
              result = { success: true, deletedId };
            }
            else if (path === '/chat/send' && method === 'post') {
              const me = JSON.parse(localStorage.getItem('userInfo') || '{}');
              data.taskChats ||= {};
              const taskId = String(body.taskId || '');
              const msg = { _id: `demo-taskchat-${Date.now()}`, taskId, sender: me, message: body.message || '', createdAt: new Date().toISOString() };
              (data.taskChats[taskId] ||= []).push(msg);
              result = msg;
            }
            else if (/^\/chat\/[^/]+$/.test(path) && method === 'get') {
              const taskId = decodeURIComponent(path.split('/')[2] || '');
              result = Array.isArray(data.taskChats?.[taskId]) ? data.taskChats[taskId] : [];
            }
            else if (path === '/auth/me') result = JSON.parse(localStorage.getItem('userInfo') || '{}');
            const isDemoMutation = (
              (path === '/tasks' && method === 'post')
              || (/^\/tasks\/[^/]+$/.test(path) && ['put', 'delete'].includes(method))
              || (/^\/user\/[^/]+\/(role|chat-access)$/.test(path) && method === 'patch')
              || (/^\/admin\/(promote-user|block-user|unblock-user)\/[^/]+$/.test(path) && ['put', 'patch'].includes(method))
              || (path === '/messages' && method === 'post')
              || (/^\/messages\/[^/]+$/.test(path) && method === 'delete')
              || (path === '/chat/send' && method === 'post')
              || (path === '/support' && method === 'post')
              || (/^\/support\/[^/]+(?:\/(?:read|resolve|reply))?$/.test(path) && ['patch', 'post', 'delete'].includes(method))
            );
            if (isDemoMutation) markDemoModified(data);
            else localStorage.setItem('taskpilotDemoData', JSON.stringify(data));
            return { data: result, status: 200, statusText: 'OK', headers: {}, config: request, request: {} };
          };
        }
      } catch {
        // Ignore malformed session data; authorization errors are handled below.
      }
    }

    // Prevent stale cached authorization responses.
    config.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    config.headers.Pragma = 'no-cache';
    return config;
  },
  (error) => Promise.reject(error)
);

let isRedirecting = false;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    const method = (config?.method || 'get').toLowerCase();
    const isIdempotent = method === 'get' || method === 'head';
    const isTimeout = error?.code === 'ECONNABORTED';
    const maxRetries = isTimeout ? 2 : 3;
    const canRetryColdStart = Boolean(
      config
      && !config.skipRetry
      && isColdStartError(error)
      && (isIdempotent || !isTimeout)
      && (config._retryCount || 0) < maxRetries
    );

    if (canRetryColdStart) {
      config._retryCount = (config._retryCount || 0) + 1;
      await new Promise((resolve) => setTimeout(resolve, COLD_START_RETRY_DELAY_MS));
      return api(config);
    }

    const isLocalDemo = (() => { try { return JSON.parse(localStorage.getItem('userInfo') || '{}').token === 'demo-local-token'; } catch { return false; } })();
    if (response?.status === 401 && isLocalDemo) return Promise.reject(error);
    if (response?.status === 401 && !isRedirecting) {
      const isPublicRoute = ['/login', '/register', '/'].includes(window.location.pathname);
      localStorage.removeItem('userInfo');
      if (!isPublicRoute) {
        isRedirecting = true;
        window.location.href = '/login?reason=expired';
      }
    }

    if (response?.status === 403) {
      const data = response.data;
      const isBlocked = data.errorCode === 'ACCOUNT_BLOCKED'
        || data.message?.toLowerCase().includes('blocked');

      if (isBlocked && !isRedirecting) {
        isRedirecting = true;
        localStorage.removeItem('userInfo');
        window.location.href = '/login?reason=blocked';
      }
    }

    return Promise.reject(error);
  }
);

export default api;
