// ═══════════════════════════════════════════════════════════════════════════
// backend/services/blockchainService.js
//
// CHANGE LOG (this file):
//   - anchor():                  adds payload_version: 2 to every new record
//   - _patientPayload():         drops *_ct ciphertext fields; keeps HMACs + IDs
//   - verifyPatientAgainstChain: now handles hard-deleted patients (mode:
//                                'anchor_only') and short-circuits ciphertext drift
//   - _patientPayloadLegacy():   REMOVED (Option B: re-anchor, don't dual-verify)
// ═══════════════════════════════════════════════════════════════════════════

'use strict';

const db = require('../models');
const audit = require('../utils/audit');
const logger = require('../utils/logger');
const mc = require('../utils/multichainRpc');
const blockchainConfig = require('../config/blockchain');
const { performance } = require('perf_hooks');

const STREAM =
  blockchainConfig.stream ||
  process.env.BLOCKCHAIN_STREAM ||
  'patient_audit';


// ===========================================================================
// Shared helpers
// ===========================================================================

function decodeStreamPayload(raw) {
  if (!raw || !raw.data) return null;
  const { data } = raw;
  if (typeof data === 'object') return data;
  if (typeof data !== 'string') {
    logger.warn(
      `[blockchainService] decodeStreamPayload: unexpected data type ` +
      `${typeof data} for txid=${raw.txid || '?'}`
    );
    return null;
  }
  try {
    return JSON.parse(Buffer.from(data, 'hex').toString('utf8'));
  } catch (error) {
    logger.warn(
      `[blockchainService] could not decode stream item ` +
      `${raw.txid || '?'}: ${error.message}`
    );
    return null;
  }
}


class BlockchainService {

  // =========================================================================
  // CHAIN / STREAM STATUS
  // =========================================================================

  async getChainInfo(actorId = null, req = null) {
    const result = await mc.tryRun(['getinfo'], { json: true });
    audit.write({
      userId: actorId,
      action: 'READ',
      entityType: 'Blockchain',
      metadata: { command: 'getinfo', ok: result.ok },
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent')
    });
    return result.ok ? result.data : null;
  }


  async getStreamInfo(stream = STREAM, actorId = null, req = null) {
    const result = await mc.tryRun(['getstreaminfo', stream], { json: true });
    audit.write({
      userId: actorId,
      action: 'READ',
      entityType: 'BlockchainStream',
      entityId: stream,
      metadata: { ok: result.ok },
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent')
    });
    return result.ok ? result.data : null;
  }


  async getStatus(actorId = null, req = null) {
    const info = await mc.tryRun(['getinfo'], { json: true });
    const stream = await mc.tryRun(['getstreaminfo', STREAM], { json: true });

    audit.write({
      userId: actorId,
      action: 'STATUS',
      entityType: 'Blockchain',
      metadata: { chainOk: info.ok, streamOk: stream.ok },
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent')
    });

    if (!info.ok) {
      return {
        ok: false,
        chain: blockchainConfig.chain,
        version: null, protocol: null, blocks: null, connections: null,
        nodeaddress: null, streams: null, miningpaused: null,
        incomingpaused: null,
        rpc: `${blockchainConfig.host}:${blockchainConfig.rpcPort}`,
        stream: STREAM, streamExists: false, streamRestrict: null,
        error: info.error
      };
    }

    return {
      ok: true,
      chain: info.data.chainname || blockchainConfig.chain,
      version: info.data.version ?? null,
      protocol: info.data.protocolversion ?? null,
      blocks: info.data.blocks ?? 0,
      connections: info.data.connections ?? 0,
      nodeaddress: info.data.nodeaddress ?? null,
      streams: info.data.streams ?? null,
      miningpaused: info.data.miningpaused ?? null,
      incomingpaused: info.data.incomingpaused ?? null,
      rpc: `${blockchainConfig.host}:${blockchainConfig.rpcPort}`,
      stream: STREAM,
      streamExists: stream.ok,
      streamRestrict: stream.ok ? stream.data.restrict : null
    };
  }


  // =========================================================================
  // ANCHORING  (payload_version: 2)
  // =========================================================================

