// backend/scripts/seedDev.js
require('dotenv').config();
const db = require('../models');
const bcrypt = require('bcryptjs');
const { hmac } = require('../utils/crypto');

const { Op } = db.Sequelize;

/**
 * Dev seeder — idempotent, safe to re-run.
 *
 * Usage:
 *   npm run seed:dev
 *   DEV_EXTRA_PATIENTS=20 npm run seed:dev
 *   DEV_SEED_RESET=1 npm run seed:dev          # truncate domain tables first
 *   DEV_SEED_SYNC=alter npm run seed:dev       # sequelize.sync({ alter: true })
 *
 * Env:
 *   DEV_EXTRA_PATIENTS   number of random patients (default 5)
 *   DEV_SEED_RESET       "1" to wipe domain tables (keeps users/settings/types)
 *   DEV_SEED_SYNC        "alter" | "force" | "" (default: no sync)
 *   DEV_SEED_ENCOUNTERS  "1" to generate encounters/queue entries/audit logs
 */

const PATIENT_PASSWORD = 'Patient@123';

class DevSeeder {
  constructor() {
    this.extraPatients = parseInt(process.env.DEV_EXTRA_PATIENTS || '5', 10);
    this.reset         = process.env.DEV_SEED_RESET === '1';
    this.syncMode      = process.env.DEV_SEED_SYNC || '';
    this.seedClinical  = process.env.DEV_SEED_ENCOUNTERS !== '0';

    this.stats = {
      users: 0,
      patients: 0,
      appointments: 0,
      transactionTypes: 0,
      settings: 0,
      appointmentSettings: 0,
      queues: 0,
      queueEntries: 0,
      encounters: 0,
      auditLogs: 0,
    };
  }

  log(m)  { console.log(m); }
  ok(m)   { console.log(`  ✓ ${m}`); }
  info(m) { console.log(`  ℹ️ ${m}`); }
  warn(m) { console.log(`  ⚠️ ${m}`); }

  // -------------------------------------------------------------------
  // SCHEMA
  // -------------------------------------------------------------------
  async syncSchema() {
    if (!this.syncMode) {
      this.info('Skipping schema sync (set DEV_SEED_SYNC=alter|force to enable)');
      return;
    }
    this.log(`\nSyncing schema (${this.syncMode})...`);
    if (this.syncMode === 'force') {
      this.warn('DEV_SEED_SYNC=force — dropping all tables');
      await db.sequelize.sync({ force: true });
    } else {
      await db.sequelize.sync({ alter: true });
    }
    this.ok('Schema in sync');
  }

  // -------------------------------------------------------------------
  // RESET
  // -------------------------------------------------------------------
  async maybeReset() {
    if (!this.reset) return;
    this.log('\nResetting domain tables...');
    // Order matters — children before parents.
    await db.AuditLog.destroy({ where: {}, truncate: true });
    await db.Encounter.destroy({ where: {}, truncate: true });
    await db.QueueEntry.destroy({ where: {}, truncate: true });
    await db.Queue.destroy({ where: {}, truncate: true });
    await db.Appointment.destroy({ where: {}, truncate: true });
    await db.Patient.destroy({ where: {}, truncate: true });
    // Detach portal users from patients so we can recreate them cleanly
    await db.User.destroy({
      where: { role: 'patient', username: { [Op.like]: 'dev_%' } },
    });
    this.ok('Domain tables truncated');
  }

