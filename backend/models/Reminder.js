// backend/models/Reminder.js
const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Reminder = sequelize.define('Reminder', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    patient_id: {
      type: DataTypes.INTEGER, allowNull: false,
      references: { model: 'patients', key: 'id' },
    },
    type: {
      type: DataTypes.ENUM('appointment', 'medication', 'followup', 'custom'),
      allowNull: false,
      defaultValue: 'appointment',
    },
    ref_type: { type: DataTypes.STRING(50), allowNull: true },
    ref_id: { type: DataTypes.INTEGER, allowNull: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    body: { type: DataTypes.TEXT, allowNull: false },
    scheduled_for: { type: DataTypes.DATE, allowNull: false },
    status: {
      type: DataTypes.ENUM('pending', 'sent', 'dismissed', 'failed'),
      allowNull: false,
      defaultValue: 'pending',
    },
    channel: {
      type: DataTypes.ENUM('in_app', 'sms', 'email'),
      allowNull: false,
      defaultValue: 'in_app',
    },
    sent_at: { type: DataTypes.DATE, allowNull: true },
    read_at: { type: DataTypes.DATE, allowNull: true },
    created_by: {
      type: DataTypes.INTEGER, allowNull: true,
      references: { model: 'users', key: 'id' },
    },
  }, {
    tableName: 'reminders',
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ['status', 'scheduled_for'] },
      { fields: ['patient_id', 'status', 'scheduled_for'] },
      { name: 'unique_reminder_source', fields: ['patient_id', 'type', 'ref_type', 'ref_id', 'scheduled_for'], unique: true },
    ],
  });

  Reminder.associate = (models) => {
    Reminder.belongsTo(models.Patient, { foreignKey: 'patient_id', as: 'Patient' });
    Reminder.belongsTo(models.User, { foreignKey: 'created_by', as: 'Creator' });
  };

  return Reminder;
};