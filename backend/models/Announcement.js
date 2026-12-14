// backend/models/Announcement.js
const { DataTypes, Op } = require('sequelize');

module.exports = (sequelize) => {
  const Announcement = sequelize.define('Announcement', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    body: { type: DataTypes.TEXT, allowNull: false },
    audience: {
      type: DataTypes.ENUM('all', 'patients', 'staff', 'office'),
      allowNull: false,
      defaultValue: 'all',
    },
    office: { type: DataTypes.STRING(20), allowNull: true },
    priority: {
      type: DataTypes.ENUM('info', 'warning', 'urgent'),
      allowNull: false,
      defaultValue: 'info',
    },
    publish_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    expires_at: { type: DataTypes.DATE, allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    created_by: {
      type: DataTypes.INTEGER, allowNull: true,
      references: { model: 'users', key: 'id' },
    },
  }, {
    tableName: 'announcements',
    timestamps: true,
    underscored: true,
    indexes: [
      { fields: ['audience', 'is_active', 'publish_at'] },
      { fields: ['office', 'is_active'] },
      { fields: ['expires_at'] },
    ],
  });

  Announcement.prototype.isVisibleNow = function () {
    if (!this.is_active) return false;
    const now = new Date();
    if (this.publish_at && new Date(this.publish_at) > now) return false;
    if (this.expires_at && new Date(this.expires_at) <= now) return false;
    return true;
  };

  // Order by priority: urgent → warning → info
  Announcement.ORDER_BY_PRIORITY = [
    [sequelize.literal("CASE priority WHEN 'urgent' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END"), 'ASC'],
    ['publish_at', 'DESC'],
  ];

  Announcement.associate = (models) => {
    Announcement.belongsTo(models.User, { foreignKey: 'created_by', as: 'Creator' });
  };

  return Announcement;
};