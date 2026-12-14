import { defineStore } from 'pinia';
import api from '@/plugins/axios';
import socketService from '@/services/socketService';
import { useAuthStore } from '@/stores/authStore';

const SEEN_KEY = (userId) => `announcements_seen_${userId}`;

const loadSeenIds = (userId) => {
  if (!userId) return [];
  try { return JSON.parse(localStorage.getItem(SEEN_KEY(userId)) || '[]'); }
  catch { return []; }
};
const saveSeenIds = (userId, ids) => {
  if (!userId) return;
  try { localStorage.setItem(SEEN_KEY(userId), JSON.stringify(ids)); }
  catch { /* quota */ }
};

const isVisibleForRole = (a, role) => {
  if (!a?.is_active) return false;
  const now = Date.now();
  if (a.publish_at && new Date(a.publish_at).getTime() > now) return false;
  if (a.expires_at && new Date(a.expires_at).getTime() <= now) return false;
  if (role === 'patient') return ['all', 'patients'].includes(a.audience);
  if (role === 'staff' || role === 'admin') return ['all', 'staff', 'office'].includes(a.audience);
  return false;
};

export const useNotificationStore = defineStore('notifications', {
  state: () => ({
    announcements: [],
    reminders: [],
    seenAnnouncementIds: [],
    loadingAnnouncements: false,
    loadingReminders: false,
    initialized: false,
    _socketBound: false,
  }),

  getters: {
    activeAnnouncements: (state) => {
      const now = Date.now();
      return state.announcements.filter((a) => {
        if (!a.is_active) return false;
        if (a.publish_at && new Date(a.publish_at).getTime() > now) return false;
        if (a.expires_at && new Date(a.expires_at).getTime() <= now) return false;
        return true;
      });
    },
    unreadAnnouncements() {
      const seen = new Set(this.seenAnnouncementIds);
      return this.activeAnnouncements.filter((a) => !seen.has(a.id));
    },
    activeReminders: (state) =>
      state.reminders.filter((r) => r.status === 'sent' && !r._dismissed),
    unreadCount() {
      return this.unreadAnnouncements.length + this.activeReminders.length;
    },
  },

  actions: {
    // ---------- data ----------
    async loadAnnouncements() {
      this.loadingAnnouncements = true;
      try {
        const { data } = await api.get('/announcements/me');
        const payload = data?.data ?? data ?? [];
        this.announcements = Array.isArray(payload) ? payload : [];
      } catch (err) {
        console.error('[notificationStore] loadAnnouncements failed:', err.message);
      } finally {
        this.loadingAnnouncements = false;
      }
    },

    async loadReminders() {
      const auth = useAuthStore();
      if (auth.userRole !== 'patient') { this.reminders = []; return; }
      this.loadingReminders = true;
      try {
        const { data } = await api.get('/reminders/my');
        const payload = data?.data ?? data ?? [];
        this.reminders = Array.isArray(payload) ? payload : [];
      } catch (err) {
        console.error('[notificationStore] loadReminders failed:', err.message);
      } finally {
        this.loadingReminders = false;
      }
    },

    // ---------- patient actions ----------
    async dismissReminder(id) {
      const r = this.reminders.find((x) => x.id === id);
      if (r) r._dismissed = true; // optimistic
      try {
        await api.post(`/reminders/my/${id}/dismiss`);
        if (r) r.status = 'dismissed';
      } catch (err) {
        if (r) r._dismissed = false;
        console.error('[notificationStore] dismissReminder failed:', err.message);
      }
    },

    markAnnouncementSeen(id) {
      if (this.seenAnnouncementIds.includes(id)) return;
      this.seenAnnouncementIds.push(id);
      const auth = useAuthStore();
      saveSeenIds(auth.user?.id, this.seenAnnouncementIds);
    },

    markAllAnnouncementsSeen() {
      const ids = this.activeAnnouncements.map((a) => a.id);
      const merged = [...new Set([...this.seenAnnouncementIds, ...ids])];
      this.seenAnnouncementIds = merged;
      const auth = useAuthStore();
      saveSeenIds(auth.user?.id, merged);
    },

    // ---------- socket ----------
    _clearSocketHandlers() {
      ['announcement-created', 'announcement-updated', 'announcement-deleted', 'reminder-due']
        .forEach((ev) => socketService.off(ev));
    },

    initSocketListeners() {
      if (this._socketBound) return;
      this._socketBound = true;

      const auth = useAuthStore();
      const userRole = auth.userRole;

      socketService.connect();
      socketService.joinAnnouncements();

      socketService.on('announcement-created', (a) => {
        if (!isVisibleForRole(a, userRole)) return;
        const idx = this.announcements.findIndex((x) => x.id === a.id);
        if (idx === -1) this.announcements.unshift(a);
        else this.announcements.splice(idx, 1, a);
      });

      socketService.on('announcement-updated', (a) => {
        if (!isVisibleForRole(a, userRole)) {
          this.announcements = this.announcements.filter((x) => x.id !== a.id);
          return;
        }
        const idx = this.announcements.findIndex((x) => x.id === a.id);
        if (idx === -1) this.announcements.unshift(a);
        else this.announcements.splice(idx, 1, a);
      });

      socketService.on('announcement-deleted', ({ id }) => {
        this.announcements = this.announcements.filter((x) => x.id !== id);
      });

      if (userRole === 'patient') {
        api.get('/patients/me')
          .then(({ data }) => {
            if (data?.id) socketService.joinPatientRoom(data.id);
          })
          .catch(() => {});

        socketService.on('reminder-due', (r) => {
          const idx = this.reminders.findIndex((x) => x.id === r.id);
          const next = { ...r, status: 'sent', _dismissed: false };
          if (idx === -1) this.reminders.unshift(next);
          else this.reminders.splice(idx, 1, next);
        });
      }
    },

    async initialize() {
      if (this.initialized) return;
      this.initialized = true;
      const auth = useAuthStore();
      this.seenAnnouncementIds = loadSeenIds(auth.user?.id);
      await Promise.all([this.loadAnnouncements(), this.loadReminders()]);
      this.initSocketListeners();
    },

    reset() {
      this._clearSocketHandlers();
      this.announcements = [];
      this.reminders = [];
      this.seenAnnouncementIds = [];
      this.initialized = false;
      this._socketBound = false;
      socketService.leavePatientRoom();
    },
  },
});