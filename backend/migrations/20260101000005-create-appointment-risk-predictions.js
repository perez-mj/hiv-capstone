'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const S = Sequelize;
    const id = { type: S.INTEGER, primaryKey: true, autoIncrement: true };
    const ts = {
      created_at: {
        type: S.DATE,
        allowNull: false,
        defaultValue: S.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: S.DATE,
        allowNull: false,
        defaultValue: S.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
      },
    };

    await queryInterface.createTable('appointment_risk_predictions', {
      id,
      appointment_id: {
        type: S.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: 'appointments', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      risk_score: {
        type: S.DECIMAL(5, 2),
        allowNull: false,
      },
      risk_level: {
        type: S.ENUM('low', 'medium', 'high'),
        allowNull: false,
        defaultValue: 'low',
      },
      factors: {
        type: S.JSON,
        allowNull: false,
      },
      recommended_action: {
        type: S.TEXT,
        allowNull: true,
      },
      predicted_at: {
        type: S.DATE,
        allowNull: false,
        defaultValue: S.literal('CURRENT_TIMESTAMP'),
      },
      ...ts,
    });

    await queryInterface.addIndex(
      'appointment_risk_predictions',
      ['risk_level', 'predicted_at'],
      { name: 'idx_appt_risk_level_predicted_at' }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable('appointment_risk_predictions');
  },
};