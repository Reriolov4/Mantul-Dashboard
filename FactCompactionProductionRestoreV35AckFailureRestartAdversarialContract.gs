/**
 * MANTUL RESTORE V35 — ACK FAILURE / RESTART / COMPETING WORKERS
 * Fake-only adversarial cut-point model. Uses V30 transitions, Stage2 descriptor
 * functions and the V34 envelope bridge. No operational coordinator integration.
 */
function mantulRestoreV35Fail_(code){throw new Error('MANTUL_RESTORE_V35_'+code);}
function mantulRestoreV35Store_(initial){
 let serialized=mantulRestoreV34BuildEnvelope_(initial).serialized;
 let failMode=null,commitCalls=0,appendCalls=0;
 return {
  read:()=>mantulRestoreV34LoadEnvelope_(serialized,'V33-OP'),
  serialized:()=>serialized,
  setFailMode:(mode)=>{failMode=mode;},
  append:()=>{appendCalls++;return {ok:true};},
  appendCalls:()=>appendCalls,
  commitCalls:()=>commitCalls,
  commit:(expected,next)=>{
   commitCalls++;
   const current=mantulRestoreV34LoadEnvelope_(serialized,'V33-OP');
   if(current.revision!==expected)mantulRestoreV30Fail_('REVISION_CONFLICT');
   const nextSerialized=mantulRestoreV34BuildEnvelope_(next).serialized;
   const mode=failMode;failMode=null;
   if(mode==='BEFORE_COMMIT')mantulRestoreV35Fail_('COMMIT_FAILED_BEFORE_WRITE');
   serialized=nextSerialized;
   if(mode==='AFTER_COMMIT')mantulRestoreV35Fail_('COMMIT_RESPONSE_LOST_AFTER_WRITE');
   return mantulRestoreV34LoadEnvelope_(serialized,'V33-OP');
  }
 };
}
function mantulRestoreV35Boot_(){
 const initial=mantulRestoreV33Initial_();
 return {store:mantulRestoreV35Store_(initial),loaded:null};
}
function mantulRestoreV35PrepareFirst_(store){
 const loaded=mantulRestoreV30Load_(store);
 const p=mantulRestoreV33PrepareDescriptor_(loaded,'WRITER_BATCH_STARTED');
 const next=mantulRestoreV33CoordinatorPrepare_(loaded,p);
 mantulRestoreV30Commit_(store,loaded,next);
 return {descriptor:p.descriptor,event:p.event,loaded:mantulRestoreV30Load_(store)};
}
function mantulRestoreV35DispatchAndObserve_(store,loaded,d){
 let next=mantulRestoreV30MarkDispatch_(loaded);
 mantulRestoreV30Commit_(store,loaded,next);
 let current=mantulRestoreV30Load_(store);
 next=mantulRestoreV30ObserveSinkAck_(current,d);
 mantulRestoreV30Commit_(store,current,next);
 return mantulRestoreV30Load_(store);
}
function mantulRestoreV35AckCandidate_(loaded,d){
 let next=mantulRestoreV30PersistAck_(loaded,d);
 next.session=mantulRestoreEventDescriptorAcknowledge_(next.session,d);
 return next;
}
function mantulRestoreV35RoundTrip_(store){
 const serialized=store.serialized();
 return mantulRestoreV34LoadEnvelope_(serialized,'V33-OP');
}
function testMantulRestoreV35AckFailureRestartAdversarial(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return e.message==='MANTUL_RESTORE_V30_'+code||e.message==='MANTUL_RESTORE_V35_'+code||e.message==='MANTUL_RESTORE_V34_'+code||e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_'+code;}};
 const pendingAckState=()=>{
  const b=mantulRestoreV35Boot_(),p=mantulRestoreV35PrepareFirst_(b.store);
  const observed=mantulRestoreV35DispatchAndObserve_(b.store,p.loaded,p.descriptor);
  return {store:b.store,descriptor:p.descriptor,loaded:observed};
 };
 check('SINK_ACK_OBSERVED_METADATA_ACK_FAIL_BEFORE_COMMIT_RELOADS_PENDING_AND_BLOCKS_EVENT_2',()=>{
  const x=pendingAckState(),before=x.store.serialized();
  const candidate=mantulRestoreV35AckCandidate_(x.loaded,x.descriptor);
  x.store.setFailMode('BEFORE_COMMIT');
  if(!err(()=>mantulRestoreV30Commit_(x.store,x.loaded,candidate),'COMMIT_FAILED_BEFORE_WRITE'))return false;
  const reloaded=mantulRestoreV35RoundTrip_(x.store);
  const token={snapshot:reloaded,observedRevision:reloaded.revision,operationId:reloaded.operationId};
  return x.store.serialized()===before&&reloaded.coordinatorAudit.appendState==='SINK_ACK_OBSERVED'&&
   reloaded.coordinatorAudit.pendingDescriptor.eventId===x.descriptor.eventId&&
   reloaded.session.pendingAuditDescriptor.eventId===x.descriptor.eventId&&
   reloaded.coordinatorAudit.nextSequence===1&&
   err(()=>mantulRestoreV33PrepareDescriptor_(token,'WRITER_BATCH_STARTED'),'SEQUENCE_OR_PENDING_STATE_INVALID');
 });
 check('ACK_COMMIT_RESPONSE_LOST_AFTER_WRITE_RELOAD_PROVES_DURABLE_ACK_WITHOUT_REAPPEND',()=>{
  const x=pendingAckState(),candidate=mantulRestoreV35AckCandidate_(x.loaded,x.descriptor);
  x.store.setFailMode('AFTER_COMMIT');
  if(!err(()=>mantulRestoreV30Commit_(x.store,x.loaded,candidate),'COMMIT_RESPONSE_LOST_AFTER_WRITE'))return false;
  const reloaded=mantulRestoreV35RoundTrip_(x.store);
  const token={snapshot:reloaded,observedRevision:reloaded.revision,operationId:reloaded.operationId};
  const second=mantulRestoreV33PrepareDescriptor_(token,'WRITER_BATCH_STARTED');
  return reloaded.coordinatorAudit.appendState==='ACK_PERSISTED'&&
   reloaded.coordinatorAudit.pendingDescriptor===null&&
   reloaded.session.pendingAuditDescriptor===null&&
   reloaded.coordinatorAudit.lastAcknowledged.eventId===x.descriptor.eventId&&
   reloaded.coordinatorAudit.nextSequence===2&&reloaded.session.nextAuditSequence===2&&
   second.descriptor.sequence===2&&second.descriptor.eventId!==x.descriptor.eventId&&
   x.store.appendCalls()===0;
 });
 check('RESTART_BEFORE_DISPATCH_REUSES_IMMUTABLE_PENDING_DESCRIPTOR_AND_DOES_NOT_APPEND',()=>{
  const b=mantulRestoreV35Boot_(),p=mantulRestoreV35PrepareFirst_(b.store);
  const r=mantulRestoreV35RoundTrip_(b.store);
  const rebuilt=mantulRestoreEventDescriptorRebuild_(r.session.pendingAuditDescriptor);
  const token={snapshot:r,observedRevision:r.revision,operationId:r.operationId};
  return rebuilt.envelope.eventId===p.descriptor.eventId&&
   r.coordinatorAudit.pendingDescriptor.eventId===p.descriptor.eventId&&
   r.coordinatorAudit.appendState==='PREPARED'&&
   err(()=>mantulRestoreV33PrepareDescriptor_(token,'WRITER_BATCH_SUCCEEDED'),'SEQUENCE_OR_PENDING_STATE_INVALID')&&
   b.store.appendCalls()===0;
 });
 check('RESTART_AFTER_DISPATCH_BEFORE_ACK_REMAINS_AMBIGUOUS_AND_BLOCKED',()=>{
  const b=mantulRestoreV35Boot_(),p=mantulRestoreV35PrepareFirst_(b.store);
  let next=mantulRestoreV30MarkDispatch_(p.loaded);
  mantulRestoreV30Commit_(b.store,p.loaded,next);
  const r=mantulRestoreV35RoundTrip_(b.store);
  const token={snapshot:r,observedRevision:r.revision,operationId:r.operationId};
  return r.coordinatorAudit.auditAmbiguous===true&&
   r.coordinatorAudit.appendState==='DISPATCH_MAY_HAVE_STARTED'&&
   r.coordinatorAudit.pendingDescriptor.eventId===p.descriptor.eventId&&
   err(()=>mantulRestoreV33PrepareDescriptor_(token,'WRITER_BATCH_STARTED'),'SEQUENCE_OR_PENDING_STATE_INVALID')&&
   b.store.appendCalls()===0;
 });
 check('READ_ONLY_RECONCILIATION_CANDIDATE_CANNOT_ACK_OR_CHANGE_DURABLE_STATE',()=>{
  const x=pendingAckState(),before=x.store.serialized();
  const candidate=mantulRestoreV30RecordReconciliation_(x.loaded,x.descriptor,true);
  const rebuilt=mantulRestoreEventDescriptorRebuild_(x.loaded.snapshot.session.pendingAuditDescriptor);
  const after=mantulRestoreV35RoundTrip_(x.store);
  return candidate.coordinatorAudit.appendState==='RECONCILIATION_EXACT'&&
   candidate.coordinatorAudit.pendingDescriptor.eventId===x.descriptor.eventId&&
   rebuilt.envelope.eventId===x.descriptor.eventId&&
   x.store.serialized()===before&&after.coordinatorAudit.appendState==='SINK_ACK_OBSERVED'&&
   after.coordinatorAudit.lastAcknowledged===null&&x.store.appendCalls()===0;
 });
 check('RECONCILIATION_EXACT_RELOAD_STILL_REQUIRES_EXPLICIT_ACK_PERSIST',()=>{
  const x=pendingAckState();
  const candidate=mantulRestoreV30RecordReconciliation_(x.loaded,x.descriptor,true);
  const token={snapshot:candidate,observedRevision:candidate.revision,operationId:candidate.operationId};
  if(!err(()=>mantulRestoreV30PersistAck_(token,x.descriptor),'ACK_PERSISTENCE_PRECONDITION'))return false;
  const explicitAck=mantulRestoreV30ObserveSinkAck_(token,x.descriptor);
  const ack=mantulRestoreV30PersistAck_({snapshot:explicitAck,observedRevision:explicitAck.revision,operationId:explicitAck.operationId},x.descriptor);
  ack.session=mantulRestoreEventDescriptorAcknowledge_(ack.session,x.descriptor);
  const round=mantulRestoreV34LoadEnvelope_(mantulRestoreV34BuildEnvelope_(ack).serialized,'V33-OP');
  return candidate.coordinatorAudit.auditAmbiguous===true&&
   candidate.coordinatorAudit.appendState==='RECONCILIATION_EXACT'&&
   round.coordinatorAudit.appendState==='ACK_PERSISTED'&&
   round.coordinatorAudit.lastAcknowledged.eventId===x.descriptor.eventId&&
   round.coordinatorAudit.nextSequence===2&&round.session.nextAuditSequence===2;
 });
 check('TWO_WORKERS_SAME_REVISION_ONLY_ONE_NEXT_EVENT_COMMIT_WINS',()=>{
  const x=pendingAckState(),candidate=mantulRestoreV35AckCandidate_(x.loaded,x.descriptor);
  mantulRestoreV30Commit_(x.store,x.loaded,candidate);
  const workerA=mantulRestoreV30Load_(x.store),workerB=mantulRestoreV30Load_(x.store);
  const pA=mantulRestoreV33PrepareDescriptor_(workerA,'WRITER_BATCH_STARTED');
  const pB=mantulRestoreV33PrepareDescriptor_(workerB,'WRITER_BATCH_STARTED');
  const nextA=mantulRestoreV33CoordinatorPrepare_(workerA,pA);
  const nextB=mantulRestoreV33CoordinatorPrepare_(workerB,pB);
  mantulRestoreV30Commit_(x.store,workerA,nextA);
  const staleRejected=err(()=>mantulRestoreV30Commit_(x.store,workerB,nextB),'REVISION_CONFLICT');
  const final=mantulRestoreV35RoundTrip_(x.store);
  return staleRejected&&final.coordinatorAudit.pendingDescriptor.eventId===pA.descriptor.eventId&&
   final.session.pendingAuditDescriptor.eventId===pA.descriptor.eventId&&
   final.coordinatorAudit.nextSequence===2&&final.session.nextAuditSequence===2&&
   final.coordinatorAudit.lastAcknowledged.eventId===x.descriptor.eventId&&
   pA.descriptor.eventId===pB.descriptor.eventId&&pA.descriptor.envelopeCanonical===pB.descriptor.envelopeCanonical;
 });
 check('STALE_WORKER_CANNOT_REPLACE_PENDING_DESCRIPTOR_AFTER_WINNER_PREPARE',()=>{
  const x=pendingAckState(),ack=mantulRestoreV35AckCandidate_(x.loaded,x.descriptor);
  mantulRestoreV30Commit_(x.store,x.loaded,ack);
  const a=mantulRestoreV30Load_(x.store),b=mantulRestoreV30Load_(x.store);
  const pa=mantulRestoreV33PrepareDescriptor_(a,'WRITER_BATCH_STARTED');
  const pb=mantulRestoreV33PrepareDescriptor_(b,'WRITER_BATCH_STARTED');
  mantulRestoreV30Commit_(x.store,a,mantulRestoreV33CoordinatorPrepare_(a,pa));
  const before=mantulRestoreV35RoundTrip_(x.store);
  const rejected=err(()=>mantulRestoreV30Commit_(x.store,b,mantulRestoreV33CoordinatorPrepare_(b,pb)),'REVISION_CONFLICT');
  const after=mantulRestoreV35RoundTrip_(x.store);
  return rejected&&before.coordinatorAudit.pendingDescriptor.eventId===after.coordinatorAudit.pendingDescriptor.eventId&&
   after.coordinatorAudit.pendingDescriptor.eventId===pa.descriptor.eventId&&
   after.coordinatorAudit.nextSequence===2&&after.coordinatorAudit.lastAcknowledged.eventId===x.descriptor.eventId;
 });
 check('NO_AUTOMATIC_RETRY_ON_ANY_UNKNOWN_OR_PENDING_RECOVERY_PATH',()=>{
  const x=pendingAckState(),before=x.store.serialized();
  const candidate=mantulRestoreV30RecordReconciliation_(x.loaded,x.descriptor,false);
  return candidate.coordinatorAudit.auditAmbiguous===true&&
   x.store.serialized()===before&&x.store.appendCalls()===0&&
   x.store.commitCalls()===3;
 });
 check('V34_ENVELOPE_RELOAD_REJECTS_TAMPERED_CROSS_OWNER_SEQUENCE',()=>{
  const x=pendingAckState(),r=mantulRestoreV35RoundTrip_(x.store);
  r.session.nextAuditSequence=77;
  return err(()=>mantulRestoreV34BuildEnvelope_(r),'SEQUENCE_OWNER_MISMATCH');
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V35_FAKE_ONLY_ACK_FAILURE_RESTART_AND_TWO_WORKER_CUTPOINTS',
  actualStage2DescriptorBuilderAndRebuilderInvoked:true,
  actualStage2DescriptorAcknowledgerInvoked:true,
  actualPersistenceEnvelopeBuilderAndParserInvoked:true,
  v30CoordinatorTransitionModelInvoked:true,
  fakeSerializedPersistenceStore:true,twoWorkerSameRevisionRaceSimulated:true,
  readOnlyReconciliationDoesNotCommitOrAppend:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,realSinkCreated:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V35 ACK failure, restart, read-only recovery and two-worker fake cut-points passed; operational integration remains unauthorized.':'V35 adversarial fake cut-point contract failed; do not integrate.'};
}
