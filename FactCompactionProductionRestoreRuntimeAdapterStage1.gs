/**
 * MANTUL PRODUCTION RESTORE — STAGE 1 REAL RUNTIME ADAPTER SMOKE TEST
 *
 * ISOLATED TEST PROJECT ONLY.
 * Scope: Script Properties + ScriptLock adapter behavior.
 * This file does not access SpreadsheetApp, DriveApp, audit sheets, triggers,
 * maintenance-gate state, restore sessions, FACT sheets, or production IDs.
 *
 * The test writes only namespaced temporary keys in this test project's
 * Script Properties. One persistence probe intentionally survives the first
 * invocation and is removed by verifyMantulRestoreRuntimeStage1PersistenceProbe()
 * in a separate invocation to check cross-invocation durability.
 */

const MANTUL_RESTORE_STAGE1_TEST_PREFIX_ = 'MANTUL_RESTORE_STAGE1_TEST_';
const MANTUL_RESTORE_STAGE1_PROBE_KEY_ = MANTUL_RESTORE_STAGE1_TEST_PREFIX_ + 'PERSISTENCE_PROBE';
const MANTUL_RESTORE_STAGE1_MAX_VALUE_CHARS_ = 8000;

function mantulRestoreStage1Digest_(canonicalText) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(canonicalText),
    Utilities.Charset.UTF_8
  );
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, '');
}

