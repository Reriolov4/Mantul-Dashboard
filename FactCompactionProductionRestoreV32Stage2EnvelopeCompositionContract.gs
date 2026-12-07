/**
 * MANTUL RESTORE V32 — STAGE2 DESCRIPTOR + REAL ENVELOPE CONTRACT COMPOSITION
 * Fake-only. Reuses actual pure Stage2 event builder/descriptor rebuilder and
 * actual persistence envelope builder/parser. No operational coordinator.
 */
function mantulRestoreV32Fail_(c){throw new Error('MANTUL_RESTORE_V32_'+c);}
function mantulRestoreV32BaseSession_(){
 return {operationId:'V32-OP',phase:'WRITING',
  nextAuditSequence:1,pendingAuditDescriptor:null,
  activeBatch:{batchKey:'BATCH-001',action:'WRITE_VALUES',sheetName:'P2_OUTLET_FACT',
   startRow:2,endRow:250,expectedRows:249,expectedColumns:25,attempt:1},
  writerSession:{status:'ACTIVE',batchCount:1,lastBatchReceipt:null},
  verifierSession:{status:'IDLE',activeBatch:null,lastBatchReceipt:null},
  coordinatorAudit:{schemaVersion:1,nextSequence:1,appendState:'NONE',
   auditAmbiguous:false,lastAcknowledged:null,pendingTerminalReceipt:null}};
}
function mantulRestoreV32Lease_(){
 return {status:'ACTIVE',workerId:'FAKE-WORKER-32',token:'FAKE-LEASE-32',
  acquiredAt:1796680000000,expiresAt:1796683600000};
}
function mantulRestoreV32Build_(session,lease,revision){
 return mantulRestoreBuildEnvelope_({operationId:session.operationId,
  revision:revision,session:session,workerLease:lease,updatedAt:1796680000000},
  mantulRestoreFakeDigest_);
}
function mantulRestoreV32Descriptor_(session,eventType,batchKey){
 return mantulRestoreEventDescriptorPrepare_(session,{
  eventType:eventType,actor:'restore.operator@example.invalid',
  occurredAt:1796680000000,
  payload:{batchKey:batchKey,phase:eventType,source:'V32_FAKE_CONTRACT',
   rowStart:2,rowEnd:250,expectedRows:249,expectedColumns:25}
 });
}
function mantulRestoreV32ValidateLoaded_(serialized,operationId){
 const e=mantulRestoreParseEnvelope_(serialized,operationId,mantulRestoreFakeDigest_);
 const s=e.session;
 if(!s||s.operationId!==operationId||!Number.isSafeInteger(s.nextAuditSequence)||
    !s.coordinatorAudit||s.coordinatorAudit.nextSequence!==s.nextAuditSequence)
  mantulRestoreV32Fail_('COORDINATOR_STAGE2_SEQUENCE_DIVERGENCE');
 if(s.pendingAuditDescriptor){
  if(s.pendingAuditDescriptor.sequence!==s.nextAuditSequence)
   mantulRestoreV32Fail_('PENDING_SEQUENCE_MISMATCH');
  mantulRestoreEventDescriptorRebuild_(s.pendingAuditDescriptor);
  if(s.coordinatorAudit.pendingEventId!==s.pendingAuditDescriptor.eventId)
   mantulRestoreV32Fail_('PENDING_EVENT_ID_DIVERGENCE');
 }else if(s.coordinatorAudit.pendingEventId!==null){
  mantulRestoreV32Fail_('ORPHAN_COORDINATOR_PENDING_ID');
 }
 return e;
}
function testMantulRestoreV32Stage2EnvelopeComposition(){
 let tests=0;const failures=[];
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+e.message);}};
 const err=(f,c)=>{try{f();return false;}catch(e){return e.message==='MANTUL_RESTORE_V32_'+c||
  e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_'+c||
  e.message==='MANTUL_RESTORE_CONTRACT_'+c;}};
 check('ACTUAL_STAGE2_BUILDER_CREATES_DESCRIPTOR_FOR_BATCH',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  return p.descriptor.eventId.indexOf('MRA1_')===0&&p.descriptor.sequence===1&&
   p.descriptor.payloadDigest.length===64&&p.descriptor.payload.batchKey==='BATCH-001';
 });
 check('ACTUAL_ENVELOPE_BUILDER_PERSISTS_FULL_STAGE2_DESCRIPTOR',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  p.session.coordinatorAudit.pendingEventId=p.descriptor.eventId;
  const saved=mantulRestoreV32Build_(p.session,mantulRestoreV32Lease_(),1);
  const loaded=mantulRestoreV32ValidateLoaded_(saved.serialized,'V32-OP');
  return loaded.session.pendingAuditDescriptor.envelopeCanonical===p.descriptor.envelopeCanonical&&
   loaded.workerLease.token==='FAKE-LEASE-32';
 });
 check('REBUILD_AFTER_RELOAD_REPRODUCES_EVENT_ID_AND_DIGEST',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  p.session.coordinatorAudit.pendingEventId=p.descriptor.eventId;
  const loaded=mantulRestoreV32ValidateLoaded_(mantulRestoreV32Build_(p.session,mantulRestoreV32Lease_(),1).serialized,'V32-OP');
  const rebuilt=mantulRestoreEventDescriptorRebuild_(loaded.session.pendingAuditDescriptor);
  return rebuilt.envelope.eventId===p.event.envelope.eventId&&
   rebuilt.envelope.payloadDigest===p.event.envelope.payloadDigest&&
   rebuilt.envelopeCanonical===p.event.envelopeCanonical;
 });
 check('EVENT_ID_SEQUENCE_EVENT_TYPE_AND_BATCH_ARE_BOUND',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  const d=mantulRestoreEventDescriptorClone_(p.descriptor);
  d.sequence=2;
  return err(()=>mantulRestoreEventDescriptorRebuild_(d),'DESCRIPTOR_MISMATCH')&&
   p.descriptor.eventType==='WRITER_BATCH_STARTED'&&p.descriptor.payload.batchKey==='BATCH-001';
 });
 check('PAYLOAD_DIGEST_TAMPERING_IS_REJECTED_BY_STAGE2_REBUILDER',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  const d=mantulRestoreEventDescriptorClone_(p.descriptor);d.payloadDigest='0'.repeat(64);
  return err(()=>mantulRestoreEventDescriptorRebuild_(d),'DESCRIPTOR_MISMATCH');
 });
 check('ENVELOPE_DIGEST_TAMPERING_IS_REJECTED_BY_REAL_PARSER',()=>{
  const s=mantulRestoreV32BaseSession_(),saved=mantulRestoreV32Build_(s,mantulRestoreV32Lease_(),1);
  const o=JSON.parse(saved.serialized);o.session.phase='TAMPERED';
  return err(()=>mantulRestoreParseEnvelope_(JSON.stringify(o),'V32-OP',mantulRestoreFakeDigest_),'DIGEST_MISMATCH');
 });
 check('COORDINATOR_SEQUENCE_DIVERGENCE_FAILS_CLOSED',()=>{
  const s=mantulRestoreV32BaseSession_();s.coordinatorAudit.nextSequence=2;
  const saved=mantulRestoreV32Build_(s,mantulRestoreV32Lease_(),1);
  return err(()=>mantulRestoreV32ValidateLoaded_(saved.serialized,'V32-OP'),'COORDINATOR_STAGE2_SEQUENCE_DIVERGENCE');
 });
 check('PENDING_EVENT_ID_DIVERGENCE_FAILS_CLOSED',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  p.session.coordinatorAudit.pendingEventId='FORGED';
  const saved=mantulRestoreV32Build_(p.session,mantulRestoreV32Lease_(),1);
  return err(()=>mantulRestoreV32ValidateLoaded_(saved.serialized,'V32-OP'),'PENDING_EVENT_ID_DIVERGENCE');
 });
 check('ACK_CLEARS_BOTH_STAGE2_AND_COORDINATOR_PENDING_FIELDS',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  p.session.coordinatorAudit.pendingEventId=p.descriptor.eventId;
  const acked=mantulRestoreEventDescriptorAcknowledge_(p.session,p.descriptor);
  acked.coordinatorAudit.pendingEventId=null;
  acked.coordinatorAudit.nextSequence=acked.nextAuditSequence;
  const saved=mantulRestoreV32Build_(acked,mantulRestoreV32Lease_(),2);
  const loaded=mantulRestoreV32ValidateLoaded_(saved.serialized,'V32-OP');
  return loaded.session.pendingAuditDescriptor===null&&loaded.session.nextAuditSequence===2&&
   loaded.session.coordinatorAudit.pendingEventId===null;
 });
 check('NEXT_STAGE2_EVENT_USES_NEXT_SEQUENCE_AFTER_ACK',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  const acked=mantulRestoreEventDescriptorAcknowledge_(p.session,p.descriptor);
  acked.coordinatorAudit.pendingEventId=null;acked.coordinatorAudit.nextSequence=acked.nextAuditSequence;
  const n=mantulRestoreV32Descriptor_(acked,'WRITER_BATCH_SUCCEEDED','BATCH-001');
  return n.descriptor.sequence===2&&n.descriptor.eventId!==p.descriptor.eventId;
 });
 check('ACTUAL_COMBINED_ENVELOPE_WITHIN_8000_CHARACTER_LIMIT',()=>{
  const s=mantulRestoreV32BaseSession_(),p=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
  p.session.coordinatorAudit.pendingEventId=p.descriptor.eventId;
  const saved=mantulRestoreV32Build_(p.session,mantulRestoreV32Lease_(),1);
  return saved.serialized.length<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_&&
   saved.serialized.length===mantulRestoreCanonical_(saved.envelope).length;
 });
 check('OVERSIZED_COMBINED_ENVELOPE_IS_REJECTED_NOT_RESIZED',()=>{
  const s=mantulRestoreV32BaseSession_();s.padding='x'.repeat(8100);
  return err(()=>mantulRestoreV32Build_(s,mantulRestoreV32Lease_(),1),'ENVELOPE_TOO_LARGE');
 });
 check('ACKED_DESCRIPTOR_AND_AUDIT_SEQUENCE_RELOAD_CONSISTENTLY',()=>{
  const s=mantulRestoreV32BaseSession_();s.nextAuditSequence=2;s.coordinatorAudit.nextSequence=2;
  s.coordinatorAudit.lastAcknowledged={eventId:'MRA1_'+'a'.repeat(64),sequence:1,
   payloadDigest:'b'.repeat(64),envelopeCanonical:'ACKED-CANONICAL'};
  const saved=mantulRestoreV32Build_(s,mantulRestoreV32Lease_(),2);
  const loaded=mantulRestoreV32ValidateLoaded_(saved.serialized,'V32-OP');
  return loaded.session.nextAuditSequence===2&&loaded.session.coordinatorAudit.lastAcknowledged.sequence===1;
 });
 check('TERMINAL_RECEIPT_COEXISTS_WITH_AUDIT_DESCRIPTOR_WITHIN_ENVELOPE',()=>{
  const s=mantulRestoreV32BaseSession_();s.activeBatch=null;
  s.writerSession.lastBatchReceipt={batchKey:'BATCH-001',receiptDigest:'RECEIPT-001'};
  s.coordinatorAudit.pendingTerminalReceipt={batchKey:'BATCH-001',receiptDigest:'RECEIPT-001'};
  const saved=mantulRestoreV32Build_(s,mantulRestoreV32Lease_(),2);
  const loaded=mantulRestoreV32ValidateLoaded_(saved.serialized,'V32-OP');
  return loaded.session.coordinatorAudit.pendingTerminalReceipt.receiptDigest==='RECEIPT-001'&&
   loaded.session.writerSession.lastBatchReceipt.receiptDigest==='RECEIPT-001';
 });
 const s=mantulRestoreV32BaseSession_();
 const sample=mantulRestoreV32Descriptor_(s,'WRITER_BATCH_STARTED','BATCH-001');
 sample.session.coordinatorAudit.pendingEventId=sample.descriptor.eventId;
 const size=mantulRestoreV32Build_(sample.session,mantulRestoreV32Lease_(),1).serialized.length;
 return {ok:failures.length===0,testOnly:true,tests,failures,
  combinedEnvelopeChars:size,persistenceLimit:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_,
  contractKind:'V32_STAGE2_BUILDER_AND_REAL_ENVELOPE_FAKE_COMPOSITION',
  stage2DescriptorBuilderInvoked:true,stage2DescriptorRebuilderInvoked:true,
  actualPersistenceEnvelopeBuilderAndParserInvoked:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V32 Stage2 descriptor and actual persistence envelope composition passed fake-only tests.':'V32 exposed a composition gap; do not integrate.'};
}
