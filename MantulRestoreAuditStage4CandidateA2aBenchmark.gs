/**
 * MANTUL RESTORE — STAGE 4 CANDIDATE A2a PERFORMANCE HARNESS
 * Source-only preparation for the isolated Apps Script project.
 *
 * This file does not create a sink, set Script Properties, enable Advanced
 * Sheets, or execute the benchmark unless an operator explicitly runs one
 * of its runtime entrypoints after a separate approval.
 *
 * Raw measured tuples are persisted one-per-property (bounded, deterministic
 * keys) so every trial remains auditable and no large aggregate property is
 * required. Any runtime attempt makes the sink/run immutable.
 */
const MANTUL_AUDIT_RT4A2ABM_SCRIPT_ID_ = '1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC';
const MANTUL_AUDIT_RT4A2ABM_SINK_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID';
const MANTUL_AUDIT_RT4A2ABM_STATE_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_BENCHMARK_STATE';
const MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_BOOTSTRAP_STATE';
const MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_BOOTSTRAP_ATTEMPT';
const MANTUL_AUDIT_RT4A2ABM_PROPERTY_STORE_LIMIT_BYTES_ = 500 * 1024;
const MANTUL_AUDIT_RT4A2ABM_PROPERTY_BUDGET_BYTES_ = 350 * 1024;
const MANTUL_AUDIT_RT4A2ABM_PROPERTY_VALUE_LIMIT_BYTES_ = 9 * 1024;
const MANTUL_AUDIT_RT4A2ABM_RAW_VALUE_MAX_BYTES_ = 2048;
const MANTUL_AUDIT_RT4A2ABM_PROBE_AGGREGATE_MAX_BYTES_ = 8192;
const MANTUL_AUDIT_RT4A2ABM_PROPERTY_RESERVE_BYTES_ = 16 * 1024;
const MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_RAW_';
const MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_PROBES';
const MANTUL_AUDIT_RT4A2ABM_HOLDER_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_HOLDER';
const MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_PROBE_ATTEMPT_';
const MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_PROBE_NEXT_INDEX';
const MANTUL_AUDIT_RT4A2ABM_SHEET_ = 'AUDIT_EVENTS';
const MANTUL_AUDIT_RT4A2ABM_HEADERS_ = ['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];
const MANTUL_AUDIT_RT4A2ABM_SIZES_ = [0,100,500,1000,5000];
const MANTUL_AUDIT_RT4A2ABM_TRIALS_ = 20;
const MANTUL_AUDIT_RT4A2ABM_SEED_BATCH_ = 500;
const MANTUL_AUDIT_RT4A2ABM_LOCK_P95_MAX_ = 1000;
const MANTUL_AUDIT_RT4A2ABM_LOCK_MAX_MAX_ = 2000;
const MANTUL_AUDIT_RT4A2ABM_PROBE_P95_MAX_ = 500;
const MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_ = 20;
const MANTUL_AUDIT_RT4A2ABM_DENY_IDS_ = [
  '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI',
  '1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc',
  '1gMcbmBN69U7LgDugOU5h8qNtYC1t6gmk54YV3rrAA',
  '1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw',
  '1DWTnK9_PI5DRewWdYOHNJpLEGDAsrW61yq1O7FubH5w',
  '1ywlljeW8knLnAK0bd-SAJZ0WZjDdBDufun6VeMKyB2k'
];

function mantulAuditRT4A2aBMFail_(code) {
  throw new Error('MANTUL_AUDIT_RT4A2ABM_' + code);
}
function mantulAuditRT4A2aBMGuard_() {
  if (ScriptApp.getScriptId() !== MANTUL_AUDIT_RT4A2ABM_SCRIPT_ID_)
    mantulAuditRT4A2aBMFail_('WRONG_SCRIPT_PROJECT');
}
function mantulAuditRT4A2aBMPercentile_(values,p) {
  if (!Array.isArray(values) || typeof p!=='number' || !Number.isFinite(p) || p<0 || p>1)
    return null;
  if (!values.length) return 0;
  for (let i=0;i<values.length;i++)
    if (typeof values[i]!=='number' || !Number.isFinite(values[i]) || values[i]<0) return null;
  const sorted=values.slice().sort((a,b)=>a-b);
  return sorted[Math.max(0,Math.ceil(p*sorted.length)-1)];
}
function mantulAuditRT4A2aBMStats_(values) {
  if (!Array.isArray(values))
    return {count:0,valid:false,reason:'STATS_VALUES_NOT_ARRAY',p50:null,p95:null,max:null};
  if (!values.length) return {count:0,valid:true,reason:null,p50:0,p95:0,max:0};
  for (let i=0;i<values.length;i++) {
    if (typeof values[i]!=='number' || !Number.isFinite(values[i]) || values[i]<0)
      return {count:values.length,valid:false,invalidIndex:i,reason:'STATS_INVALID_METRIC',
        p50:null,p95:null,max:null};
  }
  return {count:values.length,valid:true,reason:null,
    p50:mantulAuditRT4A2aBMPercentile_(values,0.50),
    p95:mantulAuditRT4A2aBMPercentile_(values,0.95),
    max:Math.max.apply(null,values)};
}
function mantulAuditRT4A2aBMTrialDecision_(outcome) {
  if (!outcome || outcome.status!=='ACKNOWLEDGED' || outcome.appendAttempted!==true ||
      outcome.apiResponseVerified!==true || outcome.lockReleaseSucceeded!==true)
    return {continue:false,reason:'TRIAL_OUTCOME_NOT_FULLY_ACKNOWLEDGED'};
  const required=['lockWaitMs','protectedBodyMs','lockReleaseMs','lockHoldMs','lookupMs','rowsScanned'];
  for (let i=0;i<required.length;i++) {
    const value=outcome[required[i]];
    // Do not coerce null, booleans, empty strings, or numeric strings into
    // measurements. Every acknowledged trial must carry an actual finite number.
    if (typeof value!=='number' || !Number.isFinite(value) || value<0)
      return {continue:false,reason:'INVALID_METRIC_'+required[i]};
  }
  if (outcome.lockHoldMs!==outcome.protectedBodyMs+outcome.lockReleaseMs)
    return {continue:false,reason:'LOCK_TIMING_IDENTITY_MISMATCH'};
  return {continue:true,reason:null};
}
function mantulAuditRT4A2aBMMaxThresholdFailed_(outcome) {
  // Invalid/missing measurements fail closed; do not coerce null, booleans,
  // or numeric strings into a value that could evade the per-trial maximum.
  if (!outcome || typeof outcome.lockHoldMs!=='number' ||
      !Number.isFinite(outcome.lockHoldMs) || outcome.lockHoldMs<0) return true;
  return outcome.lockHoldMs>MANTUL_AUDIT_RT4A2ABM_LOCK_MAX_MAX_;
}
function mantulAuditRT4A2aBMStartTuple_(baseline,trial) {
  return {baseline:baseline,trial:trial,status:'DISPATCH_MAY_HAVE_STARTED',appendAttempted:false,
    dispatchMayHaveStarted:true,startedAtMs:Date.now()};
}
function mantulAuditRT4A2aBMRawTuple_(baseline,trial,outcome,wallMs) {
  return {
    baseline:baseline,trial:trial,status:outcome.status,
    // Preserve raw metric types and selected adapter response fields. Trial
    // validation is separate; never normalize malformed measurements.
    lockWaitMs:outcome.lockWaitMs,protectedBodyMs:outcome.protectedBodyMs,
    lockReleaseMs:outcome.lockReleaseMs,lockHoldMs:outcome.lockHoldMs,
    lookupMs:outcome.lookupMs,rowsScanned:outcome.rowsScanned,
    wrapperWallMs:wallMs,row:outcome.row||null,updatedRange:outcome.updatedRange||null,
    tableRange:outcome.tableRange||null,apiResponseVerified:outcome.apiResponseVerified===true,
    lockReleaseSucceeded:outcome.lockReleaseSucceeded===true,
    appendAttempted:outcome.appendAttempted===true,
    // Keep the adapter's failure classification in durable raw evidence.
    // Bound free-form error text so one service exception cannot consume the
    // entire Script Properties value budget for a single trial.
    reason:typeof outcome.reason==='string'?outcome.reason:null,
    error:typeof outcome.error==='string'?outcome.error.slice(0,512):null,
    errorTruncated:typeof outcome.error==='string'&&outcome.error.length>512
  };
}
function mantulAuditRT4A2aBMRawKey_(baseline,trial) {
  const baselineIndex=MANTUL_AUDIT_RT4A2ABM_SIZES_.indexOf(baseline);
  if (baselineIndex<0 || !Number.isInteger(trial) || trial<1 || trial>MANTUL_AUDIT_RT4A2ABM_TRIALS_)
    mantulAuditRT4A2aBMFail_('RAW_KEY_ARGUMENT_OUT_OF_RANGE');
  const index=baselineIndex*MANTUL_AUDIT_RT4A2ABM_TRIALS_+(trial-1);
  return MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_+String(index+1).padStart(3,'0');
}
function mantulAuditRT4A2aBMEvent_(label,trial) {
  return mantulAuditRT2Build_({operationId:'A2ABM_'+label+'_'+trial+'_'+Utilities.getUuid().replace(/-/g,''),
    sequence:1,eventType:'STAGE4_CANDIDATE_A2A_BENCHMARK',actor:'candidate-a2a-benchmark@invalid.local',
    occurredAt:Date.now(),payload:{synthetic:true,stage:4,candidate:'A2a',ledger:label,trial:trial}});
}
function mantulAuditRT4A2aBMSeedRow_(ordinal,targetRows) {
  const event=mantulAuditRT2Build_({operationId:'A2ABM_SEED_'+String(targetRows).padStart(5,'0')+'_'+
      String(ordinal).padStart(6,'0'),sequence:1,eventType:'STAGE4_CANDIDATE_A2A_SEED',
    actor:'candidate-a2a-benchmark@invalid.local',occurredAt:1700000000000+ordinal,
    payload:{synthetic:true,stage:4,candidate:'A2a',seed:true,baseline:targetRows,ordinal:ordinal}});
  return mantulAuditRT2Row_(event)[0];
}
function mantulAuditRT4A2aBMSinkId_() {
  const id=PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_RT4A2ABM_SINK_PROP_);
  if (!id || !/^[-A-Za-z0-9_]{20,}$/.test(id) || MANTUL_AUDIT_RT4A2ABM_DENY_IDS_.indexOf(id)>=0)
    mantulAuditRT4A2aBMFail_('A2A_SINK_NOT_CONFIGURED_OR_DENIED');
  return id;
}
function mantulAuditRT4A2aBMSheet_(id) {
  const ss=SpreadsheetApp.openById(id);
  if (String(ss.getId())!==String(id)) mantulAuditRT4A2aBMFail_('SPREADSHEET_ID_MISMATCH');
  const tabs=ss.getSheets();
  if (tabs.length!==1 || tabs[0].getName()!==MANTUL_AUDIT_RT4A2ABM_SHEET_)
    mantulAuditRT4A2aBMFail_('SHEET_LAYOUT_MISMATCH');
  const sh=tabs[0],headers=sh.getRange(1,1,1,7).getDisplayValues()[0];
  if (JSON.stringify(headers)!==JSON.stringify(MANTUL_AUDIT_RT4A2ABM_HEADERS_))
    mantulAuditRT4A2aBMFail_('HEADER_MISMATCH');
  if (sh.getLastColumn()>7) mantulAuditRT4A2aBMFail_('SIDE_COLUMN_CONTENT');
  return sh;
}

/**
 * One-time runtime bootstrap. This is deliberately not invoked by tests.
 * It creates a fresh workbook only when the dedicated A2a property is absent.
 */
/**
 * Phase 2 ONLY — read-only runtime preflight.
 * Reads project identity, Script Properties snapshot/budget, and Advanced
 * Sheets method availability. Does not write properties, create/open files,
 * acquire locks, call Sheets API methods, or contact production/backup.
 */
function preflightMantulRestoreAuditCandidateA2aStage4() {
  const started=Date.now();
  const actualScriptId=ScriptApp.getScriptId();
  const projectMatches=actualScriptId===MANTUL_AUDIT_RT4A2ABM_SCRIPT_ID_;
  if (!projectMatches) {
    return {ok:false,testOnly:true,phase:'PHASE2_READ_ONLY_PREFLIGHT',
      status:'WRONG_SCRIPT_PROJECT',projectMatches:false,
      elapsedMs:Date.now()-started,readOnly:true};
  }

  const props=PropertiesService.getScriptProperties();
  const all=props.getProperties();
  const budget=mantulAuditRT4A2aBMPropertyBudget_(props);
  const keys=Object.keys(all);
  const rawKeys=keys.filter(function(k){return k.indexOf(MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_)===0;});
  const probeAttemptKeys=keys.filter(function(k){return k.indexOf(MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_)===0;});
  const known=[
    MANTUL_AUDIT_RT4A2ABM_SINK_PROP_,MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,
    MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_,MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_,
    MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_,MANTUL_AUDIT_RT4A2ABM_HOLDER_PROP_,
    MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_
  ];
  const markers={};
  known.forEach(function(k){markers[k]=Object.prototype.hasOwnProperty.call(all,k);});
  const serviceAvailable=typeof Sheets!=='undefined' &&
    !!Sheets.Spreadsheets && !!Sheets.Spreadsheets.Values &&
    typeof Sheets.Spreadsheets.Values.append==='function';
  const stateValue=all[MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]||null;
  const bootstrapValue=all[MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_]||null;
  const sinkPresent=Object.prototype.hasOwnProperty.call(all,MANTUL_AUDIT_RT4A2ABM_SINK_PROP_);
  const unexpectedState=stateValue!==null;
  const unexpectedBootstrap=bootstrapValue!==null;
  const unexpectedSink=sinkPresent;
  const anyKnownMarker=Object.keys(markers).some(function(k){return markers[k];});
  const safeToProceed=budget.ok && serviceAvailable && !anyKnownMarker &&
    rawKeys.length===0 && probeAttemptKeys.length===0;
  return {
    ok:safeToProceed,testOnly:true,phase:'PHASE2_READ_ONLY_PREFLIGHT',
    status:safeToProceed?'PREFLIGHT_READ_ONLY_PASS':'PREFLIGHT_REQUIRES_MANUAL_REVIEW',
    projectMatches:true,scriptPropertiesReadable:true,
    propertyBudget:budget,knownMarkerPresence:markers,
    rawTuplePropertyCount:rawKeys.length,probeAttemptPropertyCount:probeAttemptKeys.length,
    benchmarkStatePresent:unexpectedState,bootstrapStatePresent:unexpectedBootstrap,
    sinkPropertyPresent:unexpectedSink,anyKnownMarkerPresent:anyKnownMarker,
    advancedSheetsAppendMethodAvailable:serviceAvailable,
    appendInvoked:false,spreadsheetAccess:false,spreadsheetCreated:false,
    propertiesWritten:false,propertiesDeleted:false,lockAccess:false,
    productionAccess:false,backupAccess:false,readOnly:true,
    elapsedMs:Date.now()-started
  };
}

/**
 * Phase 2 ONLY — visible-log wrapper for the read-only preflight.
 * The underlying preflight performs the same read-only checks; this wrapper
 * only serializes its returned summary to the Apps Script execution log.
 */
