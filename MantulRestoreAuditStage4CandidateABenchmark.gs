/**
 * MANTUL RESTORE — STAGE 4 CANDIDATE A PERFORMANCE BENCHMARK
 * Pinned isolated project only. One fresh, single-tab disposable sink.
 * Synthetic data only. Never touches Stage 2/3 sinks or production resources.
 */
const MANTUL_AUDIT_RT4BM_SCRIPT_ID_ = '1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC';
const MANTUL_AUDIT_RT4BM_SINK_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A_SINK_ID';
const MANTUL_AUDIT_RT4BM_RUN_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A_BENCHMARK_STATE';
const MANTUL_AUDIT_RT4BM_PROBES_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A_LOCK_PROBES';
const MANTUL_AUDIT_RT4BM_HOLDER_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A_LOCK_HOLDER';
const MANTUL_AUDIT_RT4BM_SHEET_ = 'AUDIT_EVENTS';
const MANTUL_AUDIT_RT4BM_HEADERS_ = ['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];
const MANTUL_AUDIT_RT4BM_SIZES_ = [0,100,500,1000,5000];
const MANTUL_AUDIT_RT4BM_TRIALS_ = 20;
const MANTUL_AUDIT_RT4BM_LOCK_P95_MAX_ = 1000;
const MANTUL_AUDIT_RT4BM_LOCK_MAX_MAX_ = 2000;
const MANTUL_AUDIT_RT4BM_PROBE_P95_MAX_ = 500;
const MANTUL_AUDIT_RT4BM_PROBE_TRIALS_ = 20;

function mantulAuditRT4BMFail_(code) { throw new Error('MANTUL_AUDIT_RT4BM_' + code); }
function mantulAuditRT4BMGuard_() {
  if (ScriptApp.getScriptId() !== MANTUL_AUDIT_RT4BM_SCRIPT_ID_) mantulAuditRT4BMFail_('WRONG_SCRIPT_PROJECT');
  const id = PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_RT4BM_SINK_PROP_);
  if (!id || !/^[-A-Za-z0-9_]{20,}$/.test(id)) mantulAuditRT4BMFail_('SINK_NOT_CONFIGURED');
  return id;
}
function mantulAuditRT4BMSheet_(id) {
  const ss = SpreadsheetApp.openById(id), tabs = ss.getSheets();
  if (String(ss.getId()) !== String(id)) mantulAuditRT4BMFail_('SPREADSHEET_ID_MISMATCH');
  if (tabs.length !== 1 || tabs[0].getName() !== MANTUL_AUDIT_RT4BM_SHEET_) mantulAuditRT4BMFail_('SHEET_LAYOUT_MISMATCH');
  const sh = tabs[0], headers = sh.getRange(1,1,1,7).getDisplayValues()[0];
  if (JSON.stringify(headers) !== JSON.stringify(MANTUL_AUDIT_RT4BM_HEADERS_)) mantulAuditRT4BMFail_('HEADER_MISMATCH');
  return sh;
}

/**
 * One-time bootstrap. Creates exactly one new spreadsheet with one AUDIT_EVENTS tab.
 * It never opens, clears, or reuses a prior sink. Run exactly once.
 */
