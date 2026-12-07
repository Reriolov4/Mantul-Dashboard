'use strict';

// Fake-only orchestration checks for the indexed audit adapter.
// All Apps Script services are replaced in-memory; this never connects to Google.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const design = fs.readFileSync(path.join(root, 'MantulAuditEventIdIndexDesignContract.gs'), 'utf8');
const adapter = fs.readFileSync(path.join(root, 'MantulAuditEventIdIndexRuntimeAdapterV1.gs'), 'utf8');
const sandbox = { console, Date, JSON, Math, Number, String, Object, Array, RegExp, Error, Set };
vm.createContext(sandbox);
vm.runInContext(design, sandbox, { timeout: 5000 });
vm.runInContext(adapter, sandbox, { timeout: 5000 });

let tests = 0;
let batchCalls = 0;
const failures = [];
function check(name, condition) {
  tests++;
  if (!condition) failures.push(name);
}
function reset() {
  batchCalls = 0;
  sandbox.mantulAuditRT2Validate_ = () => expected;
  sandbox.mantulAuditIdxRT1Config_ = () => config;
  sandbox.mantulAuditIdxRT1Preflight_ = () => ({ spreadsheet: {}, ledger: {}, index: {}, metadata: {} });
  sandbox.mantulAuditIdxRT1RunLocked_ = (_ctx, _event, _cfg, state) => {
    state({ dispatch: 'APPLIED', readback: 'EXACT' });
    return { status: 'PENDING_LOCK_RELEASE', _dispatch: 'APPLIED', _readback: 'EXACT' };
  };
  sandbox.mantulAuditIdxRT1ReadProbe_ = () => ({ capacity: 16, homeIndex: 0, maxProbe: 1, probes: [{ index: 0, slot: null }] });
  sandbox.mantulAuditIdxDesignInspect_ = () => ({ status: 'INDEX_INSERT_SLOT', slotIndex: 0 });
  sandbox.Sheets = { Spreadsheets: { batchUpdate: () => { batchCalls++; throw new Error('unexpected write'); } } };
  sandbox.LockService = { getScriptLock: () => { let held=false; return {
    tryLock: () => { held=true; return true; },
    hasLock: () => held,
    releaseLock: () => { held=false; }
  }; } };
}
const expected = { envelope: { eventId: 'MRA1_' + 'a'.repeat(64), payloadDigest: 'b'.repeat(64),
  actor: 'actor', eventType: 'ACTION', occurredAt: 123 }, envelopeCanonical: '{"payloadDigest":"' + 'b'.repeat(64) + '"}' };
const config = { spreadsheetId: 'fake-id', ledgerTitle: 'LEDGER', indexTitle: 'INDEX',
  ledgerSheetId: 1, indexSheetId: 2, ledgerCapacity: 10, indexCapacity: 16,
  maxProbe: 1, reserveCells: 0, workbookCellLimit: 10000, hashVersion: 'MRA1_SHA256_PREFIX32_V1' };

reset();
let result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('ack_requires_applied_exact_readback_and_release', result.status === 'ACKNOWLEDGED' && result.acknowledged === true);

reset();
sandbox.LockService.getScriptLock = () => ({ tryLock: () => false, hasLock: () => false, releaseLock: () => {} });
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('lock_false_never_acknowledges', result.status === 'LOCK_UNAVAILABLE' && result.acknowledged === false);

reset();
sandbox.LockService.getScriptLock = () => { throw new Error('lock service unavailable'); };
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('lock_get_throw_fails_closed', result.status === 'LOCK_ACQUIRE_UNKNOWN' && result.acknowledged === false);

reset();
sandbox.LockService.getScriptLock = () => ({ tryLock: () => { throw new Error('tryLock ambiguous'); }, hasLock: () => false, releaseLock: () => {} });
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('lock_acquire_throw_fails_closed', result.status === 'LOCK_ACQUIRE_UNKNOWN' && result.acknowledged === false);

reset();
sandbox.LockService.getScriptLock = () => ({ tryLock: () => true, hasLock: () => true, releaseLock: () => { throw new Error('release unknown'); } });
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('release_throw_after_exact_write_withholds_ack',
  result.status === 'COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN' && result.acknowledged === false);

reset();
sandbox.mantulAuditIdxRT1RunLocked_ = () => ({ status: 'ALREADY_RECORDED_EXACT', acknowledged: true, row: 2 });
sandbox.LockService.getScriptLock = () => (()=>{let held=false;return{tryLock:()=>{held=true;return true;},hasLock:()=>held,releaseLock:()=>{held=false;}};})();
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('exact_replay_requires_successful_release', result.status === 'ALREADY_RECORDED_EXACT' && result.acknowledged === true);

reset();
sandbox.mantulAuditIdxRT1RunLocked_ = () => ({ status: 'ALREADY_RECORDED_EXACT', acknowledged: true, row: 2 });
sandbox.LockService.getScriptLock = () => ({ tryLock: () => true, hasLock: () => true, releaseLock: () => { throw new Error('release unknown'); } });
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('exact_replay_release_failure_withholds_ack',
  result.status === 'COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN' && result.acknowledged === false);

reset();
sandbox.mantulAuditRT2Validate_ = () => { throw new Error('invalid event'); };
let preflightCalls = 0;
sandbox.mantulAuditIdxRT1Preflight_ = () => { preflightCalls++; throw new Error('must not run'); };
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('invalid_event_stops_before_preflight', result.status === 'INPUT_OR_CONFIG_INVALID' && preflightCalls === 0);

reset();
sandbox.mantulAuditIdxRT1Preflight_ = () => { throw new Error('metadata unavailable'); };
result = sandbox.appendMantulRestoreAuditEventIndexedV1({}, {});
check('preflight_failure_stops_before_lock', result.status === 'PREFLIGHT_FAILED');

reset();
sandbox.LockService.getScriptLock = () => (()=>{let held=false;return{tryLock:()=>{held=true;return true;},hasLock:()=>held,releaseLock:()=>{held=false;}};})();
result = sandbox.reconcileMantulRestoreAuditEventIndexedV1({}, {});
check('reconcile_absent_index_is_unknown_not_retryable',
  result.status === 'OUTCOME_UNKNOWN' && result.automaticRetry === false);
check('reconcile_never_dispatches_batch_update', batchCalls === 0);

reset();
sandbox.LockService.getScriptLock = () => ({ tryLock: () => true, releaseLock: () => { throw new Error('release unknown'); } });
result = sandbox.reconcileMantulRestoreAuditEventIndexedV1({}, {});
check('reconcile_release_failure_is_unknown', result.status === 'OUTCOME_UNKNOWN' && result.acknowledged === false);

reset();
sandbox.LockService.getScriptLock = () => ({ tryLock: () => false, hasLock: () => false, releaseLock: () => {} });
result = sandbox.reconcileMantulRestoreAuditEventIndexedV1({}, {});
check('reconcile_lock_unavailable_is_non_mutating', result.status === 'LOCK_UNAVAILABLE' && result.acknowledged === false);

module.exports = { ok: failures.length === 0, tests, failures };