function runMantulRestoreAuditCandidateA2aReadOnlyPreflightAndLogStage4() {
  const result=preflightMantulRestoreAuditCandidateA2aStage4();
  console.log('MANTUL RESTORE AUDIT CANDIDATE A2a PHASE 2 PREFLIGHT: '+JSON.stringify(result));
  return result;
}

function createMantulRestoreAuditCandidateA2aSinkStage4() {
  mantulAuditRT4A2aBMGuard_();
  const props=PropertiesService.getScriptProperties();
  const budget=mantulAuditRT4A2aBMPropertyBudget_(props);
  if (!budget.ok) return {ok:false,testOnly:true,status:'A2A_SCRIPT_PROPERTIES_BUDGET_FAIL',
    propertyBudget:budget,spreadsheetCreated:false};
  const claim=mantulAuditRT4A2aBMClaimBootstrap_(props,function(){return LockService.getScriptLock();});
  if (!claim.ok) return Object.assign(claim,{
    message:'No new workbook created; never clear or reuse this sink.'});
  const attemptToken=props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_);
  if (!attemptToken || props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_)!=='CREATING')
    mantulAuditRT4A2aBMFail_('BOOTSTRAP_ATTEMPT_TOKEN_MISSING');
  const workbookName='DISPOSABLE — Mantul Restore Audit Stage 4 Candidate A2a [BOOTSTRAP '+attemptToken+']';
  const ss=SpreadsheetApp.create(workbookName);
  const tabs=ss.getSheets();
  if (tabs.length!==1) mantulAuditRT4A2aBMFail_('NEW_WORKBOOK_LAYOUT_UNEXPECTED');
  const sh=tabs[0];sh.setName(MANTUL_AUDIT_RT4A2ABM_SHEET_);
  sh.getRange(1,1,1,7).setValues([MANTUL_AUDIT_RT4A2ABM_HEADERS_]);
  SpreadsheetApp.flush();
  if (sh.getLastRow()!==1 || sh.getLastColumn()!==7)
    mantulAuditRT4A2aBMFail_('NEW_SINK_NOT_HEADER_ONLY_A_G');
  const id=ss.getId();
  if (MANTUL_AUDIT_RT4A2ABM_DENY_IDS_.indexOf(id)>=0)
    mantulAuditRT4A2aBMFail_('NEW_SINK_ID_DENIED');
  props.setProperty(MANTUL_AUDIT_RT4A2ABM_SINK_PROP_,id);
  if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_SINK_PROP_)!==id)
    mantulAuditRT4A2aBMFail_('SINK_PROPERTY_READBACK_MISMATCH');
  props.setProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_,'READY');
  if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_)!=='READY')
    mantulAuditRT4A2aBMFail_('BOOTSTRAP_READY_READBACK_MISMATCH');
  const result={ok:true,testOnly:true,status:'A2A_SINK_READY',spreadsheetId:id,
    spreadsheetUrl:ss.getUrl(),tabs:[MANTUL_AUDIT_RT4A2ABM_SHEET_],headers:MANTUL_AUDIT_RT4A2ABM_HEADERS_,
    initialDataRows:0,onlyColumns:'A:G',productionAccess:false,backupAccess:false,
    stage2SinkAccess:false,stage3SinkAccess:false,candidateASinkAccess:false,
    gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,
    deployment:false,productionMutation:false,exactlyOnceClaimed:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a SINK: '+JSON.stringify(result));
  return result;
}
function mantulAuditRT4A2aBMSeedTo_(sh,targetRows) {
  const current=sh.getLastRow()-1;
  if (current>targetRows) mantulAuditRT4A2aBMFail_('LEDGER_ALREADY_PAST_TARGET_'+targetRows);
  let seeded=0;
  while (seeded<targetRows-current) {
    const count=Math.min(MANTUL_AUDIT_RT4A2ABM_SEED_BATCH_,targetRows-current-seeded);
    const rows=new Array(count);
    for (let i=0;i<count;i++) rows[i]=mantulAuditRT4A2aBMSeedRow_(current+seeded+i+1,targetRows);
    sh.getRange(current+seeded+2,1,count,7).setValues(rows);
    SpreadsheetApp.flush();
    seeded+=count;
  }
  if (sh.getLastRow()!==targetRows+1 || sh.getLastColumn()>7)
    mantulAuditRT4A2aBMFail_('SEEDED_BASELINE_MISMATCH_'+targetRows);
  return {baseline:targetRows,seededRows:seeded};
}
function mantulAuditRT4A2aBMWithLock_(lockFactory,callback) {
  if (typeof lockFactory!=='function' || typeof callback!=='function')
    mantulAuditRT4A2aBMFail_('LOCK_CALLBACK_INVALID');
  const lock=lockFactory();
  if (!lock || typeof lock.tryLock!=='function' || typeof lock.releaseLock!=='function')
    mantulAuditRT4A2aBMFail_('LOCK_UNAVAILABLE');
  let acquired=false;
  try {
    acquired=lock.tryLock(15000);
  } catch(err) {
    // A thrown tryLock has an ambiguous acquisition outcome. Attempt a
    // best-effort release, but always preserve the acquisition failure.
    let releaseError=null;
    try { lock.releaseLock(); }
    catch(releaseErr) { releaseError='; LOCK_BEST_EFFORT_RELEASE_FAILED:'+String(releaseErr&&releaseErr.message||releaseErr); }
    throw new Error('LOCK_ACQUIRE_EXCEPTION:'+String(err&&err.message||err)+
      (releaseError||'; LOCK_BEST_EFFORT_RELEASE_SUCCEEDED'));
  }
  if (!acquired) mantulAuditRT4A2aBMFail_('LOCK_UNAVAILABLE');
  try { return callback(); }
  finally { lock.releaseLock(); }
}
function mantulAuditRT4A2aBMWithScriptLock_(callback) {
  return mantulAuditRT4A2aBMWithLock_(function(){return LockService.getScriptLock();},callback);
}

/**
 * Probe preparation writes its ready markers under ScriptLock. If the lock
 * callback or release is ambiguous, prevent ARM from proceeding on partial
 * preparation by persisting and verifying terminal STOPPED without the lock.
 */
function mantulAuditRT4A2aBMPrepareProbesOrStop_(props,lockFactory) {
  try {
    return mantulAuditRT4A2aBMWithLock_(lockFactory,function() {
      const budget=mantulAuditRT4A2aBMPropertyBudget_(props);
      if (!budget.ok) return {ok:false,status:'A2A_SCRIPT_PROPERTIES_BUDGET_FAIL',propertyBudget:budget};
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES')
        return {ok:false,status:'PROBES_ALREADY_PREPARED_OR_LEDGER_NOT_READY'};
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_)!==null)
        return {ok:false,status:'PROBES_ALREADY_PREPARED_OR_LEDGER_NOT_READY'};
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_,'[]');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_)!=='[]')
        mantulAuditRT4A2aBMFail_('PROBE_PROPERTY_READBACK_MISMATCH');
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_,'0');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)!=='0')
        mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_COUNTER_INIT_MISMATCH');
      return {ok:true};
    });
  } catch(err) {
    const reason='PROBE_PREPARATION_OR_LOCK_RELEASE_FAILED:'+String(err&&err.message||err);
    try {
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='STOPPED')
        mantulAuditRT4A2aBMFail_('PROBE_PREPARE_FAIL_STOP_READBACK_MISMATCH');
    } catch(stopErr) {
      throw new Error(reason+'; FAIL_STOP_WRITE_FAILED:'+String(stopErr&&stopErr.message||stopErr));
    }
    return {ok:false,status:'PROBE_PREPARATION_FAILED_STOPPED',reason,state:'STOPPED'};
  }
}

function mantulAuditRT4A2aBMSummaryWithLock_(props,lockFactory,callback) {
  let result;
  try {
    // The callback only computes the result. PERFORMANCE_PASS is committed
    // after this helper confirms that the ScriptLock was released.
    result=mantulAuditRT4A2aBMWithLock_(lockFactory,callback);
  } catch(err) {
    const reason='SUMMARY_LOCK_OR_CALLBACK_FAILURE:'+String(err&&err.message||err);
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
    if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='STOPPED')
      mantulAuditRT4A2aBMFail_('SUMMARY_FAIL_STOP_READBACK_MISMATCH');
    return {ok:false,testOnly:true,phase:'STAGE4_CANDIDATE_A2A_PERFORMANCE_GATE',
      performanceGate:'FAIL_STOP',status:reason,ledgerBenchmarkState:'STOPPED',
      exactlyOnceClaimed:false,spreadsheetIo:false};
  }
  if (result && result.ok===true && result.performanceGate==='PASS') {
    // A no-lock emergency failure path may poison the run while the summary
    // lock is being released. Never overwrite a state change observed after
    // release with PERFORMANCE_PASS.
    const stateAfterRelease=props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_);
    if (stateAfterRelease!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES')
      return {ok:false,testOnly:true,phase:'STAGE4_CANDIDATE_A2A_PERFORMANCE_GATE',
        performanceGate:'FAIL_STOP',status:'SUMMARY_STATE_CHANGED_BEFORE_PASS_COMMIT',
        ledgerBenchmarkState:stateAfterRelease,exactlyOnceClaimed:false,spreadsheetIo:false};
    try {
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'PERFORMANCE_PASS');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='PERFORMANCE_PASS')
        mantulAuditRT4A2aBMFail_('PERFORMANCE_PASS_STATE_READBACK_MISMATCH');
    } catch(err) {
      const reason='SUMMARY_PASS_COMMIT_FAILURE:'+String(err&&err.message||err);
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='STOPPED')
        mantulAuditRT4A2aBMFail_('SUMMARY_FAIL_STOP_READBACK_MISMATCH');
      return {ok:false,testOnly:true,phase:'STAGE4_CANDIDATE_A2A_PERFORMANCE_GATE',
        performanceGate:'FAIL_STOP',status:reason,ledgerBenchmarkState:'STOPPED',
        exactlyOnceClaimed:false,spreadsheetIo:false};
    }
  }
  return result;
}
function mantulAuditRT4A2aBMProbeAttemptKey_(index) {
  if (!Number.isInteger(index) || index<1 || index>MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_)
    mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_INDEX_OUT_OF_RANGE');
  return MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+String(index).padStart(2,'0');
}
function mantulAuditRT4A2aBMArmProbeAttempt_(props,lockFactory) {
  // Arm the attempt BEFORE the holder acquires ScriptLock. Never claim it from
  // the measured probe path, because that would serialize behind the holder.
  let claimedIndex=null;
  try {
    return mantulAuditRT4A2aBMWithLock_(lockFactory||function(){return LockService.getScriptLock();},function() {
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES')
        return {ok:false,status:'PROBE_STATE_CHANGED'};
      const next=Number(props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)||0);
      if (!Number.isInteger(next) || next<0 || next>=MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_)
        return {ok:false,status:'ALL_A2A_PROBE_ATTEMPTS_CLAIMED'};
      const index=next+1,key=mantulAuditRT4A2aBMProbeAttemptKey_(index);
      if (props.getProperty(key)!==null) {
        // Preserve the pre-existing marker but fail-stop the inconsistent run.
        props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
        if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='STOPPED')
          mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_COLLISION_STOP_READBACK_MISMATCH');
        return {ok:false,status:'PROBE_ATTEMPT_MARKER_ALREADY_EXISTS_STOPPED'};
      }
      claimedIndex=index;
      const marker=JSON.stringify({index:index,status:'ARMED',armedAtMs:Date.now()});
      props.setProperty(key,marker);
      if (props.getProperty(key)!==marker) mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_ARM_READBACK_MISMATCH');
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_,String(index));
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)!==String(index))
        mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_COUNTER_READBACK_MISMATCH');
      return {ok:true,index:index,key:key};
    });
  } catch(err) {
    if (claimedIndex!==null) return mantulAuditRT4A2aBMFailProbeAttempt_(props,claimedIndex,
      'PROBE_ARM_OR_LOCK_RELEASE_FAILED:'+String(err&&err.message||err));
    throw err;
  }
}
function mantulAuditRT4A2aBMFailProbeAttempt_(props,index,reason) {
  // Terminal evidence is immutable. A secondary failure must never rewrite a
  // prior COMPLETE sample or the original FAILED reason/timestamp.
  const key=mantulAuditRT4A2aBMProbeAttemptKey_(index),raw=props.getProperty(key);
  let prior=null;
  try { prior=raw?JSON.parse(raw):null; } catch(ignore) {}
  const terminal=!!prior && (prior.status==='COMPLETE' || prior.status==='FAILED');
  if (!terminal) {
    // If this write/readback fails, an ARMED/MEASURING marker remains
    // incomplete and the independent audit rejects it.
    const failed=JSON.stringify({index:index,status:'FAILED',reason:String(reason||'UNKNOWN'),
      priorStatus:prior&&prior.status||'UNREADABLE',failedAtMs:Date.now()});
    props.setProperty(key,failed);
    if (props.getProperty(key)!==failed) mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_FAILURE_MARKER_READBACK_MISMATCH');
  }
  // Poison the run without waiting for ScriptLock: this path may be executing
  // precisely because the measured ScriptLock could not be acquired.
  props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'PROBE_FAIL_STOPPED');
  if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='PROBE_FAIL_STOPPED')
    mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_FAILURE_STATE_READBACK_MISMATCH');
  return {ok:false,status:terminal?'PROBE_ATTEMPT_TERMINAL_MARKER_PRESERVED_STOPPED':
    'PROBE_ATTEMPT_FAILED_STOPPED',reason:String(reason||'UNKNOWN')};
}
function mantulAuditRT4A2aBMStartProbeAttempt_(props,index,lockFactory) {
  // UserLock serializes the one-way claim. Any acquisition, callback, or
  // release ambiguity poisons this attempt; it is never retried.
  try {
    return mantulAuditRT4A2aBMWithLock_(lockFactory||function(){return LockService.getUserLock();},function() {
      const key=mantulAuditRT4A2aBMProbeAttemptKey_(index),raw=props.getProperty(key);
      if (!raw) return mantulAuditRT4A2aBMFailProbeAttempt_(props,index,'PROBE_ATTEMPT_MARKER_MISSING');
      const marker=JSON.parse(raw);
      if (marker.index!==index)
        return mantulAuditRT4A2aBMFailProbeAttempt_(props,index,'PROBE_ATTEMPT_MARKER_INDEX_MISMATCH');
      // A duplicate invocation after a durable COMPLETE marker is harmless;
      // do not rewrite completed evidence or claim a second measurement.
      if (marker.status==='COMPLETE') return {ok:false,status:'PROBE_ATTEMPT_ALREADY_COMPLETE'};
      // A FAILED marker is terminal. Reject retries without rewriting the
      // original failure reason/timestamp or attempting another measurement.
      if (marker.status==='FAILED') return {ok:false,status:'PROBE_ATTEMPT_ALREADY_FAILED'};
      if (marker.status!=='ARMED')
        return mantulAuditRT4A2aBMFailProbeAttempt_(props,index,'PROBE_ATTEMPT_NOT_ARMED:'+String(marker.status||'MISSING_STATUS'));
      const started=JSON.stringify({index:index,status:'MEASURING',armedAtMs:marker.armedAtMs,
        startedAtMs:Date.now()});
      props.setProperty(key,started);
      if (props.getProperty(key)!==started) mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_START_READBACK_MISMATCH');
      return {ok:true,index:index,key:key};
    });
  } catch(err) {
    return mantulAuditRT4A2aBMFailProbeAttempt_(props,index,String(err&&err.message||err));
  }
}
function mantulAuditRT4A2aBMCompleteProbeAttempt_(props,attempt,sample,lockFactory) {
  try {
    return mantulAuditRT4A2aBMWithLock_(lockFactory||function(){return LockService.getScriptLock();},function() {
    const current=props.getProperty(attempt.key);
    if (!current) mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_MARKER_MISSING');
    const parsed=JSON.parse(current);
    if (parsed.index!==attempt.index || parsed.status!=='MEASURING')
      mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_NOT_IN_STARTED_STATE');
    const completed=JSON.stringify({index:attempt.index,status:'COMPLETE',startedAtMs:parsed.startedAtMs,
      completedAtMs:Date.now(),sample:sample});
    if (mantulAuditRT4A2aBMUtf8Bytes_(completed)>MANTUL_AUDIT_RT4A2ABM_RAW_VALUE_MAX_BYTES_)
      mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_MARKER_TOO_LARGE');
    props.setProperty(attempt.key,completed);
    if (props.getProperty(attempt.key)!==completed)
      mantulAuditRT4A2aBMFail_('PROBE_ATTEMPT_COMPLETE_READBACK_MISMATCH');
    const raw=props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_);
    if (raw===null) mantulAuditRT4A2aBMFail_('PROBE_SET_MISSING');
    const samples=JSON.parse(raw);
    if (samples.length!==attempt.index-1)
      mantulAuditRT4A2aBMFail_('PROBE_SAMPLE_SEQUENCE_MISMATCH');
    sample.index=attempt.index;
    samples.push(sample);
    const nextRaw=JSON.stringify(samples);
    if (mantulAuditRT4A2aBMUtf8Bytes_(nextRaw)>MANTUL_AUDIT_RT4A2ABM_PROBE_AGGREGATE_MAX_BYTES_)
      mantulAuditRT4A2aBMFail_('PROBE_AGGREGATE_TOO_LARGE');
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_,nextRaw);
    if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_)!==nextRaw)
      mantulAuditRT4A2aBMFail_('PROBE_PROPERTY_READBACK_MISMATCH');
      return {ok:true,samples:samples.length};
    });
  } catch(err) {
    return mantulAuditRT4A2aBMFailProbeAttempt_(props,attempt.index,
      'PROBE_COMPLETION_OR_LOCK_RELEASE_FAILED:'+String(err&&err.message||err));
  }
}
function mantulAuditRT4A2aBMAuditProbeAttempts_(props,attemptCount,aggregateSamples) {
  if (!Number.isInteger(attemptCount) || attemptCount<0 || attemptCount>MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_)
    return {ok:false,incomplete:attemptCount,aggregateMismatch:1};
  let incomplete=0,aggregateMismatch=0;
  if (!Array.isArray(aggregateSamples) || aggregateSamples.length!==attemptCount) aggregateMismatch++;
  for (let i=1;i<=attemptCount;i++) {
    const raw=props.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(i));
    let marker=null;
    try { marker=raw?JSON.parse(raw):null; } catch(ignore) {}
    const sample=marker&&marker.sample;
    const sampleValid=!!sample && sample.index===i && sample.overlapped===true &&
      sample.timeout===false && sample.lockReleaseSucceeded===true &&
      typeof sample.lockWaitMs==='number' && Number.isFinite(sample.lockWaitMs) &&
      mantulAuditRT4A2aBMProbeOverlapValid_(sample);
    if (!marker || marker.index!==i || marker.status!=='COMPLETE' || !sampleValid) incomplete++;
    if (Array.isArray(aggregateSamples) && aggregateSamples.length>=i &&
        (!sample || JSON.stringify(aggregateSamples[i-1])!==JSON.stringify(sample))) aggregateMismatch++;
  }
  return {ok:incomplete===0 && aggregateMismatch===0,incomplete:incomplete,
    aggregateMismatch:aggregateMismatch,attemptCount:attemptCount};
}
function mantulAuditRT4A2aBMParseProbeAggregate_(raw) {
  let parsed=null;
  try { parsed=JSON.parse(raw); } catch(ignore) {
    return {ok:false,samples:null,reason:'PROBE_AGGREGATE_JSON_INVALID'};
  }
  if (!Array.isArray(parsed)) return {ok:false,samples:null,reason:'PROBE_AGGREGATE_NOT_ARRAY'};
  for (let i=0;i<parsed.length;i++) {
    if (!parsed[i] || typeof parsed[i]!=='object' || Array.isArray(parsed[i]))
      return {ok:false,samples:null,reason:'PROBE_AGGREGATE_SAMPLE_SHAPE_INVALID_'+(i+1)};
  }
  return {ok:true,samples:parsed,reason:null};
}
function mantulAuditRT4A2aBMProbeOverlapValid_(sample) {
  if (!sample || typeof sample!=='object') return false;
  const holderAt=sample.holderStartedAtMs,probeAt=sample.probeStartedAtMs;
  const age=sample.holderAgeMs,minWait=sample.minimumExpectedWaitMs,wait=sample.lockWaitMs;
  if (![holderAt,probeAt,age,minWait,wait].every(function(v){return typeof v==='number'&&Number.isFinite(v);})) return false;
  if (holderAt<=0 || probeAt<holderAt || age!==probeAt-holderAt || age>800 || age<0) return false;
  const expectedMinimum=Math.max(1,1000-age-100);
  return minWait===expectedMinimum && wait>=minWait;
}

