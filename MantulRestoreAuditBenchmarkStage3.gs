/**
 * MANTUL RESTORE — STAGE 3 ISOLATED LEDGER BENCHMARK
 * Benchmark-only. Must run only in the pinned isolated Apps Script project.
 * Creates one new disposable spreadsheet; never references production or Stage 2 sink IDs.
 * Synthetic data only. No Gate, FACT, backup, restore writer, trigger, or deployment access.
 */
const MANTUL_AUDIT_BM3_SCRIPT_ID_ = '1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC';
const MANTUL_AUDIT_BM3_PROP_ = 'MANTUL_RESTORE_STAGE3_BENCHMARK_SINK_ID';
const MANTUL_AUDIT_BM3_RACE_PROP_ = 'MANTUL_RESTORE_STAGE3_RACE_EVENT';
const MANTUL_AUDIT_BM3_HEADERS_ = ['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];
const MANTUL_AUDIT_BM3_SIZES_ = [0,100,500,1000,5000];
const MANTUL_AUDIT_BM3_TRIALS_ = 20;
const MANTUL_AUDIT_BM3_TABS_ = ['L0','L100','L500','L1000','L5000'];

function mantulAuditBM3Fail_(code) { throw new Error('MANTUL_AUDIT_BM3_' + code); }
function mantulAuditBM3Guard_() {
  if (ScriptApp.getScriptId() !== MANTUL_AUDIT_BM3_SCRIPT_ID_) mantulAuditBM3Fail_('WRONG_SCRIPT_PROJECT');
  const id = PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_BM3_PROP_);
  if (!id || !/^[-A-Za-z0-9_]{20,}$/.test(id)) mantulAuditBM3Fail_('BENCHMARK_SINK_NOT_CONFIGURED');
  return id;
}
function mantulAuditBM3Tab_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) mantulAuditBM3Fail_('TAB_MISSING_' + name);
  const h = sh.getRange(1,1,1,7).getDisplayValues()[0];
  if (JSON.stringify(h) !== JSON.stringify(MANTUL_AUDIT_BM3_HEADERS_)) mantulAuditBM3Fail_('HEADER_MISMATCH_' + name);
  return sh;
}

/**
 * Operator entrypoint. Creates a fresh disposable workbook and five isolated size tabs.
 * Seeds deterministic synthetic rows in one batch per tab. Never opens an existing sink.
 */
