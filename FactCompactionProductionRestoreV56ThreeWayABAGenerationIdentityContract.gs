/**
 * MANTUL RESTORE V56 — THREE-WAY CONTENTION / ABA GENERATION IDENTITY
 * Deterministic in-memory fake only. No external persistence, lock, sink, or crypto.
 */
function mantulV56Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulV56Digest_(x){return JSON.stringify(x);}
function mantulV56Fail_(c){throw new Error('MANTUL_V56_'+c);}
function mantulV56Initial_(){
 const state={operationId:'OP-V56',eventId:'EVENT-V56',revision:40,phase:'BASE'};
 const payload={schema:'MANTUL_V56_COMMITTED_V1',generation:7,generationId:'GEN-7-A',
  parentGeneration:6,parentGenerationId:'GEN-6-A',parentDigest:'PARENT-6',state};
 const digest=mantulV56Digest_(payload);
 return {committed:{payload,digest},marker:{generation:7,generationId:'GEN-7-A',digest,commitId:'GENESIS'},
  consumed:['GENESIS'],history:[{generation:7,generationId:'GEN-7-A',parentGeneration:6,parentGenerationId:'GEN-6-A',digest,commitId:'GENESIS'}]};
}
function mantulV56Validate_(d){
 if(!d||!d.committed||!d.committed.payload||!d.marker||!Array.isArray(d.consumed)||!Array.isArray(d.history))
  mantulV56Fail_('DISK_INVALID');
 const p=d.committed.payload,m=d.marker;
 if(p.schema!=='MANTUL_V56_COMMITTED_V1'||p.generation!==m.generation||
  p.generationId!==m.generationId||d.committed.digest!==m.digest||
  d.committed.digest!==mantulV56Digest_(p))mantulV56Fail_('MARKER_MISMATCH');
 if(new Set(d.consumed).size!==d.consumed.length)mantulV56Fail_('DUPLICATE_COMMIT');
 const ids=d.history.map(x=>x.generationId);
 if(new Set(ids).size!==ids.length)mantulV56Fail_('GENERATION_ID_REUSE');
 const last=d.history[d.history.length-1];
 if(!last||last.generation!==m.generation||last.generationId!==m.generationId||last.digest!==m.digest)
  mantulV56Fail_('HISTORY_MARKER_MISMATCH');
 return true;
}
function mantulV56Store_(disk){
 let d=mantulV56Clone_(disk);
 function read(){mantulV56Validate_(d);return {generation:d.marker.generation,generationId:d.marker.generationId,digest:d.marker.digest,state:mantulV56Clone_(d.committed.payload.state)};}
 function snapshot(){return mantulV56Clone_(d);}
 function prepare(worker,commitId,patch){
  const b=read(),state=Object.assign({},b.state,patch||{},{revision:b.state.revision+1});
  const candidate={schema:'MANTUL_V56_CANDIDATE_V1',worker,commitId,operationId:b.state.operationId,eventId:b.state.eventId,
   parentGeneration:b.generation,parentGenerationId:b.generationId,parentDigest:b.digest,
   generation:b.generation+1,generationId:'GEN-'+(b.generation+1)+'-'+commitId,state};
  return {candidate,digest:mantulV56Digest_(candidate)};
 }
 function commit(sealed){
  const c=sealed&&sealed.candidate;
  if(!c||c.schema!=='MANTUL_V56_CANDIDATE_V1'||sealed.digest!==mantulV56Digest_(c))mantulV56Fail_('CANDIDATE_INVALID');
  mantulV56Validate_(d);
  if(d.consumed.includes(c.commitId))mantulV56Fail_('COMMIT_REPLAY');
  const p=d.committed.payload,m=d.marker;
  if(c.operationId!==p.state.operationId||c.eventId!==p.state.eventId)mantulV56Fail_('IDENTITY_MISMATCH');
  if(c.parentGeneration!==m.generation||c.parentGenerationId!==m.generationId||c.parentDigest!==m.digest||c.generation!==m.generation+1)
   mantulV56Fail_('CAS_CONFLICT');
  if(c.generationId!=='GEN-'+c.generation+'-'+c.commitId)mantulV56Fail_('GENERATION_ID_INVALID');
  if(d.history.some(x=>x.generationId===c.generationId))mantulV56Fail_('GENERATION_ID_REUSE');
  if(!Number.isSafeInteger(c.state.revision)||c.state.revision!==p.state.revision+1)mantulV56Fail_('REVISION_INVALID');
  const payload={schema:'MANTUL_V56_COMMITTED_V1',generation:c.generation,generationId:c.generationId,
   parentGeneration:c.parentGeneration,parentGenerationId:c.parentGenerationId,parentDigest:c.parentDigest,state:mantulV56Clone_(c.state)};
  const digest=mantulV56Digest_(payload);
  d.committed={payload,digest};d.marker={generation:c.generation,generationId:c.generationId,digest,commitId:c.commitId};
  d.consumed.push(c.commitId);d.history.push({generation:c.generation,generationId:c.generationId,parentGeneration:c.parentGeneration,parentGenerationId:c.parentGenerationId,digest,commitId:c.commitId});
  return {committed:true,generation:c.generation,generationId:c.generationId};
 }
 return {read,prepare,commit,snapshot};
}
function testMantulRestoreV56ThreeWayABA(){
 let tests=0;const failures=[];
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return String(e&&e.message||e).includes('MANTUL_V56_'+c);}};
 const boot=()=>mantulV56Store_(mantulV56Initial_()),restart=s=>mantulV56Store_(s.snapshot());
 check('THREE_WORKERS_SAME_PARENT',()=>{const s=boot(),a=s.prepare('A','A1',{}),b=s.prepare('B','B1',{}),c=s.prepare('C','C1',{});return [a,b,c].every(x=>x.candidate.parentGeneration===7&&x.candidate.parentGenerationId==='GEN-7-A');});
 check('FIRST_OF_THREE_WINS',()=>{const s=boot(),a=s.prepare('A','A2',{phase:'A'}),b=s.prepare('B','B2',{phase:'B'}),c=s.prepare('C','C2',{phase:'C'});s.commit(a);return s.read().state.phase==='A'&&err(()=>s.commit(b),'CAS_CONFLICT')&&err(()=>s.commit(c),'CAS_CONFLICT');});
 check('SECOND_CANNOT_WIN_AFTER_RESTART',()=>{const s=boot(),b=s.prepare('B','B3',{});s.commit(s.prepare('A','A3',{}));return err(()=>restart(s).commit(b),'CAS_CONFLICT');});
 check('THIRD_CANNOT_WIN_AFTER_RESTART',()=>{const s=boot(),c=s.prepare('C','C4',{});s.commit(s.prepare('B','B4',{}));return err(()=>restart(s).commit(c),'CAS_CONFLICT');});
 check('WINNER_IDENTITY_STABLE_AFTER_RESTART',()=>{const s=boot(),a=s.prepare('A','A5',{});s.commit(a);const r=restart(s).read();return r.generationId===a.candidate.generationId&&r.generation===8;});
 check('SAME_GENERATION_DIFFERENT_ID_IS_NOT_SAME_PARENT',()=>{const s=boot(),a=s.prepare('A','A6',{});a.candidate.parentGenerationId='GEN-7-B';a.digest=mantulV56Digest_(a.candidate);return err(()=>s.commit(a),'CAS_CONFLICT');});
 check('ABA_OLD_ID_REJECTED_AT_SAME_NUMBER',()=>{const s=boot(),stale=s.prepare('STALE','S7',{}),d=s.snapshot();d.committed.payload.generationId='GEN-7-B';d.marker.generationId='GEN-7-B';d.committed.digest=mantulV56Digest_(d.committed.payload);d.marker.digest=d.committed.digest;d.history[d.history.length-1]={generation:7,generationId:'GEN-7-B',digest:d.committed.digest,commitId:'RESEED'};d.consumed.push('RESEED');const rebased=mantulV56Store_(d);return err(()=>rebased.commit(stale),'CAS_CONFLICT');});
 check('ABA_RESEEDED_GENERATION_ACCEPTS_ONLY_NEW_PARENT_TOKEN',()=>{const d=mantulV56Initial_();d.committed.payload.generationId='GEN-7-B';d.marker.generationId='GEN-7-B';d.committed.digest=mantulV56Digest_(d.committed.payload);d.marker.digest=d.committed.digest;d.history[0]={generation:7,generationId:'GEN-7-B',digest:d.committed.digest,commitId:'RESEED'};d.consumed.push('RESEED');const s=mantulV56Store_(d),fresh=s.prepare('NEW','NEW1',{});return fresh.candidate.parentGenerationId==='GEN-7-B'&&s.commit(fresh).generationId==='GEN-8-NEW1';});
 check('GENERATION_ID_DUPLICATE_HISTORY_FAILS',()=>{const d=mantulV56Initial_();d.history.push(mantulV56Clone_(d.history[0]));return err(()=>mantulV56Store_(d).read(),'GENERATION_ID_REUSE');});
 check('GENERATION_ID_TAMPERED_CANDIDATE_REJECTED',()=>{const s=boot(),a=s.prepare('A','A10',{});a.candidate.generationId='GEN-8-OTHER';a.digest=mantulV56Digest_(a.candidate);return err(()=>s.commit(a),'GENERATION_ID_INVALID');});
 check('PARENT_NUMBER_MATCH_WITH_WRONG_DIGEST_REJECTED',()=>{const s=boot(),a=s.prepare('A','A11',{});a.candidate.parentDigest='wrong';a.digest=mantulV56Digest_(a.candidate);return err(()=>s.commit(a),'CAS_CONFLICT');});
 check('PARENT_ID_MATCH_WITH_WRONG_NUMBER_REJECTED',()=>{const s=boot(),a=s.prepare('A','A12',{});a.candidate.parentGeneration=6;a.digest=mantulV56Digest_(a.candidate);return err(()=>s.commit(a),'CAS_CONFLICT');});
 check('COMMIT_ID_REPLAY_REJECTED_AFTER_RESTART',()=>{const s=boot(),a=s.prepare('A','A13',{});s.commit(a);return err(()=>restart(s).commit(a),'COMMIT_REPLAY');});
 check('THREE_DISTINCT_COMMIT_IDS_REMAIN_UNIQUE',()=>{const s=boot(),a=s.prepare('A','A14',{});s.commit(a);const r=restart(s),b=r.prepare('B','B14',{});r.commit(b);return new Set(r.snapshot().consumed).size===r.snapshot().consumed.length;});
 check('HISTORY_CHAIN_MARKER_MISMATCH_FAILS',()=>{const d=mantulV56Initial_();d.history[0].digest='tamper';return err(()=>mantulV56Store_(d).read(),'HISTORY_MARKER_MISMATCH');});
 check('HISTORY_GENERATION_ID_REUSE_FAILS',()=>{const d=mantulV56Initial_();d.history.push({generation:8,generationId:'GEN-7-A',digest:'x',commitId:'X'});return err(()=>mantulV56Store_(d).read(),'GENERATION_ID_REUSE');});
 check('GENERATION_NUMBER_REGRESSION_CANDIDATE_REJECTED',()=>{const s=boot(),a=s.prepare('A','A17',{});a.candidate.generation=7;a.digest=mantulV56Digest_(a.candidate);return err(()=>s.commit(a),'CAS_CONFLICT');});
 check('REVISION_EXACT_INCREMENT_REQUIRED',()=>{const s=boot(),a=s.prepare('A','A18',{});a.candidate.state.revision=42;a.digest=mantulV56Digest_(a.candidate);return err(()=>s.commit(a),'REVISION_INVALID');});
 check('OPERATION_EVENT_IDENTITY_BOUND',()=>{const s=boot(),a=s.prepare('A','A19',{});a.candidate.eventId='OTHER';a.digest=mantulV56Digest_(a.candidate);return err(()=>s.commit(a),'IDENTITY_MISMATCH');});
 check('CANDIDATE_DIGEST_TAMPER_FAILS',()=>{const s=boot(),a=s.prepare('A','A20',{});a.digest='bad';return err(()=>s.commit(a),'CANDIDATE_INVALID');});
 check('MARKER_PAYLOAD_GENERATION_ID_SPLIT_FAILS',()=>{const d=mantulV56Initial_();d.marker.generationId='GEN-7-B';return err(()=>mantulV56Store_(d).read(),'MARKER_MISMATCH');});
 check('RESTART_READ_DOES_NOT_MUTATE_HISTORY',()=>{const s=boot(),before=JSON.stringify(s.snapshot());restart(s).read();return JSON.stringify(s.snapshot())===before;});
 check('THREE_WAY_WINNER_HISTORY_MONOTONIC',()=>{const s=boot(),a=s.prepare('A','A21',{}),b=s.prepare('B','B21',{}),c=s.prepare('C','C21',{});s.commit(b);const h=s.snapshot().history;return err(()=>s.commit(a),'CAS_CONFLICT')&&err(()=>s.commit(c),'CAS_CONFLICT')&&h.map(x=>x.generation).join(',')==='7,8'&&h[1].parentGeneration===7&&h[1].parentGenerationId==='GEN-7-A';});
 check('STALE_TOKEN_CANNOT_CROSS_RESEEDED_BRANCH',()=>{const s=boot(),old=s.prepare('OLD','OLD22',{}),d=s.snapshot();d.committed.payload.generationId='GEN-7-RESEED';d.marker.generationId='GEN-7-RESEED';d.committed.digest=mantulV56Digest_(d.committed.payload);d.marker.digest=d.committed.digest;d.history[0]={generation:7,generationId:'GEN-7-RESEED',digest:d.committed.digest,commitId:'RESEED'};d.consumed.push('RESEED');return err(()=>mantulV56Store_(d).commit(old),'CAS_CONFLICT');});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V56_THREE_WAY_CONTENTION_ABA_GENERATION_IDENTITY',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,realSinkAppendAttempted:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V56 three-way contention and ABA fake contract passed.':'V56 fake contract failed.'};
}