function mantulAuditRT4A2aBMHolderFresh_(holderStartedAtMs,nowMs) {
  return typeof holderStartedAtMs==='number' && Number.isFinite(holderStartedAtMs) &&
    typeof nowMs==='number' && Number.isFinite(nowMs) &&
    holderStartedAtMs>0 && nowMs>=holderStartedAtMs && nowMs-holderStartedAtMs<=800;
}
function mantulAuditRT4A2aBMUtf8Bytes_(value) {
  const s=String(value);let bytes=0;
  for (let i=0;i<s.length;i++) {
    const c=s.charCodeAt(i);
    if (c<0x80) bytes++;
    else if (c<0x800) bytes+=2;
    else if (c>=0xD800 && c<=0xDBFF && i+1<s.length) {
      const d=s.charCodeAt(i+1);
      if (d>=0xDC00 && d<=0xDFFF) { bytes+=4;i++; }
      else bytes+=3;
    } else bytes+=3;
  }
  return bytes;
}
function mantulAuditRT4A2aBMPropertyBudget_(props) {
  const all=props.getProperties();let currentBytes=0,invalidValues=0;
  Object.keys(all).forEach(function(key) {
    const value=String(all[key]);
    const valueBytes=mantulAuditRT4A2aBMUtf8Bytes_(value);
    currentBytes+=mantulAuditRT4A2aBMUtf8Bytes_(key)+valueBytes;
    if (valueBytes>MANTUL_AUDIT_RT4A2ABM_PROPERTY_VALUE_LIMIT_BYTES_) invalidValues++;
  });
  let plannedBytes=MANTUL_AUDIT_RT4A2ABM_PROPERTY_RESERVE_BYTES_;
  function reserve(key,valueBytes) {
    if (!Object.prototype.hasOwnProperty.call(all,key))
      plannedBytes+=mantulAuditRT4A2aBMUtf8Bytes_(key)+valueBytes;
  }
  for (let bi=0;bi<MANTUL_AUDIT_RT4A2ABM_SIZES_.length;bi++)
    for (let ti=1;ti<=MANTUL_AUDIT_RT4A2ABM_TRIALS_;ti++)
      reserve(mantulAuditRT4A2aBMRawKey_(MANTUL_AUDIT_RT4A2ABM_SIZES_[bi],ti),
        MANTUL_AUDIT_RT4A2ABM_RAW_VALUE_MAX_BYTES_);
  for (let pi=1;pi<=MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_;pi++)
    reserve(MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+String(pi).padStart(2,'0'),
      MANTUL_AUDIT_RT4A2ABM_RAW_VALUE_MAX_BYTES_);
  reserve(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_,MANTUL_AUDIT_RT4A2ABM_PROBE_AGGREGATE_MAX_BYTES_);
  reserve(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_,16);
  reserve(MANTUL_AUDIT_RT4A2ABM_HOLDER_PROP_,128);
  reserve(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_,64);
  reserve(MANTUL_AUDIT_RT4A2ABM_SINK_PROP_,256);
  reserve(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_,32);
  reserve(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,64);
  const projectedBytes=currentBytes+plannedBytes;
  return {ok:invalidValues===0 && projectedBytes<=MANTUL_AUDIT_RT4A2ABM_PROPERTY_BUDGET_BYTES_,
    currentBytes:currentBytes,plannedAdditionalBytes:plannedBytes,projectedBytes:projectedBytes,
    storeLimitBytes:MANTUL_AUDIT_RT4A2ABM_PROPERTY_STORE_LIMIT_BYTES_,
    operationalBudgetBytes:MANTUL_AUDIT_RT4A2ABM_PROPERTY_BUDGET_BYTES_,
    reserveBytes:MANTUL_AUDIT_RT4A2ABM_PROPERTY_RESERVE_BYTES_,invalidValueCount:invalidValues,
    reason:invalidValues?'EXISTING_PROPERTY_VALUE_EXCEEDS_9KB':
      (projectedBytes>MANTUL_AUDIT_RT4A2ABM_PROPERTY_BUDGET_BYTES_?'PROJECTED_STORE_EXCEEDS_350KB':'WITHIN_BUDGET')};
}
function mantulAuditRT4A2aBMClassifyBootstrapRecovery_(facts) {
  if (!facts || facts.diagnosticError) return {status:'NEEDS_MANUAL_REVIEW',safeToPin:false};
  const state=facts.bootstrapState||null,attempt=facts.attemptToken||null,id=facts.pinnedSinkId||null;
  if (state==='READY' && id) return {status:'ALREADY_READY',safeToPin:false};
  if (state!=='CREATING' || !attempt || id)
    return {status:'NEEDS_MANUAL_REVIEW',safeToPin:false};
  const candidates=Array.isArray(facts.candidates)?facts.candidates:[];
  const expectedName='DISPOSABLE — Mantul Restore Audit Stage 4 Candidate A2a [BOOTSTRAP '+attempt+']';
  const valid=candidates.filter(function(c) {
    // A recovery candidate must have a plausible spreadsheet ID and must
    // never be one of the explicitly denied production/backup/test targets.
    // Do not rely solely on a caller-supplied "denied" boolean.
    return c && typeof c.id==='string' && /^[-A-Za-z0-9_]{20,}$/.test(c.id) &&
      MANTUL_AUDIT_RT4A2ABM_DENY_IDS_.indexOf(c.id)<0 &&
      c.name===expectedName && c.accessible===true && c.denied!==true &&
      c.tabCount===1 && c.tabName===MANTUL_AUDIT_RT4A2ABM_SHEET_ &&
      c.lastRow===1 && c.lastColumn===7 &&
      JSON.stringify(c.headers)===JSON.stringify(MANTUL_AUDIT_RT4A2ABM_HEADERS_);
  });
  if (valid.length===1)
    return {status:'ORPHAN_CANDIDATE_REQUIRES_MANUAL_CONFIRMATION',candidateId:valid[0].id,
      safeToPin:false,automaticAction:false};
  if (valid.length>1) return {status:'AMBIGUOUS_MULTIPLE_CANDIDATES',safeToPin:false};
  if (!candidates.length) return {status:'NO_CANDIDATE_FOUND_MANUAL_REVIEW',safeToPin:false};
  return {status:'CANDIDATE_SHAPE_INVALID_MANUAL_REVIEW',safeToPin:false};
}
function mantulAuditRT4A2aBMClaimBootstrap_(props,lockFactory) {
  return mantulAuditRT4A2aBMWithLock_(lockFactory,function() {
    const existing=props.getProperty(MANTUL_AUDIT_RT4A2ABM_SINK_PROP_);
    const bootstrap=props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_);
    const priorAttempt=props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_);
    if (existing || bootstrap || priorAttempt) return {ok:false,testOnly:true,
      status:'A2A_SINK_ALREADY_CONFIGURED_OR_BOOTSTRAP_STARTED',
      spreadsheetId:existing||null,bootstrapState:bootstrap||null,attemptToken:priorAttempt||null};
    const attemptToken=String(Date.now());
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_,attemptToken);
    if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_)!==attemptToken)
      mantulAuditRT4A2aBMFail_('BOOTSTRAP_ATTEMPT_READBACK_MISMATCH');
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_,'CREATING');
    if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_)!=='CREATING')
      mantulAuditRT4A2aBMFail_('BOOTSTRAP_STATE_READBACK_MISMATCH');
    return {ok:true,testOnly:true,status:'A2A_BOOTSTRAP_CLAIMED',attemptToken:attemptToken};
  });
}
function mantulAuditRT4A2aBMClaimRunner_(props,id,lockFactory) {
  return mantulAuditRT4A2aBMWithLock_(lockFactory,function() {
    if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_)!=='READY')
      return {ok:false,testOnly:true,status:'A2A_SINK_BOOTSTRAP_NOT_READY'};
    if (!id || props.getProperty(MANTUL_AUDIT_RT4A2ABM_SINK_PROP_)!==id)
      return {ok:false,testOnly:true,status:'A2A_SINK_ID_NOT_PINNED'};
    const prior=props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_);
    if (prior) return {ok:false,testOnly:true,status:'A2A_BENCHMARK_ALREADY_STARTED',state:prior};
    for (let bi=0;bi<MANTUL_AUDIT_RT4A2ABM_SIZES_.length;bi++) {
      for (let ti=1;ti<=MANTUL_AUDIT_RT4A2ABM_TRIALS_;ti++) {
        if (props.getProperty(mantulAuditRT4A2aBMRawKey_(MANTUL_AUDIT_RT4A2ABM_SIZES_[bi],ti))!==null)
          return {ok:false,testOnly:true,status:'A2A_RAW_RECORDS_ALREADY_EXIST'};
      }
    }
    const budget=mantulAuditRT4A2aBMPropertyBudget_(props);
    if (!budget.ok) return {ok:false,testOnly:true,status:'A2A_SCRIPT_PROPERTIES_BUDGET_FAIL',
      propertyBudget:budget};
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'RUNNING');
    if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='RUNNING')
      mantulAuditRT4A2aBMFail_('RUNNING_CLAIM_READBACK_MISMATCH');
    return {ok:true,testOnly:true,status:'A2A_BENCHMARK_CLAIMED'};
  });
}
function mantulAuditRT4A2aBMSetState_(props,state) {
  return mantulAuditRT4A2aBMWithScriptLock_(function() {
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,state);
    if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!==state)
      mantulAuditRT4A2aBMFail_('STATE_READBACK_MISMATCH');
  });
}

/**
 * Emergency terminal fail-stop. Used only after the normal locked transition
 * has failed or its lock release is ambiguous; never reacquire that lock here.
 */
function mantulAuditRT4A2aBMFailStopWithoutLock_(props) {
  try {
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
    const observed=props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_);
    if (observed!=='STOPPED')
      return {ok:false,state:observed,reason:'FAIL_STOP_STATE_READBACK_MISMATCH'};
    return {ok:true,state:'STOPPED',reason:null};
  } catch(err) {
    let observed=null;
    try { observed=props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_); } catch(ignore) {}
    return {ok:false,state:observed,reason:'FAIL_STOP_WRITE_OR_READBACK_FAILED:'+String(err&&err.message||err)};
  }
}