function mantulRestoreStage1WithScriptLock_(callback, timeoutMs) {
  if (typeof callback !== 'function') throw new Error('STAGE1_CALLBACK_REQUIRED');
  const lock = LockService.getScriptLock();
  const timeout = Number.isSafeInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : 5000;
  if (!lock.tryLock(timeout)) throw new Error('STAGE1_SCRIPT_LOCK_UNAVAILABLE');
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function mantulRestoreStage1Parse_(raw, operationId) {
  return mantulRestoreParseEnvelope_(raw, operationId, mantulRestoreStage1Digest_);
}

function mantulRestoreStage1Read_(props, key) {
  return mantulRestoreStage1WithScriptLock_(() => props.getProperty(key), 5000);
}

function mantulRestoreStage1SaveVerified_(props, key, serialized, operationId, expectedRevision) {
  return mantulRestoreStage1WithScriptLock_(() => {
    const currentRaw = props.getProperty(key);
    const current = currentRaw === null ? null : mantulRestoreStage1Parse_(currentRaw, operationId);
    if (current === null) {
      if (expectedRevision !== null || mantulRestoreStage1Parse_(serialized, operationId).revision !== 1) {
        throw new Error('STAGE1_INITIAL_REVISION_CONFLICT');
      }
    } else {
      if (!Number.isSafeInteger(expectedRevision) || current.revision !== expectedRevision) {
        throw new Error('STAGE1_REVISION_CONFLICT');
      }
      const next = mantulRestoreStage1Parse_(serialized, operationId);
      if (next.revision !== current.revision + 1) throw new Error('STAGE1_REVISION_NOT_MONOTONIC');
    }

    // A failure after setProperty is ambiguous. Never retry or perform range I/O here.
    props.setProperty(key, serialized);
    const readBack = props.getProperty(key);
    if (readBack !== serialized) throw new Error('STAGE1_PROPERTY_READBACK_MISMATCH');
    return mantulRestoreStage1Parse_(readBack, operationId);
  }, 5000);
}

function testMantulProductionRestoreRuntimeAdapterStage1() {
  const props = PropertiesService.getScriptProperties();
  const failures = [];
  let tests = 0;
  const check = (name, fn) => {
    tests++;
    try {
      if (fn() !== true) failures.push(name);
    } catch (err) {
      failures.push(name + ':' + String(err && err.message || err));
    }
  };
  const scratchKey = MANTUL_RESTORE_STAGE1_TEST_PREFIX_ + 'SCRATCH';
  const sizeKey = MANTUL_RESTORE_STAGE1_TEST_PREFIX_ + 'SIZE';
  const operationId = 'STAGE1-' + String(Date.now());
  const session = {operationId:operationId, phase:'STAGE1_SMOKE', activeBatch:null};
  let probePrepared = false;

  try {
    check('SCRIPT_LOCK_ACQUIRE_RELEASE', () => {
      return mantulRestoreStage1WithScriptLock_(() => true, 1000) === true;
    });

    check('SCRIPT_LOCK_HELD_DURING_CALLBACK', () => {
      return mantulRestoreStage1WithScriptLock_(() => {
        return LockService.getScriptLock().hasLock() === true;
      }, 1000) === true;
    });

    check('REAL_SHA256_DIGEST_FORMAT_AND_STABILITY', () => {
      const a = mantulRestoreStage1Digest_('mantul-stage1');
      const b = mantulRestoreStage1Digest_('mantul-stage1');
      return a === b && /^[A-Za-z0-9_-]{40,64}$/.test(a);
    });

    const built = mantulRestoreBuildEnvelope_({
      operationId:operationId,
      revision:1,
      session:session,
      workerLease:null,
      updatedAt:Date.now()
    }, mantulRestoreStage1Digest_);

    check('REAL_DIGEST_ENVELOPE_ROUND_TRIP', () => {
      const parsed = mantulRestoreStage1Parse_(built.serialized, operationId);
      return parsed.revision === 1 && parsed.session.operationId === operationId &&
        parsed.digest === built.envelope.digest;
    });

    check('SCRIPT_PROPERTIES_INITIAL_WRITE_AND_READBACK', () => {
      mantulRestoreStage1WithScriptLock_(() => props.deleteProperty(scratchKey), 5000);
      const saved = mantulRestoreStage1SaveVerified_(props, scratchKey,
        built.serialized, operationId, null);
      return saved.revision === 1 && mantulRestoreStage1Read_(props, scratchKey) === built.serialized;
    });

    check('SCRIPT_PROPERTIES_REVISION_INCREMENT', () => {
      const current = mantulRestoreStage1Parse_(mantulRestoreStage1Read_(props, scratchKey), operationId);
      const next = mantulRestoreNextEnvelope_(current, {
        operationId:operationId,
        expectedRevision:1,
        session:{operationId:operationId, phase:'STAGE1_REVISION_2', activeBatch:null},
        workerLease:null,
        updatedAt:Date.now()
      }, mantulRestoreStage1Digest_);
      const saved = mantulRestoreStage1SaveVerified_(props, scratchKey,
        next.serialized, operationId, 1);
      return saved.revision === 2;
    });

    check('STALE_REVISION_REJECTED_WITH_STATE_UNCHANGED', () => {
      const before = mantulRestoreStage1Read_(props, scratchKey);
      const current = mantulRestoreStage1Parse_(before, operationId);
      let rejected = false;
      try {
        const stale = mantulRestoreNextEnvelope_(current, {
          operationId:operationId,
          expectedRevision:1,
          session:{operationId:operationId, phase:'STALE', activeBatch:null},
          workerLease:null,
          updatedAt:Date.now()
        }, mantulRestoreStage1Digest_);
        mantulRestoreStage1SaveVerified_(props, scratchKey, stale.serialized, operationId, 1);
      } catch (err) {
        const message = String(err && err.message || err);
        rejected = message.indexOf('MANTUL_RESTORE_CONTRACT_REVISION_CONFLICT') >= 0 ||
          message.indexOf('STAGE1_REVISION_CONFLICT') >= 0;
      }
      return rejected && mantulRestoreStage1Read_(props, scratchKey) === before;
    });

    check('SCRIPT_PROPERTIES_8000_CHARACTER_VALUE_ROUND_TRIP', () => {
      const value = 'x'.repeat(MANTUL_RESTORE_STAGE1_MAX_VALUE_CHARS_);
      return mantulRestoreStage1WithScriptLock_(() => {
        props.setProperty(sizeKey, value);
        return props.getProperty(sizeKey) === value;
      }, 5000);
    });

    check('PERSISTENCE_PROBE_SLOT_AVAILABLE', () => {
      return mantulRestoreStage1WithScriptLock_(() =>
        props.getProperty(MANTUL_RESTORE_STAGE1_PROBE_KEY_) === null, 5000);
    });

    check('PERSISTENCE_PROBE_PREPARED_FOR_NEXT_INVOCATION', () => {
      const probe = {
        kind:'MANTUL_RESTORE_STAGE1_PERSISTENCE_PROBE',
        schemaVersion:1,
        nonce:mantulRestoreStage1Digest_(operationId + ':' + Date.now()),
        createdAt:Date.now()
      };
      return mantulRestoreStage1WithScriptLock_(() => {
        if (props.getProperty(MANTUL_RESTORE_STAGE1_PROBE_KEY_) !== null) return false;
        props.setProperty(MANTUL_RESTORE_STAGE1_PROBE_KEY_, JSON.stringify(probe));
        probePrepared = props.getProperty(MANTUL_RESTORE_STAGE1_PROBE_KEY_) === JSON.stringify(probe);
        return probePrepared;
      }, 5000);
    });
  } finally {
    try {
      mantulRestoreStage1WithScriptLock_(() => {
        props.deleteProperty(scratchKey);
        props.deleteProperty(sizeKey);
      }, 5000);
    } catch (cleanupError) {
      failures.push('TEMP_PROPERTY_CLEANUP:' + String(cleanupError.message || cleanupError));
    }
  }

  const result = {
    ok:failures.length === 0,
    testOnly:true,
    runtimeIntegrated:false,
    tests:tests,
    failures:failures,
    persistenceProbePrepared:probePrepared,
    scope:{
      scriptPropertiesOnly:true,
      scriptLockOnly:true,
      spreadsheetAccess:false,
      driveAccess:false,
      auditWrite:false,
      maintenanceGateAccess:false,
      restoreWriter:false,
      productionMutation:false
    },
    next:'If ok=true, run verifyMantulRestoreRuntimeStage1PersistenceProbe() in a separate Apps Script invocation.'
  };
  Logger.log('MANTUL RESTORE STAGE1 RESULT: ' + JSON.stringify(result));
  return result;
}

/**
 * Run in a separate Apps Script invocation after the Stage 1 smoke test.
 * Reads the persisted marker, validates its shape, then deletes only that marker.
 */
function verifyMantulRestoreRuntimeStage1PersistenceProbe() {
  const props = PropertiesService.getScriptProperties();
  const result = mantulRestoreStage1WithScriptLock_(() => {
    const raw = props.getProperty(MANTUL_RESTORE_STAGE1_PROBE_KEY_);
    if (!raw) return {
      ok:false,
      testOnly:true,
      phase:'PERSISTENCE_PROBE_MISSING',
      message:'Run testMantulProductionRestoreRuntimeAdapterStage1() first.'
    };
    let probe;
    try { probe = JSON.parse(raw); }
    catch (err) { throw new Error('STAGE1_PERSISTENCE_PROBE_CORRUPT'); }
    if (!probe || probe.kind !== 'MANTUL_RESTORE_STAGE1_PERSISTENCE_PROBE' ||
        probe.schemaVersion !== 1 || !/^[A-Za-z0-9_-]{40,64}$/.test(String(probe.nonce || '')) ||
        !Number.isSafeInteger(probe.createdAt)) {
      throw new Error('STAGE1_PERSISTENCE_PROBE_INVALID');
    }
    props.deleteProperty(MANTUL_RESTORE_STAGE1_PROBE_KEY_);
    if (props.getProperty(MANTUL_RESTORE_STAGE1_PROBE_KEY_) !== null) {
      throw new Error('STAGE1_PERSISTENCE_PROBE_DELETE_READBACK_FAILED');
    }
    return {
      ok:true,
      testOnly:true,
      phase:'CROSS_INVOCATION_PERSISTENCE_PASS',
      probeAgeMs:Math.max(0, Date.now() - probe.createdAt),
      removedProbe:true,
      spreadsheetAccess:false,
      productionMutation:false
    };
  }, 5000);
  Logger.log('MANTUL RESTORE STAGE1 PERSISTENCE RESULT: ' + JSON.stringify(result));
  return result;
}