  // -------------------------------------------------------------------
  // SETTINGS
  // -------------------------------------------------------------------
  async seedSettings() {
    this.log('\nSeeding settings...');

    const systemSettings = [
      { key: 'blockchain_enabled', value: 'false',  data_type: 'boolean', category: 'security',   description: 'MultiChain logging' },
      { key: 'clinic_name',        value: process.env.CLINIC_NAME || 'Dev HIV Care Center',
        data_type: 'string', category: 'appearance', description: 'Clinic display name' },
    ];

    for (const s of systemSettings) {
      const [, created] = await db.SystemSetting.findOrCreate({
        where: { key: s.key },
        defaults: s,
      });
      if (created) this.stats.settings++;
    }
    this.ok(`${this.stats.settings} new system settings`);

    const [, apptCreated] = await db.AppointmentSetting.findOrCreate({
      where: { office: null },
      defaults: {
        office: null,
        start_time: '08:00:00',
        end_time: '17:00:00',
        slot_duration_minutes: 30,
        max_capacity_per_slot: 5,
        lunch_start: '12:00:00',
        lunch_end: '13:00:00',
        daily_capacity: 20,
        working_days: ['mon', 'tue', 'wed', 'thu', 'fri'],
        holidays: [],
        advance_booking_days: 30,
        booking_lead_time_minutes: 60,
        max_appointments_per_patient_per_day: 1,
        allow_online_booking: true,
        allow_online_cancellation: true,
        cancellation_deadline_hours: 24,
        is_active: true,
      },
    });
    if (apptCreated) this.stats.appointmentSettings++;
    this.ok(`${this.stats.appointmentSettings} new appointment settings`);
  }

  // -------------------------------------------------------------------
  // USERS
  // -------------------------------------------------------------------
  async seedUsers() {
    this.log('\nSeeding core users...');

    const users = [
      { username: 'admin',  email: 'admin@dev.local',  password: 'Admin@123',  role: 'admin', office: null },
      { username: 'nurse',  email: 'nurse@dev.local',  password: 'Nurse@123',  role: 'staff', office: 'testing' },
      { username: 'pharma', email: 'pharma@dev.local', password: 'Pharma@123', role: 'staff', office: 'treatment' },
    ];

    for (const u of users) {
      const [user, created] = await db.User.findOrCreate({
        where: { username: u.username },
        defaults: {
          username: u.username,
          email: u.email,
          password_hash: u.password, // plain — beforeCreate hook hashes once
          role: u.role,
          office: u.office,
          is_active: true,
        },
      });
      if (created) {
        this.stats.users++;
        this.ok(`User: ${u.username} (${u.role}${u.office ? ' / ' + u.office : ''})`);
      } else {
        this.info(`User exists: ${u.username}`);
      }
    }
  }