/**
 * A runner claim can durably set RUNNING before ScriptLock release throws.
 * Convert that ambiguous claim/release outcome to a verified terminal STOPPED
 * state without reacquiring the lock that may have just failed.
 */
function mantulAuditRT4A2aBMClaimRunnerOrStop_(props,id,lockFactory) {
  try {
    return mantulAuditRT4A2aBMClaimRunner_(props,id,lockFactory);
  } catch(err) {
    const reason='A2A_RUNNER_CLAIM_OR_LOCK_RELEASE_FAILED:'+String(err&&err.message||err);
    try {
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='STOPPED')
        mantulAuditRT4A2aBMFail_('RUNNER_CLAIM_FAIL_STOP_READBACK_MISMATCH');
    } catch(stopErr) {
      throw new Error(reason+'; FAIL_STOP_WRITE_FAILED:'+String(stopErr&&stopErr.message||stopErr));
    }
    return {ok:false,testOnly:true,status:'A2A_RUNNER_CLAIM_FAILED_STOPPED',
      reason:reason,state:'STOPPED',ledgerBenchmarkState:'STOPPED'};
  }
}

/**
 * One irreversible performance-first run. A state marker is persisted before
 * opening the sink; every raw trial is persisted immediately after the call.
 * Any anomaly stops the run. No retry, clear, reseed, or rerun is permitted.
 */
function runMantulRestoreAuditCandidateA2aPerformanceStage4() {
  mantulAuditRT4A2aBMGuard_();
  const props=PropertiesService.getScriptProperties(),id=mantulAuditRT4A2aBMSinkId_();
  if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_)!=='READY')
    return {ok:false,testOnly:true,status:'A2A_SINK_BOOTSTRAP_NOT_READY',appendAttempted:false};
  if (typeof Sheets==='undefined' || !Sheets.Spreadsheets || !Sheets.Spreadsheets.Values ||
      typeof Sheets.Spreadsheets.Values.append!=='function')
    return {ok:false,testOnly:true,status:'ADVANCED_SHEETS_SERVICE_UNAVAILABLE',appendAttempted:false};
  const claim=mantulAuditRT4A2aBMClaimRunnerOrStop_(props,id,function(){return LockService.getScriptLock();});
  if (!claim.ok) return Object.assign(claim,{message:'Do not rerun, clear, reseed, or reuse the sink.'});
  const reports=[];let stopReason=null;
  try {
    const sh=mantulAuditRT4A2aBMSheet_(id);
    if (sh.getLastRow()!==1 || sh.getLastColumn()!==7)
      mantulAuditRT4A2aBMFail_('SINK_NOT_EMPTY_HEADER_ONLY_AT_START');
    let rawIndex=0;
    for (let si=0;si<MANTUL_AUDIT_RT4A2ABM_SIZES_.length;si++) {
      const baseline=MANTUL_AUDIT_RT4A2ABM_SIZES_[si];
      const seed=mantulAuditRT4A2aBMSeedTo_(sh,baseline);
      if (sh.getLastRow()!==baseline+1 || sh.getLastColumn()>7)
        mantulAuditRT4A2aBMFail_('BASELINE_BOUNDARY_MISMATCH_'+baseline);
      const samples=[];let baselineStop=null;
      for (let trial=1;trial<=MANTUL_AUDIT_RT4A2ABM_TRIALS_;trial++) {
        const rawKey=mantulAuditRT4A2aBMRawKey_(baseline,trial);
        const startValue=JSON.stringify(mantulAuditRT4A2aBMStartTuple_(baseline,trial));
        if (mantulAuditRT4A2aBMUtf8Bytes_(startValue)>MANTUL_AUDIT_RT4A2ABM_RAW_VALUE_MAX_BYTES_) mantulAuditRT4A2aBMFail_('RAW_START_TUPLE_TOO_LARGE');
        props.setProperty(rawKey,startValue);
        if (props.getProperty(rawKey)!==startValue) mantulAuditRT4A2aBMFail_('RAW_START_TUPLE_READBACK_MISMATCH');
        const event=mantulAuditRT4A2aBMEvent_('L'+baseline,trial),started=Date.now();
        const outcome=appendMantulRestoreAuditCandidateA2aStage4(event);
        const wallMs=Date.now()-started;
        const tuple=mantulAuditRT4A2aBMRawTuple_(baseline,trial,outcome,wallMs);
        rawIndex++;
        const rawValue=JSON.stringify(tuple);
        if (mantulAuditRT4A2aBMUtf8Bytes_(rawValue)>MANTUL_AUDIT_RT4A2ABM_RAW_VALUE_MAX_BYTES_) mantulAuditRT4A2aBMFail_('RAW_TUPLE_TOO_LARGE');
        props.setProperty(rawKey,rawValue);
        if (props.getProperty(rawKey)!==rawValue) mantulAuditRT4A2aBMFail_('RAW_TUPLE_READBACK_MISMATCH_'+rawIndex);
        samples.push(tuple);
        const decision=mantulAuditRT4A2aBMTrialDecision_(outcome);
        if (!decision.continue) { baselineStop='TRIAL_'+trial+'_'+decision.reason;break; }
        if (mantulAuditRT4A2aBMMaxThresholdFailed_(outcome)) {
          baselineStop='LOCK_HOLD_MAX_THRESHOLD_FAIL_TRIAL_'+trial;break;
        }
        if (sh.getLastRow()!==baseline+trial+1 || sh.getLastColumn()>7) {
          baselineStop='ROW_OR_SIDE_COLUMN_MISMATCH_TRIAL_'+trial;break;
        }
      }
      const stats=mantulAuditRT4A2aBMStats_(samples.map(x=>x.lockHoldMs));
      const report={ledgerBaseline:baseline,seedRowsAdded:seed.seededRows,trialsCompleted:samples.length,
        lockWaitMs:mantulAuditRT4A2aBMStats_(samples.map(x=>x.lockWaitMs)),
        protectedBodyMs:mantulAuditRT4A2aBMStats_(samples.map(x=>x.protectedBodyMs)),
        lockReleaseMs:mantulAuditRT4A2aBMStats_(samples.map(x=>x.lockReleaseMs)),
        lockHoldMs:stats,lookupMs:mantulAuditRT4A2aBMStats_(samples.map(x=>x.lookupMs)),
        rowsScanned:mantulAuditRT4A2aBMStats_(samples.map(x=>x.rowsScanned)),
        wrapperWallMs:mantulAuditRT4A2aBMStats_(samples.map(x=>x.wrapperWallMs)),
        finalDataRows:sh.getLastRow()-1,rawRecords:samples.length,stopReason:baselineStop};
      reports.push(report);
      if (baselineStop) { stopReason='STOP_'+baseline+'_'+baselineStop;break; }
      if (samples.length!==MANTUL_AUDIT_RT4A2ABM_TRIALS_) {
        stopReason='INCOMPLETE_TRIAL_SET_L'+baseline;break;
      }
      if (stats.p95>MANTUL_AUDIT_RT4A2ABM_LOCK_P95_MAX_ ||
          stats.max>MANTUL_AUDIT_RT4A2ABM_LOCK_MAX_MAX_) {
        stopReason='LOCK_HOLD_THRESHOLD_FAIL_L'+baseline;break;
      }
      if (report.finalDataRows!==baseline+MANTUL_AUDIT_RT4A2ABM_TRIALS_)
        mantulAuditRT4A2aBMFail_('FINAL_ROW_COUNT_MISMATCH_L'+baseline);
    }
    const passed=!stopReason && reports.length===MANTUL_AUDIT_RT4A2ABM_SIZES_.length;
    const state=passed?'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES':'STOPPED';
    mantulAuditRT4A2aBMSetState_(props,state);
    const result={ok:passed,testOnly:true,phase:'STAGE4_CANDIDATE_A2A_LEDGER_PERFORMANCE',
      performanceGate:passed?'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES':'FAIL_STOP',
      completedBaselines:reports.map(x=>x.ledgerBaseline),reports:reports,stopReason:stopReason,
      rawTupleCount:rawIndex,rawTuplePropertyPrefix:MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_,
      thresholds:{lockHoldP95Ms:MANTUL_AUDIT_RT4A2ABM_LOCK_P95_MAX_,
        lockHoldMaxMs:MANTUL_AUDIT_RT4A2ABM_LOCK_MAX_MAX_},
      spreadsheetId:id,finalDataRows:sh.getLastRow()-1,
      productionAccess:false,backupAccess:false,stage2SinkAccess:false,stage3SinkAccess:false,
      candidateASinkAccess:false,gateAccess:false,factAccess:false,restoreWriterAccess:false,
      triggerAccess:false,deployment:false,productionMutation:false,exactlyOnceClaimed:false,
      note:'Real isolated Sheets API + same-project ScriptLock performance only; not global exactly-once proof.'};
    Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a PERFORMANCE: '+JSON.stringify(result));
    return result;
  } catch(err) {
    // The normal state transition may have persisted before lock release failed.
    // Fail-stop directly and verify; do not reacquire an ambiguous ScriptLock.
    const failStop=mantulAuditRT4A2aBMFailStopWithoutLock_(props);
    const result={ok:false,testOnly:true,phase:'STAGE4_CANDIDATE_A2A_LEDGER_PERFORMANCE',
      performanceGate:'FAIL_STOP',stopReason:String(err&&err.message||err),reports:reports,
      ledgerBenchmarkState:failStop.state,failStopPersisted:failStop.ok,
      failStopReason:failStop.reason,
      productionAccess:false,backupAccess:false,stage2SinkAccess:false,stage3SinkAccess:false,
      candidateASinkAccess:false,gateAccess:false,factAccess:false,restoreWriterAccess:false,
      triggerAccess:false,deployment:false,productionMutation:false,exactlyOnceClaimed:false};
    Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a PERFORMANCE: '+JSON.stringify(result));
    return result;
  }
}

/** Prepare the probe property only after every ledger baseline passed. */
function prepareMantulRestoreAuditCandidateA2aShortLockProbesStage4() {
  mantulAuditRT4A2aBMGuard_();
  const props=PropertiesService.getScriptProperties();
  const prepared=mantulAuditRT4A2aBMPrepareProbesOrStop_(props,function(){return LockService.getScriptLock();});
  if (!prepared.ok) return Object.assign({ok:false,testOnly:true},prepared);
  const result={ok:true,testOnly:true,status:'A2A_SHORT_LOCK_PROBES_READY',
    requiredSamples:MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_,holderDurationMs:1000,
    probeTimeoutMs:1500,launchWindow:'Arm attempt, start holder, then launch probe about 500 ms after starting the holder execution from a separate Apps Script execution; do not wait for the holder completion log.',
    spreadsheetIo:false,appendAttempted:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 A2a SHORT LOCK PREPARE: '+JSON.stringify(result));
  return result;
}
function armMantulRestoreAuditCandidateA2aShortLockProbeStage4() {
  mantulAuditRT4A2aBMGuard_();
  const props=PropertiesService.getScriptProperties();
  if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES' ||
      props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_)===null)
    return {ok:false,testOnly:true,status:'A2A_SHORT_LOCK_PROBES_NOT_READY'};
  const attempt=mantulAuditRT4A2aBMArmProbeAttempt_(props);
  const result=Object.assign({testOnly:true,spreadsheetIo:false,appendAttempted:false},attempt);
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 A2a SHORT LOCK ARM: '+JSON.stringify(result));
  return result;
}
function mantulAuditRT4A2aBMRunHolderAttempt_(props,index,lock,sleepFn,nowFn) {
  let failure=null;
  try {
    props.setProperty(MANTUL_AUDIT_RT4A2ABM_HOLDER_PROP_,'ACTIVE:'+nowFn());
    sleepFn(1000);
  } catch(err) {
    failure='HOLDER_EXECUTION_FAILED:'+String(err&&err.message||err);
  } finally {
    try {
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_HOLDER_PROP_,'DONE:'+nowFn());
    } catch(err) {
      failure=failure||'HOLDER_DONE_WRITE_FAILED:'+String(err&&err.message||err);
    }
    try {
      lock.releaseLock();
    } catch(err) {
      failure=failure||'HOLDER_LOCK_RELEASE_FAILED:'+String(err&&err.message||err);
    }
  }
  if (failure) {
    const failed=mantulAuditRT4A2aBMFailProbeAttempt_(props,index,failure);
    return {ok:false,testOnly:true,status:failed.status,reason:failed.reason,
      spreadsheetIo:false,appendAttempted:false};
  }
  return {ok:true,testOnly:true,status:'HOLDER_COMPLETED_AFTER_LOCK_RELEASE',spreadsheetIo:false,appendAttempted:false};
}

function mantulAuditRT4A2aBMAcquireHolderLockOrFail_(props,index,lockFactory) {
  let lock;
  try {
    lock=lockFactory();
    if (!lock || typeof lock.tryLock!=='function' || typeof lock.releaseLock!=='function')
      throw new Error('HOLDER_SCRIPT_LOCK_UNAVAILABLE');
  } catch(err) {
    const failed=mantulAuditRT4A2aBMFailProbeAttempt_(props,index,
      'HOLDER_SCRIPT_LOCK_SETUP_FAILED:'+String(err&&err.message||err));
    return {ok:false,status:failed.status,reason:failed.reason};
  }
  try {
    if (!lock.tryLock(1000)) {
      const failed=mantulAuditRT4A2aBMFailProbeAttempt_(props,index,'HOLDER_SCRIPT_LOCK_UNAVAILABLE');
      return {ok:false,status:failed.status,reason:failed.reason};
    }
  } catch(err) {
    // tryLock may throw after acquisition. Best-effort release before
    // poisoning the attempt; the ambiguous acquisition still fails the run.
    let releaseError=null;
    try { lock.releaseLock(); }
    catch(releaseErr) { releaseError='; HOLDER_BEST_EFFORT_RELEASE_FAILED:'+String(releaseErr&&releaseErr.message||releaseErr); }
    const reason='HOLDER_SCRIPT_LOCK_ACQUIRE_EXCEPTION:'+String(err&&err.message||err)+
      (releaseError||'; HOLDER_BEST_EFFORT_RELEASE_SUCCEEDED');
    const failed=mantulAuditRT4A2aBMFailProbeAttempt_(props,index,reason);
    return {ok:false,status:failed.status,reason:failed.reason};
  }
  return {ok:true,lock:lock};
}

