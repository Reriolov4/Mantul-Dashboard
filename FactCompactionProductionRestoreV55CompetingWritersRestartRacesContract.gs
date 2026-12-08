/**
 * MANTUL RESTORE V55 — COMPETING WRITERS / RESTART / MARKER RACE CONTRACT
 * Pure in-memory fake CAS. No external storage, lock, sink, or crypto claim.
 */
function mantulRestoreV55Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV55Digest_(x){return JSON.stringify(x);}
function mantulRestoreV55Fail_(code){throw new Error('MANTUL_RESTORE_V55_'+code);}
function mantulRestoreV55Seal_(candidate){
 return {candidate:mantulRestoreV55Clone_(candidate),digest:mantulRestoreV55Digest_(candidate)};
}
function mantulRestoreV55MakeCandidate_(base,worker,commitId,patch){
 const state=Object.assign({},base.state,patch||{},{revision:base.state.revision+1});
 const candidate={schema:'MANTUL_V55_CANDIDATE_V1',operationId:base.state.operationId,
  eventId:base.state.eventId,parentGeneration:base.generation,generation:base.generation+1,
  parentDigest:base.digest,worker,commitId,state};
 return mantulRestoreV55Seal_(candidate);
}
function mantulRestoreV55Initial_(){
 const state={revision:20,phase:'BASE',operationId:'OP-V55',eventId:'EVENT-V55'};
 const payload={schema:'MANTUL_V55_COMMITTED_V1',generation:1,parentGeneration:0,
  digestParent:'ROOT',state};
 const digest=mantulRestoreV55Digest_(payload);
 return {committed:{payload,digest},marker:{generation:1,digest,commitId:'GENESIS'},
  consumedCommitIds:['GENESIS'],staging:[]};
}
function mantulRestoreV55ValidateDisk_(disk){
 if(!disk||!disk.committed||!disk.marker||!disk.committed.payload||
  disk.committed.payload.schema!=='MANTUL_V55_COMMITTED_V1'||
  disk.marker.generation!==disk.committed.payload.generation||
  disk.marker.digest!==disk.committed.digest||
  disk.committed.digest!==mantulRestoreV55Digest_(disk.committed.payload)||
  !Array.isArray(disk.consumedCommitIds)||!Array.isArray(disk.staging))
  mantulRestoreV55Fail_('DISK_INVALID');
 if(new Set(disk.consumedCommitIds).size!==disk.consumedCommitIds.length)
  mantulRestoreV55Fail_('DUPLICATE_CONSUMED_ID');
 return true;
}
function mantulRestoreV55Store_(disk){
 let durable=mantulRestoreV55Clone_(disk);
 function read(){
  mantulRestoreV55ValidateDisk_(durable);
  return {generation:durable.marker.generation,digest:durable.marker.digest,
   state:mantulRestoreV55Clone_(durable.committed.payload.state)};
 }
 function snapshot(){return mantulRestoreV55Clone_(durable);}
 function prepare(worker,commitId,patch){
  const base=read();
  return mantulRestoreV55MakeCandidate_({generation:base.generation,digest:base.digest,state:base.state},worker,commitId,patch);
 }
 function commit(sealed,cutpoint){
  const c=sealed&&sealed.candidate;
  if(!c||c.schema!=='MANTUL_V55_CANDIDATE_V1'||
   sealed.digest!==mantulRestoreV55Digest_(c))mantulRestoreV55Fail_('CANDIDATE_INVALID');
  mantulRestoreV55ValidateDisk_(durable);
  if(durable.consumedCommitIds.includes(c.commitId))mantulRestoreV55Fail_('COMMIT_ID_REPLAY');
  if(c.operationId!==durable.committed.payload.state.operationId||
   c.eventId!==durable.committed.payload.state.eventId)mantulRestoreV55Fail_('IDENTITY_MISMATCH');
  if(c.parentGeneration!==durable.marker.generation||
   c.generation!==durable.marker.generation+1||
   c.parentDigest!==durable.marker.digest)mantulRestoreV55Fail_('CAS_CONFLICT');
  if(!Number.isSafeInteger(c.state.revision)||
   c.state.revision!==durable.committed.payload.state.revision+1)
   mantulRestoreV55Fail_('REVISION_INVALID');
  if(cutpoint==='BEFORE_MARKER'){
   durable.staging.push(mantulRestoreV55Clone_(sealed));
   return {staged:true,markerAdvanced:false};
  }
  const payload={schema:'MANTUL_V55_COMMITTED_V1',generation:c.generation,
   parentGeneration:c.parentGeneration,digestParent:c.parentDigest,state:mantulRestoreV55Clone_(c.state)};
  const digest=mantulRestoreV55Digest_(payload);
  // Fake atomic visibility boundary: committed payload and marker are swapped as one model step.
  durable.committed={payload,digest};
  durable.marker={generation:c.generation,digest,commitId:c.commitId};
  durable.consumedCommitIds.push(c.commitId);
  durable.staging=durable.staging.filter(x=>x.candidate.commitId!==c.commitId);
  return cutpoint==='AFTER_MARKER_LOST_RESPONSE'?{committed:true,responseLost:true}:{committed:true,generation:c.generation};
 }
 return {read,prepare,commit,snapshot};
}
function testMantulRestoreV55CompetingWritersRestartRace(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_RESTORE_V55_'+code)>=0;}};
 const boot=()=>mantulRestoreV55Store_(mantulRestoreV55Initial_());
 const restart=s=>mantulRestoreV55Store_(s.snapshot());
 check('TWO_WORKERS_OBSERVE_IDENTICAL_PARENT',()=>{const s=boot(),a=s.read(),b=restart(s).read();return a.generation===b.generation&&a.digest===b.digest;});
 check('FIRST_WORKER_WINS_CAS',()=>{const s=boot(),a=s.prepare('A','A-1',{phase:'WINNER'}),b=s.prepare('B','B-1',{phase:'LOSER'});s.commit(a);return s.read().state.phase==='WINNER'&&err(()=>s.commit(b),'CAS_CONFLICT');});
 check('LOSER_REJECTED_AFTER_PROCESS_RESTART',()=>{const s=boot(),a=s.prepare('A','A-2',{phase:'A'}),b=s.prepare('B','B-2',{phase:'B'});s.commit(a);return err(()=>restart(s).commit(b),'CAS_CONFLICT')&&restart(s).read().state.phase==='A';});
 check('STALE_WORKER_CANNOT_REBASE_OLD_CANDIDATE',()=>{const s=boot(),b=s.prepare('B','B-3',{phase:'B'});s.commit(s.prepare('A','A-3',{phase:'A'}));return err(()=>s.commit(b),'CAS_CONFLICT');});
 check('WINNER_SURVIVES_LOSER_RESTART_AND_RETRY',()=>{const s=boot(),b=s.prepare('B','B-4',{phase:'B'});s.commit(s.prepare('A','A-4',{phase:'A'}));const r=restart(s);return err(()=>r.commit(b),'CAS_CONFLICT')&&r.read().state.phase==='A';});
 check('COMMIT_ID_CONSUMED_AFTER_SUCCESS',()=>{const s=boot(),a=s.prepare('A','A-5',{phase:'A'});s.commit(a);return s.snapshot().consumedCommitIds.includes('A-5');});
 check('DUPLICATE_COMMIT_ID_REPLAY_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-6',{phase:'A'});s.commit(a);return err(()=>restart(s).commit(a),'COMMIT_ID_REPLAY');});
 check('LOST_RESPONSE_READBACK_DISCOVERS_WINNER',()=>{const s=boot(),a=s.prepare('A','A-7',{phase:'A'}),out=s.commit(a,'AFTER_MARKER_LOST_RESPONSE'),r=restart(s).read();return out.responseLost===true&&r.generation===2&&r.state.phase==='A';});
 check('LOST_RESPONSE_RETRY_WITH_SAME_ID_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-8',{phase:'A'});s.commit(a,'AFTER_MARKER_LOST_RESPONSE');return err(()=>restart(s).commit(a),'COMMIT_ID_REPLAY');});
 check('LOST_RESPONSE_OLD_CANDIDATE_WITH_NEW_ID_STILL_CAS_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-9',{phase:'A'});s.commit(a);const altered=mantulRestoreV55Clone_(a);altered.candidate.commitId='A-9-RETRY';altered.digest=mantulRestoreV55Digest_(altered.candidate);return err(()=>s.commit(altered),'CAS_CONFLICT');});
 check('UNCOMMITTED_STAGING_DOES_NOT_ADVANCE_MARKER',()=>{const s=boot(),a=s.prepare('A','A-10',{phase:'STAGED'});s.commit(a,'BEFORE_MARKER');const r=restart(s);return r.read().generation===1&&r.read().state.phase==='BASE';});
 check('STAGED_CANDIDATE_CANNOT_BE_PROMOTED_WITHOUT_CAS',()=>{const s=boot(),a=s.prepare('A','A-11',{phase:'STAGED'});s.commit(a,'BEFORE_MARKER');return err(()=>restart(s).commit(a),'CAS_CONFLICT')===false;});
 check('PARENT_DIGEST_FENCES_SAME_GENERATION_FORK',()=>{const s=boot(),a=s.prepare('A','A-12',{phase:'A'}),fork=mantulRestoreV55Clone_(a);fork.candidate.parentDigest='OTHER';fork.digest=mantulRestoreV55Digest_(fork.candidate);return err(()=>s.commit(fork),'CAS_CONFLICT');});
 check('GENERATION_SKIP_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-13',{phase:'A'});a.candidate.generation=3;a.digest=mantulRestoreV55Digest_(a.candidate);return err(()=>s.commit(a),'CAS_CONFLICT');});
 check('REVISION_SKIP_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-14',{phase:'A'});a.candidate.state.revision=22;a.digest=mantulRestoreV55Digest_(a.candidate);return err(()=>s.commit(a),'REVISION_INVALID');});
 check('OPERATION_ID_MISMATCH_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-15',{phase:'A'});a.candidate.operationId='OTHER';a.digest=mantulRestoreV55Digest_(a.candidate);return err(()=>s.commit(a),'IDENTITY_MISMATCH');});
 check('EVENT_ID_MISMATCH_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-16',{phase:'A'});a.candidate.eventId='OTHER';a.digest=mantulRestoreV55Digest_(a.candidate);return err(()=>s.commit(a),'IDENTITY_MISMATCH');});
 check('CANDIDATE_DIGEST_TAMPER_REJECTED',()=>{const s=boot(),a=s.prepare('A','A-17',{phase:'A'});a.digest='TAMPER';return err(()=>s.commit(a),'CANDIDATE_INVALID');});
 check('DUPLICATE_PERSISTED_COMMIT_IDS_FAIL_CLOSED',()=>{const s=boot(),d=s.snapshot();d.consumedCommitIds.push('GENESIS');return err(()=>restart(mantulRestoreV55Store_(d)).read(),'DUPLICATE_CONSUMED_ID');});
 check('COMMITTED_MARKER_PAYLOAD_SPLIT_FAILS_CLOSED',()=>{const s=boot(),d=s.snapshot();d.marker.generation=2;return err(()=>restart(mantulRestoreV55Store_(d)).read(),'DISK_INVALID');});
 check('RESTART_READ_IS_READ_ONLY',()=>{const s=boot(),before=JSON.stringify(s.snapshot());const r=restart(s).read();return r.generation===1&&JSON.stringify(s.snapshot())===before;});
 check('COMMIT_MARKER_WINNER_IS_MONOTONIC',()=>{const s=boot(),a=s.prepare('A','A-18',{phase:'A'}),b=s.prepare('B','B-18',{phase:'B'});s.commit(a);const first=s.read();return err(()=>s.commit(b),'CAS_CONFLICT')&&s.read().generation===first.generation&&s.read().state.phase==='A';});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V55_COMPETING_WRITERS_RESTART_MARKER_RACES',
  raceModel:'TWO_WORKERS_SAME_PARENT_FAKE_CAS',commitMarkerRaceCovered:true,restartFencing:true,
  realSinkAppendAttempted:false,operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,realLockAccessed:false,
  realSinkCreated:false,productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V55 competing-writer fake CAS contract passed.':'V55 competing-writer fake CAS contract failed.'};
}
