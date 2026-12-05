/**
 * MANTUL RESTORE — STAGE 2 REAL AUDIT RUNTIME ADAPTER
 * ISOLATED TEST PROJECT ONLY. Pinned to the dedicated Stage 2 test sink.
 * One project-wide ScriptLock covers lookup -> append -> flush -> exact read-back.
 * Cooperative same-project serialization only; not a Sheets unique constraint.
 */
const MANTUL_AUDIT_RT2_SINK_ID_='1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw';
const MANTUL_AUDIT_RT2_PROP_='MANTUL_RESTORE_STAGE2_TEST_SINK_SPREADSHEET_ID';
const MANTUL_AUDIT_RT2_SHEET_='AUDIT_EVENTS';
const MANTUL_AUDIT_RT2_HEADERS_=['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];
const MANTUL_AUDIT_RT2_DOMAIN_='MANTUL_RESTORE_AUDIT_EVENT_V1';
const MANTUL_AUDIT_RT2_PROBE_PROP_='MANTUL_RESTORE_STAGE2_CONCURRENCY_PROBE_V1';

function mantulAuditRT2Fail_(code){throw new Error('MANTUL_AUDIT_RT2_'+code);}
function mantulAuditRT2Canonical_(v,stack){
  if(v===null)return 'null';
  const t=typeof v;
  if(t==='string'||t==='boolean')return JSON.stringify(v);
  if(t==='number'){if(!Number.isFinite(v))mantulAuditRT2Fail_('NUMBER_INVALID');return JSON.stringify(v);}
  if(t!=='object'||v instanceof Date)mantulAuditRT2Fail_('VALUE_UNSUPPORTED');
  if(stack.indexOf(v)>=0)mantulAuditRT2Fail_('CYCLE_UNSUPPORTED');
  stack.push(v);let out;
  if(Array.isArray(v)){
    out='['+v.map(x=>mantulAuditRT2Canonical_(x,stack)).join(',')+']';
  }else{
    const p=Object.getPrototypeOf(v);
    if(p!==Object.prototype&&p!==null)mantulAuditRT2Fail_('OBJECT_TYPE_UNSUPPORTED');
    out='{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+mantulAuditRT2Canonical_(v[k],stack)).join(',')+'}';
  }
  stack.pop();return out;
}
function mantulAuditRT2Sha256_(s){
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(s),Utilities.Charset.UTF_8)
    .map(b=>(b<0?b+256:b).toString(16).padStart(2,'0')).join('');
}
function mantulAuditRT2Build_(i){
  if(!i||typeof i!=='object')mantulAuditRT2Fail_('INPUT_INVALID');
  if(typeof i.operationId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(i.operationId))mantulAuditRT2Fail_('OPERATION_ID_INVALID');
  if(!Number.isSafeInteger(i.sequence)||i.sequence<1)mantulAuditRT2Fail_('SEQUENCE_INVALID');
  if(typeof i.eventType!=='string'||!/^[A-Z][A-Z0-9_]{1,63}$/.test(i.eventType))mantulAuditRT2Fail_('EVENT_TYPE_INVALID');
  if(!Number.isSafeInteger(i.occurredAt)||i.occurredAt<1)mantulAuditRT2Fail_('OCCURRED_AT_INVALID');
  if(!i.payload||typeof i.payload!=='object'||Array.isArray(i.payload))mantulAuditRT2Fail_('PAYLOAD_INVALID');
  if(typeof i.actor!=='string')mantulAuditRT2Fail_('ACTOR_INVALID');
  const actor=i.actor.trim().toLowerCase();
  if(!actor||actor.length>254||!/^[^\s@]+@[^\s@]+$/.test(actor))mantulAuditRT2Fail_('ACTOR_INVALID');
  const payloadCanonical=mantulAuditRT2Canonical_(i.payload,[]);
  if(payloadCanonical.length>24000)mantulAuditRT2Fail_('PAYLOAD_TOO_LARGE');
  const identity=mantulAuditRT2Canonical_({domain:MANTUL_AUDIT_RT2_DOMAIN_,operationId:i.operationId,sequence:i.sequence,eventType:i.eventType},[]);
  const envelope={schemaVersion:1,eventId:'MRA1_'+mantulAuditRT2Sha256_(identity),operationId:i.operationId,
    sequence:i.sequence,eventType:i.eventType,actor:actor,occurredAt:i.occurredAt,
    payload:JSON.parse(payloadCanonical),payloadDigest:mantulAuditRT2Sha256_(payloadCanonical)};
  return {envelope:envelope,payloadCanonical:payloadCanonical,envelopeCanonical:mantulAuditRT2Canonical_(envelope,[])};
}
function mantulAuditRT2Validate_(event){
  if(!event||!event.envelope)mantulAuditRT2Fail_('EVENT_INVALID');
  const e=event.envelope;
  const b=mantulAuditRT2Build_({operationId:e.operationId,sequence:e.sequence,eventType:e.eventType,
    actor:e.actor,occurredAt:e.occurredAt,payload:e.payload});
  if(e.schemaVersion!==1||e.eventId!==b.envelope.eventId||e.payloadDigest!==b.envelope.payloadDigest||
    event.payloadCanonical!==b.payloadCanonical||event.envelopeCanonical!==b.envelopeCanonical)mantulAuditRT2Fail_('EVENT_ENVELOPE_MISMATCH');
  return b;
}
function mantulAuditRT2Sheet_(){
  if(PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_RT2_PROP_)!==MANTUL_AUDIT_RT2_SINK_ID_)
    mantulAuditRT2Fail_('TEST_SINK_PROPERTY_MISMATCH');
  const ss=SpreadsheetApp.openById(MANTUL_AUDIT_RT2_SINK_ID_),tabs=ss.getSheets();
  if(tabs.length!==1||tabs[0].getName()!==MANTUL_AUDIT_RT2_SHEET_)mantulAuditRT2Fail_('SHEET_LAYOUT_MISMATCH');
  const sh=tabs[0],h=sh.getRange(1,1,1,7).getDisplayValues()[0];
  if(JSON.stringify(h)!==JSON.stringify(MANTUL_AUDIT_RT2_HEADERS_))mantulAuditRT2Fail_('HEADER_MISMATCH');
  return sh;
}
function mantulAuditRT2Find_(sh,id){
  const last=sh.getLastRow(),out=[];if(last<2)return out;
  const ids=sh.getRange(2,1,last-1,1).getValues();
  for(let i=0;i<ids.length;i++)if(String(ids[i][0])===id)
    out.push({row:i+2,v:sh.getRange(i+2,1,1,7).getValues()[0]});
  return out;
}
function mantulAuditRT2Exact_(row,event){
  const v=row.v,e=event.envelope;
  if(String(v[0])!==e.eventId||String(v[1])!=='MANTUL_RESTORE_AUDIT'||String(v[2])!==e.actor||
    String(v[3])!==e.eventType||Number(v[5])!==e.occurredAt||String(v[6])!=='RECORDED')return false;
  try{return mantulAuditRT2Canonical_(JSON.parse(String(v[4])),[])===event.envelopeCanonical;}catch(x){return false;}
}
function mantulAuditRT2Classify_(rows,event){
  if(rows.length>1)return {status:'DUPLICATE_EVENT_ID',acknowledged:false,matchCount:rows.length};
  if(rows.length===1)return mantulAuditRT2Exact_(rows[0],event)?
    {status:'ALREADY_RECORDED_EXACT',acknowledged:true,matchCount:1}:
    {status:'EVENT_ID_PAYLOAD_CONFLICT',acknowledged:false,matchCount:1};
  return null;
}
function mantulAuditRT2Row_(event){
  const e=event.envelope;
  return [[e.eventId,'MANTUL_RESTORE_AUDIT',e.actor,e.eventType,event.envelopeCanonical,e.occurredAt,'RECORDED']];
}