function holdMantulRestoreAuditCandidateA2aShortLockStage4() {
  mantulAuditRT4A2aBMGuard_();
  const props=PropertiesService.getScriptProperties();
  const next=Number(props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)||0);
  const armedRaw=next>0?props.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(next)):null;
  let armed=null;try{armed=armedRaw?JSON.parse(armedRaw):null;}catch(ignore){}
  if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES' ||
      props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_)===null || !armed || armed.status!=='ARMED')
    return {ok:false,testOnly:true,status:'A2A_SHORT_LOCK_PROBES_NOT_READY_OR_ATTEMPT_NOT_ARMED'};
  const acquired=mantulAuditRT4A2aBMAcquireHolderLockOrFail_(props,next,function(){return LockService.getScriptLock();});
  if (!acquired.ok) return {ok:false,testOnly:true,status:acquired.status,reason:acquired.reason,
    spreadsheetIo:false,appendAttempted:false};
  const result=mantulAuditRT4A2aBMRunHolderAttempt_(props,next,acquired.lock,
    function(ms){Utilities.sleep(ms);},function(){return Date.now();});
  if (result.ok) Logger.log('MANTUL RESTORE AUDIT STAGE 4 A2a SHORT LOCK HOLDER: HOLDER_COMPLETED_AFTER_LOCK_RELEASE');
  return result;
}
function mantulAuditRT4A2aBMGetProbeLockOrFail_(props,index,lockFactory) {
  // Lock-object creation is itself an external service boundary. If it throws
  // after the attempt was claimed as MEASURING, poison the attempt immediately.
  try {
    const lock=lockFactory();
    if (!lock || typeof lock.tryLock!=='function' || typeof lock.releaseLock!=='function')
      throw new Error('PROBE_SCRIPT_LOCK_UNAVAILABLE');
    return {ok:true,lock:lock};
  } catch(err) {
    const reason='PROBE_SCRIPT_LOCK_SETUP_FAILED:'+String(err&&err.message||err);
    const failed=mantulAuditRT4A2aBMFailProbeAttempt_(props,index,reason);
    return {ok:false,status:failed.status,reason:failed.reason};
  }
}

function mantulAuditRT4A2aBMMeasureProbeLock_(lock,timeoutMs,nowFn) {
  const now=nowFn||function(){return Date.now();};
  const startedAt=now();
  let waitMs=0,timeout=false,lockReleaseSucceeded=null,lockReleaseError=null;
  try {
    if (!lock.tryLock(timeoutMs)) {
      waitMs=now()-startedAt;
      timeout=true;
    } else {
      waitMs=now()-startedAt;
      try { lock.releaseLock();lockReleaseSucceeded=true; }
      catch(err) {
        lockReleaseSucceeded=false;
        lockReleaseError='PROBE_LOCK_RELEASE_FAILED:'+String(err&&err.message||err);
      }
    }
  } catch(err) {
    waitMs=now()-startedAt;
    timeout=true;
    // A thrown tryLock has an ambiguous acquisition outcome. Best-effort
    // release before the completion path requests ScriptLock again.
    try {
      lock.releaseLock();
      lockReleaseSucceeded=true;
    } catch(releaseErr) {
      lockReleaseSucceeded=false;
      lockReleaseError='PROBE_TRYLOCK_FAILED:'+String(err&&err.message||err)+
        '; PROBE_LOCK_RELEASE_FAILED:'+String(releaseErr&&releaseErr.message||releaseErr);
    }
    if (lockReleaseError===null)
      lockReleaseError='PROBE_TRYLOCK_FAILED:'+String(err&&err.message||err);
  }
  return {lockWaitMs:waitMs,timeout:timeout,lockReleaseSucceeded:lockReleaseSucceeded,
    lockReleaseError:lockReleaseError};
}

function mantulAuditRT4A2aBMProbeCompletionResult_(saved,probeFailure,overlapValid,timeout,lockReleaseSucceeded) {
  const completionOk=!!saved && saved.ok===true;
  return {ok:completionOk && !probeFailure && overlapValid,
    status:!overlapValid?'PROBE_OVERLAP_NOT_CONFIRMED':
      (timeout?'LOCK_TIMEOUT':(lockReleaseSucceeded===false?'LOCK_RELEASE_FAILURE':
        (completionOk?'LOCK_ACQUIRED':'PROBE_COMPLETION_FAILED'))),
    samplesCollected:completionOk?saved.samples:null,
    completionStatus:completionOk?null:(saved&&saved.status||'PROBE_COMPLETION_FAILED')};
}

function probeMantulRestoreAuditCandidateA2aShortLockStage4() {
  mantulAuditRT4A2aBMGuard_();
  const props=PropertiesService.getScriptProperties(),raw=props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_);
  if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES' ||
      raw===null) return {ok:false,testOnly:true,status:'A2A_SHORT_LOCK_PROBES_NOT_READY_OR_STOPPED'};
  const index=Number(props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)||0);
  if (!Number.isInteger(index) || index<1 || index>MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_)
    return {ok:false,testOnly:true,status:'NO_ARMED_PROBE_ATTEMPT'};
  // The one-way claim uses UserLock and is fully released before this function
  // attempts the measured ScriptLock held by the separate holder execution.
  const attempt=mantulAuditRT4A2aBMStartProbeAttempt_(props,index);
  if (!attempt.ok) return {ok:false,testOnly:true,status:attempt.status,spreadsheetIo:false,appendAttempted:false};
  const holder=props.getProperty(MANTUL_AUDIT_RT4A2ABM_HOLDER_PROP_)||'';
  const startedAt=Number(holder.indexOf('ACTIVE:')===0?holder.slice(7):0);
  if (!mantulAuditRT4A2aBMHolderFresh_(startedAt,Date.now())) {
    const abandoned={index:index,lockWaitMs:0,timeout:false,overlapped:false,
      lockReleaseSucceeded:null,lockReleaseError:'PROBE_NOT_OVERLAPPED_WITH_HOLDER'};
    const saved=mantulAuditRT4A2aBMCompleteProbeAttempt_(props,attempt,abandoned);
    if (!saved || saved.ok!==true)
      return {ok:false,testOnly:true,status:'PROBE_COMPLETION_FAILED',
        completionStatus:saved&&saved.status||'UNKNOWN',reason:saved&&saved.reason||null,
        samplesRecorded:null,spreadsheetIo:false,appendAttempted:false};
    const stopped=mantulAuditRT4A2aBMFailProbeAttempt_(props,index,'PROBE_NOT_OVERLAPPED_WITH_HOLDER');
    return {ok:false,testOnly:true,status:'PROBE_NOT_OVERLAPPED_WITH_HOLDER',
      samplesRecorded:saved.samples,failStopStatus:stopped.status,
      instruction:'Attempt is durably recorded as non-overlapped; run is fail-stopped and must not be retried.'};
  }
  const probeLock=mantulAuditRT4A2aBMGetProbeLockOrFail_(props,index,function(){return LockService.getScriptLock();});
  if (!probeLock.ok) return {ok:false,testOnly:true,status:probeLock.status,reason:probeLock.reason,
    spreadsheetIo:false,appendAttempted:false};
  const lock=probeLock.lock;
  const probeStartedAtMs=Date.now(),holderAgeMs=probeStartedAtMs-startedAt;
  const minimumExpectedWaitMs=Math.max(1,1000-holderAgeMs-100);
  const measured=mantulAuditRT4A2aBMMeasureProbeLock_(lock,1500,function(){return Date.now();});
  const waitMs=measured.lockWaitMs,timeout=measured.timeout;
  const probeLockReleaseSucceeded=measured.lockReleaseSucceeded;
  const probeLockReleaseError=measured.lockReleaseError;
  const probeFailure=timeout || probeLockReleaseSucceeded===false;
  const overlapValid=mantulAuditRT4A2aBMProbeOverlapValid_({holderStartedAtMs:startedAt,
    probeStartedAtMs:probeStartedAtMs,holderAgeMs:holderAgeMs,minimumExpectedWaitMs:minimumExpectedWaitMs,
    lockWaitMs:waitMs});
  const sample={index:index,lockWaitMs:waitMs,timeout:timeout,overlapped:overlapValid,
    holderStartedAtMs:startedAt,probeStartedAtMs:probeStartedAtMs,holderAgeMs:holderAgeMs,
    minimumExpectedWaitMs:minimumExpectedWaitMs,
    lockReleaseSucceeded:probeLockReleaseSucceeded,lockReleaseError:probeLockReleaseError};
  const saved=mantulAuditRT4A2aBMCompleteProbeAttempt_(props,attempt,sample);
  const completion=mantulAuditRT4A2aBMProbeCompletionResult_(saved,probeFailure,overlapValid,
    timeout,probeLockReleaseSucceeded);
  // A failed completion already poisons the attempt without reacquiring the
  // possibly ambiguous ScriptLock. Only a durable sample reaches this transition.
  if (saved && saved.ok===true && (probeFailure || !overlapValid)) {
    const reason=timeout?'PROBE_LOCK_TIMEOUT':
      (probeLockReleaseSucceeded===false?'PROBE_LOCK_RELEASE_FAILURE':'PROBE_OVERLAP_NOT_CONFIRMED');
    // The sample is already terminal COMPLETE. Poison state without reacquiring
    // ScriptLock, preserving the durable sample and avoiding a second lock failure.
    mantulAuditRT4A2aBMFailProbeAttempt_(props,index,reason);
  }
  const result=Object.assign({testOnly:true,sample:sample,spreadsheetIo:false,appendAttempted:false},completion);
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 A2a SHORT LOCK PROBE: '+JSON.stringify(result));
  return result;
}
function summarizeMantulRestoreAuditCandidateA2aShortLockProbesStage4() {
  mantulAuditRT4A2aBMGuard_();
  const props=PropertiesService.getScriptProperties();
  const result=mantulAuditRT4A2aBMSummaryWithLock_(props,function(){return LockService.getScriptLock();},function() {
    const state=props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_);
    const raw=props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_);
    if ((state!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES' && state!=='PROBE_FAIL_STOPPED') || raw===null)
      return {ok:false,testOnly:true,status:'A2A_PROBE_SET_NOT_READY'};
    const aggregate=mantulAuditRT4A2aBMParseProbeAggregate_(raw);
    if (!aggregate.ok) {
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='STOPPED')
        mantulAuditRT4A2aBMFail_('STOPPED_STATE_READBACK_MISMATCH');
      return {ok:false,testOnly:true,phase:'STAGE4_CANDIDATE_A2A_PERFORMANCE_GATE',
        performanceGate:'FAIL_STOP',status:aggregate.reason,probeSamples:null,
        ledgerBenchmarkState:'STOPPED',aggregateSampleMismatches:1,
        exactlyOnceClaimed:false,spreadsheetIo:false};
    }
    const samples=aggregate.samples,waits=samples.map(x=>x.lockWaitMs);
    const timeouts=samples.filter(x=>x.timeout).length;
    const releaseFailures=samples.filter(x=>x.lockReleaseSucceeded===false).length;
    const nonOverlapped=samples.filter(x=>x.overlapped!==true).length;
    const attemptCount=Number(props.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)||0);
    const attemptAudit=mantulAuditRT4A2aBMAuditProbeAttempts_(props,attemptCount,samples);
    const incompleteAttempts=attemptAudit.incomplete,aggregateMismatch=attemptAudit.aggregateMismatch;
    const p95=mantulAuditRT4A2aBMPercentile_(waits,0.95);
    const passed=state!=='PROBE_FAIL_STOPPED' && samples.length===MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_ &&
      attemptCount===MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_ && attemptAudit.ok && incompleteAttempts===0 &&
      aggregateMismatch===0 && timeouts===0 && releaseFailures===0 && nonOverlapped===0 &&
      p95<=MANTUL_AUDIT_RT4A2ABM_PROBE_P95_MAX_;
    if (!passed && (state==='PROBE_FAIL_STOPPED' || incompleteAttempts>0 || aggregateMismatch>0 ||
        samples.length===MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_)) {
      props.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'STOPPED');
      if (props.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)!=='STOPPED')
        mantulAuditRT4A2aBMFail_('STOPPED_STATE_READBACK_MISMATCH');
    }
    return {ok:passed,testOnly:true,phase:'STAGE4_CANDIDATE_A2A_PERFORMANCE_GATE',
      performanceGate:passed?'PASS':(state==='PROBE_FAIL_STOPPED' ||
        (samples.length===MANTUL_AUDIT_RT4A2ABM_PROBE_TRIALS_ && (timeouts>0 || p95>MANTUL_AUDIT_RT4A2ABM_PROBE_P95_MAX_))
          ?'FAIL_STOP':'PENDING'),probeSamples:samples.length,
      lockWaitMs:mantulAuditRT4A2aBMStats_(waits),timeouts:timeouts,lockReleaseFailures:releaseFailures,
      nonOverlappedSamples:nonOverlapped,
      thresholds:{lockHoldP95Ms:MANTUL_AUDIT_RT4A2ABM_LOCK_P95_MAX_,
        lockHoldMaxMs:MANTUL_AUDIT_RT4A2ABM_LOCK_MAX_MAX_,
        shortLockProbeP95WaitMs:MANTUL_AUDIT_RT4A2ABM_PROBE_P95_MAX_,shortLockProbeTimeouts:0},
      ledgerBenchmarkState:state,probeAttemptCount:attemptCount,incompleteProbeAttempts:incompleteAttempts,
      aggregateSampleMismatches:aggregateMismatch,exactlyOnceClaimed:false,spreadsheetIo:false};
  });
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 A2a PERFORMANCE GATE: '+JSON.stringify(result));
  return result;
}

