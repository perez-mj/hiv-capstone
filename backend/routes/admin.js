// backend/routes/admin.js
const express = require('express');
const router = express.Router();
const db = require('../models');
const { Op } = require('sequelize');
const { hmac } = require('../utils/crypto');
const auth = require('../middleware/auth');
const { roleCheck } = require('../middleware/roleCheck');

router.use(auth);
router.use(roleCheck('admin'));

/* ------------------------------------------------------------------ */
/* DASHBOARD STATS                                                     */
/* ------------------------------------------------------------------ */
router.get('/dashboard/stats', async (req, res) => {
  try {
    /* ============ BASIC COUNTS ============ */
    const totalUsers = await db.User.count();
    const activeUsers = await db.User.count({ where: { is_active: true } });
    const totalPatients = await db.Patient.count();
    const totalAppointments = await db.Appointment.count();

    const recentAudits = await db.AuditLog.count({
      where: {
        created_at: {
          [Op.gte]: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
        },
      },
    });

    const usersByRole = await db.User.findAll({
      attributes: [
        'role',
        [db.sequelize.fn('COUNT', db.sequelize.col('role')), 'count'],
      ],
      group: ['role'],
      raw: true,
    });

    const appointmentsByStatus = await db.Appointment.findAll({
      attributes: [
        'status',
        [db.sequelize.fn('COUNT', db.sequelize.col('status')), 'count'],
      ],
      group: ['status'],
      raw: true,
    });

    /* ============ PULL ALL PATIENTS (encrypted fields) ============ */
    const allPatients = await db.Patient.findAll({
      attributes: [
        'id',
        'birth_date',
        'gender',
        'purpose',
        'status',
        'enrollment_date',
        'treatment_transition_date',
      ],
    });

    const calcAge = (birthDate) => {
      if (!birthDate) return null;
      const dob = new Date(birthDate);
      if (isNaN(dob.getTime())) return null;
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      const m = now.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
      return age >= 0 && age < 130 ? age : null;
    };

    /* ---------- BUCKETS ---------- */
    const ageBuckets = {
      '0-5': 0, '6-12': 0, '13-17': 0, '18-24': 0, '25-34': 0,
      '35-44': 0, '45-54': 0, '55-64': 0, '65+': 0, Unknown: 0,
    };
    const genderBuckets = { Male: 0, Female: 0, Other: 0, Unknown: 0 };
    const purposeBuckets = {};
    const statusBuckets = { testing: 0, treatment: 0, indeterminate: 0, other: 0 };

    let youthCount = 0;
    let adultCount = 0;
    let pediatricCount = 0;

    const enrollTrend = {};
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      enrollTrend[key] = 0;
    }
    const transitionTrend = {};
    Object.keys(enrollTrend).forEach((k) => (transitionTrend[k] = 0));

    for (const p of allPatients) {
      const age = calcAge(p.birth_date);
      if (age === null) ageBuckets.Unknown++;
      else if (age <= 5) ageBuckets['0-5']++;
      else if (age <= 12) ageBuckets['6-12']++;
      else if (age <= 17) ageBuckets['13-17']++;
      else if (age <= 24) ageBuckets['18-24']++;
      else if (age <= 34) ageBuckets['25-34']++;
      else if (age <= 44) ageBuckets['35-44']++;
      else if (age <= 54) ageBuckets['45-54']++;
      else if (age <= 64) ageBuckets['55-64']++;
      else ageBuckets['65+']++;

      if (age !== null) {
        if (age < 13) pediatricCount++;
        else if (age <= 24) youthCount++;
        else adultCount++;
      }

      const g = (p.gender || '').toLowerCase();
      if (g === 'male') genderBuckets.Male++;
      else if (g === 'female') genderBuckets.Female++;
      else if (g) genderBuckets.Other++;
      else genderBuckets.Unknown++;

      const purposeKey = (p.purpose || 'Unspecified').trim() || 'Unspecified';
      const normalizedPurpose =
        purposeKey.length > 40 ? purposeKey.slice(0, 40) + '…' : purposeKey;
      purposeBuckets[normalizedPurpose] =
        (purposeBuckets[normalizedPurpose] || 0) + 1;

      const st = (p.status || '').toLowerCase();
      if (st === 'testing') statusBuckets.testing++;
      else if (st === 'treatment') statusBuckets.treatment++;
      else if (st === 'indeterminate') statusBuckets.indeterminate++;
      else statusBuckets.other++;

      if (p.enrollment_date) {
        const ed = new Date(p.enrollment_date);
        if (!isNaN(ed.getTime())) {
          const key = `${ed.getFullYear()}-${String(ed.getMonth() + 1).padStart(2, '0')}`;
          if (key in enrollTrend) enrollTrend[key]++;
        }
      }
      if (p.treatment_transition_date) {
        const td = new Date(p.treatment_transition_date);
        if (!isNaN(td.getTime())) {
          const key = `${td.getFullYear()}-${String(td.getMonth() + 1).padStart(2, '0')}`;
          if (key in transitionTrend) transitionTrend[key]++;
        }
      }
    }

    const ageDistribution = Object.entries(ageBuckets).map(([range, count]) => ({ range, count }));
    const genderDistribution = Object.entries(genderBuckets).map(([gender, count]) => ({ gender, count }));
    const purposeDistribution = Object.entries(purposeBuckets)
      .map(([purpose, count]) => ({ purpose, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const patientsByStatus = Object.entries(statusBuckets).map(([status, count]) => ({ status, count }));

    /* ============ NEWLY ENROLLED (30d) ============ */
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const newlyEnrolled30d = await db.Patient.count({
      where: { enrollment_date: { [Op.gte]: thirtyDaysAgo } },
    });

    /* ============ APPOINTMENTS: last 14 days ============ */
    const since = new Date();
    since.setDate(since.getDate() - 13);
    since.setHours(0, 0, 0, 0);

    const recentAppointments = await db.Appointment.findAll({
      attributes: ['appointment_date', 'status'],
      where: { appointment_date: { [Op.gte]: since } },
      raw: true,
    });
    const apptTrendMap = {};
    for (let i = 0; i < 14; i++) {
      const d = new Date(since);
      d.setDate(since.getDate() + i);
      apptTrendMap[d.toISOString().split('T')[0]] = 0;
    }
    for (const a of recentAppointments) {
      const key =
        typeof a.appointment_date === 'string'
          ? a.appointment_date
          : a.appointment_date.toISOString().split('T')[0];
      if (key in apptTrendMap) apptTrendMap[key]++;
    }
    const appointmentTrend = Object.entries(apptTrendMap).map(([date, count]) => ({ date, count }));

    /* ============ RATES (last 30d) ============ */
    const last30Appts = await db.Appointment.findAll({
      where: { appointment_date: { [Op.gte]: thirtyDaysAgo } },
      attributes: ['status'],
      raw: true,
    });
    const total30 = last30Appts.length || 1;
    const noShow30 = last30Appts.filter((a) => a.status === 'no-show').length;
    const cancelled30 = last30Appts.filter((a) => a.status === 'cancelled').length;
    const completed30 = last30Appts.filter((a) => a.status === 'completed').length;
    const noShowRate30d = Math.round((noShow30 / total30) * 1000) / 10;
    const cancellationRate30d = Math.round((cancelled30 / total30) * 1000) / 10;
    const completionRate30d = Math.round((completed30 / total30) * 1000) / 10;

    /* ============ TODAY'S QUEUE ============ */
    const todayStr = new Date().toISOString().split('T')[0];
    const todaysQueues = await db.Queue.findAll({
      where: { date: todayStr },
      attributes: ['office', 'completed_count', 'skipped_count', 'noshow_count', 'current_number'],
      raw: true,
    });
    const todaysEntries = await db.QueueEntry.findAll({
      where: { status: ['waiting', 'in-progress'] },
      include: [{
        model: db.Queue, as: 'Queue', where: { date: todayStr },
        attributes: [], required: true,
      }],
      attributes: ['status'],
      raw: true,
    });
    const waitingNow = todaysEntries.filter((e) => e.status === 'waiting').length;
    const inProgressNow = todaysEntries.filter((e) => e.status === 'in-progress').length;
    const queueToday = {
      waiting: waitingNow,
      in_progress: inProgressNow,
      completed: todaysQueues.reduce((s, q) => s + (q.completed_count || 0), 0),
      skipped: todaysQueues.reduce((s, q) => s + (q.skipped_count || 0), 0),
      no_show: todaysQueues.reduce((s, q) => s + (q.noshow_count || 0), 0),
    };

    /* ============ CLINICAL ACTIVITY ============ */
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const encountersThisMonth = await db.Encounter.count({
      where: { occurred_at: { [Op.gte]: monthStart }, voided_at: null },
    });
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const recentlyActivePatients = await db.Encounter.count({
      distinct: true, col: 'patient_id',
      where: { occurred_at: { [Op.gte]: ninetyDaysAgo }, voided_at: null },
    });
    const oneEightyAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
    const retainedPatients = await db.Encounter.count({
      distinct: true, col: 'patient_id',
      where: { occurred_at: { [Op.gte]: oneEightyAgo }, voided_at: null },
    });
    const retentionRate =
      totalPatients > 0 ? Math.round((retainedPatients / totalPatients) * 1000) / 10 : 0;

    /* ============================================================ */
    /* HIV TESTING OUTCOMES, CASCADE, TREND                         */
    /* Outcomes live in encounters.data (JSON) → aggregate in JS.   */
    /* ============================================================ */
    const testingEncounters = await db.Encounter.findAll({
      where: { office: 'testing', voided_at: null },
      attributes: ['id', 'patient_id', 'data', 'occurred_at', 'transaction_type_id'],
      include: [{
        model: db.TransactionType,
        as: 'TransactionType',
        attributes: ['id', 'name'],
        required: false,
      }],
      order: [['occurred_at', 'DESC']],
      raw: false, // need model getters to run
    });

    // Only keep encounters that actually carry a `result` value.
    const resultEncounters = testingEncounters.filter((e) => {
      const d = e.data || {};
      return d.result !== undefined && d.result !== null && d.result !== '';
    });

    const outcomeBuckets = {
      'Non-reactive': 0,
      Reactive: 0,
      Inconclusive: 0,
      Unknown: 0,
    };

    // Track latest result per patient so we can build the cascade.
    const latestByPatient = new Map();
    for (const e of resultEncounters) {
      const d = e.data || {};
      const raw = String(d.result || '').toLowerCase().trim();
      let label = 'Unknown';
      if (raw === 'non-reactive' || raw === 'nonreactive') label = 'Non-reactive';
      else if (raw === 'reactive') label = 'Reactive';
      else if (raw === 'inconclusive' || raw === 'indeterminate') label = 'Inconclusive';
      outcomeBuckets[label]++;

      // Keep newest per patient (list is DESC ordered, so first wins)
      if (!latestByPatient.has(e.patient_id)) {
        latestByPatient.set(e.patient_id, {
          result: raw,
          confirmed: !!d.confirmed,
          occurred_at: e.occurred_at,
        });
      }
    }

    const testingOutcomes = Object.entries(outcomeBuckets)
      .map(([outcome, count]) => ({ outcome, count }))
      .filter((o) => o.count > 0);

    /* ---------- CASCADE (cohort-consistent) ----------
     * Option B:
     *   - The cascade stays strict: screened ≥ reactive ≥ confirmed ≥ linked ≥ initiated
     *   - linked_to_care and on_art are intersected with confirmedPatientIds
     *     so the ratios can never exceed 100%.
     *   - "Currently on ART" is exposed separately as `on_art_active`
     *     (clinic-wide prevalent count, NOT part of the cascade).
     */
    const screenedPatientIds = new Set(testingEncounters.map((e) => e.patient_id));

    let reactivePatients = 0;
    const confirmedPatientIds = new Set();
    for (const [pid, v] of latestByPatient.entries()) {
      if (v.result === 'reactive') reactivePatients++;
      if (v.result === 'reactive' && v.confirmed) confirmedPatientIds.add(pid);
    }
    const confirmedPatients = confirmedPatientIds.size;

    const treatmentPatientIds = new Set();
    const treatmentEncounterPatientIds = new Set();
    const treatmentEncounters = await db.Encounter.findAll({
      where: { office: 'treatment', voided_at: null },
      attributes: ['patient_id'],
      raw: true,
    });
    for (const te of treatmentEncounters) treatmentEncounterPatientIds.add(te.patient_id);

    for (const p of allPatients) {
      const st = (p.status || '').toLowerCase();
      if (st === 'treatment') treatmentPatientIds.add(p.id);
    }

    // Linked to care = confirmed patient who has ever been in treatment status
    const linkedToCare = [...confirmedPatientIds].filter((id) =>
      treatmentPatientIds.has(id)
    ).length;

    // Initiated ART through this cascade = confirmed + treatment status + treatment encounter
    const onArtCascade = [...confirmedPatientIds].filter(
      (id) => treatmentPatientIds.has(id) && treatmentEncounterPatientIds.has(id)
    ).length;

    // Clinic-wide "currently on ART" (prevalent, NOT a cascade step).
    const onArtActive = [...treatmentPatientIds].filter((id) =>
      treatmentEncounterPatientIds.has(id)
    ).length;

    const testingFunnel = {
      screened: screenedPatientIds.size,
      reactive: reactivePatients,
      confirmed: confirmedPatients,
      linked_to_care: linkedToCare,
      on_art: onArtCascade,
    };

    /* ---------- TREND (last 6 months): tests, reactive, positivity ---------- */
    const testingTrend = {};
    Object.keys(enrollTrend).forEach((k) => {
      testingTrend[k] = { tests: 0, reactive: 0 };
    });
    for (const e of resultEncounters) {
      const d = e.occurred_at ? new Date(e.occurred_at) : null;
      if (!d || isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!(key in testingTrend)) continue;
      testingTrend[key].tests++;
      const raw = String((e.data || {}).result || '').toLowerCase().trim();
      if (raw === 'reactive') testingTrend[key].reactive++;
    }
    const testingTrend6m = Object.entries(testingTrend).map(([month, v]) => ({
      month,
      tests: v.tests,
      reactive: v.reactive,
      positivity_rate:
        v.tests > 0 ? Math.round((v.reactive / v.tests) * 1000) / 10 : 0,
    }));

    /* ============ RESPONSE ============ */
    res.json({
      total_users: totalUsers,
      active_users: activeUsers,
      total_patients: totalPatients,
      total_appointments: totalAppointments,
      recent_audits: recentAudits,

      age_distribution: ageDistribution,
      gender_distribution: genderDistribution,
      purpose_distribution: purposeDistribution,
      patients_by_status: patientsByStatus,
      population_mix: {
        pediatric: pediatricCount,
        youth: youthCount,
        adult: adultCount,
      },

      enrollment_trend: Object.entries(enrollTrend).map(([month, count]) => ({ month, count })),
      transition_trend: Object.entries(transitionTrend).map(([month, count]) => ({ month, count })),
      newly_enrolled_30d: newlyEnrolled30d,

      appointments_by_status: appointmentsByStatus,
      appointment_trend: appointmentTrend,
      no_show_rate_30d: noShowRate30d,
      cancellation_rate_30d: cancellationRate30d,
      completion_rate_30d: completionRate30d,

      queue_today: queueToday,

      encounters_this_month: encountersThisMonth,
      recently_active_patients_90d: recentlyActivePatients,
      retention_rate_180d: retentionRate,

      users_by_role: usersByRole,

      /* NEW — HIV testing */
      testing_outcomes: testingOutcomes,
      testing_funnel: testingFunnel,
      testing_trend_6m: testingTrend6m,
      total_tests_6m: resultEncounters.length,
      on_art_active: onArtActive,
    });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ error: error.message });
  }
});

