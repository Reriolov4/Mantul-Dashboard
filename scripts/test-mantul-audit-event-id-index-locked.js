'use strict';

// Fake-only tests for the locked operation body. The actual
// mantulAuditIdxRT1RunLocked_ implementation runs against in-memory sheet,
// range, and Advanced Sheets API doubles; no Google service is contacted.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const sandbox = {
  console, Date, JSON, Math, Number, String, Object, Array, RegExp, Error, Set,
  SpreadsheetApp: {}, LockService: {}, Sheets: {}
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'MantulAuditEventIdIndexDesignContract.gs'), 'utf8'), sandbox, { timeout: 5000 });
vm.runInContext(fs.readFileSync(path.join(root, 'MantulAuditEventIdIndexRuntimeAdapterV1.gs'), 'utf8'), sandbox, { timeout: 5000 });

const runLocked = sandbox.mantulAuditIdxRT1RunLocked_;
const eventId = 'MRA1_' + '0'.repeat(64);
const digest = 'b'.repeat(64);
const event = {
  envelope: { eventId, payloadDigest: digest, actor: 'fake-operator', eventType: 'RESTORE_TEST', occurredAt: 1700000000000 },
  envelopeCanonical: JSON.stringify({ eventId, payloadDigest: digest, actor: 'fake-operator', eventType: 'RESTORE_TEST', occurredAt: 1700000000000 })
};
const config = {
  spreadsheetId: 'fake-spreadsheet', ledgerSheetId: 11, indexSheetId: 22,
  ledgerCapacity: 10, indexCapacity: 16, maxProbe: 4
};

let tests = 0;
const failures = [];
function check(name, condition, detail) {
  tests++;
  if (!condition) failures.push({ name, detail: detail || null });
}
function blankRow(width) { return new Array(width).fill(''); }
function isBlank(row) { return row.every(v => v === '' || v === null || typeof v === 'undefined'); }
function rawToValue(cell) {
  const value = cell && cell.userEnteredValue ? cell.userEnteredValue : cell;
  if (Object.prototype.hasOwnProperty.call(value, 'stringValue')) return value.stringValue;
  if (Object.prototype.hasOwnProperty.call(value, 'numberValue')) return value.numberValue;
  if (Object.prototype.hasOwnProperty.call(value, 'boolValue')) return value.boolValue;
  return '';
}
function createHarness(options) {
  const o = options || {};
  const ledgerRows = [ ['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'] ];
  const indexRows = [ ['STATE','EVENT_ID','PAYLOAD_DIGEST','LEDGER_ROW','SCHEMA_VERSION'] ];
  for (let i = 0; i < config.ledgerCapacity; i++) ledgerRows.push(blankRow(7));
  for (let i = 0; i < config.indexCapacity; i++) indexRows.push(blankRow(5));
  let batchCalls = 0;
  let indexProbeReads = 0;
  let ledgerReadbackReads = 0;

  function makeSheet(kind) {
    const rows = kind === 'ledger' ? ledgerRows : indexRows;
    return {
      getLastRow() {
        for (let i = rows.length - 1; i >= 0; i--) if (!isBlank(rows[i])) return i + 1;
        return 0;
      },
      getRange(row, column, numRows, numColumns) {
        if(o.nullRangeKind===kind && (!o.nullRangeRow || o.nullRangeRow===row)) return null;
        if(o.missingGetValuesKind===kind && (!o.missingGetValuesRow || o.missingGetValuesRow===row)) return {};
        return {
          getValues() {
            if(o.nonArrayValuesKind===kind && (!o.nonArrayValuesRow || o.nonArrayValuesRow===row)) return null;
            if (kind === 'index' && numRows > 1) {
              indexProbeReads++;
              const values = rows.slice(row - 1, row - 1 + numRows).map(r => r.slice(column - 1, column - 1 + numColumns));
              return o.incompleteProbe ? values.slice(0, Math.max(0, values.length - 1)) : values;
            }
            if (kind === 'index' && o.occupyTargetAfterProbe && indexProbeReads > 0 && batchCalls === 0) {
              rows[row - 1] = ['OCCUPIED', 'MRA1_' + 'f'.repeat(64), 'f'.repeat(64), 2, 1];
            }
            if (kind === 'ledger' && batchCalls > 0) {
              ledgerReadbackReads++;
              if (o.failLedgerReadback && ledgerReadbackReads > 0) throw new Error('fake ledger readback failure');
            }
            return rows.slice(row - 1, row - 1 + numRows).map(r => r.slice(column - 1, column - 1 + numColumns));
          }
        };
      }
    };
  }

  const ledger = makeSheet('ledger');
  const index = makeSheet('index');
  sandbox.Sheets = { Spreadsheets: { batchUpdate(request, spreadsheetId) {
    batchCalls++;
    if (spreadsheetId !== config.spreadsheetId) throw new Error('wrong fake spreadsheet');
    if (o.throwOnDispatch) throw new Error('fake dispatch transport failure');
    if (o.malformedResponse) return { replies: [] };
    if (!o.skipApply) {
      request.requests.forEach(req => {
        const u = req.updateCells;
        const row = u.range.startRowIndex;
        const col = u.range.startColumnIndex;
        const target = u.range.sheetId === config.ledgerSheetId ? ledgerRows : indexRows;
        const values = u.rows[0].values.map(rawToValue);
        for (let j = 0; j < values.length; j++) target[row][col + j] = values[j];
      });
      if (o.mismatchReadback) indexRows[1][1] = 'MRA1_' + 'f'.repeat(64);
    }
    return { replies: [{}, {}] };
  } } };

  return {
    context: { spreadsheet: {}, ledger, index, metadata: {} },
    ledgerRows, indexRows,
    get batchCalls() { return batchCalls; }
  };
}
function invoke(harness) {
  const states = [];
  let result, thrown = null;
  try { result = runLocked(harness.context, event, config, state => states.push(state)); }
  catch (err) { thrown = String(err && err.message || err); }
  return { result, thrown, states };
}
function slot(id, payload, row) {
  return ['OCCUPIED', id, payload, row, 1];
}
function seedExactPair(h) {
  const plan = sandbox.mantulAuditIdxDesignBuildBatch_({
    spreadsheetId: config.spreadsheetId, ledgerSheetId: config.ledgerSheetId,
    indexSheetId: config.indexSheetId, ledgerRow: 2, slotIndex: 0,
    capacity: config.indexCapacity, ledgerTargetBlank: true, indexSlotEmpty: true, event
  });
  plan.requests.forEach(req => {
    const u = req.updateCells, target = u.range.sheetId === config.ledgerSheetId ? h.ledgerRows : h.indexRows;
    const values = u.rows[0].values.map(rawToValue);
    values.forEach((v, i) => target[u.range.startRowIndex][u.range.startColumnIndex + i] = v);
  });
}