/** Append one immutable event. Test controls: {testOnly:true,holdLockMs:0..5000,fault:'AFTER_APPEND_BEFORE_FLUSH'|'AFTER_FLUSH_BEFORE_READBACK'} */
function appendMantulRestoreAuditEventStage2(event,options){
  const expected=mantulAuditRT2Validate_(event),o=options||{};
  if((o.holdLockMs||o.fault||o.lockTimeoutMs!==undefined)&&o.testOnly!==true)mantulAuditRT2Fail_('TEST_CONTROL_NOT_ALLOWED');
  const hold=Number.isSafeInteger(o.holdLockMs)?Math.max(0,Math.min(5000,o.holdLockMs)):0;
  const lockTimeout=Number.isSafeInteger(o.lockTimeoutMs)?Math.max(1,Math.min(15000,o.lockTimeoutMs)):15000;
  const started=Date.now(),lock=LockService.getScriptLock();
  if(!lock.tryLock(lockTimeout))return {status:'LOCK_UNAVAILABLE',acknowledged:false,lockWaitMs:Date.now()-started,lockHoldMs:0,spreadsheetIo:false,appendAttempted:false};
  const acquired=Date.now();let attempted=false,lookupMs=0;
  try{
    if(hold)Utilities.sleep(hold);
    const sh=mantulAuditRT2Sheet_(),t=Date.now();
    const before=mantulAuditRT2Find_(sh,expected.envelope.eventId);lookupMs=Date.now()-t;
    const pre=mantulAuditRT2Classify_(before,expected);
    if(pre)return Object.assign(pre,{lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,appendAttempted:false,spreadsheetIo:true});
    const writeStart=Date.now();attempted=true;
    sh.getRange(sh.getLastRow()+1,1,1,7).setValues(mantulAuditRT2Row_(expected));
    if(o.fault==='AFTER_APPEND_BEFORE_FLUSH')throw new Error('INJECTED_AFTER_APPEND_BEFORE_FLUSH');
    SpreadsheetApp.flush();
    if(o.fault==='AFTER_FLUSH_BEFORE_READBACK')throw new Error('INJECTED_AFTER_FLUSH_BEFORE_READBACK');
    const after=mantulAuditRT2Find_(sh,expected.envelope.eventId);
    const post=mantulAuditRT2Classify_(after,expected);
    if(post&&post.status==='ALREADY_RECORDED_EXACT')return {status:'ACKNOWLEDGED',acknowledged:true,matchCount:1,
      lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,writeVerifyMs:Date.now()-writeStart,appendAttempted:true,spreadsheetIo:true};
    if(post)return Object.assign(post,{lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,
      writeVerifyMs:Date.now()-writeStart,appendAttempted:true,spreadsheetIo:true});
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,matchCount:0,lockWaitMs:acquired-started,
      lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,writeVerifyMs:Date.now()-writeStart,appendAttempted:true,spreadsheetIo:true};
  }catch(err){
    return {status:attempted?'OUTCOME_UNKNOWN':'RECONCILIATION_UNAVAILABLE',acknowledged:false,
      error:String(err&&err.message||err),lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,
      lookupMs:lookupMs,appendAttempted:attempted,spreadsheetIo:true};
  }finally{lock.releaseLock();}
}
/** Read-only: never appends or edits rows. */
function reconcileMantulRestoreAuditEventStage2(event){
  const expected=mantulAuditRT2Validate_(event),started=Date.now(),lock=LockService.getScriptLock();
  if(!lock.tryLock(15000))return {status:'LOCK_UNAVAILABLE',acknowledged:false,appendAttempted:false};
  const acquired=Date.now();
  try{
    const sh=mantulAuditRT2Sheet_();SpreadsheetApp.flush();
    const rows=mantulAuditRT2Find_(sh,expected.envelope.eventId),r=mantulAuditRT2Classify_(rows,expected);
    return Object.assign(r||{status:'OUTCOME_UNKNOWN',acknowledged:false,matchCount:0},
      {lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,appendAttempted:false,spreadsheetIo:true});
  }catch(err){return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,error:String(err&&err.message||err),
    lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,appendAttempted:false,spreadsheetIo:true};}
  finally{lock.releaseLock();}
}
function mantulAuditRT2Log_(label,result){Logger.log(label+': '+JSON.stringify(result));return result;}

