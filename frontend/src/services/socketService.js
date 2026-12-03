// frontend/src/services/socketService.js
import io from 'socket.io-client';

class SocketService {
  constructor() {
    this.socket = null;
    this.listeners = {};        // room -> true (intent, survives reconnects)
    this._eventCallbacks = {};
  }

  connect() {
    if (this.socket?.connected) return this.socket;
    if (this.socket) { this.socket.connect(); return this.socket; }

    // IMPORTANT: use VITE_SOCKET_URL (origin), NOT VITE_API_URL (/api)
    const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000';

    this.socket = io(socketUrl, {
      transports: ['polling', 'websocket'],   // allow upgrade + fallback
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      withCredentials: true,
    });

    this.socket.on('connect', () => {
      console.log('[socket] connected:', this.socket.id);
      // Re-join all intended rooms on every (re)connect
      Object.keys(this.listeners).forEach((room) => this._join(room));
    });

    this.socket.on('connect_error', (err) => {
      console.error('[socket] connect_error:', err.message);
    });

    this.socket.on('disconnect', (reason) => {
      console.log('[socket] disconnected:', reason);
    });

    // Log transport upgrade so you can SEE websocket working
    this.socket.io.engine?.on('upgrade', (t) => {
      console.log('[socket] transport upgraded to:', t.name);
    });

    // Relay server events to internal subscribers
    ['queue-updated', 'next-called', 'queue-reset', 'encounter-completed']
      .forEach((ev) => this.socket.on(ev, (data) => this.triggerEvent(ev, data)));

    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  _join(office) {
    if (this.socket?.connected) {
      this.socket.emit('join-queue', office);
      console.log('[socket] joined queue-', office);
    }
  }

  joinRoom(office) {
    this.listeners[office] = true;   // remember intent
    this._join(office);              // join now if already connected
  }

  leaveRoom(office) {
    if (this.socket?.connected) {
      this.socket.emit('leave-queue', office);
    }
    delete this.listeners[office];
  }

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