/** Fake-only harness contract suite. No Apps Script services are accessed. */
function testMantulRestoreAuditCandidateA2aBenchmarkContractsStage4() {
  // This test entrypoint is deliberately service-free: no ScriptApp guard,
  // Logger, PropertiesService, LockService, SpreadsheetApp, or Sheets API.
  let tests=0,failures=[];
  function check(name,condition,detail) { tests++;if(!condition)failures.push({name:name,detail:detail||null}); }
  function fakeProps(initial) {
    const data=Object.assign({},initial||{});
    return {getProperty:function(k){return Object.prototype.hasOwnProperty.call(data,k)?data[k]:null;},
      getProperties:function(){return Object.assign({},data);},
      setProperty:function(k,v){data[k]=String(v);},data:data};
  }
  function fakeLockFactory(state,allow) {
    return function(){return {tryLock:function(){if(!allow||state.held)return false;state.held=true;return true;},
      releaseLock:function(){state.held=false;state.released=true;}};};
  }
  const lockState={held:false,released:false};
  const lockValue=mantulAuditRT4A2aBMWithLock_(fakeLockFactory(lockState,true),function(){
    check('lock_callback_runs_inside_lock',lockState.held===true);return 'LOCKED';
  });
  check('lock_helper_returns_callback_value',lockValue==='LOCKED');
  check('lock_helper_releases_after_success',lockState.released===true&&lockState.held===false);
  const throwLockState={held:false,released:false};let callbackThrew=false;
  try { mantulAuditRT4A2aBMWithLock_(fakeLockFactory(throwLockState,true),function(){throw new Error('FAKE_CALLBACK_FAILURE');}); }
  catch(err) { callbackThrew=String(err&&err.message||err)==='FAKE_CALLBACK_FAILURE'; }
  check('lock_helper_releases_after_callback_error',callbackThrew&&throwLockState.released&& !throwLockState.held);
  const busyLockState={held:false,released:false};let busyRejected=false;
  try { mantulAuditRT4A2aBMWithLock_(fakeLockFactory(busyLockState,false),function(){return true;}); }
  catch(err) { busyRejected=String(err&&err.message||err).indexOf('LOCK_UNAVAILABLE')>=0; }
  check('lock_helper_fails_closed_when_lock_unavailable',busyRejected&&!busyLockState.released);
  const ambiguousGenericLock={held:false,released:false,tryLock:function(){this.held=true;throw new Error('FAKE_GENERIC_TRYLOCK_AFTER_ACQUIRE');},
    releaseLock:function(){this.released=true;this.held=false;}};
  let genericAcquireRejected=false;
  try { mantulAuditRT4A2aBMWithLock_(function(){return ambiguousGenericLock;},function(){return true;}); }
  catch(err) { genericAcquireRejected=String(err&&err.message||err).indexOf('LOCK_ACQUIRE_EXCEPTION:FAKE_GENERIC_TRYLOCK_AFTER_ACQUIRE')===0; }
  check('generic_lock_trylock_exception_attempts_best_effort_release_and_stops',
    genericAcquireRejected&&ambiguousGenericLock.released&&!ambiguousGenericLock.held);
  const ambiguousGenericReleaseFailure={held:false,released:false,tryLock:function(){this.held=true;throw new Error('FAKE_GENERIC_TRYLOCK_AFTER_ACQUIRE');},
    releaseLock:function(){throw new Error('FAKE_GENERIC_RELEASE_FAILURE');}};
  let genericReleaseFailureReported=false;
  try { mantulAuditRT4A2aBMWithLock_(function(){return ambiguousGenericReleaseFailure;},function(){return true;}); }
  catch(err) { genericReleaseFailureReported=String(err&&err.message||err).indexOf('LOCK_BEST_EFFORT_RELEASE_FAILED:FAKE_GENERIC_RELEASE_FAILURE')>=0; }
  check('generic_lock_trylock_exception_reports_best_effort_release_failure',
    genericReleaseFailureReported&&ambiguousGenericReleaseFailure.held);
  const claimProps=fakeProps(),claimLockState={held:false,released:false};
  const claimFactory=fakeLockFactory(claimLockState,true);
  const bootstrapClaim=mantulAuditRT4A2aBMClaimBootstrap_(claimProps,claimFactory);
  const persistedAttemptToken=claimProps.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_ATTEMPT_PROP_);
  check('bootstrap_claim_persists_unique_attempt_token_before_creating',
    bootstrapClaim.ok===true&&!!persistedAttemptToken&&persistedAttemptToken===bootstrapClaim.attemptToken&&
    claimProps.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_)==='CREATING');
  const duplicateBootstrapClaim=mantulAuditRT4A2aBMClaimBootstrap_(claimProps,claimFactory);
  check('bootstrap_claim_is_single_winner',bootstrapClaim.ok===true&&duplicateBootstrapClaim.ok===false&&
    claimProps.getProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_)==='CREATING');
  const runnerBeforeReady=mantulAuditRT4A2aBMClaimRunner_(claimProps,'SYNTHETIC_SINK_ID',claimFactory);
  check('runner_claim_requires_bootstrap_ready',runnerBeforeReady.status==='A2A_SINK_BOOTSTRAP_NOT_READY');
  claimProps.setProperty(MANTUL_AUDIT_RT4A2ABM_SINK_PROP_,'SYNTHETIC_SINK_ID');
  claimProps.setProperty(MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_,'READY');
  const runnerClaim=mantulAuditRT4A2aBMClaimRunner_(claimProps,'SYNTHETIC_SINK_ID',claimFactory);
  const duplicateRunnerClaim=mantulAuditRT4A2aBMClaimRunner_(claimProps,'SYNTHETIC_SINK_ID',claimFactory);
  check('runner_claim_is_single_winner',runnerClaim.ok===true&&duplicateRunnerClaim.status==='A2A_BENCHMARK_ALREADY_STARTED'&&
    claimProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='RUNNING');
  check('claim_helpers_release_lock',claimLockState.released===true&&!claimLockState.held);
  const runnerReleaseProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_SINK_PROP_]:'SYNTHETIC_SINK_ID',
    [MANTUL_AUDIT_RT4A2ABM_BOOTSTRAP_PROP_]:'READY'
  });
  const runnerReleaseFailure=mantulAuditRT4A2aBMClaimRunnerOrStop_(runnerReleaseProps,'SYNTHETIC_SINK_ID',
    function(){return {tryLock:function(){return true;},
      releaseLock:function(){throw new Error('FAKE_RUNNER_CLAIM_RELEASE_FAILURE');}};});
  check('runner_claim_release_failure_converts_running_to_verified_stopped',
    runnerReleaseFailure.ok===false&&runnerReleaseFailure.state==='STOPPED'&&
    runnerReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='STOPPED');
  const directFailStopProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'
  });
  const directFailStop=mantulAuditRT4A2aBMFailStopWithoutLock_(directFailStopProps);
  check('emergency_fail_stop_persists_and_verifies_without_lock',
    directFailStop.ok===true&&directFailStop.state==='STOPPED'&&
    directFailStopProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='STOPPED');
  const failedDirectFailStopProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'
  });
  failedDirectFailStopProps.setProperty=function(){throw new Error('FAKE_FAIL_STOP_WRITE_FAILURE');};
  const failedDirectFailStop=mantulAuditRT4A2aBMFailStopWithoutLock_(failedDirectFailStopProps);
  check('emergency_fail_stop_reports_unpersisted_terminal_state',
    failedDirectFailStop.ok===false&&failedDirectFailStop.state==='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'&&
    failedDirectFailStop.reason.indexOf('FAIL_STOP_WRITE_OR_READBACK_FAILED:')===0);
  const prepareReleaseProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'
  });
  const prepareReleaseFailure=mantulAuditRT4A2aBMPrepareProbesOrStop_(prepareReleaseProps,
    function(){return {tryLock:function(){return true;},
      releaseLock:function(){throw new Error('FAKE_PREPARE_RELEASE_FAILURE');}};});
  check('probe_prepare_release_failure_poison_marks_stopped',
    prepareReleaseFailure.ok===false&&prepareReleaseFailure.state==='STOPPED'&&
    prepareReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='STOPPED'&&
    prepareReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_)==='[]'&&
    prepareReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)==='0');
  const probeProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES',
    [MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_]:'[]',
    [MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_]:'0'
  });
  const probeLockState={held:false,released:false},probeLockFactory=fakeLockFactory(probeLockState,true);
  const probeAttempt=mantulAuditRT4A2aBMArmProbeAttempt_(probeProps,probeLockFactory);
  const armedMarker=JSON.parse(probeProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1)));
  check('probe_attempt_is_armed_before_holder_lock',probeAttempt.ok&&armedMarker.status==='ARMED'&&armedMarker.index===1);
  const armCollisionProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES',
    [MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_]:'[]',
    [MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_]:'0',
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'COMPLETE',sample:{index:1}})
  });
  const armCollision=mantulAuditRT4A2aBMArmProbeAttempt_(armCollisionProps,probeLockFactory);
  check('arm_collision_preserves_existing_complete_evidence_and_stops_run',
    armCollision.status==='PROBE_ATTEMPT_MARKER_ALREADY_EXISTS_STOPPED'&&
    JSON.parse(armCollisionProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01')).status==='COMPLETE'&&
    armCollisionProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='STOPPED'&&
    armCollisionProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_)==='0');
  const armReleaseProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES',
    [MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_]:'[]',
    [MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_]:'0'
  });
  const armReleaseFailure=mantulAuditRT4A2aBMArmProbeAttempt_(armReleaseProps,
    function(){return {tryLock:function(){return true;},releaseLock:function(){throw new Error('FAKE_ARM_RELEASE_FAILURE');}};});
  check('arm_lock_release_failure_poison_marks_attempt',
    armReleaseFailure.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&
    JSON.parse(armReleaseProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))).status==='FAILED'&&
    armReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  check('interrupted_armed_probe_fails_audit',mantulAuditRT4A2aBMAuditProbeAttempts_(probeProps,1).ok===false&&
    mantulAuditRT4A2aBMAuditProbeAttempts_(probeProps,1).incomplete===1);
  const measuredScriptLock={held:true,released:false};
  let userLockFactoryCalls=0,measuredScriptLockFactoryCalls=0;
  const userLockFactory=function(){userLockFactoryCalls++;return fakeLockFactory({held:false,released:false},true)();};
  const startedProbe=mantulAuditRT4A2aBMStartProbeAttempt_(probeProps,1,userLockFactory);
  check('probe_claim_uses_user_lock_and_leaves_measured_script_lock_untouched',
    startedProbe.ok&&userLockFactoryCalls===1&&measuredScriptLockFactoryCalls===0&&measuredScriptLock.held===true&&
    JSON.parse(probeProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))).status==='MEASURING');
  const duplicateMeasuringProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'MEASURING',startedAtMs:1000}),
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'
  });
  const duplicateMeasuring=mantulAuditRT4A2aBMStartProbeAttempt_(duplicateMeasuringProps,1,probeLockFactory);
  check('interrupted_measuring_attempt_is_poisoned_without_retry',
    duplicateMeasuring.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&
    JSON.parse(duplicateMeasuringProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01')).status==='FAILED'&&
    duplicateMeasuringProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const missingMarkerProps=fakeProps({[MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'});
  const missingMarkerStart=mantulAuditRT4A2aBMStartProbeAttempt_(missingMarkerProps,1,probeLockFactory);
  check('missing_claimed_attempt_marker_poison_stops_run',
    missingMarkerStart.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&
    JSON.parse(missingMarkerProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01')).status==='FAILED'&&
    missingMarkerProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const completedDuplicateProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'COMPLETE',sample:{index:1}})
  });
  const completedDuplicate=mantulAuditRT4A2aBMStartProbeAttempt_(completedDuplicateProps,1,probeLockFactory);
  check('duplicate_start_preserves_completed_attempt',
    completedDuplicate.status==='PROBE_ATTEMPT_ALREADY_COMPLETE'&&
    JSON.parse(completedDuplicateProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01')).status==='COMPLETE'&&
    completedDuplicateProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)===null);
  const busyClaimProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'ARMED',armedAtMs:1})
  });
  const unavailableUserLock=function(){return {tryLock:function(){return false;},releaseLock:function(){throw new Error('SHOULD_NOT_RELEASE');}};};
  const busyClaim=mantulAuditRT4A2aBMStartProbeAttempt_(busyClaimProps,1,unavailableUserLock);
  check('user_lock_unavailable_poison_marks_attempt',busyClaim.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&
    JSON.parse(busyClaimProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))).status==='FAILED'&&
    busyClaimProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const releaseFailProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'ARMED',armedAtMs:1})
  });
  const releaseFailUserLock=function(){return {tryLock:function(){return true;},releaseLock:function(){throw new Error('FAKE_RELEASE_FAILURE');}};};
  const releaseFailClaim=mantulAuditRT4A2aBMStartProbeAttempt_(releaseFailProps,1,releaseFailUserLock);
  check('user_lock_release_failure_poison_marks_attempt',releaseFailClaim.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&
    JSON.parse(releaseFailProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))).status==='FAILED');
  const probeLockSetupProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'MEASURING',startedAtMs:1000}),
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'
  });
  const probeLockSetupFailure=mantulAuditRT4A2aBMGetProbeLockOrFail_(probeLockSetupProps,1,
    function(){throw new Error('FAKE_SCRIPT_LOCK_GET_FAILURE');});
  check('probe_script_lock_creation_failure_poison_marks_attempt_and_stops_run',
    probeLockSetupFailure.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&
    JSON.parse(probeLockSetupProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))).status==='FAILED'&&
    probeLockSetupProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const holderBusyProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'ARMED',armedAtMs:1})
  });
  const holderBusyFailure=mantulAuditRT4A2aBMFailProbeAttempt_(holderBusyProps,1,'HOLDER_SCRIPT_LOCK_UNAVAILABLE');
  check('holder_lock_unavailable_poison_marks_attempt',holderBusyFailure.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&
    JSON.parse(holderBusyProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))).status==='FAILED');
  const ambiguousHolderProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'ARMED',armedAtMs:1})
  });
  const ambiguousHolderLock={held:false,released:false,tryLock:function(){this.held=true;throw new Error('FAKE_HOLDER_TRYLOCK_AFTER_ACQUIRE');},
    releaseLock:function(){this.released=true;this.held=false;}};
  const ambiguousHolder=mantulAuditRT4A2aBMAcquireHolderLockOrFail_(ambiguousHolderProps,1,function(){return ambiguousHolderLock;});
  const ambiguousHolderMarker=JSON.parse(ambiguousHolderProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1)));
  check('holder_trylock_exception_attempts_best_effort_release_and_stops',
    !ambiguousHolder.ok&&ambiguousHolderLock.released&& !ambiguousHolderLock.held&&
    ambiguousHolderMarker.status==='FAILED'&&
    ambiguousHolderMarker.reason.indexOf('HOLDER_SCRIPT_LOCK_ACQUIRE_EXCEPTION:')===0&&
    ambiguousHolderProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const holderReleaseProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'ARMED',armedAtMs:1}),
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'
  });
  const holderReleaseFailure=mantulAuditRT4A2aBMRunHolderAttempt_(holderReleaseProps,1,
    {releaseLock:function(){throw new Error('FAKE_HOLDER_RELEASE_FAILURE');}},
    function(){},function(){return 1234;});
  const holderReleaseMarker=JSON.parse(holderReleaseProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1)));
  check('holder_release_failure_poison_marks_attempt_and_stops_run',
    holderReleaseFailure.status==='PROBE_ATTEMPT_FAILED_STOPPED'&&holderReleaseMarker.status==='FAILED'&&
    holderReleaseMarker.reason.indexOf('HOLDER_LOCK_RELEASE_FAILED:')===0&&
    holderReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED'&&
    holderReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_HOLDER_PROP_)==='DONE:1234');
  const terminalCompleteProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'COMPLETE',
      completedAtMs:123,sample:{index:1,lockWaitMs:450,overlapped:true}})
  });
  const terminalCompleteBefore=terminalCompleteProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1));
  const terminalCompleteFailure=mantulAuditRT4A2aBMFailProbeAttempt_(terminalCompleteProps,1,'LATE_SECONDARY_FAILURE');
  check('secondary_failure_preserves_complete_evidence_and_stops_run',
    terminalCompleteFailure.status==='PROBE_ATTEMPT_TERMINAL_MARKER_PRESERVED_STOPPED'&&
    terminalCompleteProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))===terminalCompleteBefore&&
    terminalCompleteProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const terminalFailedProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'FAILED',
      reason:'ORIGINAL_FAILURE',failedAtMs:123})
  });
  const terminalFailedBefore=terminalFailedProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1));
  const terminalFailedFailure=mantulAuditRT4A2aBMFailProbeAttempt_(terminalFailedProps,1,'LATER_FAILURE');
  check('secondary_failure_preserves_original_failed_marker',
    terminalFailedFailure.status==='PROBE_ATTEMPT_TERMINAL_MARKER_PRESERVED_STOPPED'&&
    terminalFailedProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))===terminalFailedBefore&&
    terminalFailedProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const failedMarkerBeforeRetry=releaseFailProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1));
  const failedClaimRetry=mantulAuditRT4A2aBMStartProbeAttempt_(releaseFailProps,1,userLockFactory);
  check('failed_claim_cannot_be_retried',failedClaimRetry.status==='PROBE_ATTEMPT_ALREADY_FAILED'&&
    releaseFailProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))===failedMarkerBeforeRetry);
  const invalidCompleteProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'COMPLETE',
      sample:{index:1,lockWaitMs:10,overlapped:false,timeout:false,lockReleaseSucceeded:true}})
  });
  check('complete_marker_with_nonoverlap_is_rejected_by_audit',
    mantulAuditRT4A2aBMAuditProbeAttempts_(invalidCompleteProps,1).ok===false);
  const invalidReleaseProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'COMPLETE',
      sample:{index:1,lockWaitMs:10,overlapped:true,timeout:false,lockReleaseSucceeded:false}})
  });
  check('complete_marker_with_release_failure_is_rejected_by_audit',
    mantulAuditRT4A2aBMAuditProbeAttempts_(invalidReleaseProps,1).ok===false);
  const completionFailureResult=mantulAuditRT4A2aBMProbeCompletionResult_(
    {ok:false,status:'PROBE_ATTEMPT_FAILED_STOPPED'},false,true,false,true);
  check('probe_completion_failure_is_never_reported_as_success',
    completionFailureResult.ok===false&&completionFailureResult.status==='PROBE_COMPLETION_FAILED'&&
    completionFailureResult.samplesCollected===null);
  const completionSuccessResult=mantulAuditRT4A2aBMProbeCompletionResult_(
    {ok:true,samples:1},false,true,false,true);
  check('probe_completion_success_is_required_for_acknowledgement',
    completionSuccessResult.ok===true&&completionSuccessResult.status==='LOCK_ACQUIRED'&&
    completionSuccessResult.samplesCollected===1);
  const probeSample={index:1,lockWaitMs:600,timeout:false,overlapped:true,holderStartedAtMs:1000,
    probeStartedAtMs:1500,holderAgeMs:500,minimumExpectedWaitMs:400,lockReleaseSucceeded:true};
  const probeCompleted=mantulAuditRT4A2aBMCompleteProbeAttempt_(probeProps,startedProbe,probeSample,probeLockFactory);
  check('probe_completion_persists_marker_and_sample',probeCompleted.ok&&probeCompleted.samples===1&&
    JSON.parse(probeProps.getProperty(mantulAuditRT4A2aBMProbeAttemptKey_(1))).status==='COMPLETE');
  const ambiguousTryLock={held:false,released:false,tryLock:function(){this.held=true;throw new Error('FAKE_TRYLOCK_AFTER_ACQUIRE');},
    releaseLock:function(){this.released=true;this.held=false;}};
  const ambiguousTryLockResult=mantulAuditRT4A2aBMMeasureProbeLock_(ambiguousTryLock,1500,
    (function(){const t=[1000,1045];return function(){return t.shift();};})());
  check('probe_trylock_exception_attempts_best_effort_release',
    ambiguousTryLockResult.timeout===true&&ambiguousTryLockResult.lockReleaseSucceeded===true&&
    ambiguousTryLock.released===true&&ambiguousTryLock.held===false&&
    ambiguousTryLockResult.lockReleaseError.indexOf('FAKE_TRYLOCK_AFTER_ACQUIRE')>=0);
  const completionReleaseProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'MEASURING',startedAtMs:1000}),
    [MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_]:'[]'
  });
  const completionReleaseFailure=mantulAuditRT4A2aBMCompleteProbeAttempt_(completionReleaseProps,
    {index:1,key:MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01'},
    {index:1,lockWaitMs:450,timeout:false,overlapped:true,holderStartedAtMs:1000,
      probeStartedAtMs:1500,holderAgeMs:500,minimumExpectedWaitMs:400,lockReleaseSucceeded:true},
    function(){return {tryLock:function(){return true;},releaseLock:function(){throw new Error('FAKE_COMPLETE_RELEASE_FAILURE');}};});
  const completionReleaseMarker=completionReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01');
  const completionReleaseAggregate=JSON.parse(completionReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_));
  check('probe_completion_lock_release_failure_preserves_complete_evidence_and_stops_run',
    completionReleaseFailure.status==='PROBE_ATTEMPT_TERMINAL_MARKER_PRESERVED_STOPPED'&&
    JSON.parse(completionReleaseMarker).status==='COMPLETE'&&
    JSON.parse(completionReleaseMarker).sample.lockReleaseSucceeded===true&&
    completionReleaseAggregate.length===1&&completionReleaseAggregate[0].index===1&&
    completionReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const summaryReleaseProps=fakeProps({[MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'});
  const summaryReleaseFailure=mantulAuditRT4A2aBMSummaryWithLock_(summaryReleaseProps,
    function(){return {tryLock:function(){return true;},releaseLock:function(){throw new Error('FAKE_SUMMARY_RELEASE_FAILURE');}};},
    function(){return {ok:true,performanceGate:'PASS'};});
  check('summary_lock_release_failure_never_leaves_performance_pass',
    summaryReleaseFailure.performanceGate==='FAIL_STOP'&&
    summaryReleaseProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='STOPPED');
  const summaryConcurrentPoisonProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'
  });
  const summaryConcurrentPoison=mantulAuditRT4A2aBMSummaryWithLock_(summaryConcurrentPoisonProps,
    function(){return {tryLock:function(){return true;},releaseLock:function(){
      summaryConcurrentPoisonProps.setProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_,'PROBE_FAIL_STOPPED');
    }};},function(){return {ok:true,performanceGate:'PASS'};});
  check('summary_does_not_overwrite_fail_stop_observed_during_lock_release',
    summaryConcurrentPoison.performanceGate==='FAIL_STOP'&&
    summaryConcurrentPoison.ledgerBenchmarkState==='PROBE_FAIL_STOPPED'&&
    summaryConcurrentPoisonProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='PROBE_FAIL_STOPPED');
  const summaryCallbackFailureProps=fakeProps({[MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES'});
  const summaryCallbackFailure=mantulAuditRT4A2aBMSummaryWithLock_(summaryCallbackFailureProps,
    function(){return fakeLockFactory({held:false,released:false},true)();},
    function(){throw new Error('FAKE_SUMMARY_CALLBACK_FAILURE');});
  check('summary_callback_failure_poison_marks_stopped',
    summaryCallbackFailure.performanceGate==='FAIL_STOP'&&
    summaryCallbackFailureProps.getProperty(MANTUL_AUDIT_RT4A2ABM_STATE_PROP_)==='STOPPED');
  const completedAggregate=JSON.parse(probeProps.getProperty(MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_));
  check('valid_probe_aggregate_json_is_accepted',mantulAuditRT4A2aBMParseProbeAggregate_('[]').ok===true);
  check('malformed_probe_aggregate_json_is_rejected',
    mantulAuditRT4A2aBMParseProbeAggregate_('{broken').reason==='PROBE_AGGREGATE_JSON_INVALID');
  check('non_array_probe_aggregate_is_rejected',
    mantulAuditRT4A2aBMParseProbeAggregate_('{}').reason==='PROBE_AGGREGATE_NOT_ARRAY');
  check('invalid_probe_aggregate_sample_shape_is_rejected',
    mantulAuditRT4A2aBMParseProbeAggregate_('[null]').reason==='PROBE_AGGREGATE_SAMPLE_SHAPE_INVALID_1');
  check('completed_probe_attempt_and_matching_aggregate_pass_audit',
    mantulAuditRT4A2aBMAuditProbeAttempts_(probeProps,1,completedAggregate).ok===true);
  check('tampered_aggregate_sample_is_rejected',
    mantulAuditRT4A2aBMAuditProbeAttempts_(probeProps,1,[Object.assign({},completedAggregate[0],{lockWaitMs:999})]).aggregateMismatch===1);
  check('missing_aggregate_sample_is_rejected',
    mantulAuditRT4A2aBMAuditProbeAttempts_(probeProps,1,[]).ok===false);
  const malformedSampleProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'COMPLETE',
      sample:{index:1,lockWaitMs:null,overlapped:true,timeout:false,lockReleaseSucceeded:true}})
  });
  check('complete_marker_with_non_numeric_lock_wait_is_rejected',
    mantulAuditRT4A2aBMAuditProbeAttempts_(malformedSampleProps,1,[{index:1,lockWaitMs:null,
      overlapped:true,timeout:false,lockReleaseSucceeded:true}]).incomplete===1);
  const zeroWaitProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:JSON.stringify({index:1,status:'COMPLETE',
      sample:{index:1,lockWaitMs:0,overlapped:true,timeout:false,lockReleaseSucceeded:true}})
  });
  check('complete_marker_without_observed_lock_contention_is_rejected',
    mantulAuditRT4A2aBMAuditProbeAttempts_(zeroWaitProps,1,[{index:1,lockWaitMs:0,
      overlapped:true,timeout:false,lockReleaseSucceeded:true}]).incomplete===1);
  check('fresh_holder_overlap_with_expected_wait_is_accepted',mantulAuditRT4A2aBMProbeOverlapValid_({
    holderStartedAtMs:1000,probeStartedAtMs:1500,holderAgeMs:500,minimumExpectedWaitMs:400,lockWaitMs:450}));
  check('stale_active_holder_marker_is_rejected',!mantulAuditRT4A2aBMProbeOverlapValid_({
    holderStartedAtMs:1000,probeStartedAtMs:2200,holderAgeMs:1200,minimumExpectedWaitMs:1,lockWaitMs:10}));
  check('insufficient_wait_for_remaining_holder_lock_is_rejected',!mantulAuditRT4A2aBMProbeOverlapValid_({
    holderStartedAtMs:1000,probeStartedAtMs:1500,holderAgeMs:500,minimumExpectedWaitMs:400,lockWaitMs:20}));
  check('fresh_holder_marker_is_accepted',mantulAuditRT4A2aBMHolderFresh_(1000,1500));
  check('stale_holder_marker_is_rejected',!mantulAuditRT4A2aBMHolderFresh_(1000,1801));
  check('future_or_invalid_holder_timestamp_is_rejected',
    !mantulAuditRT4A2aBMHolderFresh_(2000,1000)&&!mantulAuditRT4A2aBMHolderFresh_(0,1000));
  const orphanProps=fakeProps({[MANTUL_AUDIT_RT4A2ABM_PROBE_ATTEMPT_PREFIX_+'01']:'{broken'});
  check('corrupt_probe_attempt_marker_fails_audit',mantulAuditRT4A2aBMAuditProbeAttempts_(orphanProps,1).ok===false);
  const counterProps=fakeProps({
    [MANTUL_AUDIT_RT4A2ABM_STATE_PROP_]:'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES',
    [MANTUL_AUDIT_RT4A2ABM_PROBES_PROP_]:'[]',
    [MANTUL_AUDIT_RT4A2ABM_PROBE_NEXT_PROP_]:'20'
  });
  check('probe_attempt_arm_stops_at_twenty',mantulAuditRT4A2aBMArmProbeAttempt_(counterProps,probeLockFactory).status==='ALL_A2A_PROBE_ATTEMPTS_CLAIMED');
  check('utf8_bytes_ascii',mantulAuditRT4A2aBMUtf8Bytes_('abc')===3);
  check('utf8_bytes_multibyte_and_surrogate',mantulAuditRT4A2aBMUtf8Bytes_('é😀')===6);
  const snapshotProps=fakeProps({SNAPSHOT_KEY:'before'});
  const propertySnapshot=snapshotProps.getProperties();propertySnapshot.SNAPSHOT_KEY='after';
  check('fake_properties_snapshot_is_detached',snapshotProps.getProperty('SNAPSHOT_KEY')==='before');
  const budgetProps=fakeProps();
  const budget=mantulAuditRT4A2aBMPropertyBudget_(budgetProps);
  check('properties_budget_reserves_all_trials_and_attempts',budget.ok&&budget.projectedBytes<=budget.operationalBudgetBytes&&
    budget.plannedAdditionalBytes>100*MANTUL_AUDIT_RT4A2ABM_RAW_VALUE_MAX_BYTES_);
  const oversizedProps=fakeProps({UNRELATED_PROPERTY:new Array(360*1024).join('x')});
  check('properties_budget_fails_closed_with_large_existing_store',
    mantulAuditRT4A2aBMPropertyBudget_(oversizedProps).ok===false);
  const tooLargeMarkerProps=fakeProps({EXISTING:new Array(10*1024).join('x')});
  check('properties_budget_rejects_value_over_9kb',
    mantulAuditRT4A2aBMPropertyBudget_(tooLargeMarkerProps).reason==='EXISTING_PROPERTY_VALUE_EXCEEDS_9KB');
  const attemptToken='1765000000000';
  const exactName='DISPOSABLE — Mantul Restore Audit Stage 4 Candidate A2a [BOOTSTRAP '+attemptToken+']';
  const goodCandidate={id:'SYNTHETIC_CANDIDATE_1234567890',name:exactName,accessible:true,denied:false,
    tabCount:1,tabName:MANTUL_AUDIT_RT4A2ABM_SHEET_,headers:MANTUL_AUDIT_RT4A2ABM_HEADERS_,
    lastRow:1,lastColumn:7};
  const orphanFacts={bootstrapState:'CREATING',attemptToken:attemptToken,pinnedSinkId:null,candidates:[goodCandidate]};
  const orphanClass=mantulAuditRT4A2aBMClassifyBootstrapRecovery_(orphanFacts);
  check('orphan_bootstrap_single_exact_candidate_requires_manual_confirmation',
    orphanClass.status==='ORPHAN_CANDIDATE_REQUIRES_MANUAL_CONFIRMATION'&&orphanClass.safeToPin===false&&
    orphanClass.automaticAction===false);
  check('orphan_bootstrap_explicit_denylist_is_enforced_even_if_flag_is_false',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_(Object.assign({},orphanFacts,{candidates:[
      Object.assign({},goodCandidate,{id:MANTUL_AUDIT_RT4A2ABM_DENY_IDS_[0],denied:false})
    ]})).status==='CANDIDATE_SHAPE_INVALID_MANUAL_REVIEW');
  check('orphan_bootstrap_malformed_candidate_id_is_rejected',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_(Object.assign({},orphanFacts,{candidates:[
      Object.assign({},goodCandidate,{id:'SHORT_ID'})
    ]})).status==='CANDIDATE_SHAPE_INVALID_MANUAL_REVIEW');
  check('orphan_bootstrap_no_candidate_fails_closed',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_(Object.assign({},orphanFacts,{candidates:[]})).status===
      'NO_CANDIDATE_FOUND_MANUAL_REVIEW');
  check('orphan_bootstrap_multiple_candidates_are_ambiguous',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_(Object.assign({},orphanFacts,{candidates:[goodCandidate,
      Object.assign({},goodCandidate,{id:'SYNTHETIC_CANDIDATE_2'})]})).status==='AMBIGUOUS_MULTIPLE_CANDIDATES');
  check('orphan_bootstrap_invalid_header_is_rejected',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_(Object.assign({},orphanFacts,{candidates:[
      Object.assign({},goodCandidate,{headers:['BAD']})]})).status==='CANDIDATE_SHAPE_INVALID_MANUAL_REVIEW');
  check('orphan_bootstrap_token_mismatch_is_rejected',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_(Object.assign({},orphanFacts,{attemptToken:'OTHER'})).status===
      'CANDIDATE_SHAPE_INVALID_MANUAL_REVIEW');
  check('orphan_bootstrap_ready_state_never_auto_pins',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_({bootstrapState:'READY',pinnedSinkId:'PINNED'}).safeToPin===false);
  check('orphan_bootstrap_diagnostic_error_fails_closed',
    mantulAuditRT4A2aBMClassifyBootstrapRecovery_({diagnosticError:true}).status==='NEEDS_MANUAL_REVIEW');
  check('baseline_sizes_are_predeclared',JSON.stringify(MANTUL_AUDIT_RT4A2ABM_SIZES_)==='[0,100,500,1000,5000]');
  check('twenty_trials_per_baseline',MANTUL_AUDIT_RT4A2ABM_TRIALS_===20);
  check('nearest_rank_p50',mantulAuditRT4A2aBMPercentile_([9,1,5,3],0.50)===3);
  check('nearest_rank_p95',mantulAuditRT4A2aBMPercentile_([1,2,3,4,5,6,7,8,9,10],0.95)===10);
  check('empty_percentile_is_zero',mantulAuditRT4A2aBMPercentile_([],0.95)===0);
  check('percentile_rejects_numeric_string_metric',mantulAuditRT4A2aBMPercentile_([1,'2',3],0.5)===null);
  check('percentile_rejects_null_metric',mantulAuditRT4A2aBMPercentile_([1,null,3],0.5)===null);
  check('percentile_rejects_non_finite_metric',mantulAuditRT4A2aBMPercentile_([1,NaN,3],0.5)===null);
  check('percentile_rejects_invalid_quantile',mantulAuditRT4A2aBMPercentile_([1,2,3],1.1)===null);
  const invalidStats=mantulAuditRT4A2aBMStats_([10,'20',30]);
  check('stats_rejects_malformed_metric_without_coercion',invalidStats.valid===false&&
    invalidStats.reason==='STATS_INVALID_METRIC'&&invalidStats.invalidIndex===1&&
    invalidStats.p50===null&&invalidStats.p95===null&&invalidStats.max===null);
  check('stats_rejects_non_array_input',mantulAuditRT4A2aBMStats_(null).valid===false);
  check('valid_stats_report_nearest_rank_and_max',mantulAuditRT4A2aBMStats_([9,1,5,3]).valid===true&&
    mantulAuditRT4A2aBMStats_([9,1,5,3]).p50===3&&
    mantulAuditRT4A2aBMStats_([9,1,5,3]).p95===9&&
    mantulAuditRT4A2aBMStats_([9,1,5,3]).max===9);
  const good={status:'ACKNOWLEDGED',appendAttempted:true,apiResponseVerified:true,lockReleaseSucceeded:true,
    lockWaitMs:10,protectedBodyMs:40,lockReleaseMs:2,lockHoldMs:42,lookupMs:5,rowsScanned:3};
  check('fully_verified_trial_continues',mantulAuditRT4A2aBMTrialDecision_(good).continue===true);
  check('release_failure_stops',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{lockReleaseSucceeded:false})).continue===false);
  check('ambiguous_outcome_stops',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{status:'OUTCOME_UNKNOWN'})).continue===false);
  check('missing_api_verification_stops',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{apiResponseVerified:false})).continue===false);
  check('timing_identity_mismatch_stops',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{lockHoldMs:41})).continue===false);
  check('negative_metric_stops',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{rowsScanned:-1})).continue===false);
  check('null_metric_is_not_coerced_to_zero',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{lockWaitMs:null})).continue===false);
  check('numeric_string_metric_is_not_accepted',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{lookupMs:'5'})).continue===false);
  check('boolean_metric_is_not_accepted',mantulAuditRT4A2aBMTrialDecision_(Object.assign({},good,{rowsScanned:false})).continue===false);
  const tuple=mantulAuditRT4A2aBMRawTuple_(100,2,good,77);
  check('raw_tuple_retains_required_timing_and_response_fields',tuple.baseline===100&&tuple.trial===2&&
    tuple.lockWaitMs===10&&tuple.protectedBodyMs===40&&tuple.lockReleaseMs===2&&tuple.lockHoldMs===42&&
    tuple.lookupMs===5&&tuple.rowsScanned===3&&tuple.wrapperWallMs===77&&tuple.apiResponseVerified&&
    tuple.lockReleaseSucceeded&&tuple.appendAttempted);
  const rawNullTuple=mantulAuditRT4A2aBMRawTuple_(100,4,Object.assign({},good,{lockWaitMs:null}),78);
  check('raw_tuple_preserves_null_metric_without_coercion',rawNullTuple.lockWaitMs===null);
  const rawStringTuple=mantulAuditRT4A2aBMRawTuple_(100,5,Object.assign({},good,{lookupMs:'5'}),79);
  check('raw_tuple_preserves_numeric_string_type',rawStringTuple.lookupMs==='5'&&typeof rawStringTuple.lookupMs==='string');
  const rawBooleanTuple=mantulAuditRT4A2aBMRawTuple_(100,6,Object.assign({},good,{rowsScanned:false}),80);
  check('raw_tuple_preserves_boolean_metric_without_coercion',rawBooleanTuple.rowsScanned===false);
  const diagnosticTuple=mantulAuditRT4A2aBMRawTuple_(100,7,
    Object.assign({},good,{status:'OUTCOME_UNKNOWN',reason:'UPDATED_DATA_ENVELOPE_MISMATCH',
      error:'API response could not be validated'}),81);
  check('raw_tuple_retains_adapter_failure_reason_and_error',
    diagnosticTuple.reason==='UPDATED_DATA_ENVELOPE_MISMATCH'&&
    diagnosticTuple.error==='API response could not be validated');
  const longErrorTuple=mantulAuditRT4A2aBMRawTuple_(100,8,
    Object.assign({},good,{error:'E'.repeat(600)}),82);
  check('raw_tuple_bounds_long_adapter_error_text',
    longErrorTuple.error.length===512&&longErrorTuple.errorTruncated===true);
  const startedTuple=mantulAuditRT4A2aBMStartTuple_(100,3);
  check('dispatch_start_marker_is_durable_shape',startedTuple.status==='DISPATCH_MAY_HAVE_STARTED'&&
    startedTuple.baseline===100&&startedTuple.trial===3&&startedTuple.dispatchMayHaveStarted===true);
  check('raw_tuple_has_no_event_payload',!Object.prototype.hasOwnProperty.call(tuple,'payload')&&
    !Object.prototype.hasOwnProperty.call(tuple,'event'));
  let invalidRawKeyInputsFailClosed=true;
  try { mantulAuditRT4A2aBMRawKey_(50,1); invalidRawKeyInputsFailClosed=false; } catch(err) {
    invalidRawKeyInputsFailClosed=invalidRawKeyInputsFailClosed&&String(err&&err.message||err).indexOf('RAW_KEY_ARGUMENT_OUT_OF_RANGE')>=0;
  }
  try { mantulAuditRT4A2aBMRawKey_(0,0); invalidRawKeyInputsFailClosed=invalidRawKeyInputsFailClosed&&false; } catch(err) {
    invalidRawKeyInputsFailClosed=invalidRawKeyInputsFailClosed&&String(err&&err.message||err).indexOf('RAW_KEY_ARGUMENT_OUT_OF_RANGE')>=0;
  }
  check('raw_key_invalid_baseline_and_trial_fail_closed',invalidRawKeyInputsFailClosed);
  check('raw_key_first_trial_starts_at_one',mantulAuditRT4A2aBMRawKey_(0,1)===MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_+'001');
  check('raw_key_last_trial_first_baseline_is_020',mantulAuditRT4A2aBMRawKey_(0,20)===MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_+'020');
  check('raw_key_next_baseline_starts_at_021',mantulAuditRT4A2aBMRawKey_(100,1)===MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_+'021');
  check('raw_key_last_baseline_last_trial_is_100',mantulAuditRT4A2aBMRawKey_(5000,20)===MANTUL_AUDIT_RT4A2ABM_RAW_PREFIX_+'100');
  check('raw_key_is_distinct_per_trial',mantulAuditRT4A2aBMRawKey_(100,1)!==mantulAuditRT4A2aBMRawKey_(100,2));
  const stats=mantulAuditRT4A2aBMStats_([100,200,300,400,500]);
  check('stats_include_count_p50_p95_max',stats.count===5&&stats.p50===300&&stats.p95===500&&stats.max===500);
  check('individual_max_threshold_stops_immediately',mantulAuditRT4A2aBMMaxThresholdFailed_(Object.assign({},good,{lockHoldMs:2001}))===true);
  check('individual_max_threshold_boundary_passes',mantulAuditRT4A2aBMMaxThresholdFailed_(Object.assign({},good,{lockHoldMs:2000}))===false);
  check('max_threshold_rejects_numeric_string',mantulAuditRT4A2aBMMaxThresholdFailed_(Object.assign({},good,{lockHoldMs:'2001'}))===true);
  check('max_threshold_rejects_null_metric',mantulAuditRT4A2aBMMaxThresholdFailed_(Object.assign({},good,{lockHoldMs:null}))===true);
  check('max_threshold_rejects_boolean_metric',mantulAuditRT4A2aBMMaxThresholdFailed_(Object.assign({},good,{lockHoldMs:false}))===true);
  check('max_threshold_rejects_non_finite_metric',mantulAuditRT4A2aBMMaxThresholdFailed_(Object.assign({},good,{lockHoldMs:NaN}))===true);
  check('max_threshold_missing_outcome_fails_closed',mantulAuditRT4A2aBMMaxThresholdFailed_(null)===true);
  check('threshold_constants_unchanged',MANTUL_AUDIT_RT4A2ABM_LOCK_P95_MAX_===1000&&
    MANTUL_AUDIT_RT4A2ABM_LOCK_MAX_MAX_===2000&&MANTUL_AUDIT_RT4A2ABM_PROBE_P95_MAX_===500);
  // Exercise the A2a append adapter's ambiguous tryLock path using only fakes.
  const adapterTryLockEvent=mantulAuditRT2Build_({operationId:'A2A_BM_TRYLOCK_EXCEPTION',
    sequence:1,eventType:'STAGE4_CANDIDATE_A2A_TEST',actor:'candidate-a2a-benchmark@invalid.local',
    occurredAt:1700000000000,payload:{synthetic:true}});
  const adapterTryLockState={held:false,released:false,appendCalled:false};
  const adapterTryLockOutcome=mantulAuditRT4A2aAppendWithDeps_({
    getContext:function(){return {spreadsheetId:'FAKE_A2A_SPREADSHEET_ID_1234567890',
      sheet:{getLastRow:function(){return 1;},getRange:function(){throw new Error('SHOULD_NOT_READ');}}};},
    lockFactory:function(){return {
      tryLock:function(){adapterTryLockState.held=true;throw new Error('FAKE_TRYLOCK_AFTER_ACQUIRE');},
      releaseLock:function(){adapterTryLockState.held=false;adapterTryLockState.released=true;}
    };},
    appendValues:function(){adapterTryLockState.appendCalled=true;throw new Error('SHOULD_NOT_APPEND');}
  },adapterTryLockEvent);
  check('adapter_trylock_exception_best_effort_release_prevents_append',
    adapterTryLockOutcome.status==='LOCK_ACQUIRE_UNKNOWN'&&adapterTryLockOutcome.appendAttempted===false&&
    adapterTryLockOutcome.lockReleaseSucceeded===true&&adapterTryLockState.released===true&&
    adapterTryLockState.held===false&&adapterTryLockState.appendCalled===false&&
    Number.isFinite(adapterTryLockOutcome.lockWaitMs)&&Number.isFinite(adapterTryLockOutcome.lockHoldMs));

  const adapterReleaseFailState={held:false,appendCalled:false};
  const adapterReleaseFailOutcome=mantulAuditRT4A2aAppendWithDeps_({
    getContext:function(){return {spreadsheetId:'FAKE_A2A_SPREADSHEET_ID_1234567890',
      sheet:{getLastRow:function(){return 1;},getRange:function(){throw new Error('SHOULD_NOT_READ');}}};},
    lockFactory:function(){return {
      tryLock:function(){adapterReleaseFailState.held=true;throw new Error('FAKE_TRYLOCK_AFTER_ACQUIRE');},
      releaseLock:function(){throw new Error('FAKE_BEST_EFFORT_RELEASE_FAILURE');}
    };},
    appendValues:function(){adapterReleaseFailState.appendCalled=true;throw new Error('SHOULD_NOT_APPEND');}
  },adapterTryLockEvent);
  check('adapter_trylock_release_failure_is_reported_without_append',
    adapterReleaseFailOutcome.status==='LOCK_ACQUIRE_UNKNOWN'&&
    adapterReleaseFailOutcome.lockReleaseSucceeded===false&&
    adapterReleaseFailOutcome.lockReleaseError==='FAKE_BEST_EFFORT_RELEASE_FAILURE'&&
    adapterReleaseFailOutcome.appendAttempted===false&&adapterReleaseFailState.appendCalled===false);

  function typedResponseOutcome_(mutate) {
    const row=mantulAuditRT2Row_(adapterTryLockEvent)[0];
    const response={spreadsheetId:'FAKE_A2A_SPREADSHEET_ID_1234567890',
      tableRange:'AUDIT_EVENTS!A1:G1',
      updates:{updatedRange:'AUDIT_EVENTS!A2:G2',updatedRows:1,updatedColumns:7,updatedCells:7,
        updatedData:{range:'AUDIT_EVENTS!A2:G2',majorDimension:'ROWS',values:[row.slice()]}}};
    mutate(response);
    let released=false;
    return {result:mantulAuditRT4A2aAppendWithDeps_({
      getContext:function(){return {spreadsheetId:'FAKE_A2A_SPREADSHEET_ID_1234567890',
        sheet:{getLastRow:function(){return 1;},getRange:function(){throw new Error('SHOULD_NOT_READ');}}};},
      lockFactory:function(){return {tryLock:function(){return true;},releaseLock:function(){released=true;}};},
      appendValues:function(){return response;}
    },adapterTryLockEvent),released:released};
  }
  const stringDimensions=typedResponseOutcome_(function(response){response.updates.updatedRows='1';});
  check('append_response_numeric_string_dimensions_are_rejected',
    stringDimensions.result.status==='OUTCOME_UNKNOWN'&&
    stringDimensions.result.reason==='UPDATED_DIMENSIONS_MISMATCH'&&
    stringDimensions.result.appendAttempted===true&&stringDimensions.released===true);
  const stringTimestamp=typedResponseOutcome_(function(response){
    response.updates.updatedData.values[0][5]=String(response.updates.updatedData.values[0][5]);
  });
  check('append_response_numeric_string_timestamp_is_rejected',
    stringTimestamp.result.status==='OUTCOME_UNKNOWN'&&
    stringTimestamp.result.reason==='UPDATED_DATA_ENVELOPE_MISMATCH'&&
    stringTimestamp.result.appendAttempted===true&&stringTimestamp.released===true);

  const result={ok:failures.length===0,testOnly:true,phase:'CANDIDATE_A2A_BENCHMARK_FAKE_CONTRACTS',
    tests:tests,failures:failures,realSheetsApiAccess:false,realSpreadsheetAccess:false,
    realLockAccess:false,scriptPropertiesAccess:false,sinkCreated:false,productionAccess:false,
    backupAccess:false,stage2SinkAccess:false,stage3SinkAccess:false,candidateASinkAccess:false,
    candidateA2aSinkAccess:false,gateAccess:false,factAccess:false,restoreWriterAccess:false,
    triggerAccess:false,advancedSheetsServiceEnabled:false,deployment:false,productionMutation:false,
    exactlyOnceClaimed:false,note:'Pure fake harness contracts only; no Apps Script service is accessed.'};
  console.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a BENCHMARK CONTRACTS: '+JSON.stringify(result));
  return result;
}
