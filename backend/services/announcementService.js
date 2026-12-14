// backend/services/announcementService.js
const { Op } = require('sequelize');
const db = require('../models');
const audit = require('../utils/audit');
const socketService = require('./socketService');

const PATIENTS_ROOM = 'announcements-patients';
const STAFF_ROOM = 'announcements-staff';

class AnnouncementService {
  // ---------- reads ----------
  async listAdmin({ audience, office, is_active, priority, search, page = 1, limit = 50 } = {}) {
    const where = {};
    if (audience) where.audience = audience;
    if (office) where.office = office;
    if (priority) where.priority = priority;
    if (is_active !== undefined && is_active !== null && is_active !== '') {
      where.is_active = is_active === true || is_active === 'true' || is_active === '1';
    }
    if (search) {
      const s = `%${search}%`;
      where[Op.or] = [{ title: { [Op.like]: s } }, { body: { [Op.like]: s } }];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));

    const { count, rows } = await db.Announcement.findAndCountAll({
      where,
      include: [{ model: db.User, as: 'Creator', attributes: ['id', 'username'] }],
      order: [['created_at', 'DESC']],
      limit: limitNum,
      offset: (pageNum - 1) * limitNum,
    });

    return {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum) || 1,
      data: rows,
    };
  }

  async listForPatients() {
    const now = new Date();
    return db.Announcement.findAll({
      where: {
        is_active: true,
        audience: { [Op.in]: ['all', 'patients'] },
        publish_at: { [Op.lte]: now },
        [Op.or]: [{ expires_at: null }, { expires_at: { [Op.gt]: now } }],
      },
      order: db.Announcement.ORDER_BY_PRIORITY,
    });
  }

  async listForStaff() {
    const now = new Date();
    return db.Announcement.findAll({
      where: {
        is_active: true,
        audience: { [Op.in]: ['all', 'staff', 'office'] },
        publish_at: { [Op.lte]: now },
        [Op.or]: [{ expires_at: null }, { expires_at: { [Op.gt]: now } }],
      },
      order: db.Announcement.ORDER_BY_PRIORITY,
    });
  }

  async getById(id) {
    const row = await db.Announcement.findByPk(id, {
      include: [{ model: db.User, as: 'Creator', attributes: ['id', 'username'] }],
    });
    if (!row) {
      const err = new Error(`Announcement ${id} not found`);
      err.statusCode = 404;
      throw err;
    }
    return row;
  }

  // ---------- writes ----------
  async create(data, actorId, req) {
    const { title, body, audience, office, priority, publish_at, expires_at, is_active } = data;

    if (!title || !body) {
      const err = new Error('Both "title" and "body" are required');
      err.statusCode = 400;
      throw err;
    }
    if (audience === 'office' && !office) {
      const err = new Error('An office is required when audience is "office"');
      err.statusCode = 400;
      throw err;
    }

    const row = await db.Announcement.create({
      title: title.trim(),
      body: body.trim(),
      audience: audience || 'all',
      office: audience === 'office' ? office : null,
      priority: priority || 'info',
      publish_at: publish_at || new Date(),
      expires_at: expires_at || null,
      is_active: is_active !== undefined ? !!is_active : true,
      created_by: actorId,
    });
    const plain = row.toJSON();

    await audit.write({
      userId: actorId,
      action: 'CREATE',
      entityType: 'Announcement',
      entityId: String(row.id),
      newData: plain,
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent'),
      statusCode: 201,
    });

    this._broadcastCreated(plain);
    return plain;
  }

  async update(id, data, actorId, req) {
    const row = await this.getById(id);
    const oldData = row.toJSON();

    const patch = {};
    if (data.title !== undefined) patch.title = data.title.trim();
    if (data.body !== undefined) patch.body = data.body.trim();
    if (data.audience !== undefined) patch.audience = data.audience;
    if (data.priority !== undefined) patch.priority = data.priority;
    if (data.publish_at !== undefined) patch.publish_at = data.publish_at;
    if (data.expires_at !== undefined) patch.expires_at = data.expires_at;
    if (data.is_active !== undefined) patch.is_active = !!data.is_active;

    if (data.audience !== undefined || data.office !== undefined) {
      const nextAudience = data.audience !== undefined ? data.audience : row.audience;
      patch.office = nextAudience === 'office' ? (data.office ?? row.office) : null;
      if (nextAudience === 'office' && !patch.office) {
        const err = new Error('An office is required when audience is "office"');
        err.statusCode = 400;
        throw err;
      }
    }

    await row.update(patch);
    const newData = row.toJSON();

    await audit.write({
      userId: actorId,
      action: 'UPDATE',
      entityType: 'Announcement',
      entityId: String(row.id),
      oldData,
      newData,
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent'),
    });

    this._broadcastUpdated(oldData, newData);
    return newData;
  }

  async delete(id, actorId, req) {
    const row = await this.getById(id);
    const oldData = row.toJSON();
    await row.destroy();

    await audit.write({
      userId: actorId,
      action: 'DELETE',
      entityType: 'Announcement',
      entityId: String(id),
      oldData,
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent'),
    });

    this._broadcastDeleted(oldData);
    return { success: true, message: `Announcement ${id} deleted` };
  }

  async toggle(id, actorId, req) {
    const row = await this.getById(id);
    const oldData = row.toJSON();
    await row.update({ is_active: !row.is_active });
    const newData = row.toJSON();

    await audit.write({
      userId: actorId,
      action: 'UPDATE',
      entityType: 'Announcement',
      entityId: String(row.id),
      oldData: { is_active: oldData.is_active },
      newData: { is_active: newData.is_active },
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent'),
    });

    this._broadcastUpdated(oldData, newData);
    return newData;
  }

  // ---------- broadcast ----------
  _audienceRooms(audience) {
    // 'all' → both; 'patients' → patient room; 'staff'/'office' → staff room
    if (audience === 'all') return [PATIENTS_ROOM, STAFF_ROOM];
    if (audience === 'patients') return [PATIENTS_ROOM];
    if (audience === 'staff' || audience === 'office') return [STAFF_ROOM];
    return [];
  }

  _broadcastCreated(plain) {
    for (const room of this._audienceRooms(plain.audience)) {
      socketService.emit(room, 'announcement-created', plain);
    }
  }

  _broadcastUpdated(oldPlain, newPlain) {
    // Notify both old and new audiences so clients can drop entries they
    // are no longer eligible to see.
    const rooms = new Set([
      ...this._audienceRooms(oldPlain.audience),
      ...this._audienceRooms(newPlain.audience),
    ]);
    for (const room of rooms) {
      socketService.emit(room, 'announcement-updated', newPlain);
    }
  }

  _broadcastDeleted(oldPlain) {
    for (const room of this._audienceRooms(oldPlain.audience)) {
      socketService.emit(room, 'announcement-deleted', { id: oldPlain.id });
    }
  }
}

module.exports = new AnnouncementService();