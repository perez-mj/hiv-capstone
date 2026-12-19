Good — you picked Option A (translate the schema into Sequelize migrations). Your `config/database.js` is clean, so I'll wire `.sequelizerc` to reuse it directly instead of duplicating env parsing in `config/config.js`.

---

## Design decision: reuse `config/database.js`

Sequelize CLI expects a `config` module exporting `{ development, test, production }`. Your `database.js` exports a flat object. Two ways to bridge:

**Option 1 (minimal, recommended):** point `.sequelizerc` at a small `config/config.js` that imports `database.js` and wraps it.

**Option 2:** rename/reshape `database.js` to export per-environment. More churn, not needed.

Go with Option 1.

---

## Step 1: `backend/.sequelizerc`

```js
// backend/.sequelizerc
const path = require('path');

module.exports = {
  config: path.resolve('config', 'config.js'),
  'models-path': path.resolve('models'),
  'migrations-path': path.resolve('migrations'),
  'seeders-path': path.resolve('seeders'),
};
```

---

## Step 2: `backend/config/config.js`

```js
// backend/config/config.js
// Sequelize CLI reads this. It wraps the app's existing config/database.js
// so we only maintain DB credentials in one place.
const db = require('./database');

const base = {
  username: db.username,
  password: db.password,
  database: db.database,
  host: db.host,
  port: db.port,
  dialect: db.dialect,
  pool: db.pool,
  define: { underscored: true, timestamps: true },
};

module.exports = {
  development: { ...base, logging: console.log },
  test: { ...base, logging: false },
  production: {
    ...base,
    logging: false,
    dialectOptions:
      process.env.DB_SSL === 'true'
        ? { ssl: { rejectUnauthorized: true } }
        : {},
  },
};
```

Now both your app and the CLI read the same env vars.

---

## Step 3: Install + scripts

```bash
cd backend
npm i -D sequelize-cli
```

In `backend/package.json`:

```json
{
  "scripts": {
    "dev:init": "node scripts/initDb.js",
    "migrate": "sequelize-cli db:migrate",
    "migrate:status": "sequelize-cli db:migrate:status",
    "migrate:undo": "sequelize-cli db:migrate:undo",
    "seed:prod": "sequelize-cli db:seed --seed 20260101000001-prod-essentials.js --env production"
  }
}
```

---

## Step 4: The migration files

Three files. Dependency order: **core → clinical → scheduling**. Create the folder:

```bash
mkdir backend/migrations
```

> ⚠️ I'm inferring field types from your `initDb.js` seeding code and typical Sequelize conventions. **Open each model in `backend/models/` and reconcile** before running against a real DB. If a field is missing or typed differently, adjust the migration — the model is the source of truth.

### `backend/migrations/20260101000001-create-core-tables.js`


### `backend/migrations/20260101000002-create-clinical-tables.js`

Covers `testing_encounters`, `treatment_encounters`, `audit_logs`.

### `backend/migrations/20260101000003-create-scheduling-tables.js`

Covers `appointments`, `queues`, `queue_entries`.


---

## Step 5: Test the migrations against a scratch DB

**Before prod, do this on a copy.** Create an empty DB and run:

```bash
cd backend
export NODE_ENV=development
export DB_NAME=omph_hiv_care_migrate_test
mysql -u root -p -e "CREATE DATABASE omph_hiv_care_migrate_test"

npm run migrate
npm run migrate:status
```

You should see all three migrations marked `up`.

Then verify the schema matches your models:

```bash
mysql -u root -p omph_hiv_care_migrate_test -e "SHOW TABLES; DESCRIBE users; DESCRIBE appointments;"
```

**If a column name or type is off**, edit the migration *now* — before it runs anywhere real. Once a migration is committed and applied in prod, you fix issues with **new** migrations, not by editing history.

Then test the rollback:

```bash
npx sequelize-cli db:migrate:undo        # undoes the last one
npx sequelize-cli db:migrate             # re-applies
npx sequelize-cli db:migrate:undo:all    # full teardown
```

If `down()` fails, fix it — you'll want working rollbacks when a bad deploy happens.

---

## Step 6: The prod seeder

`backend/seeders/20260101000001-prod-essentials.js` — same as in my earlier message. Copy it in:

