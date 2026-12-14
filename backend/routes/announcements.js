// backend/routes/announcements.js
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const controller = require('../controllers/announcementController');

router.use(auth);

// Visible-to-me (patient/staff/admin) — audience filtering happens server-side.
router.get('/me', controller.listForMe);

module.exports = router;