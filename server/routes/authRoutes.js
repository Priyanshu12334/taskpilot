const express = require('express');
const { registerUser, loginUser, getUserProfile, logoutUser } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { authLimiter, demoAuthLimiter, registerLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/register', registerLimiter, registerUser);
router.post('/login', demoAuthLimiter, authLimiter, loginUser);
router.post('/logout', logoutUser);

// Protect the profile route so only authenticated users can access it
router.get('/profile', protect, getUserProfile);
router.get('/me', protect, getUserProfile);

module.exports = router;