function createMantulRestoreAuditBenchmarkSinkStage3() {
  if (ScriptApp.getScriptId() !== MANTUL_AUDIT_BM3_SCRIPT_ID_) mantulAuditBM3Fail_('WRONG_SCRIPT_PROJECT');
  const props = PropertiesService.getScriptProperties();
  const existing = props.getProperty(MANTUL_AUDIT_BM3_PROP_);
  if (existing) return {ok:false,testOnly:true,status:'SINK_ALREADY_CONFIGURED',spreadsheetId:existing,
    message:'No new spreadsheet created. Do not clear or reuse an existing benchmark sink; review it separately.'};
  const ss = SpreadsheetApp.create('DISPOSABLE — Mantul Restore Audit Stage 3 Benchmark');
  const first = ss.getSheets()[0];
  first.setName(MANTUL_AUDIT_BM3_TABS_[0]);
  first.getRange(1,1,1,7).setValues([MANTUL_AUDIT_BM3_HEADERS_]);
  for (let i=1;i<MANTUL_AUDIT_BM3_TABS_.length;i++) {
    const sh = ss.insertSheet(MANTUL_AUDIT_BM3_TABS_[i]);
    sh.getRange(1,1,1,7).setValues([MANTUL_AUDIT_BM3_HEADERS_]);
  }
  for (let i=0;i<MANTUL_AUDIT_BM3_SIZES_.length;i++) {
    const n = MANTUL_AUDIT_BM3_SIZES_[i], sh = ss.getSheetByName(MANTUL_AUDIT_BM3_TABS_[i]);
    if (!n) continue;
    const rows = new Array(n);
    for (let r=0;r<n;r++) {
      const id = 'BM3_SEED_' + String(n).padStart(5,'0') + '_' + String(r+1).padStart(6,'0');
      const payload = JSON.stringify({synthetic:true,ledgerSize:n,ordinal:r+1});
      rows[r] = [id,'MANTUL_RESTORE_AUDIT','benchmark@invalid.local','SEED',payload,1700000000000+r,'RECORDED'];
    }
    sh.getRange(2,1,n,7).setValues(rows);
  }
  SpreadsheetApp.flush();
  props.setProperty(MANTUL_AUDIT_BM3_PROP_, ss.getId());
  if (props.getProperty(MANTUL_AUDIT_BM3_PROP_) !== ss.getId()) mantulAuditBM3Fail_('SINK_PROPERTY_READBACK_MISMATCH');
  const result = {ok:true,testOnly:true,status:'BENCHMARK_SINK_READY',spreadsheetId:ss.getId(),
    spreadsheetUrl:ss.getUrl(),tabs:MANTUL_AUDIT_BM3_TABS_,seedRows:MANTUL_AUDIT_BM3_SIZES_,
    productionAccess:false,backupAccess:false,stage2SinkAccess:false,gateAccess:false,factAccess:false,
    restoreWriterAccess:false,triggerAccess:false,deployment:false,productionMutation:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 3 SINK: ' + JSON.stringify(result));
  return result;
}

function mantulAuditBM3Find_(sh,eventId) {
  const last=sh.getLastRow();
  if(last<2) return {matches:[],rowsScanned:0};
  const ids=sh.getRange(2,1,last-1,1).getValues(), matches=[];
  for(let i=0;i<ids.length;i++) if(String(ids[i][0])===eventId) {
    matches.push({row:i+2,values:sh.getRange(i+2,1,1,7).getValues()[0]});
  }
  return {matches:matches,rowsScanned:ids.length};
}
function mantulAuditBM3Exact_(row,event) {
  const v=row.values;
  return String(v[0])===event.id && String(v[1])==='MANTUL_RESTORE_AUDIT' &&
    String(v[2])===event.actor && String(v[3])===event.action &&
    String(v[4])===event.payloadJson && Number(v[5])===event.at && String(v[6])==='RECORDED';
}
function mantulAuditBM3Append_(sh,event,opts) {
  const started=Date.now(), lock=LockService.getScriptLock();
  if(!lock.tryLock(15000)) return {status:'LOCK_UNAVAILABLE',acknowledged:false,lockWaitMs:Date.now()-started,
    lockHoldMs:0,lookupMs:0,writeVerifyMs:0,rowsScanned:0,appendAttempted:false};
  const acquired=Date.now(); let attempted=false,lookupMs=0,writeVerifyMs=0,rowsScanned=0;
  try {
    const t=Date.now(), pre=mantulAuditBM3Find_(sh,event.id);
    lookupMs=Date.now()-t; rowsScanned+=pre.rowsScanned;
    if(pre.matches.length>1) return {status:'DUPLICATE_EVENT_ID',acknowledged:false,appendAttempted:false,
      matchCount:pre.matches.length,lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,
      writeVerifyMs:0,rowsScanned:rowsScanned};
    if(pre.matches.length===1) return {status:mantulAuditBM3Exact_(pre.matches[0],event)?'ALREADY_RECORDED_EXACT':'EVENT_ID_PAYLOAD_CONFLICT',
      acknowledged:mantulAuditBM3Exact_(pre.matches[0],event),appendAttempted:false,matchCount:1,
      lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,writeVerifyMs:0,rowsScanned:rowsScanned};
    const w=Date.now(); attempted=true;
    sh.getRange(sh.getLastRow()+1,1,1,7).setValues([[
      event.id,'MANTUL_RESTORE_AUDIT',event.actor,event.action,event.payloadJson,event.at,'RECORDED'
    ]]);
    SpreadsheetApp.flush();
    if(opts && opts.faultAfterFlush) throw new Error('INJECTED_AFTER_FLUSH_BEFORE_READBACK');
    const post=mantulAuditBM3Find_(sh,event.id); rowsScanned+=post.rowsScanned;
    if(post.matches.length===1 && mantulAuditBM3Exact_(post.matches[0],event)) {
      writeVerifyMs=Date.now()-w;
      return {status:'ACKNOWLEDGED',acknowledged:true,appendAttempted:true,matchCount:1,
        lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,
        writeVerifyMs:writeVerifyMs,rowsScanned:rowsScanned};
    }
    writeVerifyMs=Date.now()-w;
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,appendAttempted:true,matchCount:post.matches.length,
      lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,
      writeVerifyMs:writeVerifyMs,rowsScanned:rowsScanned};
  } catch(err) {
    return {status:attempted?'OUTCOME_UNKNOWN':'RECONCILIATION_UNAVAILABLE',acknowledged:false,
      error:String(err&&err.message||err),appendAttempted:attempted,lockWaitMs:acquired-started,
      lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,writeVerifyMs:writeVerifyMs,rowsScanned:rowsScanned};
  } finally { lock.releaseLock(); }
}
function mantulAuditBM3Event_(id,revision) {
  const payload={synthetic:true,benchmark:'stage3',eventId:id,revision:revision};
  return {id:id,actor:'benchmark@invalid.local',action:'BM3_MEASURED_APPEND',
    payloadJson:JSON.stringify(payload),at:Date.now()};
}
function mantulAuditBM3Percentile_(values,p) {
  if(!values.length) return 0;
  const a=values.slice().sort((x,y)=>x-y), index=Math.max(0,Math.ceil(p*a.length)-1);
  return a[index];
}
function mantulAuditBM3Stats_(values) {
  return {p50:mantulAuditBM3Percentile_(values,0.50),p95:mantulAuditBM3Percentile_(values,0.95),
    max:Math.max.apply(null,values)};
}

