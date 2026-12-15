// backend/routes/appointmentPredictions.js
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { roleCheck } = require('../middleware/roleCheck');
const controller = require('../controllers/appointmentPredictionController');

router.use(auth);
router.use(roleCheck('staff', 'admin'));

router.get('/at-risk', controller.listAtRisk);
router.post('/recompute', controller.recompute);
router.get('/:appointmentId', controller.getForAppointment);

module.exports = router;