function createMantulRestoreAuditStage4CandidateASink() {
  if (ScriptApp.getScriptId() !== MANTUL_AUDIT_RT4BM_SCRIPT_ID_) mantulAuditRT4BMFail_('WRONG_SCRIPT_PROJECT');
  const props = PropertiesService.getScriptProperties();
  const existing = props.getProperty(MANTUL_AUDIT_RT4BM_SINK_PROP_);
  if (existing) return {ok:false,testOnly:true,status:'SINK_ALREADY_CONFIGURED',spreadsheetId:existing,
    message:'No spreadsheet created. Do not clear or reuse this sink.'};
  const ss = SpreadsheetApp.create('DISPOSABLE — Mantul Restore Audit Stage 4 Candidate A');
  const tabs = ss.getSheets();
  if (tabs.length !== 1) mantulAuditRT4BMFail_('NEW_WORKBOOK_LAYOUT_UNEXPECTED');
  const sh = tabs[0];
  sh.setName(MANTUL_AUDIT_RT4BM_SHEET_);
  sh.getRange(1,1,1,7).setValues([MANTUL_AUDIT_RT4BM_HEADERS_]);
  SpreadsheetApp.flush();
  props.setProperty(MANTUL_AUDIT_RT4BM_SINK_PROP_, ss.getId());
  if (props.getProperty(MANTUL_AUDIT_RT4BM_SINK_PROP_) !== ss.getId()) mantulAuditRT4BMFail_('SINK_PROPERTY_READBACK_MISMATCH');
  const result = {ok:true,testOnly:true,status:'STAGE4_CANDIDATE_A_SINK_READY',
    spreadsheetId:ss.getId(),spreadsheetUrl:ss.getUrl(),tabs:[MANTUL_AUDIT_RT4BM_SHEET_],
    initialDataRows:0,productionAccess:false,backupAccess:false,stage2SinkAccess:false,stage3SinkAccess:false,
    gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,deployment:false,
    productionMutation:false,exactlyOnceClaimed:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A SINK: ' + JSON.stringify(result));
  return result;
}

function mantulAuditRT4BMSeedTo_(sh,targetRows) {
  const current = sh.getLastRow() - 1;
  if (current > targetRows) mantulAuditRT4BMFail_('LEDGER_ALREADY_PAST_TARGET_' + targetRows);
  const count = targetRows - current;
  if (!count) return {currentRows:current,seededRows:0};
  const rows = new Array(count);
  for (let i=0;i<count;i++) {
    const ordinal = current + i + 1;
    rows[i] = ['S4A_SEED_' + String(targetRows).padStart(5,'0') + '_' + String(ordinal).padStart(6,'0'),
      'MANTUL_RESTORE_AUDIT','benchmark@invalid.local','SYNTHETIC_SEED',
      JSON.stringify({synthetic:true,stage:4,candidate:'A',baseline:targetRows,ordinal:ordinal}),
      1700000000000 + ordinal,'RECORDED'];
  }
  sh.getRange(current + 2,1,count,7).setValues(rows);
  SpreadsheetApp.flush();
  return {currentRows:targetRows,seededRows:count};
}
function mantulAuditRT4BMPercentile_(values,p) {
  if (!values.length) return 0;
  const a=values.slice().sort((x,y)=>x-y), index=Math.max(0,Math.ceil(p*a.length)-1);
  return a[index];
}
function mantulAuditRT4BMStats_(values) {
  return {p50:mantulAuditRT4BMPercentile_(values,0.50),p95:mantulAuditRT4BMPercentile_(values,0.95),
    max:values.length?Math.max.apply(null,values):0};
}
function mantulAuditRT4BMEvent_(label,trial) {
  return mantulAuditRT2Build_({operationId:'S4A_' + label + '_' + trial + '_' + Utilities.getUuid().replace(/-/g,''),
    sequence:1,eventType:'STAGE4_CANDIDATE_A_BENCHMARK',actor:'benchmark@invalid.local',
    occurredAt:Date.now(),payload:{synthetic:true,stage:4,candidate:'A',ledgerLabel:label,trial:trial}});
}

/**
 * Performance-first run. Grows one immutable ledger monotonically through target
 * baselines 0/100/500/1000/5000; retains all measured and seed rows. Stops at the
 * first append anomaly or failed predeclared lock-hold threshold. Never retries.
 */
function runMantulRestoreAuditStage4CandidateAPerformance() {
  const props=PropertiesService.getScriptProperties(),id=mantulAuditRT4BMGuard_();
  const prior=props.getProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_);
  if (prior) return {ok:false,testOnly:true,status:'BENCHMARK_ALREADY_STARTED',state:prior,
    message:'No rerun, clear, or reseed is permitted; preserve this sink as evidence.'};
  props.setProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_,'RUNNING');
  const reports=[];
  let stopReason=null;
  try {
    const sh=mantulAuditRT4BMSheet_(id);
    if (sh.getLastRow() !== 1) mantulAuditRT4BMFail_('SINK_NOT_EMPTY_AT_START');
    for (let si=0;si<MANTUL_AUDIT_RT4BM_SIZES_.length;si++) {
      const baseline=MANTUL_AUDIT_RT4BM_SIZES_[si],label='L'+baseline;
      const seed=mantulAuditRT4BMSeedTo_(sh,baseline);
      if (sh.getLastRow()-1 !== baseline) mantulAuditRT4BMFail_('BASELINE_ROW_COUNT_MISMATCH_' + baseline);
      const outcomes=[];
      for (let trial=1;trial<=MANTUL_AUDIT_RT4BM_TRIALS_;trial++) {
        const event=mantulAuditRT4BMEvent_(label,trial),wallStart=Date.now();
        const outcome=appendMantulRestoreAuditCandidateAStage4(event);
        outcome.wallMs=Date.now()-wallStart;
        outcomes.push(outcome);
        if (outcome.status!=='ACKNOWLEDGED' || outcome.appendAttempted!==true) {
          stopReason='APPEND_OUTCOME_STOP_' + label + '_TRIAL_' + trial + '_' + outcome.status;
          break;
        }
      }
      const lockHold=mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.lockHoldMs)||0));
      const report={ledgerBaseline:baseline,tab:label,seedRowsAdded:seed.seededRows,trialsCompleted:outcomes.length,
        statusCounts:outcomes.reduce((a,x)=>(a[x.status]=(a[x.status]||0)+1,a),{}),
        lockWaitMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.lockWaitMs)||0)),
        lockHoldMs:lockHold,lookupMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.lookupMs)||0)),
        appendFlushDirectReadbackMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.writeVerifyMs)||0)),
        precheckGetLastRowMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.precheckMetrics&&x.precheckMetrics.getLastRowMs)||0)),
        precheckIdReadMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.precheckMetrics&&x.precheckMetrics.idReadMs)||0)),
        precheckMatchReadMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.precheckMetrics&&x.precheckMetrics.matchReadMs)||0)),
        setValuesMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.setValuesMs)||0)),
        flushMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.flushMs)||0)),
        directReadbackMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.directReadbackMs)||0)),
        wrapperWallMs:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.wallMs)||0)),
        rowsScanned:mantulAuditRT4BMStats_(outcomes.map(x=>Number(x.rowsScanned)||0)),
        finalDataRows:sh.getLastRow()-1};
      reports.push(report);
      if (stopReason) break;
      if (outcomes.length!==MANTUL_AUDIT_RT4BM_TRIALS_) {
        stopReason='INCOMPLETE_TRIAL_SET_' + label; break;
      }
      if (lockHold.p95>MANTUL_AUDIT_RT4BM_LOCK_P95_MAX_ ||
          lockHold.max>MANTUL_AUDIT_RT4BM_LOCK_MAX_MAX_) {
        stopReason='LOCK_HOLD_THRESHOLD_FAIL_' + label; break;
      }
      if (report.finalDataRows!==baseline+MANTUL_AUDIT_RT4BM_TRIALS_)
        mantulAuditRT4BMFail_('FINAL_ROW_COUNT_MISMATCH_' + baseline);
    }
    const allSizes=reports.length===MANTUL_AUDIT_RT4BM_SIZES_.length;
    const passed=!stopReason && allSizes;
    const state=passed?'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES':'STOPPED';
    props.setProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_,state);
    const result={ok:passed,testOnly:true,phase:'STAGE4_CANDIDATE_A_LEDGER_PERFORMANCE',
      performanceGate:passed?'LEDGER_PASS_PENDING_SHORT_LOCK_PROBES':'FAIL_STOP',
      completedBaselines:reports.map(x=>x.ledgerBaseline),reports:reports,
      thresholds:{lockHoldP95Ms:MANTUL_AUDIT_RT4BM_LOCK_P95_MAX_,lockHoldMaxMs:MANTUL_AUDIT_RT4BM_LOCK_MAX_MAX_},
      stopReason:stopReason,spreadsheetId:id,finalDataRows:sh.getLastRow()-1,
      productionAccess:false,backupAccess:false,stage2SinkAccess:false,stage3SinkAccess:false,
      gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,deployment:false,
      productionMutation:false,exactlyOnceClaimed:false,
      note:'Real isolated SpreadsheetApp + same-project ScriptLock measurements. This is not global exactly-once proof.'};
    Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A LEDGER PERFORMANCE: '+JSON.stringify(result));
    return result;
  } catch(err) {
    props.setProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_,'STOPPED');
    const result={ok:false,testOnly:true,phase:'STAGE4_CANDIDATE_A_LEDGER_PERFORMANCE',
      performanceGate:'FAIL_STOP',stopReason:String(err&&err.message||err),reports:reports,
      productionAccess:false,backupAccess:false,stage2SinkAccess:false,stage3SinkAccess:false,
      gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,deployment:false,
      productionMutation:false,exactlyOnceClaimed:false};
    Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A LEDGER PERFORMANCE: '+JSON.stringify(result));
    return result;
  }
}

