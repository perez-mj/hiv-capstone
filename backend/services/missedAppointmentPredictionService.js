// backend/services/missedAppointmentPredictionService.js
const { Op } = require('sequelize');
const db = require('../models');
const logger = require('../utils/logger');

const CONSULTATION_NAME_PATTERN = /consultation/i;

class MissedAppointmentPredictionService {
  isConsultationTransactionType(transactionType) {
    if (!transactionType) return false;
    return CONSULTATION_NAME_PATTERN.test(transactionType.name || '');
  }

  toDateString(value) {
    if (!value) return null;
    if (typeof value === 'string') return value.slice(0, 10);

    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  }

  addDays(dateStr, days) {
    const d = new Date(`${dateStr}T00:00:00`);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  appointmentStart(appointment) {
    const dateStr = this.toDateString(appointment.appointment_date);
    const timeStr = appointment.time_slot || '00:00:00';

    if (!dateStr) return null;

    const start = new Date(`${dateStr}T${timeStr}`);
    return Number.isNaN(start.getTime()) ? null : start;
  }

  riskLevelFromScore(score) {
    if (score >= 60) return 'high';
    if (score >= 30) return 'medium';
    return 'low';
  }

  recommendedActionFromLevel(level) {
    if (level === 'high') {
      return 'Call the patient and send an appointment reminder.';
    }
    if (level === 'medium') {
      return 'Send an appointment reminder and monitor confirmation.';
    }
    return 'No immediate action required.';
  }

  async computeRiskForAppointment(appointment) {
    let transactionType = appointment.TransactionType;

    if (!transactionType && appointment.transaction_type_id) {
      transactionType = await db.TransactionType.findByPk(
        appointment.transaction_type_id
      );
    }

    const dateStr = this.toDateString(appointment.appointment_date);
    const startAt = this.appointmentStart(appointment);
    const now = new Date();

    const hoursUntil = startAt
      ? Math.round(((startAt.getTime() - now.getTime()) / 3600000) * 100) / 100
      : 0;

    const createdAt = appointment.created_at
      ? new Date(appointment.created_at)
      : null;

    const leadTimeDays =
      createdAt && startAt
        ? Math.max(0, Math.floor((startAt.getTime() - createdAt.getTime()) / 86400000))
        : 0;

    const priorNoShowCount = await db.Appointment.count({
      where: {
        patient_id: appointment.patient_id,
        status: 'no-show',
        id: { [Op.ne]: appointment.id },
        appointment_date: { [Op.lte]: dateStr },
      },
    });

    const priorCancelledCount = await db.Appointment.count({
      where: {
        patient_id: appointment.patient_id,
        status: 'cancelled',
        id: { [Op.ne]: appointment.id },
        appointment_date: { [Op.lte]: dateStr },
      },
    });

    const remindersSent = await db.Reminder.count({
      where: {
        patient_id: appointment.patient_id,
        type: 'appointment',
        ref_type: 'appointment',
        ref_id: appointment.id,
        status: { [Op.in]: ['sent', 'dismissed'] },
      },
    });

    const transactionTypeName = transactionType?.name || '';
    const isConsultation = this.isConsultationTransactionType(transactionType);

    let score = 0;
    const factors = {
      priorNoShowCount,
      priorCancelledCount,
      remindersSent,
      leadTimeDays,
      hoursUntil,
      transactionTypeName,
      isConsultation,
      office: appointment.office,
      appointmentDate: dateStr,
      timeSlot: appointment.time_slot,
    };

    // Prior no-shows are the strongest signal.
    score += Math.min(priorNoShowCount * 25, 50);

    // Prior cancellations are a weaker signal.
    score += Math.min(priorCancelledCount * 5, 15);

    // Long lead time increases risk.
    if (leadTimeDays > 14) score += 10;
    if (leadTimeDays > 21) score += 5;

    // No reminder sent close to the appointment.
    if (hoursUntil >= 0 && hoursUntil <= 24 && remindersSent === 0) {
      score += 20;
    } else if (hoursUntil > 24 && hoursUntil <= 48 && remindersSent === 0) {
      score += 10;
    }

    score = Math.max(0, Math.min(100, score));

    const riskLevel = this.riskLevelFromScore(score);
    const recommendedAction = this.recommendedActionFromLevel(riskLevel);

    const payload = {
      appointment_id: appointment.id,
      risk_score: score,
      risk_level: riskLevel,
      factors,
      recommended_action: recommendedAction,
      predicted_at: new Date(),
    };

    let row = await db.AppointmentRiskPrediction.findOne({
      where: { appointment_id: appointment.id },
    });

    if (row) {
      await row.update(payload);
    } else {
      row = await db.AppointmentRiskPrediction.create(payload);
    }

    return {
      ...payload,
      id: row.id,
    };
  }

  async listAtRisk(options = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const from = options.from || today;
  const to = options.to || this.addDays(today, 30);

  const where = {
    status: 'pending',
    appointment_date: { [Op.gte]: from, [Op.lte]: to },
  };

  if (options.office) {
    where.office = options.office;
  }

  // Optional narrowing: only consultation-named transaction types.
  // Off by default so every pending appointment is a candidate.
  const consultationOnly =
    options.consultationOnly === true || options.consultationOnly === 'true';

  if (consultationOnly) {
    const transactionTypes = await db.TransactionType.findAll({
      where: { is_active: true },
      attributes: ['id', 'name', 'office'],
    });

    const consultationTypeIds = transactionTypes
      .filter((t) => this.isConsultationTransactionType(t))
      .map((t) => t.id);

    if (!consultationTypeIds.length) return [];

    where.transaction_type_id = { [Op.in]: consultationTypeIds };
  }

  const appointments = await db.Appointment.findAll({
    where,
    include: [
      {
        model: db.Patient,
        as: 'Patient',
        attributes: ['id', 'first_name', 'last_name', 'contact_number'],
      },
      {
        model: db.TransactionType,
        as: 'TransactionType',
        attributes: ['id', 'name', 'office', 'color_code'],
      },
    ],
    order: [
      ['appointment_date', 'ASC'],
      ['time_slot', 'ASC'],
    ],
    limit: Number(options.limit) || 500,
  });

  const results = [];

  for (const appointment of appointments) {
    try {
      const prediction = await this.computeRiskForAppointment(appointment);

      if (options.level && prediction.risk_level !== options.level) {
        continue;
      }

      results.push({
        appointmentId: appointment.id,
        patientId: appointment.patient_id,
        Patient: appointment.Patient,
        appointmentDate: this.toDateString(appointment.appointment_date),
        timeSlot: appointment.time_slot,
        office: appointment.office,
        status: appointment.status,
        TransactionType: appointment.TransactionType,
        riskScore: Number(prediction.risk_score),
        riskLevel: prediction.risk_level,
        factors: prediction.factors,
        recommendedAction: prediction.recommended_action,
        predictedAt: prediction.predicted_at,
      });
    } catch (err) {
      logger.error('[missedAppointmentPrediction] failed for appointment', {
        appointmentId: appointment.id,
        err: err.message,
      });
    }
  }

  return results;
}

  async getForAppointment(appointmentId) {
    const appointment = await db.Appointment.findByPk(appointmentId, {
      include: [
        {
          model: db.Patient,
          as: 'Patient',
          attributes: ['id', 'first_name', 'last_name', 'contact_number'],
        },
        {
          model: db.TransactionType,
          as: 'TransactionType',
          attributes: ['id', 'name', 'office', 'color_code'],
        },
      ],
    });

    if (!appointment) {
      const err = new Error('Appointment not found');
      err.statusCode = 404;
      throw err;
    }

    const prediction = await this.computeRiskForAppointment(appointment);

    return {
      appointmentId: appointment.id,
      patientId: appointment.patient_id,
      Patient: appointment.Patient,
      appointmentDate: this.toDateString(appointment.appointment_date),
      timeSlot: appointment.time_slot,
      office: appointment.office,
      status: appointment.status,
      TransactionType: appointment.TransactionType,
      riskScore: Number(prediction.risk_score),
      riskLevel: prediction.risk_level,
      factors: prediction.factors,
      recommendedAction: prediction.recommended_action,
      predictedAt: prediction.predicted_at,
    };
  }

  async recompute(options = {}) {
    const results = await this.listAtRisk({
      ...options,
      level: undefined,
    });

    return {
      recomputed: results.length,
      items: results,
    };
  }
}

module.exports = new MissedAppointmentPredictionService();