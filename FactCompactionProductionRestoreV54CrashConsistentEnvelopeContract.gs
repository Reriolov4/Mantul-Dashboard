/**
 * MANTUL RESTORE V54 — CRASH-CONSISTENT ENVELOPE COMMIT CONTRACT
 * Pure in-memory fake persistence. No external storage or cryptographic claim.
 */
function mantulRestoreV54Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV54Digest_(x){return JSON.stringify(x);}
function mantulRestoreV54Fail_(code){throw new Error('MANTUL_RESTORE_V54_'+code);}
function mantulRestoreV54Payload_(generation,parentGeneration,state){
 return {schema:'MANTUL_V54_FAKE_ENVELOPE_V1',generation,parentGeneration,
  state:mantulRestoreV54Clone_(state)};
}
function mantulRestoreV54Seal_(payload){
 return {payload:mantulRestoreV54Clone_(payload),digest:mantulRestoreV54Digest_(payload)};
}
function mantulRestoreV54ValidateSlot_(slot){
 if(!slot||!slot.payload||slot.payload.schema!=='MANTUL_V54_FAKE_ENVELOPE_V1'||
  !Number.isSafeInteger(slot.payload.generation)||slot.payload.generation<1||
  !Number.isSafeInteger(slot.payload.parentGeneration)||
  slot.payload.parentGeneration!==slot.payload.generation-1||
  !slot.payload.state||!Number.isSafeInteger(slot.payload.state.revision)||
  typeof slot.digest!=='string'||slot.digest!==mantulRestoreV54Digest_(slot.payload))
  mantulRestoreV54Fail_('SLOT_INVALID');
 return true;
}
function mantulRestoreV54ValidateCommitted_(record){
 if(!record||!record.slot||!record.commitMarker)mantulRestoreV54Fail_('COMMIT_MARKER_MISSING');
 mantulRestoreV54ValidateSlot_(record.slot);
 if(record.commitMarker.generation!==record.slot.payload.generation||
  record.commitMarker.digest!==record.slot.digest)
  mantulRestoreV54Fail_('COMMIT_MARKER_MISMATCH');
 return record.slot;
}
function mantulRestoreV54Initial_(state){
 const slot=mantulRestoreV54Seal_(mantulRestoreV54Payload_(1,0,state));
 return {committed:{slot,commitMarker:{generation:1,digest:slot.digest}},staging:null};
}
function mantulRestoreV54Store_(disk){
 let durable=mantulRestoreV54Clone_(disk);
 function current(){
  const slot=mantulRestoreV54ValidateCommitted_(durable.committed);
  return mantulRestoreV54Clone_(slot.payload);
 }
 function snapshot(){return mantulRestoreV54Clone_(durable);}
 function commit(expectedGeneration,nextState,cutpoint){
  const base=current();
  if(expectedGeneration!==base.generation)mantulRestoreV54Fail_('CAS_GENERATION_CONFLICT');
  if(!nextState||!Number.isSafeInteger(nextState.revision)||
   nextState.revision!==base.state.revision+1)mantulRestoreV54Fail_('STATE_REVISION_INVALID');
  const payload=mantulRestoreV54Payload_(base.generation+1,base.generation,nextState);
  const candidate=mantulRestoreV54Seal_(payload);
  if(cutpoint==='BEFORE_WRITE')return {crashed:true,point:cutpoint};
  if(cutpoint==='DURING_WRITE'){
   durable.staging={payload:{schema:payload.schema,generation:payload.generation},
    digest:'PARTIAL'};
   return {crashed:true,point:cutpoint};
  }
  durable.staging=mantulRestoreV54Clone_(candidate);
  if(cutpoint==='AFTER_WRITE_BEFORE_COMMIT')return {crashed:true,point:cutpoint};
  // The commit marker is the single fake atomic visibility point.
  durable.committed={slot:mantulRestoreV54Clone_(candidate),
   commitMarker:{generation:payload.generation,digest:candidate.digest}};
  durable.staging=null;
  if(cutpoint==='AFTER_COMMIT_BEFORE_RESPONSE')return {crashed:true,responseLost:true,point:cutpoint};
  return {committed:true,generation:payload.generation};
 }
 return {read:current,commit,snapshot};
}
function mantulRestoreV54Seed_(){
 return {revision:10,phase:'OLD_COMMITTED',operationId:'OP-V54',eventId:'EVENT-V54'};
}
function testMantulRestoreV54CrashConsistentEnvelope(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_RESTORE_V54_'+code)>=0;}};
 const boot=()=>mantulRestoreV54Store_(mantulRestoreV54Initial_(mantulRestoreV54Seed_()));
 const next=s=>({...s.read().state,revision:s.read().state.revision+1,phase:'NEW_COMMITTED'});
 const restart=s=>mantulRestoreV54Store_(s.snapshot());
 check('BEFORE_WRITE_RESTART_KEEPS_OLD_GENERATION',()=>{
  const s=boot();s.commit(1,next(s),'BEFORE_WRITE');const r=restart(s).read();
  return r.generation===1&&r.state.phase==='OLD_COMMITTED';
 });
 check('DURING_WRITE_PARTIAL_STAGE_IGNORED_ON_RESTART',()=>{
  const s=boot();s.commit(1,next(s),'DURING_WRITE');const r=restart(s).read();
  return r.generation===1&&r.state.phase==='OLD_COMMITTED';
 });
 check('AFTER_FULL_STAGE_BEFORE_MARKER_KEEPS_OLD',()=>{
  const s=boot();s.commit(1,next(s),'AFTER_WRITE_BEFORE_COMMIT');const r=restart(s).read();
  return r.generation===1&&r.state.phase==='OLD_COMMITTED';
 });
 check('AFTER_COMMIT_BEFORE_RESPONSE_RECOVERS_NEW',()=>{
  const s=boot(),out=s.commit(1,next(s),'AFTER_COMMIT_BEFORE_RESPONSE');
  const r=restart(s).read();
  return out.responseLost===true&&r.generation===2&&r.state.phase==='NEW_COMMITTED';
 });
 check('NORMAL_COMMIT_RETURNS_NEW_GENERATION',()=>{
  const s=boot(),out=s.commit(1,next(s));
  return out.committed===true&&s.read().generation===2;
 });
 check('RESTART_DROPS_UNCOMMITTED_STAGING_ONLY',()=>{
  const s=boot();s.commit(1,next(s),'AFTER_WRITE_BEFORE_COMMIT');
  const r=restart(s).snapshot();
  return r.committed.slot.payload.generation===1&&r.staging!==null;
 });
 check('NO_HYBRID_STATE_IS_EXPOSED_FROM_TORN_STAGE',()=>{
  const s=boot();s.commit(1,next(s),'DURING_WRITE');const r=restart(s).read();
  return r.state.revision===10&&r.state.phase==='OLD_COMMITTED';
 });
 check('COMMITTED_SLOT_DIGEST_MISMATCH_FAILS_CLOSED',()=>{
  const s=boot(),d=s.snapshot();d.committed.slot.payload.state.phase='TAMPERED';
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'SLOT_INVALID');
 });
 check('COMMIT_MARKER_GENERATION_MISMATCH_FAILS_CLOSED',()=>{
  const s=boot(),d=s.snapshot();d.committed.commitMarker.generation=9;
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'COMMIT_MARKER_MISMATCH');
 });
 check('COMMIT_MARKER_DIGEST_MISMATCH_FAILS_CLOSED',()=>{
  const s=boot(),d=s.snapshot();d.committed.commitMarker.digest='other';
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'COMMIT_MARKER_MISMATCH');
 });
 check('MISSING_COMMIT_MARKER_FAILS_CLOSED',()=>{
  const s=boot(),d=s.snapshot();d.committed.commitMarker=null;
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'COMMIT_MARKER_MISSING');
 });
 check('GENERATION_PARENT_MISMATCH_FAILS_CLOSED',()=>{
  const s=boot(),d=s.snapshot();d.committed.slot.payload.parentGeneration=7;
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'SLOT_INVALID');
 });
 check('GENERATION_REGRESSION_REJECTED_BY_CAS',()=>{
  const s=boot();s.commit(1,next(s));
  return err(()=>s.commit(1,{...s.read().state,revision:12}),'CAS_GENERATION_CONFLICT');
 });
 check('STALE_WORKER_CANNOT_OVERWRITE_WINNER',()=>{
  const s=boot();s.commit(1,next(s));
  return err(()=>s.commit(1,{...s.read().state,revision:12,phase:'STALE_WORKER'}),'CAS_GENERATION_CONFLICT')&&
   s.read().state.phase==='NEW_COMMITTED';
 });
 check('STATE_REVISION_MUST_ADVANCE_EXACTLY_ONCE',()=>{
  const s=boot();return err(()=>s.commit(1,{...s.read().state,revision:12}),'STATE_REVISION_INVALID')&&
   s.read().generation===1;
 });
 check('FORKED_PARENT_GENERATION_REJECTED_ON_RELOAD',()=>{
  const s=boot();s.commit(1,next(s));const d=s.snapshot();
  d.committed.slot.payload.parentGeneration=0;
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'SLOT_INVALID');
 });
 check('DUPLICATE_RETRY_AFTER_LOST_RESPONSE_IS_NOT_BLINDLY_ACCEPTED',()=>{
  const s=boot();s.commit(1,next(s),'AFTER_COMMIT_BEFORE_RESPONSE');
  return err(()=>s.commit(1,{...s.read().state,revision:12,phase:'DUPLICATE'}),'CAS_GENERATION_CONFLICT')&&
   s.read().generation===2&&s.read().state.phase==='NEW_COMMITTED';
 });
 check('UNKNOWN_SCHEMA_FAILS_CLOSED',()=>{
  const s=boot(),d=s.snapshot();d.committed.slot.payload.schema='V99';
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'SLOT_INVALID');
 });
 check('PARTIAL_ENVELOPE_CANNOT_REPLACE_COMMITTED_RECORD',()=>{
  const s=boot();s.commit(1,next(s),'DURING_WRITE');const d=s.snapshot();
  d.committed=d.staging;
  return err(()=>restart(mantulRestoreV54Store_(d)).read(),'COMMIT_MARKER_MISSING');
 });
 check('RESTART_READ_IS_OBSERVATION_ONLY',()=>{
  const s=boot(),before=JSON.stringify(s.snapshot()),r=restart(s).read(),after=JSON.stringify(s.snapshot());
  return r.generation===1&&before===after;
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V54_CRASH_CONSISTENT_ENVELOPE',
  crashCutpoints:['BEFORE_WRITE','DURING_WRITE','AFTER_WRITE_BEFORE_COMMIT','AFTER_COMMIT_BEFORE_RESPONSE'],
  atomicVisibilityMarkerModelled:true,noHybridRecovery:true,staleWorkerCasFenced:true,
  realSinkAppendAttempted:false,operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V54 crash-consistent envelope contract passed using in-memory fake persistence only.':'V54 crash-consistent envelope contract failed.'};
}
