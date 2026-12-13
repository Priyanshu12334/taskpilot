const express = require('express');
const router = express.Router();
const { sendMessage, getMessages, clearChat } = require('../controllers/chatController');
const { protect, approved, admin } = require('../middleware/authMiddleware');

// All chat routes are protected and require approval
router.use(protect);
router.use(approved);

router.post('/send', sendMessage);
router.get('/:taskId', getMessages);

// Admin only: Clear all chat messages
router.delete('/clear', admin, clearChat);

module.exports = router;