/** Run all five ledger sizes. Each tab receives 20 measured synthetic appends. */
function runMantulRestoreAuditLedgerBenchmarkStage3() {
  const id=mantulAuditBM3Guard_(), ss=SpreadsheetApp.openById(id), reports=[];
  for(let i=0;i<MANTUL_AUDIT_BM3_TABS_.length;i++) {
    const name=MANTUL_AUDIT_BM3_TABS_[i], sh=mantulAuditBM3Tab_(ss,name), outcomes=[];
    for(let n=0;n<MANTUL_AUDIT_BM3_TRIALS_;n++) {
      const event=mantulAuditBM3Event_('BM3_RUN_'+name+'_'+Utilities.getUuid().replace(/-/g,''),1);
      outcomes.push(mantulAuditBM3Append_(sh,event,null));
    }
    const ok=outcomes.every(x=>x.status==='ACKNOWLEDGED'&&x.appendAttempted);
    reports.push({tab:name,initialSeedRows:MANTUL_AUDIT_BM3_SIZES_[i],trials:outcomes.length,
      ok:ok,statusCounts:outcomes.reduce((a,x)=>(a[x.status]=(a[x.status]||0)+1,a),{}),
      lockWaitMs:mantulAuditBM3Stats_(outcomes.map(x=>x.lockWaitMs)),
      lockHoldMs:mantulAuditBM3Stats_(outcomes.map(x=>x.lockHoldMs)),
      lookupMs:mantulAuditBM3Stats_(outcomes.map(x=>x.lookupMs)),
      appendFlushReadbackMs:mantulAuditBM3Stats_(outcomes.map(x=>x.writeVerifyMs)),
      rowsScanned:mantulAuditBM3Stats_(outcomes.map(x=>x.rowsScanned)),
      finalRows:sh.getLastRow()-1});
  }
  const result={ok:reports.every(x=>x.ok),testOnly:true,phase:'LEDGER_BENCHMARK_COMPLETE',
    spreadsheetId:id,reports:reports,thresholds:{lockHoldP95Ms:1000,lockHoldMaxMs:2000,
      shortLockProbeP95WaitMs:500,shortLockProbeTimeouts:0},
    productionAccess:false,backupAccess:false,stage2SinkAccess:false,gateAccess:false,factAccess:false,
    restoreWriterAccess:false,triggerAccess:false,deployment:false,productionMutation:false,
    exactlyOnceClaimed:false,note:'Performance observations only; ScriptLock serializes cooperative writers in this Apps Script project.'};
  Logger.log('MANTUL RESTORE AUDIT STAGE 3 LEDGER BENCHMARK: '+JSON.stringify(result));
  return result;
}

