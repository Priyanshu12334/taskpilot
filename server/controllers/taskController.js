const taskService = require('../services/taskService');
const Notification = require('../models/Notification');
const User = require('../models/User');
const Task = require('../models/Task');
const mongoose = require('mongoose');
const { getTaskCacheKey, getCache, setCache, clearUserTaskCache, clearUserAiBriefCache } = require('../config/redis');
const { isDemoUser, getDemoDataFilter, getDemoUserFilter } = require('../utils/demoData');
const {
  DEMO_VISITOR_TASK_LIMIT,
  demoVisitorTaskFilter,
  cleanupStaleDemoSandbox,
  markDemoSandboxModified,
} = require('../services/demoSandbox');

const normalizeAssigneeIds = (assignedTo) => {
  const assignees = Array.isArray(assignedTo) ? assignedTo : assignedTo ? [assignedTo] : [];
  return [...new Set(assignees.filter(Boolean).map(assignee => (assignee?._id || assignee).toString()))];
};

const getWorkspaceTaskFilter = async (user) => {
  const demoFilter = getDemoDataFilter(user);
  if (isDemoUser(user)) return demoFilter;

  const demoUserIds = await User.find({
    $or: [
      { isDemo: true },
      { email: /@demo\.com$/i },
    ],
  }).distinct('_id');

  return {
    ...demoFilter,
    assignedTo: { $nin: demoUserIds },
    assignedBy: { $nin: demoUserIds },
    createdBy: { $nin: demoUserIds },
    user: { $nin: demoUserIds },
  };
};

const buildAssigneeSnapshot = async (assigneeIds) => {
  if (!assigneeIds.length) return [];
  const assignedUsers = await User.find({ _id: { $in: assigneeIds } })
      .select('_id name profilePhotoUrl role status isApproved')
    .lean();
  const usersById = new Map(assignedUsers.map(assignedUser => [assignedUser._id.toString(), assignedUser]));
  return assigneeIds
    .map(assigneeId => usersById.get(assigneeId))
    .filter(Boolean)
    .map(assignedUser => ({
      userId: assignedUser._id,
      name: assignedUser.name,
      profilePhotoUrl: assignedUser.profilePhotoUrl || '',
      role: assignedUser.role,
      status: assignedUser.status
    }));
};

const validateAssigneeScope = async (assigneeIds, user) => {
  if (!assigneeIds.length) return true;
  const users = await User.countDocuments({ _id: { $in: assigneeIds }, ...getDemoUserFilter(user) });
  return users === assigneeIds.length;
};

const refreshActivityUserRoles = async (tasks) => {
  const getUserId = (userRef) => {
    if (!userRef) return null;
    const userId = typeof userRef === 'object'
      ? userRef._id?.toString?.() || userRef.toString?.()
      : userRef.toString();
    return userId && /^[a-f\d]{24}$/i.test(userId) ? userId : null;
  };
  const userIds = [...new Set(tasks.flatMap(task => {
    const assignedTo = Array.isArray(task.assignedTo)
      ? task.assignedTo
      : task.assignedTo ? [task.assignedTo] : [];
    return [
      getUserId(task.user),
      getUserId(task.assignedBy),
      ...assignedTo.map(getUserId),
      ...(task.activityLog || []).map(log => getUserId(log.userId))
    ].filter(Boolean);
  }))];
  if (!userIds.length) return tasks;

  const users = await User.find({ _id: { $in: userIds } }).select('_id role status').lean();
  const usersById = new Map(users.map(user => [user._id.toString(), user]));
  const refreshUser = (userRef, includeUnpopulatedRole = false) => {
    const userId = getUserId(userRef);
    const currentUser = userId ? usersById.get(userId) : null;
    if (!currentUser) return userRef;
    if (userRef && typeof userRef === 'object') {
      return { ...userRef, role: currentUser.role, status: currentUser.status };
    }
    return includeUnpopulatedRole
      ? { _id: userId, role: currentUser.role, status: currentUser.status }
      : userRef;
  };
  return tasks.map(task => {
    const activityLog = (task.activityLog || []).map(log => {
      const user = refreshUser(log.userId, true);
      return user === log.userId ? log : { ...log, userId: user };
    });
    return {
      ...task,
      ...(task.user ? { user: refreshUser(task.user) } : {}),
      ...(task.assignedBy ? { assignedBy: refreshUser(task.assignedBy) } : {}),
      ...(task.assignedTo
        ? { assignedTo: Array.isArray(task.assignedTo)
          ? task.assignedTo.map(refreshUser)
          : refreshUser(task.assignedTo) }
        : {}),
      activityLog
    };
  });
};

