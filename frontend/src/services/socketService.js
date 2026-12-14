import io from 'socket.io-client';

const RELAY_EVENTS = [
  'queue-updated',
  'next-called',
  'queue-reset',
  'encounter-completed',
  'announcement-created',
  'announcement-updated',
  'announcement-deleted',
  'reminder-due',
];

class SocketService {
  constructor() {
    this.socket = null;
    this.listeners = {};               // queue rooms → true
    this._eventCallbacks = {};
    this.patientRoom = null;
    this.announcementsJoined = false;
  }

  connect() {
    if (this.socket?.connected) return this.socket;
    if (this.socket) { this.socket.connect(); return this.socket; }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000';

    this.socket = io(socketUrl, {
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      withCredentials: true,
      // Read the token on every connect/reconnect attempt.
      auth: (cb) => cb({ token: localStorage.getItem('access_token') || null }),
    });

    this.socket.on('connect', () => {
      console.log('[socket] connected:', this.socket.id);
      // Re-join all intended rooms on every (re)connect.
      Object.keys(this.listeners).forEach((room) => this._join(room));
      if (this.announcementsJoined) this._joinAnnouncements();
      if (this.patientRoom) this._joinPatient(this.patientRoom);
    });

    this.socket.on('connect_error', (err) => {
      console.error('[socket] connect_error:', err.message);
    });
    this.socket.on('disconnect', (reason) => {
      console.log('[socket] disconnected:', reason);
    });
    this.socket.io.engine?.on('upgrade', (t) => {
      console.log('[socket] transport upgraded to:', t.name);
    });

    RELAY_EVENTS.forEach((ev) =>
      this.socket.on(ev, (data) => this.triggerEvent(ev, data))
    );

    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  // ---------- queue rooms ----------
  _join(office) {
    if (this.socket?.connected) this.socket.emit('join-queue', office);
  }
  joinRoom(office) {
    this.listeners[office] = true;
    this._join(office);
  }
  leaveRoom(office) {
    if (this.socket?.connected) this.socket.emit('leave-queue', office);
    delete this.listeners[office];
  }

  // ---------- announcements ----------
  _joinAnnouncements() {
    if (this.socket?.connected) this.socket.emit('join-announcements');
  }
  joinAnnouncements() {
    this.announcementsJoined = true;
    this._joinAnnouncements();
  }

  // ---------- patient room ----------
  _joinPatient(patientId) {
    if (this.socket?.connected) this.socket.emit('join-patient', patientId);
  }
  joinPatientRoom(patientId) {
    this.patientRoom = patientId;
    this._joinPatient(patientId);
  }
  leavePatientRoom() {
    if (this.socket?.connected && this.patientRoom) {
      this.socket.emit('leave-patient', this.patientRoom);
    }
    this.patientRoom = null;
  }

  // ---------- event bus ----------
  on(event, cb) {
    this.connect();
    (this._eventCallbacks[event] ||= []).push(cb);
  }
  off(event, cb) {
    const arr = this._eventCallbacks[event];
    if (!arr) return;
    if (!cb) { delete this._eventCallbacks[event]; return; }
    const i = arr.indexOf(cb);
    if (i > -1) arr.splice(i, 1);
  }
  triggerEvent(event, data) {
    (this._eventCallbacks[event] || []).forEach((cb) => {
      try { cb(data); } catch (e) { console.error(e); }
    });
  }
}

export default new SocketService();