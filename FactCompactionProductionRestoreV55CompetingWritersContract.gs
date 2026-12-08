/**
 * MANTUL RESTORE V55 — COMPETING WRITERS / RESTART / COMMIT-MARKER RACES
 * Deterministic in-memory fake only. No storage, lock, sink, or crypto claim.
 */
function mantulRestoreV55Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV55Digest_(x){return JSON.stringify(x);}
function mantulRestoreV55Fail_(code){throw new Error('MANTUL_RESTORE_V55_'+code);}
function mantulRestoreV55Seal_(generation,parentGeneration,revision,state,commitId){
 const payload={schema:'MANTUL_V55_FAKE_GENERATION_V1',generation,parentGeneration,revision,state:mantulRestoreV55Clone_(state),commitId};
 return {payload,digest:mantulRestoreV55Digest_(payload)};
}
function mantulRestoreV55Validate_(disk){
 if(!disk||disk.schema!=='MANTUL_V55_FAKE_STORE_V1'||!disk.slot||!disk.marker||
  !Array.isArray(disk.history)||!disk.history.length)mantulRestoreV55Fail_('STORE_INVALID');
 const slot=disk.slot, p=slot.payload;
 if(!p||p.schema!=='MANTUL_V55_FAKE_GENERATION_V1'||
  !Number.isSafeInteger(p.generation)||p.generation<1||
  p.parentGeneration!==p.generation-1||!Number.isSafeInteger(p.revision)||
  !p.state||p.state.revision!==p.revision||typeof p.commitId!=='string'||
  slot.digest!==mantulRestoreV55Digest_(p))mantulRestoreV55Fail_('SLOT_INVALID');
 if(disk.marker.generation!==p.generation||disk.marker.parentGeneration!==p.parentGeneration||
  disk.marker.digest!==slot.digest||disk.marker.commitId!==p.commitId)
  mantulRestoreV55Fail_('MARKER_MISMATCH');
 const seen=new Set();
 for(let i=0;i<disk.history.length;i++){
  const h=disk.history[i];
  if(!h||!Number.isSafeInteger(h.generation)||h.generation!==i+1||
   h.parentGeneration!==h.generation-1||typeof h.digest!=='string'||
   typeof h.commitId!=='string'||seen.has(h.commitId))mantulRestoreV55Fail_('HISTORY_INVALID');
  seen.add(h.commitId);
 }
 const last=disk.history[disk.history.length-1];
 if(last.generation!==p.generation||last.digest!==slot.digest||last.commitId!==p.commitId)
  mantulRestoreV55Fail_('HISTORY_MARKER_MISMATCH');
 return true;
}
function mantulRestoreV55Initial_(){
 const state={revision:1,phase:'BASE',owner:'initial'};
 const slot=mantulRestoreV55Seal_(1,0,1,state,'COMMIT-1');
 return {schema:'MANTUL_V55_FAKE_STORE_V1',slot,
  marker:{generation:1,parentGeneration:0,digest:slot.digest,commitId:'COMMIT-1'},
  history:[{generation:1,parentGeneration:0,digest:slot.digest,commitId:'COMMIT-1'}]};
}
function mantulRestoreV55Store_(disk){
 let durable=mantulRestoreV55Clone_(disk);
 function read(){mantulRestoreV55Validate_(durable);return mantulRestoreV55Clone_(durable.slot.payload);}
 function snapshot(){return mantulRestoreV55Clone_(durable);}
 function prepare(workerId,commitId,state){
  const base=read();
  if(typeof workerId!=='string'||!workerId||typeof commitId!=='string'||!commitId)
   mantulRestoreV55Fail_('IDENTITY_INVALID');
  if(!state||!Number.isSafeInteger(state.revision)||state.revision!==base.revision+1)
   mantulRestoreV55Fail_('REVISION_INVALID');
  return {schema:'MANTUL_V55_WORKER_TOKEN_V1',workerId,commitId,
   expectedGeneration:base.generation,expectedRevision:base.revision,
   candidate:mantulRestoreV55Seal_(base.generation+1,base.generation,state.revision,state,commitId)};
 }
 function commit(token,cutpoint){
  read();
  if(!token||token.schema!=='MANTUL_V55_WORKER_TOKEN_V1'||!token.candidate)
   mantulRestoreV55Fail_('TOKEN_INVALID');
  const p=token.candidate.payload;
  if(token.candidate.digest!==mantulRestoreV55Digest_(p)||
   p.generation!==token.expectedGeneration+1||p.parentGeneration!==token.expectedGeneration||
   p.revision!==token.expectedRevision+1||p.state.revision!==p.revision||
   p.commitId!==token.commitId)mantulRestoreV55Fail_('TOKEN_INVALID');
  const same=durable.history.find(h=>h.commitId===token.commitId);
  if(same){
   if(same.generation===p.generation&&same.digest===token.candidate.digest)
    return {committed:false,idempotent:true,generation:same.generation};
   mantulRestoreV55Fail_('COMMIT_ID_REUSE');
  }
  if(token.expectedGeneration!==durable.slot.payload.generation)
   mantulRestoreV55Fail_('CAS_CONFLICT');
  if(cutpoint==='BEFORE_MARKER')return {crashed:true,point:cutpoint};
  // Single fake visibility point: replace slot + marker + history as one modeled step.
  const entry={generation:p.generation,parentGeneration:p.parentGeneration,
   digest:token.candidate.digest,commitId:p.commitId};
  durable={schema:'MANTUL_V55_FAKE_STORE_V1',
   slot:mantulRestoreV55Clone_(token.candidate),
   marker:{generation:p.generation,parentGeneration:p.parentGeneration,
    digest:token.candidate.digest,commitId:p.commitId},
   history:durable.history.concat([entry])};
  if(cutpoint==='AFTER_MARKER_BEFORE_RESPONSE')return {crashed:true,responseLost:true,point:cutpoint};
  return {committed:true,generation:p.generation,commitId:p.commitId};
 }
 return {read,prepare,commit,snapshot};
}
function mantulRestoreV55RestartWorker_(serializedToken){
 return mantulRestoreV55Clone_(JSON.parse(JSON.stringify(serializedToken)));
}
function testMantulRestoreV55CompetingWriters(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_RESTORE_V55_'+code)>=0;}};
 const boot=()=>mantulRestoreV55Store_(mantulRestoreV55Initial_());
 const state=(owner,rev)=>({revision:rev,phase:'WINNER_'+owner,owner});
 check('TWO_WORKERS_PREPARE_FROM_SAME_PARENT',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2)),b=s.prepare('B','B-1',state('B',2));
  return a.expectedGeneration===1&&b.expectedGeneration===1&&a.candidate.payload.generation===2&&b.candidate.payload.generation===2;
 });
 check('FIRST_COMMIT_WINS_SECOND_WRITER_CAS_REJECTED',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2)),b=s.prepare('B','B-1',state('B',2));
  s.commit(a);return err(()=>s.commit(b),'CAS_CONFLICT')&&s.read().state.owner==='A';
 });
 check('STALE_WORKER_RESTART_CANNOT_OVERWRITE_WINNER',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2)),b=mantulRestoreV55RestartWorker_(s.prepare('B','B-1',state('B',2)));
  s.commit(a);const restarted=mantulRestoreV55Store_(s.snapshot());
  return err(()=>restarted.commit(b),'CAS_CONFLICT')&&restarted.read().state.owner==='A';
 });
 check('LOST_RESPONSE_READBACK_IDENTIFIES_WINNER',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2)),o=s.commit(a,'AFTER_MARKER_BEFORE_RESPONSE');
  const r=mantulRestoreV55Store_(s.snapshot()).read();
  return o.responseLost===true&&r.generation===2&&r.commitId==='A-1'&&r.state.owner==='A';
 });
 check('RETRY_SAME_COMMIT_ID_AND_DIGEST_IS_IDEMPOTENT',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2));s.commit(a,'AFTER_MARKER_BEFORE_RESPONSE');
  const before=JSON.stringify(s.snapshot()),out=s.commit(a),after=JSON.stringify(s.snapshot());
  return out.idempotent===true&&out.generation===2&&before===after;
 });
 check('REUSED_COMMIT_ID_WITH_DIFFERENT_CANDIDATE_REJECTED',()=>{
  const s=boot(),a=s.prepare('A','SHARED-ID',state('A',2)),b=s.prepare('B','SHARED-ID',state('B',2));
  s.commit(a);return err(()=>s.commit(b),'COMMIT_ID_REUSE')&&s.read().state.owner==='A';
 });
 check('MARKER_REPLAY_CANNOT_RESTORE_OLDER_GENERATION',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2));s.commit(a);
  const stale=mantulRestoreV55RestartWorker_(s.prepare('B','B-1',state('B',3)));
  s.commit(s.prepare('C','C-1',state('C',3)));
  return err(()=>mantulRestoreV55Store_(s.snapshot()).commit(stale),'CAS_CONFLICT')&&s.read().state.owner==='C';
 });
 check('FORKED_CANDIDATE_FROM_OLD_PARENT_REJECTED',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2)),fork=s.prepare('B','B-1',state('B',2));
  s.commit(a);return err(()=>s.commit(fork),'CAS_CONFLICT');
 });
 check('RESTARTED_TOKEN_IDENTITY_IS_PRESERVED',()=>{
  const s=boot(),t=mantulRestoreV55RestartWorker_(s.prepare('W','W-1',state('W',2)));
  return t.workerId==='W'&&t.commitId==='W-1'&&t.expectedGeneration===1;
 });
 check('TOKEN_CANDIDATE_TAMPER_FAILS_CLOSED',()=>{
  const s=boot(),t=s.prepare('W','W-1',state('W',2));t.candidate.payload.state.owner='TAMPER';
  return err(()=>s.commit(t),'TOKEN_INVALID')&&s.read().generation===1;
 });
 check('TOKEN_EXPECTED_PARENT_TAMPER_FAILS_CLOSED',()=>{
  const s=boot(),t=s.prepare('W','W-1',state('W',2));t.expectedGeneration=0;
  return err(()=>s.commit(t),'TOKEN_INVALID');
 });
 check('TOKEN_COMMIT_ID_BINDING_TAMPER_FAILS_CLOSED',()=>{
  const s=boot(),t=s.prepare('W','W-1',state('W',2));t.commitId='OTHER';
  return err(()=>s.commit(t),'TOKEN_INVALID');
 });
 check('REVISION_MUST_ADVANCE_EXACTLY_ONCE',()=>{
  const s=boot();return err(()=>s.prepare('W','W-1',state('W',3)),'REVISION_INVALID')&&s.read().generation===1;
 });
 check('PRE_MARKER_CRASH_LEAVES_OLD_GENERATION',()=>{
  const s=boot(),t=s.prepare('W','W-1',state('W',2));s.commit(t,'BEFORE_MARKER');
  const r=mantulRestoreV55Store_(s.snapshot()).read();
  return r.generation===1&&r.state.phase==='BASE';
 });
 check('POST_MARKER_PRE_RESPONSE_CRASH_RECOVERS_NEW_GENERATION',()=>{
  const s=boot(),t=s.prepare('W','W-1',state('W',2));s.commit(t,'AFTER_MARKER_BEFORE_RESPONSE');
  const r=mantulRestoreV55Store_(s.snapshot()).read();
  return r.generation===2&&r.commitId==='W-1';
 });
 check('DUPLICATE_GENERATION_IN_HISTORY_REJECTED',()=>{
  const s=boot(),d=s.snapshot();d.history.push(mantulRestoreV55Clone_(d.history[0]));
  return err(()=>mantulRestoreV55Store_(d).read(),'HISTORY_INVALID');
 });
 check('HISTORY_FORK_OR_GAP_REJECTED',()=>{
  const s=boot(),t=s.prepare('W','W-1',state('W',2));s.commit(t);
  const d=s.snapshot();d.history[1].parentGeneration=0;
  return err(()=>mantulRestoreV55Store_(d).read(),'HISTORY_INVALID');
 });
 check('MARKER_REPLAY_OR_DIGEST_MISMATCH_REJECTED',()=>{
  const s=boot(),t=s.prepare('W','W-1',state('W',2));s.commit(t);
  const d=s.snapshot();d.marker.digest='REPLAYED_OLD_DIGEST';
  return err(()=>mantulRestoreV55Store_(d).read(),'MARKER_MISMATCH');
 });
 check('GENERATION_REGRESSION_ATTEMPT_REJECTED',()=>{
  const s=boot(),a=s.prepare('A','A-1',state('A',2));s.commit(a);
  const d=s.snapshot();d.slot=mantulRestoreV55Clone_(mantulRestoreV55Initial_().slot);
  return err(()=>mantulRestoreV55Store_(d).read(),'MARKER_MISMATCH');
 });
 check('READ_ONLY_RESTART_DOES_NOT_MUTATE_STORE',()=>{
  const s=boot(),before=JSON.stringify(s.snapshot());const r=mantulRestoreV55Store_(s.snapshot()).read();
  return r.generation===1&&before===JSON.stringify(s.snapshot());
 });
 check('COMMIT_WINNER_HISTORY_IS_MONOTONIC',()=>{
  const s=boot();for(let i=1;i<=4;i++){const t=s.prepare('W'+i,'C'+i,state('W'+i,i+1));s.commit(t);}
  const d=s.snapshot();return d.history.length===5&&d.history.map(x=>x.generation).join(',')==='1,2,3,4,5';
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V55_COMPETING_WRITERS_RESTART_COMMIT_MARKER_RACES',
  competingWorkersModelled:true,staleWorkerFenced:true,commitMarkerReplayFenced:true,
  realSinkAppendAttempted:false,operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V55 competing-writer contract passed using deterministic in-memory fake persistence only.':'V55 competing-writer contract failed.'};
}