/** Same-ID replay/conflict and ambiguous-after-flush check on the 5,000-row tab. */
function testMantulRestoreAuditBenchmarkSemanticsStage3() {
  const id=mantulAuditBM3Guard_(), sh=mantulAuditBM3Tab_(SpreadsheetApp.openById(id),'L5000');
  const event=mantulAuditBM3Event_('BM3_SEMANTICS_'+Utilities.getUuid().replace(/-/g,''),1);
  const first=mantulAuditBM3Append_(sh,event,null), replay=mantulAuditBM3Append_(sh,event,null);
  const conflictEvent=Object.assign({},event,{payloadJson:JSON.stringify({synthetic:true,revision:999})});
  const conflict=mantulAuditBM3Append_(sh,conflictEvent,null);
  const uncertain=mantulAuditBM3Event_('BM3_AMBIG_'+Utilities.getUuid().replace(/-/g,''),1);
  const injected=mantulAuditBM3Append_(sh,uncertain,{faultAfterFlush:true});
  const readback=mantulAuditBM3Find_(sh,uncertain.id);
  const reconciled=readback.matches.length===1&&mantulAuditBM3Exact_(readback.matches[0],uncertain);
  const result={ok:first.status==='ACKNOWLEDGED'&&replay.status==='ALREADY_RECORDED_EXACT'&&
    conflict.status==='EVENT_ID_PAYLOAD_CONFLICT'&&injected.status==='OUTCOME_UNKNOWN'&&reconciled,
    testOnly:true,first:first.status,replay:replay.status,conflict:conflict.status,
    injectedAmbiguous:injected.status,laterReadOnlyReconciliation:reconciled,
    appendAttemptedOnReplay:replay.appendAttempted,appendAttemptedOnConflict:conflict.appendAttempted,
    appendAttemptedOnAmbiguousRetry:false,productionAccess:false,backupAccess:false,stage2SinkAccess:false,
    gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,deployment:false,
    productionMutation:false,exactlyOnceClaimed:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 3 SEMANTICS: '+JSON.stringify(result));
  return result;
}

/** Prepare a single event for two independent same-project executions; no sheet write here. */
function prepareMantulRestoreAuditBenchmarkRaceStage3() {
  mantulAuditBM3Guard_();
  const event=mantulAuditBM3Event_('BM3_RACE_'+Utilities.getUuid().replace(/-/g,''),1);
  PropertiesService.getScriptProperties().setProperty(MANTUL_AUDIT_BM3_RACE_PROP_,JSON.stringify(event));
  const result={ok:true,testOnly:true,status:'RACE_READY',eventId:event.id,sinkAppend:false,
    instruction:'Launch runMantulRestoreAuditBenchmarkRaceStage3() twice within 1 second, then verify.'};
  Logger.log('MANTUL RESTORE AUDIT STAGE 3 RACE PREPARE: '+JSON.stringify(result)); return result;
}
function runMantulRestoreAuditBenchmarkRaceStage3() {
  const id=mantulAuditBM3Guard_(),raw=PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_BM3_RACE_PROP_);
  if(!raw) mantulAuditBM3Fail_('RACE_NOT_PREPARED');
  const event=JSON.parse(raw),sh=mantulAuditBM3Tab_(SpreadsheetApp.openById(id),'L5000');
  const result=mantulAuditBM3Append_(sh,event,null);
  Logger.log('MANTUL RESTORE AUDIT STAGE 3 RACE RUN: '+JSON.stringify({testOnly:true,eventId:event.id,result:result,
    productionAccess:false,productionMutation:false,exactlyOnceClaimed:false}));
  return result;
}
function verifyMantulRestoreAuditBenchmarkRaceStage3() {
  const id=mantulAuditBM3Guard_(),raw=PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_BM3_RACE_PROP_);
  if(!raw) mantulAuditBM3Fail_('RACE_NOT_PREPARED');
  const event=JSON.parse(raw),sh=mantulAuditBM3Tab_(SpreadsheetApp.openById(id),'L5000');
  const found=mantulAuditBM3Find_(sh,event.id),ok=found.matches.length===1&&mantulAuditBM3Exact_(found.matches[0],event);
  const result={ok:ok,testOnly:true,eventId:event.id,matchCount:found.matches.length,expectedRows:1,
    concurrencyProven:ok,exactlyOnceClaimed:false,note:'Cooperative same-project executions only.'};
  Logger.log('MANTUL RESTORE AUDIT STAGE 3 RACE VERIFY: '+JSON.stringify(result)); return result;
}

/** Start this first, then run the short probe in a second execution within ~500 ms. */
function holdMantulRestoreAuditBenchmarkLockStage3() {
  mantulAuditBM3Guard_();
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)) return {ok:false,testOnly:true,status:'LOCK_UNAVAILABLE'};
  try { Logger.log('MANTUL AUDIT STAGE 3 SHORT LOCK HOLDER: LOCK_HELD_1000MS'); Utilities.sleep(1000); return {ok:true,testOnly:true,status:'LOCK_HELD_1000MS',spreadsheetIo:false}; }
  finally { lock.releaseLock(); }
}
function probeMantulRestoreAuditBenchmarkShortLockStage3() {
  mantulAuditBM3Guard_();
  const started=Date.now(),lock=LockService.getScriptLock();
  if(!lock.tryLock(1500)) {
    const r={ok:false,testOnly:true,status:'LOCK_TIMEOUT',lockWaitMs:Date.now()-started,
      spreadsheetIo:false,appendAttempted:false};
    Logger.log('MANTUL RESTORE AUDIT STAGE 3 SHORT LOCK PROBE: '+JSON.stringify(r)); return r;
  }
  const wait=Date.now()-started; lock.releaseLock();
  const r={ok:wait<=500,testOnly:true,status:'LOCK_ACQUIRED',lockWaitMs:wait,
    spreadsheetIo:false,appendAttempted:false};
  Logger.log('MANTUL RESTORE AUDIT STAGE 3 SHORT LOCK PROBE: '+JSON.stringify(r)); return r;
}
