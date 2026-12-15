// frontend/src/services/appointmentPredictionService.js
import api from '@/plugins/axios';

export default {
  async getAtRisk(params = {}) {
    const response = await api.get('/appointment-predictions/at-risk', {
      params,
    });
    return response.data?.data || [];
  },

  async getForAppointment(appointmentId) {
    const response = await api.get(
      `/appointment-predictions/${appointmentId}`
    );
    return response.data?.data || null;
  },

  async recompute(payload = {}) {
    const response = await api.post(
      '/appointment-predictions/recompute',
      payload
    );
    return response.data;
  },
};