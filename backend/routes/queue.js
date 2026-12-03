// backend/routes/queue.js
const express = require('express');
const router = express.Router();

const auth = require('../middleware/auth');
const { roleCheck, officeCheck } = require('../middleware/roleCheck');
const queueService = require('../services/queueService');
const socketService = require('../services/socketService');

router.get(
  '/:office/state',
  auth,
  roleCheck('staff', 'admin'),
  officeCheck(['testing', 'treatment']),
  async (req, res) => {
    try {
      const { office } = req.params;
      const date =
        req.query.date || new Date().toISOString().split('T')[0];

      const state = await queueService.getQueueState(office, date);

      res.json(state);
    } catch (error) {
      console.error('Get queue state error:', error);
      res.status(500).json({ error: error.message });
    }
  }
);

router.post(
  '/:office/add',
  auth,
  roleCheck('staff', 'admin'),
  officeCheck(['testing', 'treatment']),
  async (req, res) => {
    try {
      const { office } = req.params;
      const { patient_id, appointment_id } = req.body;
      const date =
        req.query.date || new Date().toISOString().split('T')[0];

      const result = await queueService.addToQueue(
        office,
        date,
        patient_id,
        appointment_id
      );

      if (result.success) {
        socketService.emitQueueUpdated(office, result);
      }

      res.json(result);
    } catch (error) {
      console.error('Add to queue error:', error);
      res.status(500).json({ error: error.message });
    }
  }
);

router.post(
  '/:office/next',
  auth,
  roleCheck('staff', 'admin'),
  officeCheck(['testing', 'treatment']),
  async (req, res) => {
    try {
      const { office } = req.params;
      const date =
        req.query.date || new Date().toISOString().split('T')[0];

      const result = await queueService.callNext(office, date);

      if (result.success) {
        socketService.emitNextCalled(office, result);
      }

      res.json(result);
    } catch (error) {
      console.error('Call next queue entry error:', error);
      res.status(500).json({ error: error.message });
    }
  }
);

router.post(
  '/:office/skip',
  auth,
  roleCheck('staff', 'admin'),
  officeCheck(['testing', 'treatment']),
  async (req, res) => {
    try {
      const { office } = req.params;
      const { reason } = req.body;
      const date =
        req.query.date || new Date().toISOString().split('T')[0];

      const result = await queueService.skipCurrent(
        office,
        date,
        reason
      );

      if (result.success) {
        socketService.emitQueueUpdated(office, result);
      }

      res.json(result);
    } catch (error) {
      console.error('Skip current queue entry error:', error);
      res.status(500).json({ error: error.message });
    }
  }
);

router.post(
  '/:office/complete-current',
  auth,
  roleCheck('staff', 'admin'),
  officeCheck(['testing', 'treatment']),
  async (req, res) => {
    try {
      const { office } = req.params;
      const date =
        req.query.date || new Date().toISOString().split('T')[0];

      const result = await queueService.completeCurrent(
        office,
        date
      );

      if (result.success) {
        socketService.emitQueueUpdated(office, result);
      }

      res.json(result);
    } catch (error) {
      console.error('Complete current queue entry error:', error);
      res.status(500).json({ error: error.message });
    }
  }
);

router.post(
  '/:office/noshow',
  auth,
  roleCheck('staff', 'admin'),
  officeCheck(['testing', 'treatment']),
  async (req, res) => {
    try {
      const { office } = req.params;
      const { queue_entry_id } = req.body;
      const date =
        req.query.date || new Date().toISOString().split('T')[0];

      const result = await queueService.markNoShow(
        office,
        date,
        queue_entry_id
      );

      if (result.success) {
        socketService.emitQueueUpdated(office, result);
      }

      res.json(result);
    } catch (error) {
      console.error('Mark queue entry as no-show error:', error);
      res.status(500).json({ error: error.message });
    }
  }
);

router.delete(
  '/:office/reset',
  auth,
  roleCheck('admin'),
  async (req, res) => {
    try {
      const { office } = req.params;
      const date =
        req.query.date || new Date().toISOString().split('T')[0];

      const result = await queueService.resetQueue(office, date);

      if (result.success) {
        socketService.emitQueueReset(office, result);
      }

      res.json(result);
    } catch (error) {
      console.error('Reset queue error:', error);
      res.status(500).json({ error: error.message });
    }
  }
);

module.exports = router;