function testMantulRestoreAuditRuntimeAdapterStage2(){
  const op='RUNTIME-TEST-'+Utilities.getUuid().replace(/-/g,''),actor='mantul-restore-test@invalid.local',at=Date.now();
  const input={operationId:op,sequence:1,eventType:'RUNTIME_APPEND_TEST',actor:actor,occurredAt:at,
    payload:{purpose:'isolated-runtime-adapter-test',revision:1}};
  const event=mantulAuditRT2Build_(input),first=appendMantulRestoreAuditEventStage2(event);
  const replay=appendMantulRestoreAuditEventStage2(event);
  const conflict=appendMantulRestoreAuditEventStage2(mantulAuditRT2Build_(Object.assign({},input,{payload:{purpose:'isolated-runtime-adapter-test',revision:2}})));
  const uncertainEvent=mantulAuditRT2Build_({operationId:op,sequence:2,eventType:'RUNTIME_AMBIGUOUS_TEST',
    actor:actor,occurredAt:at+1,payload:{purpose:'flush-and-readback-reconciliation'}});
  const uncertain=appendMantulRestoreAuditEventStage2(uncertainEvent,{testOnly:true,fault:'AFTER_FLUSH_BEFORE_READBACK'});
  const later=reconcileMantulRestoreAuditEventStage2(uncertainEvent);
  const ok=first.status==='ACKNOWLEDGED'&&replay.status==='ALREADY_RECORDED_EXACT'&&
    conflict.status==='EVENT_ID_PAYLOAD_CONFLICT'&&uncertain.status==='OUTCOME_UNKNOWN'&&
    later.status==='ALREADY_RECORDED_EXACT'&&first.appendAttempted&&!replay.appendAttempted&&
    !conflict.appendAttempted&&!later.appendAttempted;
  return mantulAuditRT2Log_('MANTUL RESTORE AUDIT RUNTIME STAGE 2',{ok:ok,testOnly:true,tests:5,
    outcomes:{firstAppend:first,exactReplay:replay,sameIdDifferentPayload:conflict,
      injectedAmbiguousAfterFlush:uncertain,laterReadOnlyReconciliation:later},
    productionAccess:false,backupAccess:false,maintenanceGateAccess:false,restoreWriterAccess:false,
    factAccess:false,triggerAccess:false,deployment:false,productionMutation:false,
    exactlyOnceClaimed:false,concurrencyProven:false,
    note:'Real isolated SpreadsheetApp adapter. Two-invocation concurrency is a separate probe.'});
}

