import api from '@/plugins/axios';

const ADMIN_BASE = '/admin/announcements';
const PUBLIC_BASE = '/announcements';

const unwrap = (res) => res?.data?.data ?? res?.data;

export default {
  // Visible-to-me (patients + staff)
  async getMine() {
    const res = await api.get(`${PUBLIC_BASE}/me`);
    const payload = unwrap(res);
    return Array.isArray(payload) ? payload : [];
  },

  // Admin CRUD
  async list(params = {}) {
    const res = await api.get(ADMIN_BASE, { params });
    return {
      items: res?.data?.data ?? [],
      total: res?.data?.total ?? 0,
      page: res?.data?.page ?? 1,
      totalPages: res?.data?.totalPages ?? 1,
    };
  },
  async create(payload) {
    const res = await api.post(ADMIN_BASE, payload);
    return unwrap(res);
  },
  async update(id, payload) {
    const res = await api.put(`${ADMIN_BASE}/${id}`, payload);
    return unwrap(res);
  },
  async delete(id) {
    const res = await api.delete(`${ADMIN_BASE}/${id}`);
    return res?.data ?? { success: true };
  },
  async toggle(id) {
    const res = await api.patch(`${ADMIN_BASE}/${id}/toggle`);
    return unwrap(res);
  },
};