  // -------------------------------------------------------------------
  // TRANSACTION TYPES — upsert on drift so edits take effect
  // -------------------------------------------------------------------
  async seedTransactionTypes() {
    this.log('\nSeeding transaction types...');

    const types = [
      { name: 'Testing', office: 'testing', estimated_duration_minutes: 30, color_code: '#4CAF50',
        checklist_schema: { fields: [
          { key: 'test_type', label: 'Test Type', type: 'enum', required: true,
            options: ['HIV', 'Syphilis', 'Hepatitis B', 'Hepatitis C'] },
          { key: 'specimen', label: 'Specimen', type: 'enum', required: true,
            options: ['blood', 'urine', 'swab', 'other'] },
          { key: 'notes', label: 'Notes', type: 'textarea', required: false, maxLength: 1000 },
        ] } },
      { name: 'Testing Result', office: 'testing', estimated_duration_minutes: 15, color_code: '#a0e999',
        checklist_schema: { fields: [
          { key: 'result', label: 'Result', type: 'enum', required: true,
            options: ['non-reactive', 'reactive', 'inconclusive'] },
          { key: 'confirmed', label: 'Confirmed', type: 'boolean', required: true },
          { key: 'notes', label: 'Notes', type: 'textarea', required: false, maxLength: 1000 },
        ] } },
      { name: 'Other', office: 'testing', estimated_duration_minutes: 20, color_code: '#82a785',
        checklist_schema: { fields: [
          { key: 'notes', label: 'Notes', type: 'textarea', required: true, maxLength: 2000 },
        ] } },
      { name: 'New - STI Consultation', office: 'treatment', estimated_duration_minutes: 35, color_code: '#ab65c7',
        checklist_schema: { fields: [
          { key: 'symptoms', label: 'Symptoms', type: 'multiselect', required: false,
            options: ['discharge', 'pain', 'rash', 'fever', 'lesion'] },
          { key: 'diagnosis', label: 'Diagnosis', type: 'text', required: true, maxLength: 200 },
          { key: 'notes', label: 'Notes', type: 'textarea', required: false, maxLength: 2000 },
        ] } },
      { name: 'Old - STI Consultation', office: 'treatment', estimated_duration_minutes: 30, color_code: '#80128f',
        checklist_schema: { fields: [
          { key: 'followup_status', label: 'Follow-up Status', type: 'enum', required: true,
            options: ['improved', 'unchanged', 'worsened'] },
          { key: 'notes', label: 'Notes', type: 'textarea', required: false, maxLength: 2000 },
        ] } },
      { name: 'Consultation', office: 'treatment', estimated_duration_minutes: 45, color_code: '#c76bfc',
        checklist_schema: { fields: [
          { key: 'chief_complaint', label: 'Chief Complaint', type: 'textarea', required: true, maxLength: 500 },
          { key: 'assessment', label: 'Assessment', type: 'textarea', required: false, maxLength: 2000 },
          { key: 'plan', label: 'Plan', type: 'textarea', required: false, maxLength: 2000 },
        ] } },
      { name: 'Refill', office: 'treatment', estimated_duration_minutes: 15, color_code: '#63497a',
        checklist_schema: { fields: [
          { key: 'medication', label: 'Medication', type: 'text', required: true, maxLength: 200 },
          { key: 'quantity', label: 'Quantity', type: 'number', required: true, min: 1, max: 365 },
        ] } },
      { name: 'Other', office: 'treatment', estimated_duration_minutes: 20, color_code: '#b0277b',
        checklist_schema: { fields: [
          { key: 'notes', label: 'Notes', type: 'textarea', required: true, maxLength: 2000 },
        ] } },
    ];

    for (const t of types) {
      const [row, created] = await db.TransactionType.findOrCreate({
        where: { name: t.name, office: t.office },
        defaults: t,
      });
      if (created) {
        this.stats.transactionTypes++;
        continue;
      }
      // Drift check — update if the seeder is the source of truth
      const drifted =
        row.estimated_duration_minutes !== t.estimated_duration_minutes ||
        row.color_code !== t.color_code ||
        JSON.stringify(row.checklist_schema) !== JSON.stringify(t.checklist_schema);
      if (drifted) {
        await row.update(t);
        this.info(`Updated transaction type: ${t.name} [${t.office}]`);
      }
    }
    this.ok(`${this.stats.transactionTypes} new transaction types`);
  }

  // -------------------------------------------------------------------
  // RANDOM HELPERS
  // -------------------------------------------------------------------
  pickRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  maybe(value, p = 0.5) { return Math.random() < p ? value : null; }

  randomPhone() {
    const suffix = String(Math.floor(Math.random() * 100000000)).padStart(8, '0');
    return `09${suffix}`;
  }

  randomBirthDate(minAge = 18, maxAge = 65) {
    const now = new Date();
    const age = minAge + Math.floor(Math.random() * (maxAge - minAge + 1));
    const year = now.getFullYear() - age;
    const month = Math.floor(Math.random() * 12);
    const day = 1 + Math.floor(Math.random() * 28);
    return new Date(Date.UTC(year, month, day)).toISOString().split('T')[0];
  }

  randomSitioStreet() {
    const prefixes = ['Purok', 'Sitio', 'Blk', 'Phase'];
    const streets  = ['Mabini', 'Rizal', 'Bonifacio', 'Del Pilar', 'Luna', 'Aguinaldo', 'Katipunan', 'Magsaysay'];
    const n = 1 + Math.floor(Math.random() * 250);
    return `${n} ${this.pickRandom(streets)} St., ${this.pickRandom(prefixes)} ${1 + Math.floor(Math.random() * 7)}`;
  }

