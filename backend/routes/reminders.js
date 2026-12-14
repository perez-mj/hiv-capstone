// backend/routes/reminders.js
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { roleCheck } = require('../middleware/roleCheck');
const controller = require('../controllers/reminderController');

router.use(auth);

// ---------- patient self ----------
router.get('/my', controller.listMy);
router.post('/my/:id/dismiss', controller.dismissMy);

// ---------- staff / admin ----------
router.get('/', roleCheck('staff', 'admin'), controller.listStaff);
router.post('/', roleCheck('staff', 'admin'), controller.createManual);

module.exports = router;