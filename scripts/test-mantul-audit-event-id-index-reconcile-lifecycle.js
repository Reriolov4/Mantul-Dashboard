'use strict';

// Integrated fake reconciliation lifecycle. Actual public reconciliation and
// actual probe/verification helpers run in a Node VM; all service dependencies
// are in-memory doubles. Reconciliation must never dispatch a write.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const root=path.join(__dirname,'..');
const sandbox={console,Date,JSON,Math,Number,String,Object,Array,RegExp,Error,Set};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'MantulAuditEventIdIndexDesignContract.gs'),'utf8'),sandbox,{timeout:5000});
vm.runInContext(fs.readFileSync(path.join(root,'MantulAuditEventIdIndexRuntimeAdapterV1.gs'),'utf8'),sandbox,{timeout:5000});
const eventId='MRA1_'+'0'.repeat(64), digest='b'.repeat(64);
const event={envelope:{eventId,payloadDigest:digest,actor:'fake-operator',eventType:'RESTORE_TEST',occurredAt:1700000000000},
  envelopeCanonical:JSON.stringify({eventId,payloadDigest:digest,actor:'fake-operator',eventType:'RESTORE_TEST',occurredAt:1700000000000})};
const config={spreadsheetId:'fake-spreadsheet',ledgerTitle:'FAKE_LEDGER',indexTitle:'FAKE_INDEX',
  ledgerSheetId:11,indexSheetId:22,ledgerCapacity:10,indexCapacity:16,maxProbe:4,
  reserveCells:0,workbookCellLimit:10000,hashVersion:'MRA1_SHA256_PREFIX32_V1'};
let tests=0;const failures=[];
function check(name,ok,detail){tests++;if(!ok)failures.push({name,detail:detail||null});}
function blank(n){return new Array(n).fill('');}
function isBlank(r){return r.every(v=>v===''||v===null||typeof v==='undefined');}
function decode(cell){const v=cell&&cell.userEnteredValue?cell.userEnteredValue:cell;
  if(Object.prototype.hasOwnProperty.call(v,'stringValue'))return v.stringValue;
  if(Object.prototype.hasOwnProperty.call(v,'numberValue'))return v.numberValue;
  if(Object.prototype.hasOwnProperty.call(v,'boolValue'))return v.boolValue;return '';}
