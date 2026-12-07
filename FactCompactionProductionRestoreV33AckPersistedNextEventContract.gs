/**
 * MANTUL RESTORE V33 — ACK-PERSISTED NEXT-EVENT LIFECYCLE
 * Fake-only composition of V30 coordinator transitions, actual Stage2
 * descriptor prepare/ack/rebuild, and actual persistence envelope helpers.
 */
function mantulRestoreV33Fail_(c){throw new Error('MANTUL_RESTORE_V33_'+c);}
function mantulRestoreV33Initial_(){
 const s=mantulRestoreV30Initial_('V33-OP');
 s.session.operationId='V33-OP';
 s.session.nextAuditSequence=1;
 s.session.pendingAuditDescriptor=null;
 return s;
}
function mantulRestoreV33Stage2Input_(type,batchKey){
 return {eventType:type,actor:'restore.operator@example.invalid',
  occurredAt:1796680000000,
  payload:{batchKey:batchKey,phase:type,source:'V33_FAKE_CONTRACT'}};
}
function mantulRestoreV33PrepareDescriptor_(loaded,type){
 const s=loaded.snapshot.session;
 const p=mantulRestoreEventDescriptorPrepare_(s,mantulRestoreV33Stage2Input_(type,s.activeBatch.batchKey));
 const d=mantulRestoreEventDescriptorClone_(p.descriptor);
 d.batchKey=s.activeBatch.batchKey;
 return {stage2Session:p.session,descriptor:d,event:p.event};
}
function mantulRestoreV33CoordinatorPrepare_(loaded,p){
 loaded.snapshot.session=p.stage2Session;
 return mantulRestoreV30Prepare_(loaded,p.descriptor);
}
function mantulRestoreV33CompleteAck_(store,loaded,d){
 let next=mantulRestoreV30MarkDispatch_(loaded);
 mantulRestoreV30Commit_(store,loaded,next);
 let current=mantulRestoreV30Load_(store);
 next=mantulRestoreV30ObserveSinkAck_(current,d);
 mantulRestoreV30Commit_(store,current,next);
 current=mantulRestoreV30Load_(store);
 next=mantulRestoreV30PersistAck_(current,d);
 next.session=mantulRestoreEventDescriptorAcknowledge_(next.session,d);
 mantulRestoreV30Commit_(store,current,next);
 return mantulRestoreV30Load_(store);
}
function mantulRestoreV33Persist_(snapshot,revision){
 return mantulRestoreBuildEnvelope_({operationId:snapshot.operationId,
  revision:revision,session:snapshot.session,workerLease:snapshot.workerLease||{
   status:'ACTIVE',workerId:'V33-FAKE',token:'V33-LEASE'},
  coordinatorAudit:snapshot.coordinatorAudit,updatedAt:1796680000000},
  mantulRestoreFakeDigest_);
}
function testMantulRestoreV33AckPersistedNextEventLifecycle(){
 let tests=0;const failures=[];
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+e.message);}};
 const err=(f,c)=>{try{f();return false;}catch(e){return e.message==='MANTUL_RESTORE_V30_'+c||
  e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_'+c||
  e.message==='MANTUL_RESTORE_CONTRACT_'+c||
  e.message==='MANTUL_RESTORE_V33_'+c;}};
 const boot=()=>{const store=mantulRestoreV30Store_(mantulRestoreV33Initial_());
  return {store,loaded:mantulRestoreV30Load_(store)};};
 const prepareFirst=(b)=>{
  const p=mantulRestoreV33PrepareDescriptor_(b.loaded,'WRITER_BATCH_STARTED');
  b.loaded.snapshot.session=p.stage2Session;
  const next=mantulRestoreV30Prepare_(b.loaded,p.descriptor);
  mantulRestoreV30Commit_(b.store,b.loaded,next);
  return {descriptor:p.descriptor,event:p.event,loaded:mantulRestoreV30Load_(b.store)};
 };
 check('FIRST_EVENT_PREPARES_FROM_EMPTY_NONE_STATE',()=>{
  const b=boot(),p=prepareFirst(b),a=b.store.read().coordinatorAudit;
  return a.appendState==='PREPARED'&&a.pendingDescriptor.eventId===p.descriptor.eventId&&
   b.store.read().session.pendingAuditDescriptor.eventId===p.descriptor.eventId;
 });
 check('SECOND_EVENT_BLOCKED_WHILE_FIRST_PENDING',()=>{
  const b=boot(),p=prepareFirst(b);
  return err(()=>mantulRestoreV33PrepareDescriptor_(p.loaded,'WRITER_BATCH_SUCCEEDED'),'SEQUENCE_OR_PENDING_STATE_INVALID');
 });
 check('ACK_PERSISTED_CLEARS_BOTH_PENDING_OWNERS',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const s=after.snapshot;
  return s.coordinatorAudit.pendingDescriptor===null&&s.coordinatorAudit.appendState==='ACK_PERSISTED'&&
   s.session.pendingAuditDescriptor===null&&s.coordinatorAudit.nextSequence===2&&
   s.session.nextAuditSequence===2;
 });
 check('LAST_ACKNOWLEDGED_RETAINED_AFTER_ACK',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const a=after.snapshot.coordinatorAudit;
  return a.lastAcknowledged.eventId===p.descriptor.eventId&&
   a.lastAcknowledged.sequence===1&&a.nextSequence===2;
 });
 check('SECOND_EVENT_PREPARES_AFTER_DURABLE_ACK_PERSISTED',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV33CoordinatorPrepare_(after,second);
  return next.coordinatorAudit.appendState==='PREPARED'&&
   next.coordinatorAudit.pendingDescriptor.eventId===second.descriptor.eventId&&
   second.descriptor.sequence===2;
 });
 check('SECOND_EVENT_DOES_NOT_OVERWRITE_LAST_ACKNOWLEDGED',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV30Prepare_(after,second.descriptor);
  return next.coordinatorAudit.lastAcknowledged.eventId===p.descriptor.eventId&&
   next.coordinatorAudit.pendingDescriptor.eventId===second.descriptor.eventId;
 });
 check('STAGE2_REBUILDS_SECOND_EVENT_AFTER_PREPARE',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV30Prepare_(after,second.descriptor);
  const rebuilt=mantulRestoreEventDescriptorRebuild_(next.session.pendingAuditDescriptor);
  return rebuilt.envelope.eventId===second.event.envelope.eventId&&
   rebuilt.envelope.sequence===2&&rebuilt.envelopeCanonical===second.event.envelopeCanonical;
 });
 check('PREPARE_SECOND_EVENT_DOES_NOT_ADVANCE_SEQUENCE',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV30Prepare_(after,second.descriptor);
  return next.coordinatorAudit.nextSequence===2&&next.session.nextAuditSequence===2;
 });
 check('OLD_EVENT_ACK_CANNOT_ACK_SECOND_PENDING_DESCRIPTOR',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV30Prepare_(after,second.descriptor);
  return err(()=>mantulRestoreV30ObserveSinkAck_({snapshot:next,observedRevision:next.revision},p.descriptor),
   'SINK_ACK_DESCRIPTOR_MISMATCH');
 });
 check('SECOND_PENDING_ENVELOPE_RELOAD_PRESERVES_BOTH_SEQUENCES',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV30Prepare_(after,second.descriptor);
  const envelope=mantulRestoreV33Persist_(next,next.revision);
  const loaded=mantulRestoreParseEnvelope_(envelope.serialized,'V33-OP',mantulRestoreFakeDigest_);
  const rebuilt=mantulRestoreEventDescriptorRebuild_(loaded.session.pendingAuditDescriptor);
  return loaded.session.nextAuditSequence===2&&rebuilt.envelope.sequence===2&&
   rebuilt.envelope.eventId===second.descriptor.eventId&&
   loaded.session.pendingAuditDescriptor.eventId===next.coordinatorAudit.pendingDescriptor.eventId;
 });
 check('STALE_REVISION_CANNOT_COMMIT_SECOND_EVENT',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const stale=after,concurrent=mantulRestoreV30Load_(b.store);
  const second=mantulRestoreV33PrepareDescriptor_(stale,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV30Prepare_(stale,second.descriptor);
  const competing=mantulRestoreV30Clone_(concurrent.snapshot);competing.revision++;
  mantulRestoreV30Commit_(b.store,concurrent,competing);
  return err(()=>mantulRestoreV30Commit_(b.store,stale,next),'REVISION_CONFLICT')&&
   b.store.read().coordinatorAudit.pendingDescriptor===null&&
   b.store.read().coordinatorAudit.lastAcknowledged.eventId===p.descriptor.eventId;
 });
 check('ACK_STATE_CANNOT_BE_REOPENED_WHEN_AMBIGUOUS',()=>{
  const b=boot(),p=prepareFirst(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const tampered=mantulRestoreV30Clone_(after.snapshot);
  tampered.coordinatorAudit.auditAmbiguous=true;
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  return err(()=>mantulRestoreV33CoordinatorPrepare_({snapshot:tampered,observedRevision:tampered.revision},second),
   'AUDIT_PENDING_BLOCKS_PREPARE');
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V33_ACK_PERSISTED_NEXT_EVENT_FAKE_COMPOSITION',
  actualStage2BuilderInvoked:true,actualStage2RebuilderInvoked:true,
  v30CoordinatorTransitionModelInvoked:true,actualPersistenceEnvelopeBuilderAndParserInvoked:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V33 ACK_PERSISTED next-event lifecycle passed fake-only composition tests.':'V33 lifecycle refinement failed; do not integrate.'};
}
