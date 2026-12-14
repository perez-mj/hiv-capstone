// backend/controllers/announcementController.js
const announcementService = require('../services/announcementService');

class AnnouncementController {
  // ---------- admin ----------
  async listAdmin(req, res, next) {
    try {
      const result = await announcementService.listAdmin(req.query);
      res.json({ success: true, ...result });
    } catch (err) { next(err); }
  }

  async create(req, res, next) {
    try {
      const row = await announcementService.create(req.body, req.user.id, req);
      res.status(201).json({ success: true, data: row });
    } catch (err) { next(err); }
  }

  async update(req, res, next) {
    try {
      const row = await announcementService.update(req.params.id, req.body, req.user.id, req);
      res.json({ success: true, data: row });
    } catch (err) { next(err); }
  }

  async delete(req, res, next) {
    try {
      const result = await announcementService.delete(req.params.id, req.user.id, req);
      res.json(result);
    } catch (err) { next(err); }
  }

  async toggle(req, res, next) {
    try {
      const row = await announcementService.toggle(req.params.id, req.user.id, req);
      res.json({ success: true, data: row });
    } catch (err) { next(err); }
  }

  // ---------- visible-to-me ----------
  async listForMe(req, res, next) {
    try {
      const rows = req.user.role === 'patient'
        ? await announcementService.listForPatients()
        : await announcementService.listForStaff();
      res.json({ success: true, data: rows });
    } catch (err) { next(err); }
  }
}

module.exports = new AnnouncementController();