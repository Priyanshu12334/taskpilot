const express = require('express');
const {
  submitContactMessage,
  getContactMessageById,
  getContactMessages,
  markContactMessageRead,
  markContactMessageResolved,
  deleteContactMessage
} = require('../controllers/userController');
const { protect, admin } = require('../middleware/authMiddleware');
const { contactLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.route('/')
  .post(protect, contactLimiter, submitContactMessage)
  .get(protect, admin, getContactMessages);
router.get('/:id', protect, admin, getContactMessageById);
router.patch('/:id/read', protect, admin, markContactMessageRead);
router.patch('/:id/resolve', protect, admin, markContactMessageResolved);
router.delete('/:id', protect, admin, deleteContactMessage);

module.exports = router;