function harness(o){
  o=o||{};
  const ledgerRows=[['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME']];
  const indexRows=[['STATE','EVENT_ID','PAYLOAD_DIGEST','LEDGER_ROW','SCHEMA_VERSION']];
  for(let i=0;i<config.ledgerCapacity;i++)ledgerRows.push(blank(7));
  for(let i=0;i<config.indexCapacity;i++)indexRows.push(blank(5));
  let batchCalls=0,releaseCalls=0,lockAcquired=false,hasLockCalls=0;
  const ledger={getRange(row,col,nr,nc){if(o.nullLedgerRange)return null;if(o.missingLedgerGetValues)return{};return{getValues(){if(o.nonArrayLedgerValues)return null;
    if(o.failLedgerRead)throw new Error('fake ledger read failure');
    return ledgerRows.slice(row-1,row-1+nr).map(r=>r.slice(col-1,col-1+nc));
  }};}};
  const index={getRange(row,col,nr,nc){if(o.nullIndexRange)return null;if(o.missingIndexGetValues)return{};return{getValues(){if(o.nonArrayIndexValues)return null;
    if(o.failIndexRead)throw new Error('fake index read failure');
    return indexRows.slice(row-1,row-1+nr).map(r=>r.slice(col-1,col-1+nc));
  }};}};
  sandbox.mantulAuditRT2Validate_=()=>Object.prototype.hasOwnProperty.call(o,'validatorResult')?o.validatorResult:event;
  sandbox.mantulAuditIdxRT1Preflight_=()=>{if(o.preflightFailure)throw new Error('fake preflight failure');return{spreadsheet:{},ledger,index,metadata:{}};};
  sandbox.LockService={getScriptLock(){
    if(o.getLockThrows)throw new Error('fake getScriptLock failure');
    return{tryLock(){if(o.tryLockThrowsAfterAcquire){lockAcquired=true;throw new Error('fake tryLock failure after acquisition');}if(o.tryLockThrows)throw new Error('fake tryLock failure');lockAcquired=!o.lockUnavailable;if(o.tryLockMalformed)return 'true';return lockAcquired;},
      hasLock(){hasLockCalls++;if(o.hasLockThrowsAcquire&&hasLockCalls===1)throw new Error('fake acquisition hasLock failure');if(o.hasLockThrowsRelease&&hasLockCalls>1)throw new Error('fake release hasLock failure');if(o.hasLockAcquireFalse&&hasLockCalls===1){lockAcquired=false;return false;}if(o.silentRelease&&releaseCalls>0)return true;return lockAcquired;},
      releaseLock(){releaseCalls++;if(o.releaseThrowsAfterRelease){lockAcquired=false;throw new Error('fake release failure after release');}if(o.releaseThrows)throw new Error('fake release failure');if(!o.silentRelease)lockAcquired=false;}};
  }};
  sandbox.Sheets={Spreadsheets:{batchUpdate(){batchCalls++;throw new Error('reconciliation must never write');}}};
  function seedPair(){
    const home=sandbox.mantulAuditIdxDesignHome_(eventId,config.indexCapacity);
    const plan=sandbox.mantulAuditIdxDesignBuildBatch_({spreadsheetId:config.spreadsheetId,
      ledgerSheetId:config.ledgerSheetId,indexSheetId:config.indexSheetId,ledgerRow:2,slotIndex:home,
      capacity:config.indexCapacity,ledgerTargetBlank:true,indexSlotEmpty:true,event});
    plan.requests.forEach(req=>{const u=req.updateCells,target=u.range.sheetId===config.ledgerSheetId?ledgerRows:indexRows;
      u.rows[0].values.map(decode).forEach((v,i)=>target[u.range.startRowIndex][u.range.startColumnIndex+i]=v);});
  }
  if(o.corruptIndex){const home=sandbox.mantulAuditIdxDesignHome_(eventId,config.indexCapacity);indexRows[home+1]=['BROKEN','bad','bad',2,1];}
  if(o.seedPair)seedPair();
  if(o.numericLedgerEventId) ledgerRows[1][0]=Number(ledgerRows[1][0].replace(/\\D/g,''));
  if(o.numericLedgerPayloadDigest) ledgerRows[1][4]=123;
  const before=JSON.stringify({ledgerRows,indexRows});
  return{run:(cfg)=>sandbox.reconcileMantulRestoreAuditEventIndexedV1(event,cfg||config),
    stats:()=>({batchCalls,releaseCalls,lockAcquired,unchanged:before===JSON.stringify({ledgerRows,indexRows})})};
}
if(typeof sandbox.reconcileMantulRestoreAuditEventIndexedV1!=='function')check('reconcile_entry_available',false);
else{
  let h=harness(),r=h.run(),s=h.stats();
  check('absent_index_is_unknown_read_only_and_releases_lock',
    r.status==='OUTCOME_UNKNOWN'&&r.reason==='NO_INDEX_ENTRY_OBSERVED'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({seedPair:true});r=h.run();s=h.stats();
  check('exact_pair_reconciliation_is_not_ack_and_is_read_only',
    r.status==='COMMITTED_UNACKNOWLEDGED'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({seedPair:true,numericLedgerEventId:true});r=h.run();s=h.stats();
  check('numeric_ledger_event_id_is_not_coerced_to_exact_text_pair',
    r.status==='INDEX_LEDGER_INTEGRITY_FAILURE'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({seedPair:true,numericLedgerPayloadDigest:true});r=h.run();s=h.stats();
  check('numeric_ledger_envelope_cell_is_not_coerced_to_canonical_text',
    r.status==='INDEX_LEDGER_INTEGRITY_FAILURE'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({seedPair:true,releaseThrows:true});r=h.run();s=h.stats();
  check('exact_pair_release_failure_remains_unknown',
    r.status==='OUTCOME_UNKNOWN'&&r.reason==='RECONCILIATION_LOCK_RELEASE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({seedPair:true,releaseThrowsAfterRelease:true});r=h.run();s=h.stats();
  check('release_exception_with_verified_unlocked_postcondition_preserves_readonly_result',
    r.status==='COMMITTED_UNACKNOWLEDGED'&&r.acknowledged===false&&s.releaseCalls===1&&
    !s.lockAcquired&&s.batchCalls===0&&s.unchanged);

  h=harness({nullIndexRange:true});r=h.run();s=h.stats();
  check('null_index_range_is_unknown_readonly_and_releases_lock',
    r.status==='OUTCOME_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({missingLedgerGetValues:true,seedPair:true});r=h.run();s=h.stats();
  check('missing_ledger_getvalues_is_unknown_readonly_and_releases_lock',
    r.status==='OUTCOME_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({failIndexRead:true});r=h.run();s=h.stats();
  check('index_read_exception_releases_lock_and_remains_unknown',
    r.status==='OUTCOME_UNKNOWN'&&r.reason==='READ_ONLY_RECONCILIATION_INCOMPLETE'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({failLedgerRead:true,seedPair:true});r=h.run();s=h.stats();
  check('ledger_pair_read_exception_releases_lock_and_remains_unknown',
    r.status==='OUTCOME_UNKNOWN'&&r.reason==='READ_ONLY_RECONCILIATION_INCOMPLETE'&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({corruptIndex:true});r=h.run();s=h.stats();
  check('corrupt_index_is_reported_without_mutation',
    r.status==='INDEX_SLOT_CORRUPT'&&r.acknowledged===false&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({lockUnavailable:true});r=h.run();s=h.stats();
  check('lock_unavailable_does_not_release_or_write',
    r.status==='LOCK_UNAVAILABLE'&&r.acknowledged===false&&s.releaseCalls===0&&s.batchCalls===0&&s.unchanged);

  h=harness({getLockThrows:true});r=h.run();s=h.stats();
  check('lock_service_failure_is_unknown_without_false_release',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===0&&s.batchCalls===0&&s.unchanged);

  h=harness({validatorResult:null});r=h.run();s=h.stats();
  check('null_nonthrowing_validator_result_is_rejected_before_reconciliation_io',
    r.status==='INPUT_OR_CONFIG_INVALID'&&r.acknowledged===false&&r.automaticRetry===false&&s.releaseCalls===0&&s.batchCalls===0&&s.unchanged);

  h=harness();r=h.run(Object.assign({},config,{maxProbe:0}));s=h.stats();
  check('invalid_config_is_rejected_before_lock_or_io',
    r.status==='INPUT_OR_CONFIG_INVALID'&&r.acknowledged===false&&s.releaseCalls===0&&s.batchCalls===0&&s.unchanged);

  h=harness({preflightFailure:true});r=h.run();s=h.stats();
  check('preflight_failure_is_rejected_before_lock_or_reconciliation_reads',
    r.status==='PREFLIGHT_FAILED'&&r.acknowledged===false&&r.automaticRetry===false&&s.releaseCalls===0&&s.batchCalls===0&&s.unchanged);

  h=harness({tryLockThrows:true});r=h.run();s=h.stats();
  check('trylock_exception_before_acquisition_does_not_release_or_write',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===0&&s.batchCalls===0&&s.unchanged);

  h=harness({tryLockThrowsAfterAcquire:true});r=h.run();s=h.stats();
  check('trylock_exception_after_acquisition_rechecks_and_releases_owned_lock',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&
    !s.lockAcquired&&s.batchCalls===0&&s.unchanged);

  h=harness({tryLockMalformed:true});r=h.run();s=h.stats();
  check('truthy_non_boolean_trylock_never_enters_reconciliation_and_releases_owned_lock',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.reason==='LOCK_TRY_RESULT_INVALID'&&r.acknowledged===false&&
    s.releaseCalls===1&&s.batchCalls===0&&s.unchanged&&!s.lockAcquired);

  h=harness({hasLockAcquireFalse:true});r=h.run();s=h.stats();
  check('trylock_true_but_haslock_false_prevents_reconciliation',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===0&&s.batchCalls===0&&s.unchanged);

  h=harness({hasLockThrowsAcquire:true});r=h.run();s=h.stats();
  check('haslock_acquisition_exception_releases_confirmed_lock_and_withholds_ack',
    r.status==='LOCK_ACQUIRE_UNKNOWN'&&r.acknowledged===false&&s.releaseCalls===1&&
    !s.lockAcquired&&s.batchCalls===0&&s.unchanged);

  h=harness({seedPair:true,silentRelease:true});r=h.run();s=h.stats();
  check('silent_reconciliation_release_without_haslock_false_is_unknown',
    r.status==='OUTCOME_UNKNOWN'&&r.reason==='RECONCILIATION_LOCK_RELEASE_UNKNOWN'&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  h=harness({seedPair:true,hasLockThrowsRelease:true});r=h.run();s=h.stats();
  check('reconciliation_haslock_verification_exception_is_unknown',
    r.status==='OUTCOME_UNKNOWN'&&r.reason==='RECONCILIATION_LOCK_RELEASE_UNKNOWN'&&s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);

  const verifyExisting=sandbox.mantulAuditIdxRT1VerifyExisting_;
  sandbox.mantulAuditIdxRT1VerifyExisting_=()=>({status:'OUTCOME_UNKNOWN',acknowledged:true,automaticRetry:true});
  h=harness({seedPair:true});r=h.run();s=h.stats();
  sandbox.mantulAuditIdxRT1VerifyExisting_=verifyExisting;
  check('public_reconciliation_boundary_never_exposes_internal_ack',
    r.status==='OUTCOME_UNKNOWN'&&r.acknowledged===false&&r.automaticRetry===false&&
    s.releaseCalls===1&&s.batchCalls===0&&s.unchanged);
}
module.exports={ok:failures.length===0,tests,failures,testOnly:true,
  realSpreadsheetAccess:false,realAdvancedSheetsAccess:false,realLockAccess:false,
  writesDispatched:false,sinkCreated:false,productionAccess:false,backupAccess:false,
  gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,
  deployment:false,productionMutation:false};