/* ------------------------------------------------------------------ */
/* CASES BY LOCATION                                                   */
/* GET /admin/dashboard/cases-by-location                              */
/*   ?level=region|province|city|barangay   (default: city)            */
/*   &status=treatment|testing|all          (default: treatment)       */
/*   &address=current|permanent             (default: current)         */
/*   &limit=1..50                           (default: 15)              */
/*                                                                     */
/* "cases" default = patients whose status === 'treatment'             */
/* (confirmed, in-care patients). Override with ?status=testing|all.   */
/* ------------------------------------------------------------------ */
router.get('/dashboard/cases-by-location', async (req, res) => {
  try {
    const level = String(req.query.level || 'city').toLowerCase();
    const status = String(req.query.status || 'treatment').toLowerCase();
    const address = req.query.address === 'permanent' ? 'permanent' : 'current';
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 15));

    if (!['region', 'province', 'city', 'barangay'].includes(level)) {
      return res.status(400).json({ error: 'Invalid level' });
    }
    if (!['treatment', 'testing', 'all'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const prefix = address === 'permanent' ? 'permanent_' : '';
    const barangayCol = `${prefix}barangay_id`;
    const cityCol = `${prefix}city_municipality_id`;
    const provinceCol = `${prefix}province_id`;

    // ---- 1. Fetch the patient rows we care about ----
    const where = {};
    if (status !== 'all') where.status_hash = hmac(status);

    const patients = await db.Patient.findAll({
      attributes: ['id', barangayCol, cityCol, provinceCol],
      where,
      raw: true,
    });

    if (!patients.length) {
      return res.json({
        level, status, address,
        total_cases: 0, total_locations: 0, rows: [],
      });
    }

    // ---- 2. Collect every location ID we may need ----
    const barangayIds = new Set();
    const cityIds = new Set();
    const provinceIds = new Set();

    for (const p of patients) {
      if (p[barangayCol]) barangayIds.add(p[barangayCol]);
      if (p[cityCol]) cityIds.add(p[cityCol]);
      if (p[provinceCol]) provinceIds.add(p[provinceCol]);
    }

    // ---- 3. Fetch barangays → discover missing city IDs ----
    const barangays = barangayIds.size
      ? await db.Barangay.findAll({
          where: { id: [...barangayIds] },
          attributes: ['id', 'name', 'cityMunicipalityId'],
          raw: true,
        })
      : [];
    const barangayMap = new Map(barangays.map((b) => [b.id, b]));
    for (const b of barangays) {
      if (b.cityMunicipalityId) cityIds.add(b.cityMunicipalityId);
    }

    // ---- 4. Fetch cities → discover missing province IDs ----
    const cities = cityIds.size
      ? await db.CityMunicipality.findAll({
          where: { id: [...cityIds] },
          attributes: ['id', 'name', 'provinceId', 'regionId'],
          raw: true,
        })
      : [];
    const cityMap = new Map(cities.map((c) => [c.id, c]));
    for (const c of cities) {
      if (c.provinceId) provinceIds.add(c.provinceId);
    }

    // ---- 5. Fetch provinces → discover missing region IDs ----
    const provinces = provinceIds.size
      ? await db.Province.findAll({
          where: { id: [...provinceIds] },
          attributes: ['id', 'name', 'regionId'],
          raw: true,
        })
      : [];
    const provinceMap = new Map(provinces.map((p) => [p.id, p]));

    // ---- 6. Fetch regions (only those referenced) ----
    const regionIds = new Set();
    for (const p of provinces) if (p.regionId) regionIds.add(p.regionId);
    for (const c of cities) if (c.regionId) regionIds.add(c.regionId);

    const regions = regionIds.size
      ? await db.Region.findAll({
          where: { id: [...regionIds] },
          attributes: ['id', 'name'],
          raw: true,
        })
      : [];
    const regionMap = new Map(regions.map((r) => [r.id, r]));

    // ---- 7. Roll up per patient to the requested level ----
    const buckets = new Map();

    const addBucket = (key, name, parentName) => {
      if (!buckets.has(key)) {
        buckets.set(key, {
          location_id: key,
          location_name: name,
          parent_name: parentName || '',
          count: 0,
        });
      }
      buckets.get(key).count++;
    };

    for (const p of patients) {
      // Resolve deepest known location IDs for this patient
      const bId = p[barangayCol] || null;
      const barangay = bId ? barangayMap.get(bId) : null;

      const cId = p[cityCol] || barangay?.cityMunicipalityId || null;
      const city = cId ? cityMap.get(cId) : null;

      const pId = p[provinceCol] || city?.provinceId || null;
      const province = pId ? provinceMap.get(pId) : null;

      const rId = province?.regionId || city?.regionId || null;
      const region = rId ? regionMap.get(rId) : null;

      if (level === 'barangay') {
        if (barangay) {
          addBucket(`brgy:${barangay.id}`, barangay.name, city?.name || '');
        } else {
          addBucket('__unspecified__', 'Unspecified', '');
        }
      } else if (level === 'city') {
        if (city) {
          addBucket(
            `city:${city.id}`,
            city.name,
            province?.name || region?.name || ''
          );
        } else {
          addBucket('__unspecified__', 'Unspecified', '');
        }
      } else if (level === 'province') {
        if (province) {
          addBucket(
            `prov:${province.id}`,
            province.name,
            region?.name || ''
          );
        } else if (region) {
          // NCR / independent cities: no province, fall back to region name
          addBucket(
            `reg-as-prov:${region.id}`,
            region.name,
            'No province'
          );
        } else {
          addBucket('__unspecified__', 'Unspecified', '');
        }
      } else if (level === 'region') {
        if (region) {
          addBucket(`reg:${region.id}`, region.name, '');
        } else {
          addBucket('__unspecified__', 'Unspecified', '');
        }
      }
    }

    // ---- 8. Sort, slice, and total ----
    const allRows = [...buckets.values()].sort((a, b) => b.count - a.count);
    const totalCases = allRows.reduce((s, r) => s + r.count, 0);
    const rows = allRows.slice(0, limit);
    const restCount = allRows.slice(limit).reduce((s, r) => s + r.count, 0);

    res.json({
      level,
      status,
      address,
      total_cases: totalCases,
      total_locations: allRows.length,
      rest_count: restCount,
      rows,
    });
  } catch (error) {
    console.error('Cases by location error:', error);
    res.status(500).json({ error: error.message });
  }
});