/** Prepare once, then launch runMantulRestoreAuditConcurrencyProbeStage2 twice within 2.5 seconds. */
function prepareMantulRestoreAuditConcurrencyProbeStage2(){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(5000))return mantulAuditRT2Log_('MANTUL AUDIT CONCURRENCY PREPARE',{ok:false,status:'LOCK_UNAVAILABLE',testOnly:true});
  try{
    const props=PropertiesService.getScriptProperties(),old=props.getProperty(MANTUL_AUDIT_RT2_PROBE_PROP_);
    if(old)return mantulAuditRT2Log_('MANTUL AUDIT CONCURRENCY PREPARE',{ok:true,testOnly:true,phase:'EXISTING_PROBE_REUSED',event:JSON.parse(old),sinkAppend:false});
    const event=mantulAuditRT2Build_({operationId:'CONCURRENCY-'+Utilities.getUuid().replace(/-/g,''),
      sequence:1,eventType:'CONCURRENT_SAME_EVENT_TEST',actor:'mantul-restore-test@invalid.local',
      occurredAt:Date.now(),payload:{purpose:'two-independent-executions-same-event',holdLockMs:2500}});
    const raw=JSON.stringify(event);props.setProperty(MANTUL_AUDIT_RT2_PROBE_PROP_,raw);
    if(props.getProperty(MANTUL_AUDIT_RT2_PROBE_PROP_)!==raw)mantulAuditRT2Fail_('PROBE_PROPERTY_READBACK_MISMATCH');
    return mantulAuditRT2Log_('MANTUL AUDIT CONCURRENCY PREPARE',{ok:true,testOnly:true,phase:'PROBE_READY',
      eventId:event.envelope.eventId,operationId:event.envelope.operationId,holdLockMs:2500,sinkAppend:false,
      instruction:'Launch runMantulRestoreAuditConcurrencyProbeStage2() twice within 2.5 seconds.'});
  }finally{lock.releaseLock();}
}
function runMantulRestoreAuditConcurrencyProbeStage2(){
  const raw=PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_RT2_PROBE_PROP_);
  if(!raw)return mantulAuditRT2Log_('MANTUL AUDIT CONCURRENCY RUN',{ok:false,testOnly:true,status:'PROBE_NOT_PREPARED',appendAttempted:false});
  const event=JSON.parse(raw),result=appendMantulRestoreAuditEventStage2(event,{testOnly:true,holdLockMs:2500});
  return mantulAuditRT2Log_('MANTUL AUDIT CONCURRENCY RUN',{ok:result.status==='ACKNOWLEDGED'||result.status==='ALREADY_RECORDED_EXACT',
    testOnly:true,eventId:event.envelope.eventId,result:result,expectedRowsForEventId:1,
    note:'Start two independent executions less than 2.5 seconds apart for an overlap test.'});
}
function verifyMantulRestoreAuditConcurrencyProbeStage2(){
  const raw=PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_RT2_PROBE_PROP_);
  if(!raw)return mantulAuditRT2Log_('MANTUL AUDIT CONCURRENCY VERIFY',{ok:false,testOnly:true,status:'PROBE_NOT_PREPARED'});
  const event=JSON.parse(raw),r=reconcileMantulRestoreAuditEventStage2(event),ok=r.status==='ALREADY_RECORDED_EXACT'&&r.matchCount===1;
  return mantulAuditRT2Log_('MANTUL AUDIT CONCURRENCY VERIFY',{ok:ok,testOnly:true,eventId:event.envelope.eventId,
    reconciliation:r,expectedRows:1,exactlyOnceClaimed:false,concurrencyProven:ok,
    note:'Only cooperative same-project executions tested; not manual/out-of-project writers.'});
}
/** Run while testing lock timeout; it performs no spreadsheet I/O. */
function holdMantulRestoreAuditScriptLockForTestStage2(){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return mantulAuditRT2Log_('MANTUL AUDIT LOCK HOLDER',{ok:false,testOnly:true,status:'LOCK_UNAVAILABLE'});
  try{Logger.log('MANTUL AUDIT LOCK HOLDER: LOCK_HELD_FOR_10000_MS');Utilities.sleep(10000);
    return mantulAuditRT2Log_('MANTUL AUDIT LOCK HOLDER',{ok:true,testOnly:true,lockHeldMs:10000,spreadsheetIo:false});
  }finally{lock.releaseLock();}
}

/** Probe the same project ScriptLock with a short timeout; never touches the sink. */
function probeMantulRestoreAuditLockTimeoutStage2(){
  const started=Date.now(),lock=LockService.getScriptLock();
  if(!lock.tryLock(500))return mantulAuditRT2Log_('MANTUL AUDIT LOCK TIMEOUT PROBE',{
    ok:true,testOnly:true,status:'LOCK_UNAVAILABLE',lockWaitMs:Date.now()-started,
    spreadsheetIo:false,appendAttempted:false,
    note:'Expected while holdMantulRestoreAuditScriptLockForTestStage2() is holding the project lock.'
  });
  lock.releaseLock();
  return mantulAuditRT2Log_('MANTUL AUDIT LOCK TIMEOUT PROBE',{
    ok:false,testOnly:true,status:'LOCK_WAS_AVAILABLE',lockWaitMs:Date.now()-started,
    spreadsheetIo:false,appendAttempted:false,
    note:'No spreadsheet operation occurred. Repeat while the 10-second lock holder is active.'
  });
}