  async anchor(type, entityId, payload, actorId = null, extra = {}) {
    if (!type || typeof type !== 'string') {
      throw new Error('anchor: `type` is required');
    }
    if (entityId === undefined || entityId === null || entityId === '') {
      throw new Error(`anchor: \`entityId\` is required for type="${type}"`);
    }

    const submitTime = new Date().toISOString();

    const record = {
      type,
      entity_id: entityId,
      actor_id: actorId,
      ts: submitTime,
      payload_hash: mc.hashPayload(payload),
      payload_version: 2,           // ← NEW
      ...extra
    };

    const hex = Buffer.from(JSON.stringify(record), 'utf8').toString('hex');
    const key = `${type}:${entityId}`;
    const txid = await mc.run(['publish', STREAM, key, hex]);

    let confirmTime = null;
    let confirmations = 0;
    try {
      const info = await mc.run(['getwallettransaction', txid]);
      if (info && info.blocktime) {
        confirmTime = new Date(info.blocktime * 1000).toISOString();
      }
      confirmations = info?.confirmations ?? 0;
    } catch (e) {
      logger.warn(`[blockchainService] post-publish lookup failed for ${txid}: ${e.message}`);
    }

    audit.write({
      userId: actorId,
      action: 'ANCHOR',
      entityType: 'BlockchainItem',
      entityId: key,
      metadata: {
        txid,
        payload_hash: record.payload_hash,
        payload_version: record.payload_version,
        stream: STREAM,
        submitTime, confirmTime, confirmations
      },
      ipAddress: null
    });

    return {
      txid,
      hash: record.payload_hash,
      record,
      submitTime, confirmTime, confirmations
    };
  }


  async anchorSafe(type, entityId, payload, actorId = null, extra = {}) {
    try {
      const t0 = new Date();
      const result = await this.anchor(type, entityId, payload, actorId, extra);
      const t1 = new Date();
      logger.info(
        `[blockchainService] anchored ${type}:${entityId} ` +
        `txid=${result?.txid} submit=${t0.toISOString()} ` +
        `returned=${t1.toISOString()} elapsed=${t1 - t0}ms`
      );
      return result;
    } catch (error) {
      logger.warn(
        `[blockchainService] anchor ${type}:${entityId} FAILED — ` +
        `DB write will still succeed. Reason: ${error.message}`
      );
      return null;
    }
  }


  // =========================================================================
  // PATIENT PAYLOAD  (v2: HMACs + deterministic fields only)
  // =========================================================================

  _patientPayload(patient) {
    const raw = (key) => {
      if (patient && typeof patient.getDataValue === 'function') {
        return patient.getDataValue(key);
      }
      return patient?.[key];
    };

    const asDateOnly = (value) => {
      if (!value) return null;
      if (value instanceof Date) return value.toISOString().slice(0, 10);
      if (typeof value === 'string') return value.slice(0, 10);
      return String(value);
    };

    const asInt = (value) => {
      if (value === null || value === undefined) return null;
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    };

    // NOTE: we deliberately exclude every *_ct (encrypted ciphertext) field.
    // Encryption is randomized (random IV per call) so ciphertext changes on
    // every write; including it here would make payload_hash drift from the
    // anchor on every unrelated update. The *_hash (deterministic HMAC) fields
    // still prove which PII values existed at anchor time, without putting
    // any ciphertext on-chain (also a privacy win).
    return {
      id: asInt(raw('id')),
      patient_facility_code: raw('patient_facility_code'),

      status_hash:             raw('status_hash'),
      first_name_hash:         raw('first_name_hash'),
      middle_name_hash:        raw('middle_name_hash'),
      last_name_hash:          raw('last_name_hash'),
      suffix_hash:             raw('suffix_hash'),
      birth_date_hash:         raw('birth_date_hash'),
      gender_hash:             raw('gender_hash'),
      contact_number_hash:     raw('contact_number_hash'),
      email_hash:              raw('email_hash'),
      facebook_messenger_hash: raw('facebook_messenger_hash'),
      purpose_hash:            raw('purpose_hash'),

      sitio_street:                   raw('sitio_street'),
      barangay_id:                    asInt(raw('barangay_id')),
      city_municipality_id:           asInt(raw('city_municipality_id')),
      province_id:                    asInt(raw('province_id')),
      same_as_current_address:        !!raw('same_as_current_address'),
      permanent_sitio_street:         raw('permanent_sitio_street'),
      permanent_barangay_id:          asInt(raw('permanent_barangay_id')),
      permanent_city_municipality_id: asInt(raw('permanent_city_municipality_id')),
      permanent_province_id:          asInt(raw('permanent_province_id')),

      user_id: asInt(raw('user_id')),
      enrollment_date: asDateOnly(raw('enrollment_date')),
      treatment_transition_date: asDateOnly(raw('treatment_transition_date')),
    };
  }


  async anchorPatientCreate(patient, actorId = null) {
    return this.anchorSafe(
      'patient.create',
      patient.id,
      this._patientPayload(patient),
      actorId,
      { code: patient.patient_facility_code }
    );
  }

  async anchorPatientUpdate(patient, actorId = null, changed = null) {
    return this.anchorSafe(
      'patient.update',
      patient.id,
      this._patientPayload(patient),
      actorId,
      changed
        ? { changed, code: patient.patient_facility_code }
        : { code: patient.patient_facility_code }
    );
  }