  /**
   * Returns a random existing location set from the PSGC tables.
   * Sequelize exposes `provinceId` (not `province_id`) because the attribute
   * name is camelCase even though the column is snake_case.
   */
  async findRandomLocation() {
    const city = await db.CityMunicipality.findOne({ order: db.sequelize.random() });
    if (!city) return { province_id: null, city_municipality_id: null, barangay_id: null };

    const brgy = await db.Barangay.findOne({
      where: { city_municipality_id: city.id },
      order: db.sequelize.random(),
    });

    return {
      province_id: city.provinceId ?? null,
      city_municipality_id: city.id,
      barangay_id: brgy ? brgy.id : null,
    };
  }

  // -------------------------------------------------------------------
  // PATIENTS
  // -------------------------------------------------------------------
  async seedDevPatients() {
    if (this.extraPatients <= 0) {
      this.info('DEV_EXTRA_PATIENTS=0 — skipping patient seeding');
      return;
    }

    this.log(`\nSeeding ${this.extraPatients} random dev patients...`);

    const firstNames  = ['Alex', 'Sam', 'Jamie', 'Taylor', 'Jordan', 'Casey', 'Morgan', 'Riley', 'Avery', 'Quinn', 'Drew', 'Skyler'];
    const middleNames = ['Abad', 'Bautista', 'Castro', 'Domingo', 'Enriquez', 'Fernandez', 'Gonzales', 'Herrera', 'Ignacio', 'Jimenez'];
    const lastNames   = ['Cruz', 'Reyes', 'Santos', 'Garcia', 'Ramos', 'Torres', 'Flores', 'Rivera', 'Mendoza', 'Castillo'];
    const suffixes    = [null, null, null, 'Jr.', 'Sr.', 'III'];
    const genders     = ['Male', 'Female', 'Other'];
    const purposes    = ['testing', 'treatment'];

    for (let i = 0; i < this.extraPatients; i++) {
      const firstName  = this.pickRandom(firstNames);
      const middleName = this.pickRandom(middleNames);
      const lastName   = this.pickRandom(lastNames);
      const suffix     = this.pickRandom(suffixes);
      const contact    = this.randomPhone();

      const exists = await db.Patient.findOne({
        where: { contact_number_hash: hmac(contact) },
      });
      if (exists) {
        this.info(`Skip (duplicate contact): ${contact}`);
        continue;
      }

      const username = `dev_${firstName.toLowerCase()}_${Date.now().toString().slice(-5)}_${i}`;
      const email    = `${username}@dev.local`;
      const purpose  = this.pickRandom(purposes);

      const user = await db.User.create({
        username,
        email,
        password_hash: PATIENT_PASSWORD, // plain — hook hashes once
        role: 'patient',
        is_active: true,
      });

      const currentLoc = await this.findRandomLocation();

      const sameAsCurrent = Math.random() < 0.6;
      const permanentLoc  = sameAsCurrent ? currentLoc : await this.findRandomLocation();

      const enrollment = new Date();
      enrollment.setDate(enrollment.getDate() - Math.floor(Math.random() * 365));

      // Patient.status mirrors purpose so beforeUpdate's 'treatment' regen logic
      // stays consistent with the seed.
      const patient = await db.Patient.create({
        user_id: user.id,
        first_name: firstName,
        middle_name: middleName,
        last_name: lastName,
        suffix: suffix || '',
        birth_date: this.randomBirthDate(18, 65),
        gender: this.pickRandom(genders),
        contact_number: contact,
        email: this.maybe(`${username}.contact@dev.local`, 0.7),
        facebook_messenger: this.maybe(`fb.com/${username}`, 0.4),

        sitio_street: this.randomSitioStreet(),
        barangay_id: currentLoc.barangay_id,
        city_municipality_id: currentLoc.city_municipality_id,
        province_id: currentLoc.province_id,

        same_as_current_address: sameAsCurrent,
        permanent_sitio_street: sameAsCurrent ? null : this.randomSitioStreet(),
        permanent_barangay_id: permanentLoc.barangay_id,
        permanent_city_municipality_id: permanentLoc.city_municipality_id,
        permanent_province_id: permanentLoc.province_id,

        status: purpose, // 'testing' | 'treatment' — matches the model's expectations
        purpose,
        enrollment_date: enrollment.toISOString().split('T')[0],
        treatment_transition_date:
          purpose === 'treatment' ? enrollment.toISOString().split('T')[0] : null,
      });

      this.stats.patients++;
      this.ok(
        `Patient: ${firstName} ${middleName.charAt(0)}. ${lastName}${suffix ? ' ' + suffix : ''}` +
        ` → ${patient.patient_facility_code} [${sameAsCurrent ? 'same-as-current' : 'permanent≠current'}]`
      );
    }
  }

