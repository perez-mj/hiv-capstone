// backend/models/AppointmentRiskPrediction.js
const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const AppointmentRiskPrediction = sequelize.define(
    'AppointmentRiskPrediction',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      appointment_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
        references: {
          model: 'appointments',
          key: 'id',
        },
      },
      risk_score: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
      },
      risk_level: {
        type: DataTypes.ENUM('low', 'medium', 'high'),
        allowNull: false,
        defaultValue: 'low',
      },
      factors: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: {},
      },
      recommended_action: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      predicted_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      tableName: 'appointment_risk_predictions',
      timestamps: true,
      underscored: true,
      indexes: [
        { fields: ['risk_level', 'predicted_at'] },
      ],
    }
  );

  AppointmentRiskPrediction.associate = (models) => {
    AppointmentRiskPrediction.belongsTo(models.Appointment, {
      foreignKey: 'appointment_id',
      as: 'Appointment',
    });
  };

  return AppointmentRiskPrediction;
};