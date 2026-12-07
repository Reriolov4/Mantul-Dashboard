/**
 * MANTUL RESTORE V25 — ACTUAL COORDINATOR + DURABLE VERIFIER RECEIPT
 *
 * Fake-only composition. Invokes the actual pure cross-layer verifier
 * coordinator, V24 receipt contract, Stage 2 descriptor lifecycle, and
 * in-memory fake persistence/reconciliation sink. No runtime adapter.
 */
function mantulRestoreV25Fail_(code){throw new Error('MANTUL_RESTORE_V25_'+code);}
function mantulRestoreV25InstallBridge_(f,opts){
 const o=opts||{};
 f.v25Sink=mantulAuditReconFakeSink_();
 f.v25Clock=8000;
 f.v25Events=[];
 f.v25OriginalAudit=mantulProdRestoreCrossLayerAudit_;
 mantulProdRestoreCrossLayerAudit_=function(fixture,phase,batchKey){
  if(fixture!==f)mantulRestoreV25Fail_('FIXTURE_MISMATCH');
  const v=f.coordinator.verifierSession;
  if(!v)mantulRestoreV25Fail_('VERIFY_SESSION_MISSING');
  let eventType,payload;
  if(phase==='VERIFY_STARTED'){
   if(!v.activeBatch||v.activeBatch.batchKey!==batchKey)
    mantulRestoreV25Fail_('STARTED_BATCH_NOT_ACTIVE');
   const pending=mantulRestoreV24BuildPendingReceipt_(v,v.activeBatch,f.v25Clock++);
   f.coordinator.verifierSession=pending.session;
   // Pending batch identity is durably saved before Stage 2 dispatch or compare.
   mantulProdRestoreCrossLayerPersist_(f,f.v25Clock++);
   payload={operationId:v.operationId,verifySessionId:v.verifySessionId,
    batchKey:pending.receipt.batchKey,batch:pending.receipt.batch,
    batchDigest:pending.receipt.batchDigest,outcome:'STARTED'};
   eventType='VERIFY_BATCH_STARTED';
  }else if(phase==='VERIFY_SUCCEEDED'||phase==='VERIFY_MISMATCH'){
   if(v.activeBatch!==null||!v.pendingBatchReceipt)
    mantulRestoreV25Fail_('TERMINAL_PENDING_RECEIPT_MISSING');
   const finalized=mantulRestoreV24FinalizeReceipt_(v,{
    ok:phase==='VERIFY_SUCCEEDED',session:v,
    mismatch:phase==='VERIFY_MISMATCH'?v.mismatch:null
   },f.v25Clock++);
   f.coordinator.verifierSession=finalized.session;
   // Persist terminal batch identity before creating/dispatching its audit event.
   mantulProdRestoreCrossLayerPersist_(f,f.v25Clock++);
   payload=mantulRestoreV24TerminalEventPayload_(f.coordinator.verifierSession);
   eventType=phase==='VERIFY_SUCCEEDED'?'VERIFY_BATCH_SUCCEEDED':'VERIFY_BATCH_MISMATCH';
   if(o.ambiguousTerminalAppendOnce&&f.v25Events.every(x=>x.eventType!=='VERIFY_BATCH_SUCCEEDED'&&x.eventType!=='VERIFY_BATCH_MISMATCH'))
    f.v25Sink.state.failAppendAfter=true;
   if(o.failTerminalReceiptPersistBeforeApplyOnce&&!o._terminalPersistInjected){
    o._terminalPersistInjected=true;f.store.state.failBeforeWrite=true;
   }
  }else{
   mantulRestoreV25Fail_('PHASE_NOT_MAPPED_'+phase);
  }
  const prepared=mantulRestoreEventDescriptorPrepare_(f.coordinator,{
   eventType:eventType,actor:'restore-worker@example.invalid',
   occurredAt:f.v25Clock++,payload:payload
  });
  f.coordinator=prepared.session;
  // Persist exact immutable Stage 2 descriptor before append dispatch.
  mantulProdRestoreCrossLayerPersist_(f,f.v25Clock++);
  if(o.ambiguousStartedAppendOnce&&eventType==='VERIFY_BATCH_STARTED'&&
    !o._startedAppendInjected){o._startedAppendInjected=true;f.v25Sink.state.failAppendAfter=true;}
  const result=mantulAuditReconAppendOnce_(f.v25Sink,prepared.event,mantulAuditReconFakeDigest_);
  f.v25Events.push({eventType:eventType,eventId:prepared.descriptor.eventId,
   sequence:prepared.descriptor.sequence,status:result.status,
   payload:prepared.descriptor.payload});
  if(result.acknowledged!==true||
    (result.status!=='ACKNOWLEDGED'&&result.status!=='ALREADY_RECORDED_EXACT'))
   mantulRestoreV25Fail_('APPEND_NOT_ACKNOWLEDGED_'+result.status);
  f.coordinator=mantulRestoreEventDescriptorAcknowledge_(f.coordinator,prepared.descriptor);
  // Sequence advances only after explicit ACK and is itself persisted.
  mantulProdRestoreCrossLayerPersist_(f,f.v25Clock++);
  return {ok:true,eventId:prepared.descriptor.eventId,sequence:prepared.descriptor.sequence};
 };
}
function mantulRestoreV25RestoreBridge_(f){
 if(f&&f.v25OriginalAudit)mantulProdRestoreCrossLayerAudit_=f.v25OriginalAudit;
}
function mantulRestoreV25WriterReadyFixture_(){
 const f=mantulProdRestoreCrossLayerBuildFixture_();
 const w=mantulProdRestoreCrossLayerRunWriter_(f);
 if(!w.ok)mantulRestoreV25Fail_('LEGACY_WRITER_FIXTURE_FAILED_'+w.stoppedAt);
 f.coordinator.nextAuditSequence=1;
 f.coordinator.pendingAuditDescriptor=null;
 return f;
}
function testMantulRestoreV25ActualCoordinatorDurableVerifierReceipt(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 check('ACTUAL_VERIFIER_COORDINATOR_SUCCESS_USES_DURABLE_TERMINAL_RECEIPTS',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f);
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const starts=f.v25Events.filter(x=>x.eventType==='VERIFY_BATCH_STARTED');
   const ends=f.v25Events.filter(x=>x.eventType==='VERIFY_BATCH_SUCCEEDED');
   return v.ok&&f.coordinator.verifierSession.phase==='VERIFIED'&&starts.length>0&&
    ends.length===starts.length&&ends.every(x=>x.payload.receiptDigest&&x.payload.batchDigest&&
     x.payload.outcome==='VERIFIED')&&f.coordinator.pendingAuditDescriptor===null&&
    f.coordinator.nextAuditSequence===f.v25Events.length+1&&
    f.v25Events.every((x,i)=>x.sequence===i+1)&&
    f.v25Sink.state.rows.length===f.v25Events.length;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('ACTUAL_VERIFIER_MISMATCH_EVENT_BINDS_CANONICAL_EVIDENCE_AND_STAYS_BLOCKED',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f);
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f,{mismatchAfterWrite:true});
   const e=f.v25Events.find(x=>x.eventType==='VERIFY_BATCH_MISMATCH');
   const d=mantulProdRestoreCrossLayerCoordinateRecovery_(f.coordinator,mantulProdRestoreCrossLayerEvidence_(f));
   return !v.ok&&v.stoppedAt==='VERIFY_MISMATCH'&&e&&e.payload.outcome==='MISMATCH'&&
    e.payload.mismatchDigest&&e.payload.receiptDigest&&
    f.coordinator.verifierSession.phase==='RECOVERY_REQUIRED'&&d.ok===false&&
    d.blockers.indexOf('CELL_MISMATCH')>=0&&
    f.coordinator.verifierSession.lastBatchReceipt.mismatchCanonical===
     mantulRestoreV24Canonical_(f.coordinator.verifierSession.mismatch);
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('STARTED_APPEND_AMBIGUITY_PERSISTS_RECEIPT_DESCRIPTOR_AND_BLOCKS_COMPARE',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f,{ambiguousStartedAppendOnce:true});
  try{
   const before=f.rangeIO,v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   const d=p.session.pendingAuditDescriptor,r=p.session.verifierSession.pendingBatchReceipt;
   if(v.ok||v.stoppedAt!=='VERIFY_STARTED_AUDIT'||f.rangeIO!==before||!d||!r)return false;
   const event=mantulRestoreEventDescriptorRebuild_(d),calls=f.v25Sink.state.appendCalls;
   const recon=mantulAuditReconReadOnly_(f.v25Sink,event,mantulAuditReconFakeDigest_);
   return recon.status==='ALREADY_RECORDED_EXACT'&&recon.acknowledged===true&&
    f.v25Sink.state.appendCalls===calls&&p.session.nextAuditSequence===d.sequence&&
    p.session.auditAmbiguous===true&&r.batchKey===p.session.verifierSession.activeBatch.batchKey;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('TERMINAL_APPEND_AMBIGUITY_PERSISTS_TERMINAL_RECEIPT_AND_RECONCILES_READ_ONLY',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f,{ambiguousTerminalAppendOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   const d=p.session.pendingAuditDescriptor,r=p.session.verifierSession.lastBatchReceipt;
   if(v.ok||v.stoppedAt!=='VERIFY_TERMINAL_AUDIT'||!d||!r||
    r.batchKey!==d.payload.batchKey||p.session.nextAuditSequence!==d.sequence)return false;
   const event=mantulRestoreEventDescriptorRebuild_(d),calls=f.v25Sink.state.appendCalls;
   const recon=mantulAuditReconReadOnly_(f.v25Sink,event,mantulAuditReconFakeDigest_);
   return recon.status==='ALREADY_RECORDED_EXACT'&&recon.acknowledged===true&&
    f.v25Sink.state.appendCalls===calls&&p.session.auditAmbiguous===true&&
    r.receiptDigest===d.payload.receiptDigest;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('ABSENT_TERMINAL_EVENT_RECONCILIATION_NEVER_APPENDS_OR_ACKS',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f);
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f,{mismatchAfterWrite:true});
   const d=f.coordinator.pendingAuditDescriptor;
   if(v.ok||!d)return false;
   // Use a fresh empty sink to model the exact event not being present.
   const empty=mantulAuditReconFakeSink_(),event=mantulRestoreEventDescriptorRebuild_(d);
   const before=empty.state.appendCalls,rec=mantulAuditReconReadOnly_(empty,event,mantulAuditReconFakeDigest_);
   return rec.status==='OUTCOME_UNKNOWN'&&rec.acknowledged===false&&
    empty.state.appendCalls===before&&f.coordinator.nextAuditSequence===d.sequence;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('PENDING_RECEIPT_PERSISTENCE_FAIL_BEFORE_APPLY_BLOCKS_COMPARE',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f);
  try{
   const before=f.rangeIO;f.store.state.failBeforeWrite=true;
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   return !v.ok&&v.stoppedAt==='VERIFY_STARTED_AUDIT'&&f.rangeIO===before&&
    p.session.verifierSession.pendingBatchReceipt!==null&&
    p.session.pendingAuditDescriptor===null&&f.v25Sink.state.appendCalls===0&&
    p.session.auditAmbiguous===true;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('PENDING_RECEIPT_PERSISTENCE_AMBIGUITY_AFTER_APPLY_BLOCKS_COMPARE',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f);
  try{
   const before=f.rangeIO;f.store.state.failAfterWrite=true;
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   return !v.ok&&v.stoppedAt==='VERIFY_STARTED_AUDIT'&&f.rangeIO===before&&
    p.session.verifierSession.pendingBatchReceipt!==null&&
    p.session.pendingAuditDescriptor===null&&f.v25Sink.state.appendCalls===0&&
    p.session.auditAmbiguous===true;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('TERMINAL_RECEIPT_PERSISTENCE_FAILURE_BLOCKS_TERMINAL_AUDIT',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();
  mantulRestoreV25InstallBridge_(f,{failTerminalReceiptPersistBeforeApplyOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   return !v.ok&&v.stoppedAt==='VERIFY_TERMINAL_AUDIT'&&
    p.session.verifierSession.lastBatchReceipt!==null&&
    p.session.pendingAuditDescriptor===null&&f.v25Events.every(x=>x.eventType!=='VERIFY_BATCH_SUCCEEDED')&&
    p.session.auditAmbiguous===true;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('NO_NEXT_BATCH_OR_SEQUENCE_WHILE_TERMINAL_DESCRIPTOR_UNRESOLVED',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f,{ambiguousTerminalAppendOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   const d=p.session.pendingAuditDescriptor;
   return !v.ok&&d!==null&&p.session.nextAuditSequence===d.sequence&&
    p.session.verifierSession.activeBatch===null&&
    p.session.verifierSession.lastBatchReceipt.batchKey===d.payload.batchKey&&
    p.session.verifierSession.sheets[0].nextRow===3;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('MISMATCH_ACK_DOES_NOT_PROMOTE_VERIFIER_OR_RECOVERY_READINESS',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f);
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f,{mismatchAfterWrite:true});
   const d=mantulProdRestoreCrossLayerCoordinateRecovery_(f.coordinator,mantulProdRestoreCrossLayerEvidence_(f));
   return !v.ok&&f.coordinator.verifierSession.phase==='RECOVERY_REQUIRED'&&
    f.coordinator.verifierSession.verificationPassed===false&&
    f.v25Events.some(x=>x.eventType==='VERIFY_BATCH_MISMATCH')&&
    d.ok===false&&d.blockers.indexOf('CELL_MISMATCH')>=0;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 const report={ok:failures.length===0,testOnly:true,tests,failures,
  actualCrossLayerVerifierCoordinatorInvoked:true,
  actualPureVerifierPrepareAndCompareInvoked:true,
  v24ReceiptContractComposed:true,stage2DescriptorContractComposed:true,
  fakePersistenceAndSinkOnly:true,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  rangeIOOnlyInMemory:true,productionAccessed:false,backupAccessed:false,
  gateAccessed:false,deployment:false,phase5Allowed:false,phase6Allowed:false,
  exactlyOnceClaimed:false,
  message:failures.length===0
   ?'V25 composed the actual pure verifier coordinator with durable V24 receipts and Stage 2 descriptors using fake persistence/sink only.'
   :'V25 actual verifier coordinator composition exposed lifecycle or persistence failures; no runtime or production resources were accessed.'};
 return report;
}