```js
'use strict';
const bcrypt = require('bcryptjs');

module.exports = {
  async up(queryInterface) {
    const now = new Date();

    const pw = process.env.SEED_ADMIN_PASSWORD;
    const email = process.env.SEED_ADMIN_EMAIL;
    if (!pw || !email) {
      throw new Error('SEED_ADMIN_PASSWORD and SEED_ADMIN_EMAIL must be set');
    }

    await queryInterface.bulkInsert('users', [{
      username: process.env.SEED_ADMIN_USERNAME || 'admin',
      email,
      password_hash: await bcrypt.hash(pw, 10),
      role: 'admin',
      office: null,
      is_active: true,
      created_at: now,
      updated_at: now,
    }]);

    await queryInterface.bulkInsert('system_settings', [
      { key: 'blockchain_enabled', value: 'false', data_type: 'boolean', category: 'security', created_at: now, updated_at: now },
      { key: 'max_login_attempts', value: '5', data_type: 'number', category: 'security', created_at: now, updated_at: now },
      { key: 'clinic_name', value: process.env.CLINIC_NAME || 'HIV Care Center', data_type: 'string', category: 'appearance', created_at: now, updated_at: now },
      { key: 'timezone', value: 'Asia/Manila', data_type: 'string', category: 'appearance', created_at: now, updated_at: now },
      { key: 'default_art_refill_days', value: '30', data_type: 'number', category: 'clinical', created_at: now, updated_at: now },
      { key: 'default_next_appointment_days', value: '90', data_type: 'number', category: 'clinical', created_at: now, updated_at: now },
    ]);

    await queryInterface.bulkInsert('appointment_settings', [{
      office: null,
      start_time: '08:00:00',
      end_time: '17:00:00',
      slot_duration_minutes: 30,
      max_capacity_per_slot: 5,
      lunch_start: '12:00:00',
      lunch_end: '13:00:00',
      daily_capacity: 20,
      working_days: JSON.stringify(['mon','tue','wed','thu','fri']),
      holidays: JSON.stringify([]),
      advance_booking_days: 30,
      booking_lead_time_minutes: 60,
      max_appointments_per_patient_per_day: 1,
      allow_online_booking: true,
      allow_online_cancellation: true,
      cancellation_deadline_hours: 24,
      is_active: true,
      created_at: now,
      updated_at: now,
    }]);

    await queryInterface.bulkInsert('transaction_types', [
      { name: 'Testing',      office: 'testing',   estimated_duration_minutes: 30, color_code: '#4CAF50', is_active: true, created_at: now, updated_at: now },
      { name: 'Consultation', office: 'treatment', estimated_duration_minutes: 45, color_code: '#FF9800', is_active: true, created_at: now, updated_at: now },
      { name: 'Refill',       office: 'treatment', estimated_duration_minutes: 15, color_code: '#2196F3', is_active: true, created_at: now, updated_at: now },
      { name: 'Other',        office: 'treatment', estimated_duration_minutes: 20, color_code: '#9C27B0', is_active: true, created_at: now, updated_at: now },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete('transaction_types', null);
    await queryInterface.bulkDelete('appointment_settings', { office: null });
    await queryInterface.bulkDelete('system_settings', null);
    await queryInterface.bulkDelete('users', { username: process.env.SEED_ADMIN_USERNAME || 'admin' });
  },
};
```

**Important:** move `backend/seeders/initialData.js` → `backend/scripts/devSeed.js`. Sequelize CLI reads every file in `seeders/`, so leaving the dev seeder there means `db:seed:all` could dump demo patients into prod.

---

## Step 7: Lock down `initDb.js`

Add at the very top of `run()`:

```js
async run() {
  if (process.env.NODE_ENV === 'production') {
    console.error('❌ initDb.js is DEV-ONLY. Use: npm run migrate && npm run seed:prod');
    process.exit(1);
  }
  // ...rest of existing code
}
```

---

## Step 8: Deploy sequence

Fresh prod DB:

```bash
cd backend
export NODE_ENV=production
export DB_HOST=omphhivcare-db-zjp6cr DB_USER=purple_rain DB_PASSWORD=2IDysLcOSsHe89RDjILf DB_NAME=omph_hiv_care
export SEED_ADMIN_EMAIL=admin@purplerain.com
export SEED_ADMIN_PASSWORD=jy6QxkLS
#"$(openssl rand -base64 24)"   # save to vault -- 

npx sequelize-cli db:migrate --env production
npx sequelize-cli db:seed --seed 20260101000001-prod-essentials.js --env production
npm run seed:locations
```

Subsequent deploys:

```bash
npx sequelize-cli db:migrate --env production
```

---

## Step 9: Startup guard in `backend/server.js`

```js
const { sequelize } = require('./models');

async function assertMigrated() {
  const [rows] = await sequelize.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'"
  );
  if (!rows.length) {
    console.error('❌ Database not migrated. Run: npm run migrate');
    process.exit(1);
  }
}

(async () => {
  await assertMigrated();
  app.listen(process.env.PORT || 3000, () => console.log('Server up'));
})();
```

---

## Before you run this on prod — reconciliation checklist

The migrations I wrote are inferred from `initDb.js`. Go through each model and cross-check:

- [ ] `models/User.js` — role ENUM values, `office` nullable?
- [ ] `models/Patient.js` — all field names (esp. `patient_facility_code`), statuses
- [ ] `models/RefreshToken.js` — token column length, `revoked` default
- [ ] `models/Appointment.js` — status ENUM values, `transaction_type_id` FK behavior
- [ ] `models/Queue.js` / `QueueEntry.js` — status ENUMs, unique constraints
- [ ] `models/TestingEncounter.js` / `TreatmentEncounter.js` — I guessed at columns; these likely need real field names
- [ ] `models/AuditLog.js` — `old_data` / `new_data` JSON columns
- [ ] `models/SystemSetting.js` — `key`/`value` column names
- [ ] `models/AppointmentSetting.js` — working_days/holidays JSON
- [ ] `models/TransactionType.js` — `color_code` vs `color`
- [ ] `models/index.js` — check `underscored: true` is set globally (it determines whether columns are `createdAt` or `created_at`)

If any of those differ, **edit the migration files now** (before they run anywhere persistent). After they run in prod, corrections must come as new migration files.

---

## Two follow-ups worth doing while you're in here

1. **`.env` files are in your tree** — add them to `.gitignore`, rotate any credentials that were committed, commit `.env.example` instead.
2. **Error leak from your login endpoint.** In `backend/app.js`, make sure your error handler collapses Sequelize errors in prod:
   ```js
   if (err.name && err.name.startsWith('Sequelize') && process.env.NODE_ENV === 'production') {
     return res.status(500).json({ error: 'Internal server error' });
   }
   ```

When you're ready, paste `models/index.js` and one model (e.g. `Patient.js`) and I'll do a line-by-line diff against the migration above to catch any mismatch before you touch prod.