/** Initialize exactly 20 short-lock samples only after all ledger-size trials pass. */
function prepareMantulRestoreAuditStage4CandidateAShortLockProbes() {
  mantulAuditRT4BMGuard_();
  const props=PropertiesService.getScriptProperties();
  if (props.getProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES')
    return {ok:false,testOnly:true,status:'LEDGER_PERFORMANCE_NOT_PASSED'};
  const old=props.getProperty(MANTUL_AUDIT_RT4BM_PROBES_PROP_);
  if (old!==null) return {ok:false,testOnly:true,status:'PROBES_ALREADY_PREPARED',samples:JSON.parse(old).length};
  props.setProperty(MANTUL_AUDIT_RT4BM_PROBES_PROP_,JSON.stringify([]));
  const result={ok:true,testOnly:true,status:'SHORT_LOCK_PROBES_READY',requiredSamples:MANTUL_AUDIT_RT4BM_PROBE_TRIALS_,
    holderDurationMs:1000,probeTimeoutMs:1500,launchWindow:'Start the probe about 500 ms after the holder logs LOCK_HELD.',
    spreadsheetIo:false,appendAttempted:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 SHORT LOCK PREPARE: '+JSON.stringify(result));
  return result;
}

/** Hold the same project ScriptLock for 1 second; no Spreadsheet I/O. */
function holdMantulRestoreAuditStage4CandidateAShortLock() {
  mantulAuditRT4BMGuard_();
  const props=PropertiesService.getScriptProperties();
  if (props.getProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES' ||
      props.getProperty(MANTUL_AUDIT_RT4BM_PROBES_PROP_)===null)
    return {ok:false,testOnly:true,status:'SHORT_LOCK_PROBES_NOT_READY'};
  const lock=LockService.getScriptLock();
  if (!lock.tryLock(1000)) return {ok:false,testOnly:true,status:'HOLDER_LOCK_UNAVAILABLE',spreadsheetIo:false};
  try {
    props.setProperty(MANTUL_AUDIT_RT4BM_HOLDER_PROP_,'ACTIVE:'+Date.now());
    Logger.log('MANTUL RESTORE AUDIT STAGE 4 SHORT LOCK HOLDER: LOCK_HELD_1000MS');
    Utilities.sleep(1000);
    return {ok:true,testOnly:true,status:'LOCK_HELD_1000MS',spreadsheetIo:false,appendAttempted:false};
  } finally {
    props.setProperty(MANTUL_AUDIT_RT4BM_HOLDER_PROP_,'DONE:'+Date.now());
    lock.releaseLock();
  }
}

/** Run about 500 ms after the holder logs LOCK_HELD; non-overlap is not counted. */
function probeMantulRestoreAuditStage4CandidateAShortLock() {
  mantulAuditRT4BMGuard_();
  const props=PropertiesService.getScriptProperties(),raw=props.getProperty(MANTUL_AUDIT_RT4BM_PROBES_PROP_);
  if (props.getProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_)!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES' ||
      raw===null) return {ok:false,testOnly:true,status:'SHORT_LOCK_PROBES_NOT_READY_OR_STOPPED'};
  const samples=JSON.parse(raw);
  if (samples.length>=MANTUL_AUDIT_RT4BM_PROBE_TRIALS_)
    return {ok:false,testOnly:true,status:'ALL_PROBE_SAMPLES_COLLECTED',samples:samples.length};
  const holder=props.getProperty(MANTUL_AUDIT_RT4BM_HOLDER_PROP_)||'';
  const startedAt=Number(holder.indexOf('ACTIVE:')===0?holder.slice(7):0);
  if (!startedAt || Date.now()-startedAt>2000)
    return {ok:false,testOnly:true,status:'PROBE_NOT_OVERLAPPED_WITH_HOLDER',samplesRecorded:samples.length,
      instruction:'Start holder, then launch probe while its ACTIVE marker is fresh.'};
  const started=Date.now(),lock=LockService.getScriptLock();
  let waitMs,timeout=false;
  if (!lock.tryLock(1500)) { waitMs=Date.now()-started;timeout=true; }
  else { waitMs=Date.now()-started;lock.releaseLock(); }
  if (!timeout && waitMs<25) return {ok:false,testOnly:true,status:'PROBE_NOT_OVERLAPPED_WITH_HOLDER',
    samplesRecorded:samples.length,instruction:'The lock was already free when the probe acquired it; repeat the holder/probe pair.'};
  const sample={index:samples.length+1,lockWaitMs:waitMs,timeout:timeout,overlapped:true};
  samples.push(sample);props.setProperty(MANTUL_AUDIT_RT4BM_PROBES_PROP_,JSON.stringify(samples));
  if (timeout) props.setProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_,'PROBE_FAIL_STOPPED');
  const result={ok:!timeout,testOnly:true,status:timeout?'LOCK_TIMEOUT':'LOCK_ACQUIRED',
    sample:sample,samplesCollected:samples.length,spreadsheetIo:false,appendAttempted:false,
    note:'Evaluate the predeclared p95 threshold only after the complete 20-sample set.'};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 SHORT LOCK PROBE: '+JSON.stringify(result));
  return result;
}