  async anchorPatientDelete(patient, actorId = null, hard = false) {
    return this.anchorSafe(
      hard ? 'patient.hard_delete' : 'patient.soft_delete',
      patient.id,
      this._patientPayload(patient),
      actorId,
      { code: patient.patient_facility_code }
    );
  }


  // =========================================================================
  // ENCOUNTERS
  // =========================================================================

  async anchorEncounterCreate(kind, encounter, actorId = null) {
    const v = typeof encounter.get === 'function' ? encounter.get() : encounter;

    if (v.patient_id === undefined || v.patient_id === null) {
      logger.warn(
        `[blockchainService] anchorEncounterCreate(${kind}) skipped: ` +
        `missing patient_id on encounter id=${v.id}`
      );
      return null;
    }

    const payload = {
      id: v.id,
      patient_id: v.patient_id,
      encounter_date: v.encounter_date,
      created_at: v.created_at,
      updated_at: v.updated_at
    };

    return this.anchorSafe(`${kind}.create`, v.patient_id, payload, actorId, {
      encounter_id: v.id,
      patient_id: v.patient_id
    });
  }


  // =========================================================================
  // QUEUE
  // =========================================================================

  async anchorQueueEvent(eventType, entry, actorId = null) {
    const v = typeof entry.get === 'function' ? entry.get() : entry;
    if (v.patient_id === undefined || v.patient_id === null) {
      logger.warn(
        `[blockchainService] anchorQueueEvent(${eventType}) skipped: ` +
        `missing patient_id on entry id=${v.id}`
      );
      return null;
    }

    const payload = {
      id: v.id,
      patient_id: v.patient_id,
      queue_id: v.queue_id,
      status: v.status,
      created_at: v.created_at,
      updated_at: v.updated_at
    };

    return this.anchorSafe(`queue.${eventType}`, v.patient_id, payload, actorId, {
      queue_entry_id: v.id,
      patient_id: v.patient_id
    });
  }


  // =========================================================================
  // READ
  // =========================================================================

  async listRecentItems(count = 20, verbose = true, actorId = null, req = null) {
    const safeCount = Math.min(Math.max(Number(count) || 20, 1), 2000);
    const verboseBool =
      verbose === true || verbose === 'true' || verbose === 1 || verbose === '1';

    const result = await mc.tryRun(
      ['liststreamitems', STREAM, verboseBool, safeCount],
      { json: true }
    );

    audit.write({
      userId: actorId,
      action: 'LIST',
      entityType: 'BlockchainItem',
      metadata: { stream: STREAM, count: safeCount, verbose: verboseBool, ok: result.ok },
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent')
    });

    if (!result.ok) {
      logger.warn(`[blockchainService] listRecentItems failed: ${result.error}`);
      return [];
    }

    return Array.isArray(result.data) ? result.data : [];
  }


  async getItem(txid, actorId = null, req = null) {
    if (!txid) return null;

    const result = await mc.tryRun(
      ['getstreamitem', STREAM, txid, true],
      { json: true }
    );

    if (!result.ok || !result.data) {
      logger.warn(
        `[blockchainService] getItem(${txid}) failed: ` +
        `${result.error || 'no data'}`
      );
      return null;
    }

    const item = result.data;
    const record = decodeStreamPayload(item);

    audit.write({
      userId: actorId,
      action: 'READ',
      entityType: 'BlockchainItem',
      entityId: txid,
      metadata: { stream: STREAM, key: item.key },
      ipAddress: req?.ip,
      userAgent: req?.get?.('User-Agent')
    });

    return {
      txid: item.txid || txid,
      key: item.key,
      record,
      blockhash: item.blockhash,
      blockindex: item.blockindex,
      blocktime: item.blocktime,
      confirmations: item.confirmations
    };
  }


  async verify(txid, expectedPayload = null, actorId = null, req = null) {
    const verifyStart = performance.now();
    const item = await this.getItem(txid, actorId, req);

    if (!item) {
      return {
        txid, found: false, matches: null,
        verifyTimeMs: performance.now() - verifyStart
      };
    }

    const onChainHash = item.record?.payload_hash || null;
    const expectedHash = expectedPayload ? mc.hashPayload(expectedPayload) : null;
    const matches = expectedHash && onChainHash ? expectedHash === onChainHash : null;

    return {
      txid, found: true, matches, expectedHash, onChainHash,
      anchorBlocktime: item.blocktime
        ? new Date(item.blocktime * 1000).toISOString() : null,
      confirmations: item.confirmations,
      verifyTimeMs: performance.now() - verifyStart,
      record: item.record
    };
  }


