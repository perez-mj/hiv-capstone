// backend/controllers/appointmentPredictionController.js
const predictionService = require('../services/missedAppointmentPredictionService');

exports.listAtRisk = async (req, res, next) => {
  try {
    const data = await predictionService.listAtRisk(req.query);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

exports.getForAppointment = async (req, res, next) => {
  try {
    const data = await predictionService.getForAppointment(
      req.params.appointmentId
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

exports.recompute = async (req, res, next) => {
  try {
    const result = await predictionService.recompute(req.body || {});
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};