if (typeof runLocked !== 'function') {
  check('locked_operation_source_available', false);
} else {
  let h = createHarness();
  let r = invoke(h);
  check('actual_locked_body_writes_two_sides_then_returns_pending_release',
    !r.thrown && r.result.status === 'PENDING_LOCK_RELEASE' &&
    r.result.acknowledged !== true && h.batchCalls === 1 &&
    r.states.some(s => s.dispatch === 'APPLIED' && s.readback === 'EXACT'), { thrown:r.thrown, result:r.result, states:r.states, batchCalls:h.batchCalls, ledger:h.ledgerRows[1], index:h.indexRows[1] });

  h = createHarness({ incompleteProbe: true }); r = invoke(h);
  check('truncated_index_probe_fails_closed_before_dispatch',
    !!r.thrown && /INDEX_RANGE_READ_INCOMPLETE/.test(r.thrown) && h.batchCalls === 0);

  h = createHarness({ nullRangeKind: 'index' }); r = invoke(h);
  check('null_index_range_object_fails_closed_before_dispatch',
    !!r.thrown && /RANGE_READ_METHOD_INVALID/.test(r.thrown) && h.batchCalls === 0);

  h = createHarness({ missingGetValuesKind: 'index' }); r = invoke(h);
  check('index_range_without_getvalues_fails_closed_before_dispatch',
    !!r.thrown && /RANGE_READ_METHOD_INVALID/.test(r.thrown) && h.batchCalls === 0);

  h = createHarness({ nonArrayValuesKind: 'index' }); r = invoke(h);
  check('non_array_index_probe_values_fail_closed_before_dispatch',
    !!r.thrown && /INDEX_RANGE_READ_INCOMPLETE/.test(r.thrown) && h.batchCalls === 0);

  h = createHarness(); h.indexRows[1] = ['BROKEN','bad','bad',2,1]; r = invoke(h);
  check('corrupt_index_slot_stops_before_dispatch',
    !r.thrown && r.result.status === 'INDEX_SLOT_CORRUPT' && h.batchCalls === 0);

  h = createHarness();
  h.indexRows[1] = slot(eventId, digest, 2);
  h.indexRows[2] = slot(eventId, digest, 3);
  r = invoke(h);
  check('duplicate_event_id_in_probe_stops_before_dispatch',
    !r.thrown && r.result.status === 'INDEX_DUPLICATE_EVENT_ID' && h.batchCalls === 0);

  h = createHarness();
  h.indexRows[2] = slot(eventId, digest, 2);
  r = invoke(h);
  check('empty_slot_before_matching_id_is_chain_corruption',
    !r.thrown && r.result.status === 'INDEX_CHAIN_CORRUPT' && h.batchCalls === 0);

  h = createHarness();
  for (let i = 0; i < config.maxProbe; i++) h.indexRows[i + 1] = slot('MRA1_' + String(i + 1).padStart(64, '0'), 'c'.repeat(64), i + 2);
  r = invoke(h);
  check('full_probe_window_is_not_treated_as_insertable',
    !r.thrown && r.result.status === 'INDEX_PROBE_LIMIT' && h.batchCalls === 0);

  h = createHarness();
  for (let i = 1; i <= config.ledgerCapacity; i++) h.ledgerRows[i] = ['occupied','','','','','', ''];
  r = invoke(h);
  check('ledger_capacity_exhaustion_stops_before_dispatch',
    !r.thrown && r.result.status === 'LEDGER_CAPACITY_EXHAUSTED' && h.batchCalls === 0);

  h = createHarness({ occupyTargetAfterProbe: true }); r = invoke(h);
  check('target_recheck_detects_slot_occupied_after_probe',
    !r.thrown && r.result.status === 'TARGET_NOT_BLANK' && h.batchCalls === 0);

  const originalValidatePlan = sandbox.mantulAuditIdxDesignValidateBatchPlan_;
  sandbox.mantulAuditIdxDesignValidateBatchPlan_ = () => ({ valid: false, status: 'FAKE_PLAN_REJECTED' });
  h = createHarness(); r = invoke(h);
  sandbox.mantulAuditIdxDesignValidateBatchPlan_ = originalValidatePlan;

  const originalValidatePlanStrict = sandbox.mantulAuditIdxDesignValidateBatchPlan_;
  sandbox.mantulAuditIdxDesignValidateBatchPlan_ = () => ({ valid: 'true', status: 'BATCH_PLAN_VALID' });
  h = createHarness(); r = invoke(h);
  check('truthy_non_boolean_batch_plan_verdict_is_rejected',
    !r.thrown && r.result.status === 'BATCH_PLAN_REJECTED' && h.batchCalls === 0);
  sandbox.mantulAuditIdxDesignValidateBatchPlan_ = originalValidatePlanStrict;
  check('definitive_pre_dispatch_plan_rejection_is_not_ambiguous',
    !r.thrown && r.result.status === 'BATCH_PLAN_REJECTED' && h.batchCalls === 0);

  h = createHarness({ throwOnDispatch: true }); r = invoke(h);
  check('dispatch_exception_is_ambiguous_and_never_retried',
    !r.thrown && r.result.status === 'OUTCOME_UNKNOWN' &&
    r.result.acknowledged === false && r.result.automaticRetry === false && h.batchCalls === 1);

  h = createHarness({ malformedResponse: true }); r = invoke(h);
  check('malformed_batch_response_is_ambiguous',
    !r.thrown && r.result.status === 'OUTCOME_UNKNOWN' && r.result.acknowledged === false && h.batchCalls === 1);

  h = createHarness({ failLedgerReadback: true }); r = invoke(h);
  check('ledger_readback_exception_withholds_confirmation',
    !r.thrown && r.result.status === 'COMMITTED_UNVERIFIED' &&
    r.result.acknowledged === false && r.result.reason === 'READBACK_FAILED');

  h = createHarness({ mismatchReadback: true }); r = invoke(h);
  check('two_sided_readback_mismatch_withholds_confirmation',
    !r.thrown && r.result.status === 'COMMITTED_UNVERIFIED' &&
    r.result.acknowledged === false && r.result.reason === 'READBACK_VALUE_MISMATCH');

  h = createHarness(); seedExactPair(h); const seededPair = { ledger:h.ledgerRows[1], index:h.indexRows[1] }; r = invoke(h);
  check('exact_replay_verifies_full_ledger_pair_without_dispatch',
    !r.thrown && r.result.status === 'ALREADY_RECORDED_EXACT' &&
    r.result.acknowledged === true && h.batchCalls === 0, { thrown:r.thrown, result:r.result, batchCalls:h.batchCalls, seededPair, ledger:h.ledgerRows[1], index:h.indexRows[1] });

  h = createHarness(); seedExactPair(h); h.ledgerRows[1][4] = '{"tampered":true}'; r = invoke(h);
  check('ledger_envelope_tamper_blocks_exact_replay',
    !r.thrown && r.result.status === 'INDEX_LEDGER_INTEGRITY_FAILURE' &&
    r.result.acknowledged === false && h.batchCalls === 0, { thrown:r.thrown, result:r.result, batchCalls:h.batchCalls });
}

module.exports = { ok: failures.length === 0, tests, failures, testOnly: true,
  realSpreadsheetAccess: false, realAdvancedSheetsAccess: false, realLockAccess: false,
  sinkCreated: false, productionAccess: false, backupAccess: false, gateAccess: false,
  factAccess: false, restoreWriterAccess: false, triggerAccess: false, deployment: false,
  productionMutation: false };
