// backend/services/reminderScheduler.js
const logger = require('../utils/logger');
const reminderService = require('./reminderService');

const DEFAULT_INTERVAL_MS = 60 * 1000; // 1 minute

class ReminderScheduler {
  constructor() {
    this.timer = null;
    this.running = false;
    this.intervalMs = DEFAULT_INTERVAL_MS;
  }

  start(intervalMs = DEFAULT_INTERVAL_MS) {
    if (this.timer) return this;
    this.intervalMs = intervalMs;

    this.timer = setInterval(() => {
      this.tick().catch((err) => {
        logger.error('[reminderScheduler] tick failed', { err: err.message });
      });
    }, intervalMs);

    // Run once on boot so we don't wait a full interval.
    this.tick().catch((err) => {
      logger.error('[reminderScheduler] initial tick failed', { err: err.message });
    });

    logger.info('[reminderScheduler] started', { intervalMs });
    return this;
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      logger.info('[reminderScheduler] stopped');
    }
  }

  async tick() {
    if (this.running) return; // prevent overlapping runs
    this.running = true;
    try {
      const generated = await reminderService.generateForUpcomingAppointments();
      const dispatched = await reminderService.dispatchDue();
      if (generated || dispatched) {
        logger.info('[reminderScheduler] tick', { generated, dispatched });
      }
    } finally {
      this.running = false;
    }
  }
}

module.exports = new ReminderScheduler();