  // -------------------------------------------------------------------
  // APPOINTMENTS
  // -------------------------------------------------------------------
  async seedAppointmentsForDevPatients() {
    this.log('\nSeeding appointments for dev patients...');

    const devPatients = await db.Patient.findAll({
      include: [{
        model: db.User, as: 'User', required: true,
        where: { username: { [Op.like]: 'dev_%' } },
      }],
    });
    if (!devPatients.length) { this.info('No dev patients found'); return; }

    const types = await db.TransactionType.findAll();
    if (!types.length) { this.warn('No transaction types — skipping appointments'); return; }

    const timeSlots = ['09:00:00', '10:00:00', '11:00:00', '13:00:00', '14:00:00', '15:00:00', '16:00:00'];
    const today = new Date(); today.setHours(0, 0, 0, 0);

    for (const patient of devPatients) {
      const office = patient.purpose === 'treatment' ? 'treatment' : 'testing';
      const officeTypes = types.filter(t => t.office === office);
      if (!officeTypes.length) continue;

      // Create 1–3 appointments per patient
      const count = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < count; k++) {
        const date = new Date(today);
        date.setDate(date.getDate() + Math.floor(Math.random() * 14) - 3); // -3..+10 days
        const dateStr = date.toISOString().split('T')[0];
        const slot = this.pickRandom(timeSlots);

        const exists = await db.Appointment.findOne({
          where: { patient_id: patient.id, appointment_date: dateStr, time_slot: slot },
        });
        if (exists) continue;

        const isPast = date < today;
        await db.Appointment.create({
          patient_id: patient.id,
          transaction_type_id: this.pickRandom(officeTypes).id,
          office,
          appointment_date: dateStr,
          time_slot: slot,
          status: isPast ? (Math.random() < 0.8 ? 'completed' : 'no-show') : 'pending',
          notes: 'Dev seed',
          queued_at: isPast ? date : null,
          completed_at: isPast ? date : null,
        });
        this.stats.appointments++;
      }
    }