// Helper to create and emit notification
const createNotification = async (req, userId, message, type = 'assignment') => {
  try {
    const notification = await Notification.create({
      user: userId,
      sender: req.user?._id || null,
      message,
      type
    });
    
    const populated = await Notification.findById(notification._id).populate('sender', 'name role status email profilePhotoUrl').lean();

    // Emit real-time if io is available
    const io = req.app.get('io');
    if (io) {
      io.emit(`notification_${userId}`, populated || notification);
    }
    return populated || notification;
  } catch (error) {
    console.error('Notification creation error:', error);
  }
};

// @desc    Create a new task
// @route   POST /api/tasks
// @access  Private (Logged in users only)
const createTask = async (req, res) => {
  try {
    console.log("--- Task Creation Debug ---");
    console.log("User:", req.user._id, "Role:", req.user.role);
    console.log("Body:", req.body);
    
    const { title, description, status, assignedTo, dueDate } = req.body;

    if (!title) {
      return res.status(400).json({ message: 'Task title is required' });
    }

    if (!dueDate) {
      return res.status(400).json({ message: 'Due date is required' });
    }

    // Create task using service layer
    const assignedToIds = normalizeAssigneeIds(assignedTo);
    if (!await validateAssigneeScope(assignedToIds, req.user)) {
      return res.status(400).json({ message: 'Assignees must belong to your workspace.' });
    }
    if (isDemoUser(req.user)) {
      await cleanupStaleDemoSandbox();
      const visitorTaskCount = await Task.countDocuments(demoVisitorTaskFilter);
      if (visitorTaskCount >= DEMO_VISITOR_TASK_LIMIT) {
        return res.status(429).json({ message: `Demo workspaces allow up to ${DEMO_VISITOR_TASK_LIMIT} visitor-created tasks at a time.` });
      }
    }
    const assignedToSnapshot = await buildAssigneeSnapshot(assignedToIds);
    const task = await taskService.createTask({
      user: req.user._id,
      isDemo: isDemoUser(req.user),
      assignedBy: req.user._id,
      title,
      description,
      status: status || 'Pending',
      assignedTo: assignedToIds,
      dueDate,
      activityLog: [{ 
        action: 'Task created', 
        user: req.user.name, 
        userId: req.user._id,
        assignedTo: assignedToSnapshot,
        timestamp: new Date() 
      }]
    });
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);

    await clearUserTaskCache(req.user._id);
    await clearUserAiBriefCache(req.user._id);
    console.log(`CACHE INVALIDATED: ${req.user._id}`);
    for (const assignedToId of assignedToIds) {
      if (assignedToId !== req.user._id.toString()) {
        await clearUserTaskCache(assignedToId);
        await clearUserAiBriefCache(assignedToId);
        console.log(`CACHE INVALIDATED: ${assignedToId}`);
      }
    }

    res.status(201).json(task);
    const workspace = isDemoUser(req.user) ? 'demo-workspace' : 'main-workspace';
    const io = req.app.get('io');
    if (io) {
      io.to(workspace).emit('taskUpdated', { action: 'created', taskId: task._id.toString() });
      io.to(workspace).emit('taskAnalyticsUpdated');
    }

    // Trigger notification if assigned
    for (const assignedToId of assignedToIds) {
      if (assignedToId === req.user._id.toString()) continue;
      await createNotification(
        req,
        assignedToId,
        `${req.user.name} assigned you a new task: "${title}"`
      );
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all tasks for the logged in user with filtering and pagination
// @route   GET /api/tasks
// @access  Private
const getTasks = async (req, res) => {
  try {
    if (isDemoUser(req.user)) {
      await cleanupStaleDemoSandbox();
    }
    const { page = 1, limit = 5, search = '', status = 'All', sort = 'latest' } = req.query;

    // --- Role-based visibility ---
    const role = req.user.role?.toLowerCase();
    const query = { ...await getWorkspaceTaskFilter(req.user) };
    const isAdmin = role === 'admin';

    const wantsAllTasks = req.query.scope === 'all';
    if (wantsAllTasks && !isAdmin) {
      return res.status(403).json({ message: 'Admin role required to view all tasks.' });
    }
    if (req.query.assignedTo && !wantsAllTasks) {
      return res.status(403).json({ message: 'Admin role required to filter tasks by team member.' });
    }
    if (!wantsAllTasks) query.assignedTo = req.user._id;
    // Admins can opt into the workspace-wide list for Manage Tasks.

    // Keep the role-scoped visibility query separate from list filters so
    // dashboard statistics always represent all tasks visible to this user.
    const visibilityQuery = { ...query };

    if (req.query.assignedTo) {
      if (!mongoose.Types.ObjectId.isValid(req.query.assignedTo)) {
        return res.status(400).json({ message: 'Invalid team member.' });
      }
      const assignee = await User.findOne({
        _id: req.query.assignedTo,
        role: { $in: ['admin', 'member', 'Admin', 'Member'] },
        status: { $ne: 'blocked' },
        ...getDemoUserFilter(req.user),
      }).select('_id');
      if (!assignee) {
        return res.status(404).json({ message: 'Team member not found in your workspace.' });
      }
      query.assignedTo = assignee._id;
    }

    console.log(`[getTasks] User: ${req.user.name} | Role: ${req.user.role} | Base query:`, JSON.stringify(query));

    if (status && status !== 'All') {
      if (status === 'Unassigned' && wantsAllTasks) {
        query.$or = [
          { assignedTo: null },
          { assignedTo: { $exists: false } },
          { assignedTo: { $size: 0 } }
        ];
      } else if (status === 'Overdue') {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        query.status = { $ne: 'Completed' };
        query.dueDate = { $lt: today };
      } else {
        query.status = status;
      }
    }

    if (search) {
      const searchQuery = { $or: [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ] };

      // Also match tasks assigned to users whose name/email contains the search term
      try {
        const assigneeUsers = await User.find({
          role: { $in: ['admin', 'member', 'Admin', 'Member'] },
          status: { $ne: 'blocked' },
          ...getDemoUserFilter(req.user),
          $or: [
            { name: { $regex: search, $options: 'i' } },
            { email: { $regex: search, $options: 'i' } }
          ]
        }).select('_id').lean();
        if (assigneeUsers.length > 0) {
          const assigneeIds = assigneeUsers.map(u => u._id);
          searchQuery.$or.push({ assignedTo: { $in: assigneeIds } });
        }
      } catch {
        // Ignore assignee lookup errors; title/description search still works
      }

      if (query.$or) {
        query.$and = [
          { $or: query.$or },
          searchQuery
        ];
        delete query.$or;
      } else {
        Object.assign(query, searchQuery);
      }
    }

    const sortOption = sort === 'latest' ? { createdAt: -1 } : { createdAt: 1 };
    const skip = (page - 1) * limit;

    // Use a new cache namespace so prior filter-scoped stats are not served
    // until their old entries expire.
    const baseCacheKey = getTaskCacheKey(req.user._id, req.query);
    const cacheKey = !isDemoUser(req.user) && baseCacheKey
      ? `${baseCacheKey}:stats-v8-demo-user-reference-filter`
      : null;
    if (cacheKey) {
      const cachedData = await getCache(cacheKey);
      if (cachedData) {
        console.log('CACHE HIT');
        const tasksWithCurrentRoles = await refreshActivityUserRoles(cachedData.tasks || []);
        return res.status(200).json({ ...cachedData, tasks: tasksWithCurrentRoles });
      } else {
        console.log('CACHE MISS');
      }
    }

    console.log('MONGODB FETCH');
    // Use service layer for DB operations
    const totalMatchingTasks = await taskService.countTasks(query);
    const tasks = await taskService.getTasks(query, sortOption, skip, parseInt(limit));

    // Stats remain independent of status, search, sort, and pagination filters.
    const statsData = await taskService.getTaskStats(visibilityQuery);
    
    // Add overdue count calculation
    const todayForStats = new Date();
    todayForStats.setHours(0, 0, 0, 0);
    const overdueQuery = {
      ...visibilityQuery,
      status: { $ne: 'Completed' },
      dueDate: { $lt: todayForStats }
    };
    const overdue = await taskService.countTasks(overdueQuery);
    
    let total = 0, pending = 0, completed = 0, inProgress = 0;
    statsData.forEach(s => {
      total += s.count;
      if (!s._id) return;
      const status = s._id.toString().trim().toLowerCase();
      if (status === 'pending') pending = s.count;
      if (status === 'completed') completed = s.count;
      if (status === 'in progress') inProgress = s.count;
    });

    const responseData = {
      tasks,
      totalPages: Math.ceil(totalMatchingTasks / limit) || 1,
      currentPage: parseInt(page),
      stats: { total, pending, completed, inProgress, overdue }
    };

    if (cacheKey) {
      await setCache(cacheKey, responseData);
      console.log('CACHE SET');
    }

    res.status(200).json(responseData);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get team-wide task and workload analytics
// @route   GET /api/tasks/team-analytics
// @access  Private/Admin
const getTeamAnalytics = async (req, res) => {
  try {
    if (isDemoUser(req.user)) {
      await cleanupStaleDemoSandbox();
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const taskFilter = await getWorkspaceTaskFilter(req.user);
    const [tasks, teamUsers] = await Promise.all([
      Task.find(taskFilter, 'assignedTo status dueDate').lean(),
      User.find({
        role: { $regex: /^(admin|member)$/i },
        status: 'active',
        isApproved: { $ne: false },
        ...getDemoUserFilter(req.user)
      }).select('_id name email isDemo profilePhotoUrl role status isApproved').lean()
    ]);

    console.info('[taskAnalytics] Loaded workspace data', {
      requestedBy: req.user?._id?.toString(),
      role: req.user?.role,
      tasks: tasks.length,
      teamUsers: teamUsers.length
    });

    const stats = { total: tasks.length, pending: 0, inProgress: 0, completed: 0, overdue: 0 };
    const workloadByUser = new Map(teamUsers.map(member => [member._id.toString(), {
      _id: member._id,
      name: member.name,
      email: member.email,
      isDemo: member.isDemo,
      profilePhotoUrl: member.profilePhotoUrl || '',
      role: member.role,
      assigned: 0,
      pending: 0,
      inProgress: 0,
      completed: 0,
      overdue: 0,
      progress: 0
    }]));

    tasks.forEach(task => {
      const taskStatus = task.status?.toString().trim().toLowerCase();
      if (taskStatus === 'pending') stats.pending += 1;
      if (taskStatus === 'in progress') stats.inProgress += 1;
      if (taskStatus === 'completed') stats.completed += 1;
      const isOverdue = taskStatus !== 'completed' && task.dueDate && new Date(task.dueDate) < today;
      if (isOverdue) stats.overdue += 1;

      const assignedIds = normalizeAssigneeIds(task.assignedTo);
      assignedIds.forEach(assignedId => {
        const member = workloadByUser.get(assignedId);
        if (!member) return;
        member.assigned += 1;
        if (taskStatus === 'pending') member.pending += 1;
        if (taskStatus === 'in progress') member.inProgress += 1;
        if (taskStatus === 'completed') member.completed += 1;
        if (isOverdue) member.overdue += 1;
      });
    });

    const workload = [...workloadByUser.values()]
      .map(member => ({
        ...member,
        progress: member.assigned ? Math.round((member.completed / member.assigned) * 100) : 0
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    console.info('[taskAnalytics] Computed workspace analytics', {
      stats,
      workloadMembers: workload.length,
      assignedMembers: workload.filter(member => member.assigned > 0).length
    });
    res.status(200).json({ stats, workload });
  } catch (error) {
    console.error('[taskAnalytics] Failed to compute team analytics:', error);
    res.status(500).json({ message: 'Failed to load team analytics.' });
  }
};

// @desc    Update a task
// @route   PUT /api/tasks/:id
// @access  Private
const updateTask = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const task = await Task.findOne({ _id: req.params.id, ...getDemoDataFilter(req.user) });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const { title, description, status, assignedTo, dueDate } = req.body;
    const userId = req.user._id.toString();
    const userRole = req.user.role?.toLowerCase();

    const existingAssigneeIds = normalizeAssigneeIds(task.assignedTo);

    const isAdmin = userRole === 'admin';
    const isAssignedUser = existingAssigneeIds.includes(userId);

    console.log(`[updateTask] User: ${req.user.name} | Role: ${userRole} | assignedToIds: ${existingAssigneeIds.join(',')} | isAssigned: ${isAssignedUser}`);

    if (!isAdmin && !isAssignedUser) {
      return res.status(403).json({
        message: 'Access denied. You can only update tasks assigned to you.'
      });
    }

    // Helper to log without duplicates and with limit
    const addLog = (message, metadata = {}) => {
      const lastLog = task.activityLog[task.activityLog.length - 1];
      if (lastLog && lastLog.action === message && metadata.assignedTo === undefined) return; // Prevent duplicate
      
      task.activityLog.push({ action: message, user: req.user.name, userId: req.user._id, ...metadata });
      
      // Limit to last 10 entries for performance
      if (task.activityLog.length > 10) {
        task.activityLog.shift();
      }
    };

    if (isAdmin) {
      // Logic for logging changes
      if (status && status !== task.status) {
        addLog(`Status changed to ${status}`);
        
        // Specialized alert for completions (Admin only notification)
        if (status === 'Completed' && task.status !== 'Completed') {
          const io = req.app.get('io');
          if (io) {
            io.to(isDemoUser(req.user) ? 'demo-workspace' : 'main-workspace').emit('taskCompletedAlert', {
              user: req.user.name,
              userId: req.user._id,
              taskTitle: task.title,
              timestamp: new Date()
            });
          }
        }
      }
      if (dueDate && task.dueDate?.toISOString().split('T')[0] !== dueDate) {
        addLog(`Due date updated to ${dueDate}`);
      }
      if (assignedTo !== undefined) {
        const newAssignedIds = normalizeAssigneeIds(assignedTo);
        if (!await validateAssigneeScope(newAssignedIds, req.user)) {
          return res.status(400).json({ message: 'Assignees must belong to your workspace.' });
        }
        const addedAssigneeIds = newAssignedIds.filter(id => !existingAssigneeIds.includes(id));
        const removedAssigneeIds = existingAssigneeIds.filter(id => !newAssignedIds.includes(id));

        if (addedAssigneeIds.length || removedAssigneeIds.length) {
          const assignedToSnapshot = await buildAssigneeSnapshot(newAssignedIds);
          const assignedNames = assignedToSnapshot.map(assignedUser => assignedUser.name);
          addLog(`Assignees updated: ${assignedNames.join(', ') || 'Unassigned'}`, {
            assignedTo: assignedToSnapshot
          });
          task.assignedBy = req.user._id;
          task.assignedAt = new Date();
        }

        task.assignedTo = newAssignedIds;

        for (const newAssignedId of addedAssigneeIds) {
          if (newAssignedId === userId) continue;
          await createNotification(
            req,
            newAssignedId,
            `${req.user.name} assigned you to task: "${task.title}"`
          );
        }
      }

      // Admin can change everything
      task.title = title || task.title;
      task.description = description !== undefined ? description : task.description;
      task.status = status || task.status;
      task.dueDate = dueDate || task.dueDate;
    } else {
      // Assigned member can only update status
      if (status && status !== task.status) {
        addLog(`Status changed to ${status}`);
      }
      task.status = status || task.status;
    }

    // Save and re-populate so frontend gets full user object back
    await task.save();
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);
    const updatedTask = await taskService.findTaskById(task._id);

    await clearUserTaskCache(req.user._id);
    await clearUserAiBriefCache(req.user._id);
    console.log(`CACHE INVALIDATED: ${req.user._id}`);
    const updatedAssigneeIds = normalizeAssigneeIds(updatedTask.assignedTo);
    for (const assignedToId of new Set([...existingAssigneeIds, ...updatedAssigneeIds])) {
      if (assignedToId !== userId) {
        await clearUserTaskCache(assignedToId);
        await clearUserAiBriefCache(assignedToId);
        console.log(`CACHE INVALIDATED: ${assignedToId}`);
      }
    }

    res.status(200).json(updatedTask);
    const workspace = isDemoUser(req.user) ? 'demo-workspace' : 'main-workspace';
    const io = req.app.get('io');
    if (io) {
      io.to(workspace).emit('taskUpdated', { action: 'updated', taskId: task._id.toString() });
      io.to(workspace).emit('taskAnalyticsUpdated');
    }
  } catch (error) {
    console.error('[updateTask] Error:', error.message);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete a task
// @route   DELETE /api/tasks/:id
// @access  Private
const deleteTask = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const task = await Task.findOne({ _id: req.params.id, ...getDemoDataFilter(req.user) });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    if (req.user.role?.toLowerCase() !== 'admin') {
      return res.status(401).json({ message: 'Not authorized to delete tasks' });
    }

    await Task.deleteOne({ _id: task._id, ...getDemoDataFilter(req.user) });
    if (isDemoUser(req.user)) await markDemoSandboxModified(req.user);
    const workspace = isDemoUser(req.user) ? 'demo-workspace' : 'main-workspace';
    const io = req.app.get('io');
    if (io) {
      io.to(workspace).emit('taskUpdated', { action: 'deleted', taskId: req.params.id });
      io.to(workspace).emit('taskAnalyticsUpdated');
    }
    
    await clearUserTaskCache(req.user._id);
    await clearUserAiBriefCache(req.user._id);
    console.log(`CACHE INVALIDATED: ${req.user._id}`);
    for (const assignedToId of normalizeAssigneeIds(task.assignedTo)) {
      if (assignedToId !== req.user._id.toString()) {
        await clearUserTaskCache(assignedToId);
        await clearUserAiBriefCache(assignedToId);
        console.log(`CACHE INVALIDATED: ${assignedToId}`);
      }
    }

    res.status(200).json({ id: req.params.id, message: 'Task removed' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getWeeklyActivity = async (req, res) => {
  try {
    if (isDemoUser(req.user)) await cleanupStaleDemoSandbox();
    const query = {
      ...await getWorkspaceTaskFilter(req.user),
      assignedTo: req.user._id,
    };

    const tasks = await taskService.getWeeklyActivity(query);

    // Build the 7 days array based on local timezone to match user's perspective
    const result = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const dayVal = String(d.getDate()).padStart(2, '0');
      const dateString = `${year}-${month}-${dayVal}`;
      result.push({
        date: dateString,
        day: dayName,
        count: 0
      });
    }

    // Populate counts matching the same local timezone format
    tasks.forEach(task => {
      const d = new Date(task.createdAt);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const dayVal = String(d.getDate()).padStart(2, '0');
      const taskDateStr = `${year}-${month}-${dayVal}`;
      
      const entry = result.find(r => r.date === taskDateStr);
      if (entry) {
        entry.count++;
      }
    });

    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Generate AI task description using Gemini API
// @route   POST /api/tasks/generate-description
// @access  Private/Admin
const generateTaskDescription = async (req, res) => {
  try {
    const { title, description } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ message: 'Task title is required to generate AI description' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('[generateTaskDescription] ❌ GEMINI_API_KEY environment variable is missing.');
      return res.status(500).json({ 
        message: 'GEMINI_API_KEY is not configured in backend environment variables.' 
      });
    }

    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(apiKey);
    
    const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });

    const prompt = `Task Title: "${title.trim()}"
${description && description.trim() ? `Existing Description / Notes: "${description.trim()}"` : ''}

Instructions:
Generate a SHORT and directly relevant task description based on the task title and existing notes.

Strict Requirements:
- Maximum 40 words.
- 1 to 2 short sentences.
- Do NOT generate Acceptance Criteria.
- Do NOT use bullet points or lists.
- Do NOT add unnecessary details, assumptions, technologies, or extra requirements.
- Do NOT repeat the task title unnecessarily.
- Focus strictly on what needs to be done.
- Keep the description very simple if the title is already clear.
- Never invent requirements that are not implied by the title or existing description.
- Return ONLY plain text description without headings, markdown formatting, or bullet points.

Examples:
Title: "Check and fix bugs of JavaScript file"
Description: "Review the JavaScript file, identify existing bugs, and fix the issues affecting the application."

Title: "Add login API"
Description: "Implement the login API with proper validation and authentication."

Title: "Fix navbar on mobile"
Description: "Fix the mobile navbar layout and ensure navigation works correctly on smaller screens."

Title: "Add dark mode"
Description: "Implement dark mode and apply the theme consistently across the application."`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    let generatedText = response.text();

    if (!generatedText || !generatedText.trim()) {
      return res.status(500).json({ message: 'Empty response returned from Gemini AI' });
    }

    generatedText = generatedText.trim().replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();

    return res.status(200).json({ description: generatedText });
  } catch (error) {
    console.error('[generateTaskDescription] ❌ Gemini API Error:', error);
    
    let userMessage = 'Failed to generate AI description. Please try again.';
    if (error.message?.includes('API_KEY_INVALID') || error.status === 400) {
      userMessage = 'Invalid Gemini API key. Please check GEMINI_API_KEY in server/.env file.';
    } else if (error.message?.includes('RESOURCE_EXHAUSTED') || error.status === 429) {
      userMessage = 'Gemini API rate limit exceeded. Please wait a moment and try again.';
    }

    return res.status(500).json({ message: userMessage, error: error.message });
  }
};

// @desc    Get AI-powered daily brief for user
// @route   POST /api/tasks/ai-brief
// @access  Private
const getAiBrief = async (req, res) => {
  try {
    const { getRedisClient } = require('../config/redis');
    const redis = getRedisClient();
    
    const { myStats } = req.body;

    if (!myStats) {
      return res.status(400).json({ message: 'myStats is required' });
    }

    const cacheKey = `ai_brief_v8:${JSON.stringify(myStats)}`;

    if (redis && redis.isOpen) {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return res.status(200).json({ brief: cached, cached: true });
      }
    }

    // Fetch user's tasks to check due dates for accurate action line
    const taskFilter = await getWorkspaceTaskFilter(req.user);
    const isAdmin = req.user.role?.toLowerCase() === 'admin';
    if (!isAdmin) {
      taskFilter.assignedTo = req.user._id;
    }
    const tasks = await Task.find(taskFilter, 'status dueDate').lean();

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let dueTodayOrOverdue = 0;
    let nearestDueDate = null;
    
    tasks.forEach(task => {
      const status = task.status?.toLowerCase();
      const isPendingOrInProgress = status === 'pending' || status === 'in progress';
      if (task.dueDate && isPendingOrInProgress) {
        const due = new Date(task.dueDate);
        due.setHours(0, 0, 0, 0);
        if (due <= today) {
          dueTodayOrOverdue++;
        } else if (!nearestDueDate || due < nearestDueDate) {
          nearestDueDate = due;
        }
      }
    });

    // Build accurate action sentence server-side for precision
    const phrase = (count, status) => `${count} ${status} ${count === 1 ? 'task' : 'tasks'}`;
    let actionSentence = '';
    if (dueTodayOrOverdue > 0) {
      actionSentence = `Prioritize your ${phrase(dueTodayOrOverdue, 'overdue')} due today or overdue.`;
    } else if (myStats.pending > 0 && myStats.inProgress > 0) {
      actionSentence = `Focus on your ${phrase(myStats.pending, 'pending')} and ${phrase(myStats.inProgress, 'in-progress')}.`;
    } else if (myStats.pending > 0) {
      actionSentence = `Focus on starting your ${phrase(myStats.pending, 'pending')}.`;
    } else if (myStats.inProgress > 0) {
      actionSentence = `Focus on completing your ${phrase(myStats.inProgress, 'in-progress')}.`;
    } else {
      actionSentence = 'All caught up!';
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('[getAiBrief] ❌ GEMINI_API_KEY environment variable is missing.');
      return res.status(500).json({ 
        message: 'GEMINI_API_KEY is not configured in backend environment variables.' 
      });
    }

    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });

    const prompt = `User stats: ${myStats.total} total, ${myStats.completed} completed, ${myStats.inProgress} in progress, ${myStats.pending} pending, ${myStats.overdue} overdue

Only talk about the user's own tasks. Do not mention the team. Use short, simple sentences and digits only (0, 1, 2). Format strictly as 3 bullet points:
- You have ${myStats.total} ${myStats.total === 1 ? 'task' : 'tasks'}.
- Completed: ${myStats.completed}, In progress: ${myStats.inProgress}, Pending: ${myStats.pending}, Overdue: ${myStats.overdue}.
- ${actionSentence}`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    let brief = response.text();

    if (!brief || !brief.trim()) {
      return res.status(500).json({ message: 'Empty response returned from Gemini AI' });
    }

    brief = brief.trim().replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();

    if (redis && redis.isOpen) {
      await redis.set(cacheKey, brief, { EX: 600 });
    }

    return res.status(200).json({ brief, cached: false });
  } catch (error) {
    console.error('[getAiBrief] ❌ Error:', error);
    
    let userMessage = 'Failed to generate AI brief. Please try again.';
    if (error.message?.includes('API_KEY_INVALID') || error.status === 400) {
      userMessage = 'Invalid Gemini API key. Please check GEMINI_API_KEY in server/.env file.';
    } else if (error.message?.includes('RESOURCE_EXHAUSTED') || error.status === 429) {
      userMessage = 'Gemini API rate limit exceeded. Please wait a moment and try again.';
    }

    return res.status(500).json({ message: userMessage, error: error.message });
  }
};

module.exports = { createTask, getTasks, getTeamAnalytics, updateTask, deleteTask, getWeeklyActivity, generateTaskDescription, getAiBrief };
