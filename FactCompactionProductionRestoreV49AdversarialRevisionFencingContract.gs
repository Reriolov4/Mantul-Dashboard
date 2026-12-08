/**
 * MANTUL RESTORE V49 — IMMUTABLE WORKER TOKEN / REVISION FENCING
 * Proposed reference contract exercised only with an in-memory fake CAS store.
 * It does not modify or wire into the operational coordinator.
 */
function mantulRestoreV49Fail_(code){throw new Error('MANTUL_RESTORE_V49_'+code);}
function mantulRestoreV49DeepFreeze_(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  Object.keys(value).forEach(k=>mantulRestoreV49DeepFreeze_(value[k]));
  Object.freeze(value);
 }
 return value;
}
function mantulRestoreV49FakeStore_(initial){
 let raw=JSON.parse(JSON.stringify(initial)),cut=null,tokens=[];
 const clone=x=>JSON.parse(JSON.stringify(x));
 return {
  inject:function(point){cut=point;},
  read:function(){return clone(raw);},
  load:function(){
   const snapshot=mantulRestoreV49DeepFreeze_(clone(raw));
   const token=Object.freeze({snapshot:snapshot,observedRevision:snapshot.revision,
    operationId:snapshot.operationId});
   tokens.push({token:token,used:false});
   return token;
  },
  commit:function(token,next){
   const entry=tokens.find(x=>x.token===token);
   if(!entry||entry.used)mantulRestoreV49Fail_('TOKEN_UNKNOWN_OR_USED');
   if(!next||next.operationId!==token.operationId)
    mantulRestoreV49Fail_('OPERATION_BINDING_MISMATCH');
   if(next.revision!==token.observedRevision+1)
    mantulRestoreV49Fail_('REVISION_STEP_INVALID');
   if(token.snapshot.revision!==token.observedRevision)
    mantulRestoreV49Fail_('TOKEN_SNAPSHOT_REVISION_MISMATCH');
   entry.used=true;
   if(raw.revision!==token.observedRevision)
    mantulRestoreV49Fail_('REVISION_CONFLICT');
   if(cut==='BEFORE'){cut=null;mantulRestoreV49Fail_('FAIL_BEFORE_WRITE');}
   raw=clone(next);
   if(cut==='AFTER'){cut=null;mantulRestoreV49Fail_('WRITE_THEN_THROW');}
   return clone(raw);
  }
 };
}
function mantulRestoreV49Prepare_(token,eventId){
 const descriptor={operationId:token.operationId,sequence:token.snapshot.coordinatorAudit.nextSequence,
  eventType:'WRITER_BATCH_STARTED',batchKey:token.snapshot.session.activeBatch.batchKey,
  eventId:eventId,envelopeCanonical:'CANON-'+eventId};
 return mantulRestoreV30Prepare_(token,descriptor);
}
function testMantulRestoreV49AdversarialRevisionFencing(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_RESTORE_V49_'+code)>=0||String(e&&e.message||e).indexOf('MANTUL_RESTORE_V30_'+code)>=0;}};
 const boot=()=>mantulRestoreV49FakeStore_(mantulRestoreV30Initial_('V49-OP'));
 check('WORKER_TOKEN_AND_NESTED_SNAPSHOT_ARE_IMMUTABLE',()=>{
  const st=boot(),t=st.load();
  return Object.isFrozen(t)&&Object.isFrozen(t.snapshot)&&Object.isFrozen(t.snapshot.coordinatorAudit)&&
   t.observedRevision===1&&t.snapshot.revision===1;
 });
 check('TWO_WORKERS_SAME_REVISION_ONLY_ONE_CAN_COMMIT',()=>{
  const st=boot(),a=st.load(),b=st.load();
  const na=mantulRestoreV49Prepare_(a,'WINNER-A'),nb=mantulRestoreV49Prepare_(b,'LOSER-B');
  st.commit(a,na);
  return err(()=>st.commit(b,nb),'REVISION_CONFLICT')&&st.read().revision===2&&
   st.read().coordinatorAudit.pendingDescriptor.eventId==='WINNER-A';
 });
 check('LOSER_CANNOT_OVERWRITE_WINNER_AFTER_CONFLICT',()=>{
  const st=boot(),a=st.load(),b=st.load(),na=mantulRestoreV49Prepare_(a,'WINNER'),nb=mantulRestoreV49Prepare_(b,'LOSER');
  st.commit(a,na);try{st.commit(b,nb);}catch(e){}
  const current=st.read();
  return current.revision===2&&current.coordinatorAudit.pendingDescriptor.eventId==='WINNER';
 });
 check('CALLER_CANNOT_REBASE_TOKEN_BY_MUTATING_REVISION',()=>{
  const st=boot(),t=st.load();
  let blocked=false;try{t.observedRevision=99;}catch(e){blocked=true;}
  return blocked&&t.observedRevision===1&&t.snapshot.revision===1;
 });
 check('NESTED_SNAPSHOT_CANNOT_BE_REWRITTEN_TO_CURRENT_REVISION',()=>{
  const st=boot(),t=st.load();
  let blocked=false;try{t.snapshot.revision=2;}catch(e){blocked=true;}
  return blocked&&t.snapshot.revision===1;
 });
 check('FAIL_BEFORE_WRITE_REQUIRES_RELOAD_AND_FRESH_TOKEN',()=>{
  const st=boot(),t=st.load(),next=mantulRestoreV49Prepare_(t,'BEFORE');
  st.inject('BEFORE');
  if(!err(()=>st.commit(t,next),'FAIL_BEFORE_WRITE')||st.read().revision!==1)return false;
  if(!err(()=>st.commit(t,next),'TOKEN_UNKNOWN_OR_USED'))return false;
  const reloaded=st.load(),retry=mantulRestoreV49Prepare_(reloaded,'AFTER-RELOAD');
  st.commit(reloaded,retry);
  return st.read().revision===2&&st.read().coordinatorAudit.pendingDescriptor.eventId==='AFTER-RELOAD';
 });
 check('WRITE_THEN_THROW_IS_UNKNOWN_TO_CALLER_BUT_DURABLE_AFTER_RELOAD',()=>{
  const st=boot(),t=st.load(),next=mantulRestoreV49Prepare_(t,'DURABLE-WINNER');
  st.inject('AFTER');
  if(!err(()=>st.commit(t,next),'WRITE_THEN_THROW'))return false;
  if(st.read().revision!==2||st.read().coordinatorAudit.pendingDescriptor.eventId!=='DURABLE-WINNER')return false;
  if(!err(()=>st.commit(t,next),'TOKEN_UNKNOWN_OR_USED'))return false;
  const reload=st.load();
  return reload.observedRevision===2&&reload.snapshot.coordinatorAudit.pendingDescriptor.eventId==='DURABLE-WINNER';
 });
 check('REVISION_SKIP_MORE_THAN_ONE_IS_REJECTED_BEFORE_WRITE',()=>{
  const st=boot(),t=st.load(),next=mantulRestoreV49Prepare_(t,'SKIP');
  next.revision=t.observedRevision+2;
  return err(()=>st.commit(t,next),'REVISION_STEP_INVALID')&&st.read().revision===1;
 });
 check('CROSS_OPERATION_CANDIDATE_IS_REJECTED',()=>{
  const st=boot(),t=st.load(),next=mantulRestoreV49Prepare_(t,'OP');
  next.operationId='OTHER-OP';
  return err(()=>st.commit(t,next),'OPERATION_BINDING_MISMATCH')&&st.read().revision===1;
 });
 check('TOKEN_FROM_ANOTHER_STORE_IS_REJECTED',()=>{
  const a=boot(),b=boot(),foreign=a.load(),candidate=mantulRestoreV49Prepare_(foreign,'FOREIGN');
  return err(()=>b.commit(foreign,candidate),'TOKEN_UNKNOWN_OR_USED')&&b.read().revision===1;
 });
 check('SUCCESSFUL_TOKEN_CANNOT_BE_REPLAYED',()=>{
  const st=boot(),t=st.load(),next=mantulRestoreV49Prepare_(t,'ONCE');
  st.commit(t,next);
  return err(()=>st.commit(t,next),'TOKEN_UNKNOWN_OR_USED')&&st.read().revision===2;
 });
 check('STALE_WORKER_MUST_RELOAD_INSTEAD_OF_AUTO_RETRY',()=>{
  const st=boot(),a=st.load(),b=st.load();
  st.commit(a,mantulRestoreV49Prepare_(a,'A'));
  const stale=mantulRestoreV49Prepare_(b,'B');
  if(!err(()=>st.commit(b,stale),'REVISION_CONFLICT'))return false;
  const reloaded=st.load();
  return reloaded.observedRevision===2&&
   reloaded.snapshot.coordinatorAudit.pendingDescriptor.eventId==='A';
 });
 return {ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
  contractKind:'V49_ADVERSARIAL_IMMUTABLE_REVISION_FENCING',
  competingWorkerCas:true,immutableToken:true,failBeforeWrite:true,writeThenThrow:true,
  noRebase:true,oneShotToken:true,realSinkAppendAttempted:false,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V49 adversarial revision fencing passed with immutable one-shot fake worker tokens and in-memory CAS only.':'V49 adversarial revision fencing failed.'};
}
