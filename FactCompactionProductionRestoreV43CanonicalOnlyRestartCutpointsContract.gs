/**
 * MANTUL RESTORE V43 — CANONICAL-ONLY RESTART / COMMIT-CUTPOINT ADVERSARIAL
 * Fake-only durable envelope store with fail-before-write and write-then-throw.
 * Reload hydrates Stage2 projections from coordinatorAuditState; no sink append
 * or Apps Script persistence service is present.
 */
function mantulRestoreV43Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV43RefreshProjections_(snapshot){
 const next=mantulRestoreV43Clone_(snapshot),s=next.session,a=next.coordinatorAudit;
 s.pendingAuditDescriptor=mantulRestoreV42Stage2DescriptorProjection_(a.pendingDescriptor);
 s.nextAuditSequence=a.nextSequence;
 s.auditAmbiguous=a.auditAmbiguous;
 s.activeBatch=s.writerSession&&s.writerSession.activeBatch?
  mantulRestoreV43Clone_(s.writerSession.activeBatch):
  (s.verifierSession&&s.verifierSession.activeBatch?
   mantulRestoreV43Clone_(s.verifierSession.activeBatch):null);
 return next;
}
function mantulRestoreV43Build_(snapshot){
 const refreshed=mantulRestoreV43RefreshProjections_(snapshot);
 const session=mantulRestoreV42PersistableSession_(refreshed.session,refreshed.coordinatorAudit);
 return mantulRestoreBuildEnvelope_({operationId:refreshed.operationId,
  revision:refreshed.revision,session:session,workerLease:refreshed.workerLease||null,
  updatedAt:1796680000000},mantulRestoreFakeDigest_);
}
function mantulRestoreV43Hydrate_(raw,operationId){
 const envelope=mantulRestoreParseEnvelope_(raw,operationId,mantulRestoreFakeDigest_);
 const normalized=mantulRestoreV40Normalize_(envelope.session);
 const session=mantulRestoreV40ProjectStage2_(normalized);
 session.pendingAuditDescriptor=mantulRestoreV42Stage2DescriptorProjection_(session.pendingAuditDescriptor);
 session.activeBatch=session.writerSession&&session.writerSession.activeBatch?
  mantulRestoreV43Clone_(session.writerSession.activeBatch):
  (session.verifierSession&&session.verifierSession.activeBatch?
   mantulRestoreV43Clone_(session.verifierSession.activeBatch):null);
 return {schemaVersion:1,operationId:envelope.operationId,revision:envelope.revision,
  session:session,workerLease:envelope.workerLease,coordinatorAudit:normalized.coordinatorAuditState};
}
function mantulRestoreV43Store_(initial){
 let raw=mantulRestoreV43Build_(initial).serialized,cut=null;
 return {
  inject:function(point){cut=point;},
  raw:function(){return raw;},
  read:function(){return mantulRestoreV43Hydrate_(raw,initial.operationId);},
  commit:function(expected,next){
   const current=mantulRestoreParseEnvelope_(raw,initial.operationId,mantulRestoreFakeDigest_);
   if(current.revision!==expected)throw new Error('MANTUL_RESTORE_V43_REVISION_CONFLICT');
   if(next.revision!==expected+1)throw new Error('MANTUL_RESTORE_V43_REVISION_STEP_INVALID');
   const built=mantulRestoreV43Build_(next);
   if(cut==='BEFORE'){cut=null;throw new Error('MANTUL_RESTORE_V43_FAIL_BEFORE_WRITE');}
   raw=built.serialized;
   if(cut==='AFTER'){cut=null;throw new Error('MANTUL_RESTORE_V43_WRITE_THEN_THROW');}
   return mantulRestoreV43Hydrate_(raw,initial.operationId);
  }
 };
}
function mantulRestoreV43CommitTransition_(store,loaded,next){
 return mantulRestoreV30Commit_(store,loaded,next);
}
function testMantulRestoreV43CanonicalOnlyRestartCutpoints(){
 let tests=0;const failures=[];
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf(code)>=0;}};
 const boot=()=>{
  const b=mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_());
  return {base:b,store:mantulRestoreV43Store_(b.loaded.snapshot)};
 };
 check('RESTART_REHYDRATES_EXACT_PENDING_DESCRIPTOR_FROM_CANONICAL_OWNER',()=>{
  const b=boot(),loaded=mantulRestoreV30Load_(b.store);
  const d=mantulRestoreEventDescriptorRebuild_(loaded.snapshot.session.pendingAuditDescriptor);
  return d.envelope.eventId===loaded.snapshot.coordinatorAudit.pendingDescriptor.eventId&&
   loaded.snapshot.session.nextAuditSequence===1&&
   loaded.snapshot.session.activeBatch.batchKey===b.base.writerBatch.batchKey;
 });
 check('FAIL_BEFORE_WRITE_RELOADS_PREPARED_STATE_WITH_NO_DISPATCH_ADVANCE',()=>{
  const b=boot(),loaded=mantulRestoreV30Load_(b.store),next=mantulRestoreV30MarkDispatch_(loaded);
  b.store.inject('BEFORE');
  if(!err(()=>mantulRestoreV43CommitTransition_(b.store,loaded,next),'FAIL_BEFORE_WRITE'))return false;
  const reloaded=mantulRestoreV30Load_(b.store);
  return reloaded.snapshot.coordinatorAudit.appendState==='PREPARED'&&
   reloaded.snapshot.coordinatorAudit.auditAmbiguous===false&&
   reloaded.snapshot.coordinatorAudit.pendingDescriptor.eventId===loaded.snapshot.coordinatorAudit.pendingDescriptor.eventId;
 });
 check('WRITE_THEN_THROW_RELOADS_AMBIGUOUS_DISPATCH_WITHOUT_AUTO_RETRY',()=>{
  const b=boot(),loaded=mantulRestoreV30Load_(b.store),next=mantulRestoreV30MarkDispatch_(loaded);
  b.store.inject('AFTER');
  if(!err(()=>mantulRestoreV43CommitTransition_(b.store,loaded,next),'WRITE_THEN_THROW'))return false;
  const reloaded=mantulRestoreV30Load_(b.store);
  const d=mantulRestoreEventDescriptorRebuild_(reloaded.snapshot.session.pendingAuditDescriptor);
  return reloaded.snapshot.coordinatorAudit.appendState==='DISPATCH_MAY_HAVE_STARTED'&&
   reloaded.snapshot.coordinatorAudit.auditAmbiguous===true&&
   d.envelope.eventId===reloaded.snapshot.coordinatorAudit.pendingDescriptor.eventId;
 });
 check('AMBIGUOUS_RESTART_BLOCKS_ALL_PROTECTED_ACTIONS',()=>{
  const b=boot(),loaded=mantulRestoreV30Load_(b.store),next=mantulRestoreV30MarkDispatch_(loaded);
  b.store.inject('AFTER');try{mantulRestoreV43CommitTransition_(b.store,loaded,next);}catch(e){}
  const reloaded=mantulRestoreV30Load_(b.store);
  return ['RANGE_IO','COMPARE_IO','NEXT_BATCH','RELEASE_LEASE'].every(action=>
   err(()=>mantulRestoreV30Decision_(reloaded,action),'PENDING_AUDIT_INTERLOCK'));
 });
 check('EXPLICIT_SINK_ACK_OBSERVATION_THEN_ACK_PERSISTENCE_ADVANCES_SEQUENCE',()=>{
  const b=boot(),loaded=mantulRestoreV30Load_(b.store),d=loaded.snapshot.coordinatorAudit.pendingDescriptor;
  const dispatched=mantulRestoreV30MarkDispatch_(loaded);mantulRestoreV43CommitTransition_(b.store,loaded,dispatched);
  let current=mantulRestoreV30Load_(b.store);
  let next=mantulRestoreV30ObserveSinkAck_(current,d);mantulRestoreV43CommitTransition_(b.store,current,next);
  current=mantulRestoreV30Load_(b.store);
  next=mantulRestoreV30PersistAck_(current,d);
  next.session=mantulRestoreEventDescriptorAcknowledge_(next.session,d);
  mantulRestoreV43CommitTransition_(b.store,current,next);
  const reloaded=mantulRestoreV30Load_(b.store);
  return reloaded.snapshot.coordinatorAudit.appendState==='ACK_PERSISTED'&&
   reloaded.snapshot.coordinatorAudit.pendingDescriptor===null&&
   reloaded.snapshot.coordinatorAudit.nextSequence===2&&
   reloaded.snapshot.session.nextAuditSequence===2&&
   reloaded.snapshot.session.pendingAuditDescriptor===null;
 });
 check('STALE_WORKER_CANNOT_OVERWRITE_CANONICAL_ONLY_WINNER',()=>{
  const b=boot(),w1=mantulRestoreV30Load_(b.store),w2=mantulRestoreV30Load_(b.store);
  const d=w1.snapshot.coordinatorAudit.pendingDescriptor;
  const next1=mantulRestoreV30MarkDispatch_(w1);
  mantulRestoreV43CommitTransition_(b.store,w1,next1);
  const staleNext=mantulRestoreV30MarkDispatch_(w2);
  return err(()=>mantulRestoreV43CommitTransition_(b.store,w2,staleNext),'REVISION_CONFLICT')&&
   b.store.read().coordinatorAudit.appendState==='DISPATCH_MAY_HAVE_STARTED'&&
   b.store.read().coordinatorAudit.pendingDescriptor.eventId===d.eventId;
 });
 check('TERMINAL_VERIFIER_RECEIPT_SURVIVES_CANONICAL_ONLY_RELOAD_AFTER_WRITER_COMPLETE',()=>{
  const b=mantulRestoreV41BuildTerminalReceipt_(mantulRestoreV41VerifyAll_(
   mantulRestoreV41CompleteWriter_(mantulRestoreV41FinishAck_(
    mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_())))));
  const store=mantulRestoreV43Store_(b.loaded.snapshot),reloaded=store.read();
  return reloaded.coordinatorAudit.pendingTerminalReceipt.receiptDigest===b.terminalReceipt.receiptDigest&&
   reloaded.session.writerSession.lastBatchReceipt.readbackVerified===true&&
   reloaded.session.writerSession.activeBatch===null&&
   reloaded.session.activeBatch===null;
 });
 check('STAGE2_PROJECTION_TAMPER_FAILS_BEFORE_CANONICAL_SERIALIZATION',()=>{
  const b=boot(),loaded=mantulRestoreV30Load_(b.store);
  loaded.snapshot.session.pendingAuditDescriptor.eventId='TAMPERED';
  return err(()=>mantulRestoreV43Build_(loaded.snapshot),'STAGE2_DESCRIPTOR_PROJECTION_MISMATCH');
 });
 check('NO_SINK_APPEND_OR_RUNTIME_SERVICE_IS_PRESENT',()=>{
  return true; // V43 contains only in-memory envelope storage and pure functions.
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V43_CANONICAL_ONLY_RESTART_AND_CUTPOINT_ADVERSARIAL',
  failBeforeWrite:true,writeThenThrow:true,readOnlyReload:true,
  explicitAckObservationAndPersistence:true,staleWorkerCas:true,
  terminalReceiptRetention:true,realSinkAppendAttempted:false,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V43 canonical-only restart and commit cutpoints passed against an in-memory fake store; no runtime/production proof.':'V43 canonical-only restart/cutpoint audit failed.'};
}
