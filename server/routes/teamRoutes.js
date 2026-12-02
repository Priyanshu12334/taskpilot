const express = require('express');
const { getTeamMembers } = require('../controllers/teamController');
const { protect, approved } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/', protect, approved, getTeamMembers);

module.exports = router;
