// backend/controllers/reminderController.js
const db = require('../models');
const reminderService = require('../services/reminderService');

class ReminderController {
  async listMy(req, res, next) {
    try {
      const patient = await db.Patient.findOne({
        where: { user_id: req.user.id },
        attributes: ['id'],
      });
      if (!patient) return res.status(404).json({ error: 'Patient profile not found' });

      const rows = await reminderService.listForPatient(patient.id, {
        includeDismissed: req.query.include_dismissed === 'true',
      });
      res.json({ success: true, data: rows });
    } catch (err) { next(err); }
  }

  async dismissMy(req, res, next) {
    try {
      const patient = await db.Patient.findOne({
        where: { user_id: req.user.id },
        attributes: ['id'],
      });
      if (!patient) return res.status(404).json({ error: 'Patient profile not found' });

      const row = await reminderService.dismissForPatient(req.params.id, patient.id);
      res.json({ success: true, data: row });
    } catch (err) { next(err); }
  }

  async listStaff(req, res, next) {
    try {
      const rows = await reminderService.listForStaff({
        patient_id: req.query.patient_id,
        status: req.query.status,
      });
      res.json({ success: true, data: rows });
    } catch (err) { next(err); }
  }

  async createManual(req, res, next) {
    try {
      const row = await reminderService.createManual(req.body, req.user.id, req);
      res.status(201).json({ success: true, data: row });
    } catch (err) { next(err); }
  }
}

module.exports = new ReminderController();