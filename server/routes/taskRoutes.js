const express = require('express');
const { createTask, getTasks, getTeamAnalytics, updateTask, deleteTask, getWeeklyActivity, generateTaskDescription, getAiBrief } = require('../controllers/taskController');
const { protect, admin, approved } = require('../middleware/authMiddleware');
const { aiLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

// The "protect" and "approved" middleware ensures no one can post or get tasks without permissions.
router.route('/').post(protect, admin, createTask).get(protect, approved, getTasks);
router.get('/team-analytics', protect, admin, getTeamAnalytics);

// Route to generate AI task description for Admin
router.route('/generate-description').post(protect, admin, aiLimiter, generateTaskDescription);

// Route to fetch task activity count for the last 7 days
router.route('/weekly-activity').get(protect, approved, getWeeklyActivity);

// Route to get AI-powered daily brief (POST with stats, allows demo users)
router.route('/ai-brief').post(protect, approved, aiLimiter, getAiBrief);

// Route parameters (like :id) handle standard modification/deletion loops attached to distinct task _id
router.route('/:id').put(protect, approved, updateTask).delete(protect, admin, deleteTask);

module.exports = router;
