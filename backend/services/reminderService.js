// backend/services/reminderService.js
const { Op } = require('sequelize');
const db = require('../models');
const audit = require('../utils/audit');
const logger = require('../utils/logger');
const socketService = require('./socketService');

// Lead times in minutes: 24h and 2h before the appointment start.
const APPOINTMENT_LEAD_MINUTES = [1440, 120];
const PATIENT_ROOM = (id) => `patient-${id}`;

class ReminderService {
  // ---------- generation ----------
  /**
   * Create reminder rows for upcoming appointments. Idempotent — the
   * unique index (`unique_reminder_source`) guarantees no duplicates.
   */
  async generateForUpcomingAppointments() {
    const now = new Date();
    const horizon = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const fromDate = now.toISOString().split('T')[0];
    const toDate = horizon.toISOString().split('T')[0];

    const appointments = await db.Appointment.findAll({
      where: {
        status: { [Op.in]: ['pending', 'queued'] },
        appointment_date: { [Op.gte]: fromDate, [Op.lte]: toDate },
      },
      attributes: ['id', 'patient_id', 'office', 'appointment_date', 'time_slot'],
    });

    let created = 0;
    for (const appt of appointments) {
      const startAt = this._appointmentStart(appt);
      if (!startAt || startAt <= now || startAt > horizon) continue;

      for (const leadMinutes of APPOINTMENT_LEAD_MINUTES) {
        const scheduledFor = new Date(startAt.getTime() - leadMinutes * 60 * 1000);
        if (scheduledFor <= now) continue;

        const hours = Math.round(leadMinutes / 60);
        const title =
          leadMinutes >= 1440
            ? 'Appointment tomorrow'
            : `Appointment in ${hours} hour${hours === 1 ? '' : 's'}`;
        const body =
          `You have a ${appt.office} appointment on ${appt.appointment_date} at ${appt.time_slot}.`;

        try {
          const [, wasCreated] = await db.Reminder.findOrCreate({
            where: {
              patient_id: appt.patient_id,
              type: 'appointment',
              ref_type: 'appointment',
              ref_id: appt.id,
              scheduled_for: scheduledFor,
            },
            defaults: { title, body, status: 'pending', channel: 'in_app' },
          });
          if (wasCreated) created++;
        } catch (err) {
          if (err.name !== 'SequelizeUniqueConstraintError') {
            logger.error('[reminderService] findOrCreate failed', { err: err.message });
          }
        }
      }
    }
    return created;
  }

  _appointmentStart(appt) {
    try {
      const datePart =
        typeof appt.appointment_date === 'string'
          ? appt.appointment_date
          : appt.appointment_date.toISOString().split('T')[0];
      return new Date(`${datePart}T${appt.time_slot || '00:00:00'}`);
    } catch {
      return null;
    }
  }

  // ---------- dispatch ----------
  /**
   * Deliver due reminders. In-app only for MVP; SMS/email are future work
   * but the `channel` column is already in place.
   */
  async dispatchDue() {
    const now = new Date();
    const due = await db.Reminder.findAll({
      where: { status: 'pending', scheduled_for: { [Op.lte]: now } },
      order: [['scheduled_for', 'ASC']],
      limit: 200,
    });

    let sent = 0;
    for (const r of due) {
      try {
        if (r.channel === 'in_app') {
          socketService.emitToRoom(PATIENT_ROOM(r.patient_id), 'reminder-due', {
            id: r.id,
            type: r.type,
            title: r.title,
            body: r.body,
            scheduled_for: r.scheduled_for,
            patient_id: r.patient_id,
            ref_type: r.ref_type,
            ref_id: r.ref_id,
          });
        } else {
          // TODO: wire SMS / email providers here.
          logger.info('[reminderService] channel not implemented', {
            id: r.id, channel: r.channel,
          });
        }
        await r.update({ status: 'sent', sent_at: new Date() });
        sent++;
      } catch (err) {
        logger.error('[reminderService] dispatch failed', { id: r.id, err: err.message });
        await r.update({ status: 'failed' }).catch(() => {});
      }
    }
    return sent;
  }

  // ---------- patient ----------
  async listForPatient(patientId, { includeDismissed = false } = {}) {
    const where = { patient_id: patientId };
    // Patients only see delivered reminders by default. Pending rows are
    // future-scheduled and shouldn't be spoiled early.
    where.status = includeDismissed
      ? { [Op.in]: ['sent', 'dismissed'] }
      : 'sent';

    return db.Reminder.findAll({
      where,
      order: [['scheduled_for', 'DESC']],
      limit: 100,
    });
  }

  async dismissForPatient(reminderId, patientId) {
    const row = await db.Reminder.findOne({
      where: { id: reminderId, patient_id: patientId },
    });
    if (!row) {
      const err = new Error('Reminder not found');
      err.statusCode = 404;
      throw err;
    }
    if (row.status === 'dismissed') return row.toJSON();
    await row.update({ status: 'dismissed', read_at: new Date() });
    return row.toJSON();
  }

  // ---------- staff ----------
  async listForStaff({ patient_id, status } = {}) {
    const where = {};
    if (patient_id) where.patient_id = patient_id;
    if (status) where.status = status;

    return db.Reminder.findAll({
      where,
      include: [
        { model: db.Patient, as: 'Patient', attributes: ['id', 'patient_facility_code'] },
      ],
      order: [['scheduled_for', 'DESC']],
      limit: 200,
    });
  }

  async createManual(data, actorId, req) {
    const { patient_id, title, body, scheduled_for, type = 'custom', channel = 'in_app' } = data;
    if (!patient_id || !title || !body || !scheduled_for) {
      const err = new Error('patient_id, title, body, and scheduled_for are required');
      err.statusCode = 400;
      throw err;
    }
    const row = await db.Reminder.create({
      patient_id,
      type,
      title: title.trim(),
      body: body.trim(),
      scheduled_for,
      status: 'pending',
      channel,
      created_by: actorId,
    });
    const plain = row.toJSON();

    await audit.write({
      userId: actorId,
      action: 'CREATE',
      entityType: 'Reminder',
      entityId: String(row.id),
      newData: plain,
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent'),
      statusCode: 201,
    });

    return plain;
  }
}

module.exports = new ReminderService();