  // =========================================================================
  // VERIFY PATIENT  (v2: HMAC-only payload; hard-deleted patients verify via
  // the presence of a patient.hard_delete anchor)
  // =========================================================================

  async verifyPatientAgainstChain(patientId, actorId = null, req = null) {
    const verifyStart = performance.now();

    const patient = await db.Patient.findByPk(patientId);
    const items = await this.listRecentItems(2000, true, actorId, req);

    const anchors = (items || [])
      .map(raw => {
        const decoded = decodeStreamPayload(raw);
        if (!decoded) return null;
        return {
          txid: raw.txid,
          blocktime: raw.blocktime,
          confirmations: raw.confirmations ?? 0,
          record: decoded
        };
      })
      .filter(item => {
        if (!item || !item.record) return false;
        const idMatch = String(item.record.entity_id) === String(patientId);
        const codeMatch =
          item.record.code &&
          patient?.patient_facility_code &&
          item.record.code === patient.patient_facility_code;
        return (idMatch || codeMatch) &&
               String(item.record.type || '').startsWith('patient.');
      })
      .sort((a, b) => new Date(b.record.ts) - new Date(a.record.ts));

    if (anchors.length === 0) {
      return {
        patientId, found: false, matches: null,
        reason: patient
          ? 'No on-chain anchor for this patient'
          : 'Patient not found and no on-chain anchor',
        verifyTimeMs: performance.now() - verifyStart
      };
    }

    const latest = anchors[0];
    const onChainHash = latest.record.payload_hash;
    const payloadVersion = latest.record.payload_version || 1;

    // ── CASE A: patient exists — recompute v2 payload and compare
    if (patient) {
      // If the anchor was written with the OLD payload version (v1: includes
      // ciphertext) and we've already migrated to v2, the hash will never
      // match. That's expected only BEFORE the reanchor script has run.
      // Once reanchored, all "latest" anchors are v2 and this warning stops.
      if (payloadVersion < 2) {
        logger.warn(
          `[blockchainService] patient ${patientId} latest anchor is ` +
          `payload_version=${payloadVersion} — run scripts/reanchorAllPatients.js`
        );
      }

      const recomputedHash = mc.hashPayload(this._patientPayload(patient));
      const matches = recomputedHash === onChainHash;
      const verifyTimeMs = performance.now() - verifyStart;

      audit.write({
        userId: actorId,
        action: 'VERIFY_PATIENT',
        entityType: 'BlockchainItem',
        metadata: {
          patientId, txid: latest.txid, onChainHash, recomputedHash,
          matches, verifyTimeMs, payloadVersion, mode: 'recompute'
        },
        ipAddress: req?.ip, userAgent: req?.get?.('User-Agent')
      });

      return {
        patientId, found: true, matches,
        onChainHash, recomputedHash,
        txid: latest.txid,
        confirmations: latest.confirmations,
        anchorBlocktime: latest.blocktime
          ? new Date(latest.blocktime * 1000).toISOString() : null,
        anchorSubmitTime: latest.record.ts || null,
        verifyTimeMs, payloadVersion,
        record: latest.record,
        mode: 'recompute',
        reason: matches ? null : 'Payload hash mismatch — record has been modified'
      };
    }

    // ── CASE B: patient missing — verify via the hard_delete anchor
    const isHardDeleteAnchor = latest.record.type === 'patient.hard_delete';
    const verifyTimeMs = performance.now() - verifyStart;

    audit.write({
      userId: actorId,
      action: 'VERIFY_PATIENT',
      entityType: 'BlockchainItem',
      metadata: {
        patientId, txid: latest.txid, onChainHash,
        matches: isHardDeleteAnchor, verifyTimeMs,
        payloadVersion, mode: 'anchor_only'
      },
      ipAddress: req?.ip, userAgent: req?.get?.('User-Agent')
    });

    return {
      patientId, found: true, matches: isHardDeleteAnchor,
      onChainHash, recomputedHash: null,
      txid: latest.txid,
      confirmations: latest.confirmations,
      anchorBlocktime: latest.blocktime
        ? new Date(latest.blocktime * 1000).toISOString() : null,
      anchorSubmitTime: latest.record.ts || null,
      verifyTimeMs, payloadVersion,
      record: latest.record,
      mode: 'anchor_only',
      reason: isHardDeleteAnchor
        ? null
        : 'Patient is missing from the database but the latest anchor is not a ' +
          'hard-delete event — the record was removed out-of-band'
    };
  }
}

const instance = new BlockchainService();
instance.decodeStreamPayload = decodeStreamPayload;

module.exports = instance;
module.exports.decodeStreamPayload = decodeStreamPayload;