    this.ok(`${this.stats.appointments} appointments`);
  }

  // -------------------------------------------------------------------
  // QUEUES + QUEUE ENTRIES
  // -------------------------------------------------------------------
  async seedQueues() {
    this.log("\nSeeding today's queues...");

    const today = new Date(); today.setHours(0, 0, 0, 0);

    for (const office of ['testing', 'treatment']) {
      const [queue, created] = await db.Queue.findOrCreate({
        where: { office, date: today },
        defaults: {
          office, date: today,
          current_number: 0, completed_count: 0, skipped_count: 0, noshow_count: 0,
          total_wait_time_minutes: 0, average_wait_time_minutes: 0,
        },
      });
      if (created) this.stats.queues++;

      // Seed a few queue entries for today's queue, but only if empty
      const existingCount = await db.QueueEntry.count({ where: { queue_id: queue.id } });
      if (existingCount > 0) continue;

      const todayAppts = await db.Appointment.findAll({
        where: { office, appointment_date: today.toISOString().split('T')[0] },
        limit: 6,
      });
      if (!todayAppts.length) continue;

      let position = 1;
      let currentNumber = 0;
      for (const appt of todayAppts) {
        const tt = await db.TransactionType.findByPk(appt.transaction_type_id);
        if (!tt) continue;

        const statuses = ['waiting', 'waiting', 'in-progress', 'completed', 'skipped', 'no-show'];
        const status = this.pickRandom(statuses);

        await db.QueueEntry.create({
          queue_id: queue.id,
          patient_id: appt.patient_id,
          appointment_id: appt.id,
          transaction_type_id: tt.id,
          queue_number: `${office[0].toUpperCase()}-${String(position).padStart(3, '0')}`,
          position,
          status,
          estimated_duration_minutes: tt.estimated_duration_minutes,
          called_at: status !== 'waiting' ? new Date() : null,
          started_at: ['in-progress', 'completed'].includes(status) ? new Date() : null,
          completed_at: status === 'completed' ? new Date() : null,
          skip_reason: status === 'skipped' ? 'Dev seed skip' : null,
        });
        this.stats.queueEntries++;
        if (status === 'completed') currentNumber = position;
        position++;
      }

      await queue.update({
        current_number: currentNumber,
        completed_count: await db.QueueEntry.count({ where: { queue_id: queue.id, status: 'completed' } }),
        skipped_count: await db.QueueEntry.count({ where: { queue_id: queue.id, status: 'skipped' } }),
        noshow_count: await db.QueueEntry.count({ where: { queue_id: queue.id, status: 'no-show' } }),
      });
    }
    this.ok(`${this.stats.queues} queues, ${this.stats.queueEntries} queue entries`);
  }

  // -------------------------------------------------------------------
  // ENCOUNTERS — generate data payloads from each type's checklist_schema
  // -------------------------------------------------------------------
  buildDataFromSchema(schema) {
    const out = {};
    for (const field of schema.fields || []) {
      if (field.type === 'enum') {
        out[field.key] = this.pickRandom(field.options || []);
      } else if (field.type === 'multiselect') {
        const opts = field.options || [];
        out[field.key] = opts.filter(() => Math.random() < 0.4);
      } else if (field.type === 'boolean') {
        out[field.key] = Math.random() < 0.5;
      } else if (field.type === 'number') {
        const min = field.min ?? 0;
        const max = field.max ?? 100;
        out[field.key] = min + Math.floor(Math.random() * (max - min + 1));
      } else if (field.type === 'textarea' || field.type === 'text') {
        out[field.key] = `Dev seed ${field.key}`;
      } else {
        out[field.key] = null;
      }
    }
    return out;
  }

  async seedEncounters() {
    if (!this.seedClinical) { this.info('DEV_SEED_ENCOUNTERS=0 — skipping'); return; }

    this.log('\nSeeding encounters for dev patients...');

    const staff = await db.User.findAll({ where: { role: 'staff' } });
    if (!staff.length) { this.warn('No staff users — skipping encounters'); return; }

    const devPatients = await db.Patient.findAll({
      include: [{
        model: db.User, as: 'User', required: true,
        where: { username: { [Op.like]: 'dev_%' } },
      }],
    });
    if (!devPatients.length) { this.info('No dev patients'); return; }

    const types = await db.TransactionType.findAll({ where: { is_active: true } });

    for (const patient of devPatients) {
      const office = patient.purpose === 'treatment' ? 'treatment' : 'testing';
      const officeTypes = types.filter(t => t.office === office);
      const staffForOffice = staff.filter(s => s.office === office) ;
      const chosenStaff = staffForOffice.length
        ? this.pickRandom(staffForOffice)
        : this.pickRandom(staff);

      const count = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < count; k++) {
        const tt = this.pickRandom(officeTypes);
        if (!tt) continue;

        const occurred = new Date();
        occurred.setDate(occurred.getDate() - Math.floor(Math.random() * 60));

        const encounter = await db.Encounter.create({
          patient_id: patient.id,
          staff_id: chosenStaff.id,
          office,
          transaction_type_id: tt.id,
          data: this.buildDataFromSchema(tt.checklist_schema),
          schema_version: tt.schema_version,
          notes: 'Dev seed',
          occurred_at: occurred,
        });

        await db.AuditLog.create({
          user_id: chosenStaff.id,
          action: 'create',
          entity_type: 'Encounter',
          entity_id: String(encounter.id),
          new_data: encounter.data,
          status_code: 201,
        });

        this.stats.encounters++;
        this.stats.auditLogs++;
      }
    }

    this.ok(`${this.stats.encounters} encounters, ${this.stats.auditLogs} audit logs`);
  }

  // -------------------------------------------------------------------
  // VERIFY
  // -------------------------------------------------------------------
  async verifyPasswords() {
    this.log('\nVerifying dev credentials against the database...');

    const checks = [
      { username: 'admin',  password: 'Admin@123'  },
      { username: 'nurse',  password: 'Nurse@123'  },
      { username: 'pharma', password: 'Pharma@123' },
    ];

    const devUsers = await db.User.findAll({
      where: { role: 'patient', username: { [Op.like]: 'dev_%' } },
    });
    for (const u of devUsers) checks.push({ username: u.username, password: PATIENT_PASSWORD });

    let failed = 0;
    for (const { username, password } of checks) {
      const user = await db.User.findOne({ where: { username } });
      if (!user) { this.warn(`MISSING  ${username}`); failed++; continue; }
      const ok = await bcrypt.compare(password, user.password_hash);
      if (ok) this.ok(`PASS     ${username}`);
      else {
        const bcryptish = /^\$2[aby]\$\d{2}\$/.test(user.password_hash);
        this.warn(`FAIL     ${username} — prefix: ${user.password_hash.slice(0, 7)}… (bcrypt=${bcryptish})`);
        failed++;
      }
    }
    if (failed > 0) throw new Error(`${failed} credential check(s) failed`);
    this.ok(`All ${checks.length} credentials verified`);
  }

  // -------------------------------------------------------------------
  // RUN
  // -------------------------------------------------------------------
  async run() {
    console.log('\n=========================================');
    console.log(' DEV SEEDER — safe to re-run');
    if (this.reset)         console.log('   MODE: RESET domain tables');
    if (this.syncMode)      console.log(`   MODE: SYNC=${this.syncMode}`);
    console.log('=========================================');

    await this.syncSchema();
    await this.maybeReset();
    await this.seedSettings();
    await this.seedUsers();
    await this.seedTransactionTypes();
    await this.seedDevPatients();
    await this.seedAppointmentsForDevPatients();
    await this.seedQueues();
    await this.seedEncounters();
    await this.verifyPasswords();

    console.log('\n=========================================');
    console.log(' DEV SEED COMPLETE');
    console.log('=========================================');
    console.log('\n📊 Created this run:');
    const rows = [
      ['Users', this.stats.users],
      ['Patients', this.stats.patients],
      ['Appointments', this.stats.appointments],
      ['Transaction types', this.stats.transactionTypes],
      ['System settings', this.stats.settings],
      ['Appointment settings', this.stats.appointmentSettings],
      ['Queues', this.stats.queues],
      ['Queue entries', this.stats.queueEntries],
      ['Encounters', this.stats.encounters],
      ['Audit logs', this.stats.auditLogs],
    ];
    for (const [k, v] of rows) console.log(`  • ${k.padEnd(22)} ${v}`);
    console.log('\n🔑 Dev credentials:');
    console.log('  admin  / Admin@123');
    console.log('  nurse  / Nurse@123');
    console.log('  pharma / Pharma@123');
    console.log('  dev_*  / Patient@123   (random dev patients)');
    console.log('');
  }
}

// Only exit when run as a script — makes the class importable.
if (require.main === module) {
  new DevSeeder().run()
    .then(() => process.exit(0))
    .catch((err) => { console.error('\n❌ Dev seed failed:', err); process.exit(1); });
}

module.exports = { DevSeeder };