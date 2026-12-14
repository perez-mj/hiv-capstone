import api from '@/plugins/axios';

const unwrap = (res) => res?.data?.data ?? res?.data;

export default {
  async getMine() {
    const res = await api.get('/reminders/my');
    const payload = unwrap(res);
    return Array.isArray(payload) ? payload : [];
  },
  async dismiss(id) {
    const res = await api.post(`/reminders/my/${id}/dismiss`);
    return unwrap(res);
  },
  async listStaff(params = {}) {
    const res = await api.get('/reminders', { params });
    const payload = unwrap(res);
    return Array.isArray(payload) ? payload : [];
  },
  async createManual(payload) {
    const res = await api.post('/reminders', payload);
    return unwrap(res);
  },
};