/* ------------------------------------------------------------------ */
/* TESTING REPORT (date-range, schema-driven, CSV or JSON)             */
/* GET /admin/reports/testing                                          */
/*   ?from=YYYY-MM-DD                                                  */
/*   &to=YYYY-MM-DD                                                    */
/*   &transaction_type=<id|name>     (optional)                        */
/*   &staff=<id|username>            (optional)                        */
/*   &format=json|csv                                                  */
/*                                                                     */
/* Returns { columns, rows, summary, filters }                         */
/* ------------------------------------------------------------------ */
router.get('/reports/testing', async (req, res) => {
  try {
    const {
      from,
      to,
      format = 'json',
      transaction_type,
      staff,
    } = req.query;

    // Default window: last 30 days (frontend always sends explicit dates)
    const toDate = to ? new Date(to + 'T23:59:59') : new Date();
    const fromDate = from
      ? new Date(from + 'T00:00:00')
      : new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);

    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      return res.status(400).json({ error: 'Invalid date range' });
    }

    // ── Build the encounter WHERE clause (office + range + optional filters)
    const encounterWhere = {
      office: 'testing',
      voided_at: null,
      occurred_at: { [Op.between]: [fromDate, toDate] },
    };

    if (transaction_type) {
      if (/^\d+$/.test(String(transaction_type))) {
        encounterWhere.transaction_type_id = Number(transaction_type);
      } else {
        const tt = await db.TransactionType.findOne({
          where: { name: String(transaction_type) },
          attributes: ['id'],
        });
        if (!tt) {
          return res.status(400).json({ error: 'Unknown transaction_type' });
        }
        encounterWhere.transaction_type_id = tt.id;
      }
    }

    if (staff) {
      if (/^\d+$/.test(String(staff))) {
        encounterWhere.staff_id = Number(staff);
      } else {
        const u = await db.User.findOne({
          where: { username: String(staff) },
          attributes: ['id'],
        });
        if (!u) {
          return res.status(400).json({ error: 'Unknown staff' });
        }
        encounterWhere.staff_id = u.id;
      }
    }

    // ── 1. Fetch encounters in range
    const encounters = await db.Encounter.findAll({
      where: encounterWhere,
      attributes: [
        'id',
        'patient_id',
        'data',
        'occurred_at',
        'transaction_type_id',
        'schema_version',
      ],
      include: [
        {
          model: db.TransactionType,
          as: 'TransactionType',
          attributes: ['id', 'name', 'checklist_schema', 'schema_version'],
        },
        {
          model: db.Patient,
          as: 'Patient',
          attributes: ['id', 'patient_facility_code', 'status', 'gender', 'birth_date'],
        },
        { model: db.User, as: 'Staff', attributes: ['id', 'username'] },
      ],
      order: [['occurred_at', 'DESC']],
    });

    // ── 2. Union of schema field definitions (first-appearance wins)
    const seen = new Set();
    const columns = [];
    for (const enc of encounters) {
      const schema = enc.TransactionType?.checklist_schema;
      const fields = Array.isArray(schema?.fields) ? schema.fields : [];
      for (const f of fields) {
        if (!f || !f.key || seen.has(f.key)) continue;
        seen.add(f.key);
        columns.push({
          key: f.key,
          label: f.label || f.key,
          type: f.type || 'text',
          options: Array.isArray(f.options) ? f.options : undefined,
        });
      }
    }

    // ── 3. Flatten rows
    const rows = encounters.map((e) => {
      const raw = e.data && typeof e.data === 'object' ? e.data : {};
      const data = {};
      for (const col of columns) {
        data[col.key] = raw[col.key] ?? null;
      }
      return {
        encounter_id: e.id,
        occurred_at: e.occurred_at,
        patient_code: e.Patient?.patient_facility_code || '',
        patient_id: e.Patient?.id || null,
        patient_status: e.Patient?.status || '',
        transaction_type: e.TransactionType?.name || '',
        transaction_type_id: e.TransactionType?.id || null,
        schema_version: e.schema_version || null,
        staff: e.Staff?.username || '',
        staff_id: e.Staff?.id || null,
        data,
      };
    });

    // ── 4. Summary (legacy counters from `result` / `confirmed`)
    const summary = {
      total: rows.length,
      non_reactive: 0,
      reactive: 0,
      inconclusive: 0,
      confirmed: 0,
      from: fromDate.toISOString().split('T')[0],
      to: toDate.toISOString().split('T')[0],
    };
    for (const e of encounters) {
      const raw = e.data && typeof e.data === 'object' ? e.data : {};
      const r = String(raw.result || '').toLowerCase().trim();
      if (r === 'non-reactive' || r === 'nonreactive') summary.non_reactive++;
      else if (r === 'reactive') summary.reactive++;
      else if (r === 'inconclusive' || r === 'indeterminate') summary.inconclusive++;
      if (raw.confirmed === true || raw.confirmed === 'yes') summary.confirmed++;
    }
    summary.positivity_rate =
      summary.total > 0
        ? Math.round((summary.reactive / summary.total) * 1000) / 10
        : 0;

    // ── 5. Filter options — only values that actually appear in this range
    const txIds = [...new Set(rows.map((r) => r.transaction_type_id).filter(Boolean))];
    const staffIds = [...new Set(rows.map((r) => r.staff_id).filter(Boolean))];

    const [txOptions, staffOptions] = await Promise.all([
      txIds.length
        ? db.TransactionType.findAll({
          where: { id: txIds },
          attributes: ['id', 'name'],
          order: [['name', 'ASC']],
        })
        : Promise.resolve([]),
      staffIds.length
        ? db.User.findAll({
          where: { id: staffIds },
          attributes: ['id', 'username'],
          order: [['username', 'ASC']],
        })
        : Promise.resolve([]),
    ]);

    const filters = {
      transaction_types: txOptions.map((t) => ({ id: t.id, name: t.name })),
      staff: staffOptions.map((u) => ({ id: u.id, name: u.username })),
    };

    // ── 6. CSV branch
    if (format === 'csv') {
      const fixed = [
        { key: 'occurred_at', label: 'Date' },
        { key: 'patient_code', label: 'Patient' },
        { key: 'patient_status', label: 'Patient Status' },
        { key: 'transaction_type', label: 'Type' },
        { key: 'staff', label: 'Staff' },
      ];
      const allCols = [...fixed, ...columns];

      const esc = (v) => {
        if (v === null || v === undefined) return '';
        const s = String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const cell = (row, col) => {
        if (col.key in row) {
          return col.key === 'occurred_at' && row[col.key]
            ? new Date(row[col.key]).toISOString()
            : row[col.key];
        }
        const v = row.data?.[col.key];
        if (v === null || v === undefined) return '';
        if (typeof v === 'boolean') return v ? 'Yes' : 'No';
        if (Array.isArray(v)) return v.join('; ');
        if (typeof v === 'object') return JSON.stringify(v);
        return v;
      };

      const lines = [
        allCols.map((c) => esc(c.label)).join(','),
        ...rows.map((row) => allCols.map((c) => esc(cell(row, c))).join(',')),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=testing-report-${summary.from}-to-${summary.to}.csv`
      );
      return res.send(lines.join('\n'));
    }

    // ── 7. JSON branch
    res.json({ columns, rows, summary, filters });
  } catch (error) {
    console.error('Testing report error:', error);
    res.status(500).json({ error: error.message });
  }
});

/* ------------------------------------------------------------------ */
/* USERS                                                               */
/* ------------------------------------------------------------------ */
router.get('/users', async (req, res) => {
  try {
    const users = await db.User.findAll({
      attributes: { exclude: ['password_hash'] },
      include: [
        {
          model: db.Patient,
          as: 'Patient',
          required: false,
          attributes: [
            'id',
            'first_name',
            'last_name',
            'contact_number',
            'status',
            'patient_facility_code',
          ],
        },
      ],
      order: [['created_at', 'DESC']],
    });
    res.json(users);
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/users', async (req, res) => {
  try {
    const { username, email, password, role, office } = req.body;

    if (!username || !email || !password || !role) {
      return res
        .status(400)
        .json({ error: 'username, email, password, and role are required' });
    }
    if (!['patient', 'staff', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }
    if (role === 'staff' && !office) {
      return res.status(400).json({ error: 'Office is required for staff' });
    }

    const existingUser = await db.User.findOne({
      where: { [Op.or]: [{ username }, { email }] },
    });
    if (existingUser) {
      return res.status(400).json({ error: 'Username or email already exists' });
    }

    const user = await db.User.create({
      username,
      email,
      password_hash: password,
      role,
      office: role === 'staff' ? office : null,
    });

    await db.AuditLog.create({
      user_id: req.user.id,
      action: 'CREATE',
      entity_type: 'User',
      entity_id: String(user.id),
      new_data: { username, email, role, office: user.office },
      ip_address: req.ip,
      user_agent: req.get('User-Agent'),
    });

    const userResponse = user.toJSON();
    delete userResponse.password_hash;
    res.status(201).json(userResponse);
  } catch (error) {
    console.error('Create user error:', error);
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({ error: 'Username or email already exists' });
    }
    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: error.message });
  }
});

router.put('/users/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { username, email, role, office, is_active, password } = req.body;

    const user = await db.User.findByPk(id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (role && !['patient', 'staff', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    if (Number(id) === Number(req.user.id)) {
      if (is_active === false) {
        return res
          .status(400)
          .json({ error: 'You cannot deactivate your own account' });
      }
      if (role !== undefined && role !== user.role) {
        return res
          .status(400)
          .json({ error: 'You cannot change your own role' });
      }
    }

    const oldData = {
      username: user.username,
      email: user.email,
      role: user.role,
      office: user.office,
      is_active: user.is_active,
    };

    if (username) user.username = username;
    if (email) user.email = email;
    if (role) user.role = role;
    if (office !== undefined) {
      user.office = user.role === 'staff' ? office : null;
    } else if (role && role !== 'staff') {
      user.office = null;
    }
    if (is_active !== undefined) user.is_active = is_active;
    if (password) user.password_hash = password;

    await user.save();

    await db.AuditLog.create({
      user_id: req.user.id,
      action: 'UPDATE',
      entity_type: 'User',
      entity_id: String(user.id),
      old_data: oldData,
      new_data: {
        username: user.username,
        email: user.email,
        role: user.role,
        office: user.office,
        is_active: user.is_active,
      },
      ip_address: req.ip,
      user_agent: req.get('User-Agent'),
    });

    const userResponse = user.toJSON();
    delete userResponse.password_hash;
    res.json(userResponse);
  } catch (error) {
    console.error('Update user error:', error);
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({ error: 'Username or email already exists' });
    }
    if (error.name === 'SequelizeValidationError') {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: error.message });
  }
});

router.post('/users/:id/deactivate', async (req, res) => {
  try {
    const { id } = req.params;
    if (Number(id) === Number(req.user.id)) {
      return res
        .status(400)
        .json({ error: 'You cannot deactivate your own account' });
    }

    const user = await db.User.findByPk(id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!user.is_active) {
      return res.status(400).json({ error: 'User is already deactivated' });
    }

    const oldData = { is_active: user.is_active };
    user.is_active = false;
    await user.save();

    await db.AuditLog.create({
      user_id: req.user.id,
      action: 'UPDATE',
      entity_type: 'User',
      entity_id: String(user.id),
      old_data: oldData,
      new_data: { is_active: false },
      ip_address: req.ip,
      user_agent: req.get('User-Agent'),
    });

    res.json({ message: 'User deactivated successfully' });
  } catch (error) {
    console.error('Deactivate user error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/users/:id/activate', async (req, res) => {
  try {
    const { id } = req.params;

    const user = await db.User.findByPk(id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (user.is_active) {
      return res.status(400).json({ error: 'User is already activated' });
    }

    const oldData = { is_active: user.is_active };
    user.is_active = true;
    await user.save();

    await db.AuditLog.create({
      user_id: req.user.id,
      action: 'UPDATE',
      entity_type: 'User',
      entity_id: String(user.id),
      old_data: oldData,
      new_data: { is_active: true },
      ip_address: req.ip,
      user_agent: req.get('User-Agent'),
    });

    res.json({ message: 'User activated successfully' });
  } catch (error) {
    console.error('Activate user error:', error);
    res.status(500).json({ error: error.message });
  }
});



/* ------------------------------------------------------------------ */
/* SYSTEM SETTINGS                                                     */
/* ------------------------------------------------------------------ */
const announcementController = require('../controllers/announcementController');
const settingController = require('../controllers/systemSettingController');
router.get('/settings/', settingController.getAll);
router.post('/settings/', settingController.create);
router.get('/settings/object', settingController.getSettingsObject);
router.get('/settings/categorized', settingController.getCategorized);
router.get('/settings/category/:category', settingController.getByCategory);
router.patch('/settings/bulk', settingController.updateMany);
router.get('/settings/key/:key', settingController.getByKey);
router.put('/settings/key/:key', settingController.updateByKey);
router.delete('/settings/key/:key', settingController.deleteByKey);
router.get('/settings/:id', settingController.getById);
router.put('/settings/:id', settingController.update);
router.delete('/settings/:id', settingController.delete);

/* ------------------------------------------------------------------ */
/* AUDIT LOGS                                                          */
/* ------------------------------------------------------------------ */
router.get('/audit-logs', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 50,
      action,
      entity_type,
      user_id,
      start_date,
      end_date,
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (pageNum - 1) * limitNum;

    const where = {};
    if (action) where.action = action;
    if (entity_type) where.entity_type = entity_type;
    if (user_id) where.user_id = user_id;
    if (start_date || end_date) {
      where.created_at = {};
      if (start_date) where.created_at[Op.gte] = new Date(start_date);
      if (end_date) where.created_at[Op.lte] = new Date(end_date);
    }

    const { count, rows } = await db.AuditLog.findAndCountAll({
      where,
      include: [
        {
          model: db.User,
          as: 'User',
          attributes: ['id', 'username', 'email', 'role'],
        },
      ],
      limit: limitNum,
      offset,
      order: [['created_at', 'DESC']],
    });

    res.json({
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
      data: rows,
    });
  } catch (error) {
    console.error('Error fetching audit logs:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/audit-logs/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const log = await db.AuditLog.findByPk(id, {
      include: [
        {
          model: db.User,
          as: 'User',
          attributes: ['id', 'username', 'email', 'role'],
        },
      ],
    });
    if (!log) return res.status(404).json({ error: 'Audit log not found' });
    res.json(log);
  } catch (error) {
    console.error('Error fetching audit log:', error);
    res.status(500).json({ error: error.message });
  }
});

/* ------------------------------------------------------------------ */
/* ANNOUNCEMENTS (admin CRUD)                                          */
/* ------------------------------------------------------------------ */
router.get('/announcements', announcementController.listAdmin);
router.post('/announcements', announcementController.create);
router.put('/announcements/:id', announcementController.update);
router.delete('/announcements/:id', announcementController.delete);
router.patch('/announcements/:id/toggle', announcementController.toggle);

module.exports = router;