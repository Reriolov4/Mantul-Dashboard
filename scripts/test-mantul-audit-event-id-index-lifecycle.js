'use strict';

// Integrated fake lifecycle: real public append entry point + real locked body.
// All Google services are replaced with deterministic in-memory doubles.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const sandbox = { console, Date, JSON, Math, Number, String, Object, Array, RegExp, Error, Set };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'MantulAuditEventIdIndexDesignContract.gs'), 'utf8'), sandbox, { timeout: 5000 });
vm.runInContext(fs.readFileSync(path.join(root, 'MantulAuditEventIdIndexRuntimeAdapterV1.gs'), 'utf8'), sandbox, { timeout: 5000 });

const eventId = 'MRA1_' + '0'.repeat(64);
const digest = 'b'.repeat(64);
const event = {
  envelope: { eventId, payloadDigest: digest, actor: 'fake-operator', eventType: 'RESTORE_TEST', occurredAt: 1700000000000 },
  envelopeCanonical: JSON.stringify({ eventId, payloadDigest: digest, actor: 'fake-operator', eventType: 'RESTORE_TEST', occurredAt: 1700000000000 })
};
const config = {
  spreadsheetId: 'fake-spreadsheet', ledgerTitle: 'FAKE_LEDGER', indexTitle: 'FAKE_INDEX',
  ledgerSheetId: 11, indexSheetId: 22, ledgerCapacity: 10, indexCapacity: 16,
  maxProbe: 4, reserveCells: 0, workbookCellLimit: 10000,
  hashVersion: 'MRA1_SHA256_PREFIX32_V1'
};
let tests = 0;
const failures = [];
function check(name, ok, detail) { tests++; if (!ok) failures.push({ name, detail: detail || null }); }
function blank(n) { return new Array(n).fill(''); }
function isBlank(r) { return r.every(v => v === '' || v === null || typeof v === 'undefined'); }
function decode(cell) {
  const v = cell && cell.userEnteredValue ? cell.userEnteredValue : cell;
  if (Object.prototype.hasOwnProperty.call(v, 'stringValue')) return v.stringValue;
  if (Object.prototype.hasOwnProperty.call(v, 'numberValue')) return v.numberValue;
  if (Object.prototype.hasOwnProperty.call(v, 'boolValue')) return v.boolValue;
  return '';
}
function makeHarness(o) {
  o = o || {};
  const ledgerRows = [['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME']];
  const indexRows = [['STATE','EVENT_ID','PAYLOAD_DIGEST','LEDGER_ROW','SCHEMA_VERSION']];
  for (let i=0;i<config.ledgerCapacity;i++) ledgerRows.push(blank(7));
  for (let i=0;i<config.indexCapacity;i++) indexRows.push(blank(5));
  let batchCalls=0, probeReads=0, indexSingleReads=0, releaseCalls=0, lockCalls=0, hasLockCalls=0;
  let lockAcquired=false;
  const ledger = {
    getLastRow() { if(o.failGetLastRow) throw new Error('fake getLastRow failure'); if(Object.prototype.hasOwnProperty.call(o,'lastRowValue')) return o.lastRowValue; for(let i=ledgerRows.length-1;i>=0;i--) if(!isBlank(ledgerRows[i])) return i+1; return 0; },
    getRange(row,col,nr,nc) {
      if(o.nullLedgerRange && (!o.nullLedgerRangeAfterDispatch || batchCalls>0)) return null;
      if(o.missingLedgerGetValues && (!o.missingLedgerGetValuesAfterDispatch || batchCalls>0)) return {};
      return { getValues() {
      if(o.nonArrayLedgerValues && (!o.nonArrayLedgerValuesAfterDispatch || batchCalls>0)) return null;
      if (o.failLedgerTargetRead && batchCalls===0 && row===2) throw new Error('fake ledger target read failure');
      if (o.failLedgerReadback && batchCalls>0) throw new Error('fake ledger readback failure');
      const values=ledgerRows.slice(row-1,row-1+nr).map(r=>r.slice(col-1,col-1+nc));
      return o.malformedLedgerReadback && batchCalls>0 ? values.map(r=>r.slice(0,6)) : values;
    }}; }
  };
  const index = {
    getRange(row,col,nr,nc) {
      if(o.nullIndexRange && (!o.nullIndexRangeAfterDispatch || batchCalls>0)) return null;
      if(o.missingIndexGetValues && (!o.missingIndexGetValuesAfterDispatch || batchCalls>0)) return {};
      return { getValues() {
      if(o.nonArrayIndexValues && (!o.nonArrayIndexValuesAfterDispatch || batchCalls>0)) return null;
      if(nr>1) {
        probeReads++;
        const vals=indexRows.slice(row-1,row-1+nr).map(r=>r.slice(col-1,col-1+nc));
        return o.incompleteProbe ? vals.slice(0,Math.max(0,vals.length-1)) : vals;
      }
      indexSingleReads++;
      if(o.occupyTargetAfterProbe && probeReads>0 && batchCalls===0) indexRows[row-1]=['OCCUPIED','MRA1_'+'f'.repeat(64),'f'.repeat(64),2,1];
      if(o.failIndexTargetRead && probeReads>0 && batchCalls===0) throw new Error('fake index target read failure');
      const values=indexRows.slice(row-1,row-1+nr).map(r=>r.slice(col-1,col-1+nc));
      return o.malformedIndexReadback && batchCalls>0 ? values.map(r=>r.slice(0,4)) : values;
    }}; }
  };
  sandbox.mantulAuditRT2Validate_ = () => Object.prototype.hasOwnProperty.call(o,'validatorResult') ? o.validatorResult : event;
  sandbox.SpreadsheetApp = {};
  sandbox.mantulAuditIdxRT1Preflight_ = () => {
    if(o.preflightFailure) throw new Error('fake preflight failure');
    return { spreadsheet:{}, ledger, index, metadata:{} };
  };
  sandbox.LockService = { getScriptLock() {
    lockCalls++;
    if(o.getLockThrows) throw new Error('fake getScriptLock failure');
    return {
      tryLock() {
        if(o.tryLockThrowsAfterAcquire) { lockAcquired=true; throw new Error('fake tryLock failure after acquisition'); }
        if(o.tryLockThrows) throw new Error('fake tryLock failure');
        lockAcquired=!o.lockUnavailable;
        if(o.tryLockMalformed) return 'true';
        return lockAcquired;
      },
      hasLock() {
        hasLockCalls++;
        if(o.hasLockThrowsAcquire && hasLockCalls===1) throw new Error('fake hasLock acquisition failure');
        if(o.hasLockMalformedAcquire && hasLockCalls===1) return 'true';
        if(o.hasLockMalformedRelease && hasLockCalls>1) return 'false';
        if(o.hasLockThrowsRelease && hasLockCalls>1) throw new Error('fake hasLock release verification failure');
        if(o.hasLockAcquireFalse && hasLockCalls===1) { lockAcquired=false; return false; }
        if(o.silentRelease && releaseCalls>0) return true;
        return lockAcquired;
      },
      releaseLock() {
        releaseCalls++;
        if(o.missingReleaseLock) return;
        if(o.releaseThrowsAfterRelease) { lockAcquired=false; throw new Error('fake release failure after release'); }
        if(o.releaseThrows) throw new Error('fake release failure');
        if(!o.silentRelease) lockAcquired=false;
      }
    };
  }};
  sandbox.Sheets = { Spreadsheets: { batchUpdate(req,id) {
    batchCalls++;
    if(id!==config.spreadsheetId) throw new Error('wrong spreadsheet');
    if(o.dispatchThrows) throw new Error('fake ambiguous dispatch');
    if(o.malformedResponse) return { replies:[] };
    if(o.malformedReply) return { replies:[{},null] };
    if(!o.skipApply) {
      req.requests.forEach(r=>{
        const u=r.updateCells, target=u.range.sheetId===config.ledgerSheetId?ledgerRows:indexRows;
        const vals=u.rows[0].values.map(decode);
        vals.forEach((v,i)=>target[u.range.startRowIndex][u.range.startColumnIndex+i]=v);
      });
      if(o.mismatchReadback) indexRows[1][1]='MRA1_'+'f'.repeat(64);
      if(o.dateLedgerReadback) ledgerRows[1][5]=new Date(1700000000000);
      if(o.nonFiniteLedgerReadback) ledgerRows[1][5]=Infinity;
    }
    return { replies:[{},{}] };
  }}};
  function seedExactPair() {
    const home=sandbox.mantulAuditIdxDesignHome_(eventId,config.indexCapacity);
    const plan=sandbox.mantulAuditIdxDesignBuildBatch_({
      spreadsheetId:config.spreadsheetId,ledgerSheetId:config.ledgerSheetId,indexSheetId:config.indexSheetId,
      ledgerRow:2,slotIndex:home,capacity:config.indexCapacity,ledgerTargetBlank:true,indexSlotEmpty:true,event
    });
    plan.requests.forEach(r=>{
      const u=r.updateCells,target=u.range.sheetId===config.ledgerSheetId?ledgerRows:indexRows;
      u.rows[0].values.map(decode).forEach((v,i)=>target[u.range.startRowIndex][u.range.startColumnIndex+i]=v);
    });
  }
  if(o.corruptIndex) { const home=sandbox.mantulAuditIdxDesignHome_(eventId,config.indexCapacity); indexRows[home+1]=['BROKEN','bad','bad',2,1]; }
  if(o.ledgerFull) for(let i=1;i<=config.ledgerCapacity;i++) ledgerRows[i]=['occupied','','','','','', ''];
  return {
    invoke() { return sandbox.appendMantulRestoreAuditEventIndexedV1(event,config); },
    seedExactPair, ledgerRows,indexRows,
    stats:()=>({batchCalls,probeReads,indexSingleReads,releaseCalls,lockCalls,lockAcquired})
  };
}
if(typeof sandbox.appendMantulRestoreAuditEventIndexedV1!=='function' ||
   typeof sandbox.mantulAuditIdxRT1RunLocked_!=='function') {
  check('real_public_and_locked_functions_available',false);
} else {
  let h=makeHarness(), r=h.invoke(), s=h.stats();
  check('success_ack_only_after_batch_readback_and_release',
    r.status==='ACKNOWLEDGED'&&r.acknowledged===true&&s.batchCalls===1&&s.releaseCalls===1&&!s.lockAcquired);

  h=makeHarness({incompleteProbe:true}); r=h.invoke(); s=h.stats();
  check('probe_exception_releases_acquired_lock_without_ack',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&!s.lockAcquired&&s.batchCalls===0);

  h=makeHarness({corruptIndex:true}); r=h.invoke(); s=h.stats();
  check('corrupt_index_early_return_releases_lock',
    r.status==='INDEX_SLOT_CORRUPT'&&r.acknowledged===false&&s.releaseCalls===1);

  h=makeHarness({ledgerFull:true}); r=h.invoke(); s=h.stats();
  check('ledger_capacity_early_return_releases_lock',
    r.status==='LEDGER_CAPACITY_EXHAUSTED'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({occupyTargetAfterProbe:true}); r=h.invoke(); s=h.stats();
  check('occupied_target_early_return_releases_lock',
    r.status==='TARGET_NOT_BLANK'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({nullIndexRange:true}); r=h.invoke(); s=h.stats();
  check('null_index_range_object_releases_lock_without_dispatch',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({missingLedgerGetValues:true}); r=h.invoke(); s=h.stats();
  check('ledger_range_without_getvalues_releases_lock_without_dispatch',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({nonArrayLedgerValues:true}); r=h.invoke(); s=h.stats();
  check('non_array_ledger_target_values_releases_lock_without_dispatch',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({nonArrayIndexValues:true}); r=h.invoke(); s=h.stats();
  check('non_array_index_probe_values_releases_lock_without_dispatch',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({nullLedgerRange:true,nullLedgerRangeAfterDispatch:true}); r=h.invoke(); s=h.stats();
  check('null_ledger_readback_range_after_dispatch_never_acks',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===1);

  h=makeHarness({nonArrayIndexValues:true,nonArrayIndexValuesAfterDispatch:true}); r=h.invoke(); s=h.stats();
  check('non_array_index_readback_after_dispatch_never_acks',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===1);

  h=makeHarness({hasLockMalformedAcquire:true}); r=h.invoke(); s=h.stats();
  check('non_boolean_haslock_acquisition_is_unknown_and_owned_lock_released',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&!s.lockAcquired&&s.batchCalls===0);

  h=makeHarness({hasLockMalformedRelease:true}); r=h.invoke(); s=h.stats();
  check('non_boolean_haslock_release_verification_withholds_ack',
    r.status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1);

  h=makeHarness({missingReleaseLock:true}); r=h.invoke(); s=h.stats();
  check('missing_release_method_never_acks_while_lock_remains_held',
    r.status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&s.lockAcquired);

  h=makeHarness({failLedgerTargetRead:true}); r=h.invoke(); s=h.stats();
  check('ledger_target_read_exception_releases_acquired_lock',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({validatorResult:null}); r=h.invoke(); s=h.stats();
  check('null_nonthrowing_event_validator_result_is_rejected_before_services',
    r.status==='INPUT_OR_CONFIG_INVALID'&&r.acknowledged===false&&s.lockCalls===0&&s.batchCalls===0);

  h=makeHarness({malformedReply:true}); r=h.invoke(); s=h.stats();
  check('malformed_batch_reply_entry_never_acknowledges_and_releases_lock',
    r.status==='OUTCOME_UNKNOWN'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===1);

  h=makeHarness({failGetLastRow:true}); r=h.invoke(); s=h.stats();
  check('ledger_last_row_exception_releases_acquired_lock',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&
    s.releaseCalls===1&&s.batchCalls===0);

  [NaN,-1,1.5,Infinity].forEach((badLastRow,i)=>{
    h=makeHarness({lastRowValue:badLastRow}); r=h.invoke(); s=h.stats();
    check('abnormal_ledger_last_row_'+i+'_fails_closed_and_releases_lock',
      r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&
      /LEDGER_LAST_ROW_INVALID/.test(r.error)&&s.releaseCalls===1&&s.batchCalls===0);
  });

  h=makeHarness({failIndexTargetRead:true}); r=h.invoke(); s=h.stats();
  check('index_target_read_exception_releases_acquired_lock',
    r.status==='RUNTIME_OPERATION_FAILED'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===0);

  h=makeHarness({malformedLedgerReadback:true}); r=h.invoke(); s=h.stats();
  check('malformed_ledger_readback_shape_withholds_ack_and_releases',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===1);

  h=makeHarness({malformedIndexReadback:true}); r=h.invoke(); s=h.stats();
  check('malformed_index_readback_shape_withholds_ack_and_releases',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===1);

  h=makeHarness({dateLedgerReadback:true}); r=h.invoke(); s=h.stats();
  check('date_typed_readback_is_rejected_and_lock_released',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&r.reason==='READBACK_FAILED'&&/DATE_CELL_UNSUPPORTED/.test(r.error)&&s.releaseCalls===1);

  h=makeHarness({nonFiniteLedgerReadback:true}); r=h.invoke(); s=h.stats();
  check('nonfinite_typed_readback_is_rejected_and_lock_released',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&r.reason==='READBACK_FAILED'&&/CELL_VALUE_NONFINITE/.test(r.error)&&s.releaseCalls===1);

  const validate=sandbox.mantulAuditIdxDesignValidateBatchPlan_;
  sandbox.mantulAuditIdxDesignValidateBatchPlan_=()=>({valid:false,status:'FAKE_REJECT'});
  h=makeHarness(); r=h.invoke(); s=h.stats();
  sandbox.mantulAuditIdxDesignValidateBatchPlan_=validate;
  check('pre_dispatch_rejection_releases_lock_without_dispatch',
    r.status==='BATCH_PLAN_REJECTED'&&s.releaseCalls===1&&s.batchCalls===0&&r.acknowledged===false);

  h=makeHarness({dispatchThrows:true}); r=h.invoke(); s=h.stats();
  check('ambiguous_dispatch_releases_lock_but_never_acks_or_retries',
    r.status==='OUTCOME_UNKNOWN'&&r.acknowledged===false&&r.automaticRetry===false&&s.batchCalls===1&&s.releaseCalls===1);

  h=makeHarness({malformedResponse:true}); r=h.invoke(); s=h.stats();
  check('malformed_dispatch_response_releases_lock_without_ack',
    r.status==='OUTCOME_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1);

  h=makeHarness({failLedgerReadback:true}); r=h.invoke(); s=h.stats();
  check('readback_exception_releases_lock_without_ack',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&s.releaseCalls===1);

  h=makeHarness({mismatchReadback:true}); r=h.invoke(); s=h.stats();
  check('readback_mismatch_releases_lock_without_ack',
    r.status==='COMMITTED_UNVERIFIED'&&r.acknowledged===false&&s.releaseCalls===1);

  h=makeHarness({releaseThrows:true}); r=h.invoke(); s=h.stats();
  check('release_exception_after_exact_readback_withholds_ack',
    r.status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN'&&r.acknowledged===false&&s.batchCalls===1&&s.releaseCalls===1);

  h=makeHarness({releaseThrowsAfterRelease:true}); r=h.invoke(); s=h.stats();
  check('release_exception_with_verified_unlocked_postcondition_allows_ack',
    r.status==='ACKNOWLEDGED'&&r.acknowledged===true&&s.batchCalls===1&&s.releaseCalls===1&&!s.lockAcquired);

  h=makeHarness({lockUnavailable:true}); r=h.invoke(); s=h.stats();
  check('lock_timeout_does_not_release_unacquired_lock',
    r.status==='LOCK_UNAVAILABLE'&&r.acknowledged===false&&s.releaseCalls===0&&s.batchCalls===0);

  h=makeHarness({getLockThrows:true}); r=h.invoke(); s=h.stats();
  check('lock_service_exception_fails_closed',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===0);

  h=makeHarness({tryLockThrows:true}); r=h.invoke(); s=h.stats();
  check('trylock_exception_fails_closed_without_false_release',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===0);

  h=makeHarness({tryLockThrowsAfterAcquire:true}); r=h.invoke(); s=h.stats();
  check('trylock_exception_after_acquisition_rechecks_and_releases_owned_lock',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&r.lockRelease==='RELEASED'&&
    s.releaseCalls===1&&!s.lockAcquired&&s.batchCalls===0);

  h=makeHarness({tryLockMalformed:true}); r=h.invoke(); s=h.stats();
  check('truthy_non_boolean_trylock_result_never_enters_append_and_releases_owned_lock',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.reason==='LOCK_TRY_RESULT_INVALID'&&r.acknowledged===false&&
    s.batchCalls===0&&s.releaseCalls===1&&!s.lockAcquired);

  h=makeHarness({hasLockAcquireFalse:true}); r=h.invoke(); s=h.stats();
  check('trylock_true_but_haslock_false_prevents_operation',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.batchCalls===0&&s.releaseCalls===0);

  h=makeHarness({hasLockThrowsAcquire:true}); r=h.invoke(); s=h.stats();
  check('haslock_acquisition_exception_fails_closed_and_attempts_safe_release',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.batchCalls===0&&s.releaseCalls===1&&!s.lockAcquired);

  h=makeHarness({silentRelease:true}); r=h.invoke(); s=h.stats();
  check('silent_release_without_haslock_false_withholds_ack',
    r.status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&s.lockAcquired);

  h=makeHarness({hasLockThrowsRelease:true}); r=h.invoke(); s=h.stats();
  check('haslock_release_verification_exception_withholds_ack',
    r.status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1);

  h=makeHarness(); h.seedExactPair(); r=h.invoke(); s=h.stats();
  check('exact_replay_acks_only_after_lock_release',
    r.status==='ALREADY_RECORDED_EXACT'&&r.acknowledged===true&&s.batchCalls===0&&s.releaseCalls===1);

  h=makeHarness(); h.seedExactPair(); h.ledgerRows[1][0]=123; r=h.invoke(); s=h.stats();
  check('numeric_ledger_event_id_cannot_be_coerced_into_exact_replay',
    r.status==='INDEX_LEDGER_INTEGRITY_FAILURE'&&r.acknowledged===false&&s.batchCalls===0&&s.releaseCalls===1);

  h=makeHarness({releaseThrows:true}); h.seedExactPair(); r=h.invoke(); s=h.stats();
  check('exact_replay_release_failure_withholds_ack',
    r.status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0);

  const runLocked=sandbox.mantulAuditIdxRT1RunLocked_;
  sandbox.mantulAuditIdxRT1RunLocked_=()=>({status:'OUTCOME_UNKNOWN',acknowledged:true,automaticRetry:true});
  h=makeHarness(); r=h.invoke(); s=h.stats();
  sandbox.mantulAuditIdxRT1RunLocked_=runLocked;
  check('public_append_boundary_normalizes_ack_on_ambiguous_internal_result',
    r.status==='OUTCOME_UNKNOWN'&&r.acknowledged===false&&r.automaticRetry===false&&
    r.lockRelease==='RELEASED'&&s.releaseCalls===1&&s.batchCalls===0);
}
module.exports={ok:failures.length===0,tests,failures,testOnly:true,
  realSpreadsheetAccess:false,realAdvancedSheetsAccess:false,realLockAccess:false,
  sinkCreated:false,productionAccess:false,backupAccess:false,gateAccess:false,
  factAccess:false,restoreWriterAccess:false,triggerAccess:false,deployment:false,
  productionMutation:false};