/** Summarize exactly 20 overlapping probes; this is the final Stage 4 performance gate. */
function summarizeMantulRestoreAuditStage4CandidateAShortLockProbes() {
  mantulAuditRT4BMGuard_();
  const props=PropertiesService.getScriptProperties(),state=props.getProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_);
  const raw=props.getProperty(MANTUL_AUDIT_RT4BM_PROBES_PROP_);
  if ((state!=='LEDGER_PASS_PENDING_SHORT_LOCK_PROBES' && state!=='PROBE_FAIL_STOPPED') || raw===null)
    return {ok:false,testOnly:true,status:'PROBE_SET_NOT_READY'};
  const samples=JSON.parse(raw);
  const waits=samples.map(x=>x.lockWaitMs),timeouts=samples.filter(x=>x.timeout).length;
  const p95=mantulAuditRT4BMPercentile_(waits,0.95);
  const passed=state!=='PROBE_FAIL_STOPPED' && samples.length===MANTUL_AUDIT_RT4BM_PROBE_TRIALS_ &&
    timeouts===0 && p95<=MANTUL_AUDIT_RT4BM_PROBE_P95_MAX_;
  if (passed) props.setProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_,'PERFORMANCE_PASS');
  else if (state==='PROBE_FAIL_STOPPED' || samples.length===MANTUL_AUDIT_RT4BM_PROBE_TRIALS_)
    props.setProperty(MANTUL_AUDIT_RT4BM_RUN_PROP_,'STOPPED');
  const result={ok:passed,testOnly:true,phase:'STAGE4_CANDIDATE_A_PERFORMANCE_GATE',
    performanceGate:passed?'PASS':(state==='PROBE_FAIL_STOPPED' ||
      (samples.length===MANTUL_AUDIT_RT4BM_PROBE_TRIALS_ && (timeouts>0 || p95>MANTUL_AUDIT_RT4BM_PROBE_P95_MAX_))
        ?'FAIL_STOP':'PENDING'),probeSamples:samples.length,
    lockWaitMs:mantulAuditRT4BMStats_(waits),timeouts:timeouts,
    thresholds:{lockHoldP95Ms:MANTUL_AUDIT_RT4BM_LOCK_P95_MAX_,lockHoldMaxMs:MANTUL_AUDIT_RT4BM_LOCK_MAX_MAX_,
      shortLockProbeP95WaitMs:MANTUL_AUDIT_RT4BM_PROBE_P95_MAX_,shortLockProbeTimeouts:0},
    ledgerBenchmarkState:state,exactlyOnceClaimed:false,spreadsheetIo:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A PERFORMANCE GATE: '+JSON.stringify(result));
  return result;
}
