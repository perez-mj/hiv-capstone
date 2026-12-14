'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const S = Sequelize;
    const id = { type: S.INTEGER, primaryKey: true, autoIncrement: true };
    const ts = {
      created_at: { type: S.DATE, allowNull: false, defaultValue: S.literal('CURRENT_TIMESTAMP') },
      updated_at: { type: S.DATE, allowNull: false, defaultValue: S.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP') },
    };

    // ---------- announcements ----------
    await queryInterface.createTable('announcements', {
      id,
      title: { type: S.STRING(200), allowNull: false },
      body: { type: S.TEXT, allowNull: false },
      audience: {
        type: S.ENUM('all', 'patients', 'staff', 'office'),
        allowNull: false,
        defaultValue: 'all',
      },
      office: { type: S.STRING(20), allowNull: true },
      priority: {
        type: S.ENUM('info', 'warning', 'urgent'),
        allowNull: false,
        defaultValue: 'info',
      },
      publish_at: { type: S.DATE, allowNull: false, defaultValue: S.literal('CURRENT_TIMESTAMP') },
      expires_at: { type: S.DATE, allowNull: true },
      is_active: { type: S.BOOLEAN, allowNull: false, defaultValue: true },
      created_by: {
        type: S.INTEGER, allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE', onDelete: 'SET NULL',
      },
      ...ts,
    });
    await queryInterface.addIndex('announcements', ['audience', 'is_active', 'publish_at']);
    await queryInterface.addIndex('announcements', ['office', 'is_active']);
    await queryInterface.addIndex('announcements', ['expires_at']);

    // ---------- reminders ----------
    await queryInterface.createTable('reminders', {
      id,
      patient_id: {
        type: S.INTEGER, allowNull: false,
        references: { model: 'patients', key: 'id' },
        onUpdate: 'CASCADE', onDelete: 'CASCADE',
      },
      type: {
        type: S.ENUM('appointment', 'medication', 'followup', 'custom'),
        allowNull: false,
        defaultValue: 'appointment',
      },
      ref_type: { type: S.STRING(50), allowNull: true },
      ref_id: { type: S.INTEGER, allowNull: true },
      title: { type: S.STRING(200), allowNull: false },
      body: { type: S.TEXT, allowNull: false },
      scheduled_for: { type: S.DATE, allowNull: false },
      status: {
        type: S.ENUM('pending', 'sent', 'dismissed', 'failed'),
        allowNull: false,
        defaultValue: 'pending',
      },
      // Future-proofed for SMS/email; only 'in_app' is implemented now.
      channel: {
        type: S.ENUM('in_app', 'sms', 'email'),
        allowNull: false,
        defaultValue: 'in_app',
      },
      sent_at: { type: S.DATE, allowNull: true },
      read_at: { type: S.DATE, allowNull: true },
      created_by: {
        type: S.INTEGER, allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE', onDelete: 'SET NULL',
      },
      ...ts,
    });
    await queryInterface.addIndex('reminders', ['status', 'scheduled_for']);
    await queryInterface.addIndex('reminders', ['patient_id', 'status', 'scheduled_for']);
    // Idempotency for auto-generated reminders. Manual reminders (ref_type=ref_id=NULL)
    // are distinct in MySQL's unique index (NULLs never collide).
    await queryInterface.addIndex(
      'reminders',
      ['patient_id', 'type', 'ref_type', 'ref_id', 'scheduled_for'],
      { name: 'unique_reminder_source', unique: true }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable('reminders');
    await queryInterface.dropTable('announcements');
  },
};