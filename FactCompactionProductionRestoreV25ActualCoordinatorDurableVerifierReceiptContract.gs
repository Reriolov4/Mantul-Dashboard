/**
 * MANTUL RESTORE V25 — ACTUAL COORDINATOR + DURABLE VERIFIER RECEIPT
 *
 * Fake-only composition. Invokes the actual pure cross-layer verifier
 * coordinator, V24 receipt contract, Stage 2 descriptor lifecycle, and
 * in-memory fake persistence/reconciliation sink. No runtime adapter.
 */
function mantulRestoreV25Fail_(code){throw new Error('MANTUL_RESTORE_V25_'+code);}
function mantulRestoreV25BatchIdentity_(batch){
 return {operationId:batch.operationId,verifySessionId:batch.verifySessionId,
  bindingFingerprint:batch.bindingFingerprint,batchKey:batch.batchKey,
  sheetName:batch.sheetName,backupSheetId:batch.backupSheetId,
  targetSheetId:batch.targetSheetId,columns:batch.columns,
  startRow:batch.startRow,endRow:batch.endRow};
}
function mantulRestoreV25BuildPendingReceipt_(session,batch,at){
 mantulProdRestoreVerifyValidateSession_(session);
 if(!session.activeBatch||mantulRestoreV24Canonical_(session.activeBatch)!==mantulRestoreV24Canonical_(batch))
  mantulRestoreV25Fail_('ACTIVE_BATCH_BINDING_MISMATCH');
 if(session.pendingBatchReceipt!==undefined&&session.pendingBatchReceipt!==null)
  mantulRestoreV25Fail_('PENDING_RECEIPT_EXISTS');
 const identity=mantulRestoreV25BatchIdentity_(batch);
 const receipt={schemaVersion:1,kind:'VERIFIER_BATCH_RECEIPT_V25',
  operationId:session.operationId,verifySessionId:session.verifySessionId,
  identity:identity,batchDigest:mantulRestoreV24Digest_(identity),preparedAt:at};
 const next=mantulRestoreV24Clone_(session);next.pendingBatchReceipt=receipt;
 return {session:next,receipt:receipt};
}
function mantulRestoreV25FinalizeReceipt_(session,phase,confirmedAt){
 const p=session&&session.pendingBatchReceipt;
 if(!p||p.kind!=='VERIFIER_BATCH_RECEIPT_V25'||
  p.operationId!==session.operationId||p.verifySessionId!==session.verifySessionId||
  p.batchDigest!==mantulRestoreV24Digest_(p.identity)||
  session.activeBatch!==null)mantulRestoreV25Fail_('PENDING_RECEIPT_INVALID');
 const mismatch=phase==='VERIFY_MISMATCH'?mantulRestoreV24Clone_(session.mismatch):null;
 if(phase==='VERIFY_MISMATCH'&&(!mismatch||session.phase!=='RECOVERY_REQUIRED'))
  mantulRestoreV25Fail_('MISMATCH_EVIDENCE_INVALID');
 if(phase==='VERIFY_SUCCEEDED'&&(session.phase==='RECOVERY_REQUIRED'||session.mismatch!==null))
  mantulRestoreV25Fail_('SUCCESS_EVIDENCE_INVALID');
 const body={schemaVersion:1,kind:'VERIFIER_BATCH_TERMINAL_RECEIPT_V25',
  operationId:p.operationId,verifySessionId:p.verifySessionId,
  identity:p.identity,batchDigest:p.batchDigest,
  outcome:phase==='VERIFY_SUCCEEDED'?'VERIFIED':'MISMATCH',
  mismatch:mismatch,mismatchDigest:mismatch===null?null:mantulRestoreV24Digest_(mismatch),
  confirmedAt:confirmedAt};
 const receiptDigest=mantulRestoreV24Digest_(body);
 const next=mantulRestoreV24Clone_(session);
 next.pendingBatchReceipt=null;next.lastBatchReceipt={...body,receiptDigest:receiptDigest};
 return next;
}
function mantulRestoreV25TerminalPayload_(session){
 const r=session&&session.lastBatchReceipt;
 if(!r||r.kind!=='VERIFIER_BATCH_TERMINAL_RECEIPT_V25'||
  r.operationId!==session.operationId||r.verifySessionId!==session.verifySessionId||
  r.batchDigest!==mantulRestoreV24Digest_(r.identity)||
  (r.outcome!=='VERIFIED'&&r.outcome!=='MISMATCH'))
  mantulRestoreV25Fail_('TERMINAL_RECEIPT_INVALID');
 const body=mantulRestoreV24Clone_(r);delete body.receiptDigest;
 if(r.receiptDigest!==mantulRestoreV24Digest_(body))mantulRestoreV25Fail_('TERMINAL_DIGEST_INVALID');
 if(r.outcome==='MISMATCH'&&(!r.mismatch||
  r.mismatchDigest!==mantulRestoreV24Digest_(r.mismatch)||
  session.phase!=='RECOVERY_REQUIRED'||
  mantulRestoreV24Canonical_(session.mismatch)!==mantulRestoreV24Canonical_(r.mismatch)))
  mantulRestoreV25Fail_('TERMINAL_MISMATCH_INVALID');
 return {operationId:r.operationId,verifySessionId:r.verifySessionId,
  batchKey:r.identity.batchKey,sheetName:r.identity.sheetName,
  startRow:r.identity.startRow,endRow:r.identity.endRow,
  batchDigest:r.batchDigest,outcome:r.outcome,mismatch:r.mismatch,
  mismatchDigest:r.mismatchDigest,receiptDigest:r.receiptDigest};
}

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
   const pending=mantulRestoreV25BuildPendingReceipt_(v,v.activeBatch,f.v25Clock++);
   f.coordinator.verifierSession=pending.session;
   // Pending batch identity is durably saved before Stage 2 dispatch or compare.
   if(o.failPendingReceiptPersistBeforeApplyOnce&&!o._pendingBeforeInjected){
    o._pendingBeforeInjected=true;f.store.state.failBeforeWrite=true;
   }
   if(o.failPendingReceiptPersistAfterApplyOnce&&!o._pendingAfterInjected){
    o._pendingAfterInjected=true;f.store.state.failAfterWrite=true;
   }
   mantulProdRestoreCrossLayerPersist_(f,f.v25Clock++);
   payload={operationId:v.operationId,verifySessionId:v.verifySessionId,
    batchKey:pending.receipt.identity.batchKey,
    sheetName:pending.receipt.identity.sheetName,
    startRow:pending.receipt.identity.startRow,endRow:pending.receipt.identity.endRow,
    batchDigest:pending.receipt.batchDigest,outcome:'STARTED'};
   eventType='VERIFY_BATCH_STARTED';
  }else if(phase==='VERIFY_SUCCEEDED'||phase==='VERIFY_MISMATCH'){
   if(v.activeBatch!==null||!v.pendingBatchReceipt)
    mantulRestoreV25Fail_('TERMINAL_PENDING_RECEIPT_MISSING');
   f.coordinator.verifierSession=mantulRestoreV25FinalizeReceipt_(v,phase,f.v25Clock++);
   if(o.failTerminalReceiptPersistBeforeApplyOnce&&!o._terminalPersistInjected){
    o._terminalPersistInjected=true;f.store.state.failBeforeWrite=true;
   }
   // Persist terminal batch identity before creating/dispatching its audit event.
   mantulProdRestoreCrossLayerPersist_(f,f.v25Clock++);
   payload=mantulRestoreV25TerminalPayload_(f.coordinator.verifierSession);
   eventType=phase==='VERIFY_SUCCEEDED'?'VERIFY_BATCH_SUCCEEDED':'VERIFY_BATCH_MISMATCH';
   if(o.ambiguousTerminalAppendOnce&&f.v25Events.every(x=>x.eventType!=='VERIFY_BATCH_SUCCEEDED'&&x.eventType!=='VERIFY_BATCH_MISMATCH'))
    f.v25Sink.state.failAppendAfter=true;
   if(o.absentTerminalAppendOnce&&f.v25Events.every(x=>x.eventType!=='VERIFY_BATCH_SUCCEEDED'&&x.eventType!=='VERIFY_BATCH_MISMATCH'))
    f.v25Sink.state.failAppendBefore=true;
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
   descriptor:mantulRestoreEventDescriptorClone_(prepared.descriptor),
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
   const ok=!v.ok&&v.stoppedAt==='VERIFY_MISMATCH'&&e&&e.payload.outcome==='MISMATCH'&&
    e.payload.mismatchDigest&&e.payload.receiptDigest&&
    f.coordinator.verifierSession.phase==='RECOVERY_REQUIRED'&&d.ok===false&&
    d.blockers.indexOf('CELL_MISMATCH')>=0&&
    f.coordinator.verifierSession.lastBatchReceipt.mismatchDigest===
     mantulRestoreV24Digest_(f.coordinator.verifierSession.mismatch);
   if(!ok)throw new Error('MISMATCH_DIAG '+JSON.stringify({v:v,event:e,phase:f.coordinator.verifierSession.phase,
    receipt:f.coordinator.verifierSession.lastBatchReceipt,decision:d,events:f.v25Events}));
   return true;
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
    p.session.auditAmbiguous===true&&r.identity.batchKey===p.session.verifierSession.activeBatch.batchKey;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('TERMINAL_APPEND_AMBIGUITY_PERSISTS_TERMINAL_RECEIPT_AND_RECONCILES_READ_ONLY',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f,{ambiguousTerminalAppendOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   const d=p.session.pendingAuditDescriptor,r=p.session.verifierSession.lastBatchReceipt;
   if(v.ok||v.stoppedAt!=='VERIFY_TERMINAL_AUDIT'||!d||!r||
    r.identity.batchKey!==d.payload.batchKey||p.session.nextAuditSequence!==d.sequence)return false;
   const event=mantulRestoreEventDescriptorRebuild_(d),calls=f.v25Sink.state.appendCalls;
   const recon=mantulAuditReconReadOnly_(f.v25Sink,event,mantulAuditReconFakeDigest_);
   return recon.status==='ALREADY_RECORDED_EXACT'&&recon.acknowledged===true&&
    f.v25Sink.state.appendCalls===calls&&p.session.auditAmbiguous===true&&
    r.receiptDigest===d.payload.receiptDigest;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('ABSENT_TERMINAL_EVENT_RECONCILIATION_NEVER_APPENDS_OR_ACKS',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f,{absentTerminalAppendOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f,{mismatchAfterWrite:true});
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   const d=p.session.pendingAuditDescriptor;
   if(v.ok||v.stoppedAt!=='MISMATCH_AUDIT'||!d)return false;
   const event=mantulRestoreEventDescriptorRebuild_(d);
   const before=f.v25Sink.state.appendCalls,rec=mantulAuditReconReadOnly_(f.v25Sink,event,mantulAuditReconFakeDigest_);
   return rec.status==='OUTCOME_UNKNOWN'&&rec.acknowledged===false&&
    f.v25Sink.state.appendCalls===before&&p.session.nextAuditSequence===d.sequence;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('PENDING_RECEIPT_PERSISTENCE_FAIL_BEFORE_APPLY_BLOCKS_COMPARE',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f,{failPendingReceiptPersistBeforeApplyOnce:true});
  try{
   const before=f.rangeIO;
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(f.store.state.raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   return !v.ok&&v.stoppedAt==='VERIFY_STARTED_AUDIT'&&f.rangeIO===before&&
    p.session.verifierSession.pendingBatchReceipt!==null&&
    p.session.pendingAuditDescriptor===null&&f.v25Sink.state.appendCalls===0&&
    p.session.auditAmbiguous===true;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('PENDING_RECEIPT_PERSISTENCE_AMBIGUITY_AFTER_APPLY_BLOCKS_COMPARE',()=>{
  const f=mantulRestoreV25WriterReadyFixture_();mantulRestoreV25InstallBridge_(f,{failPendingReceiptPersistAfterApplyOnce:true});
  try{
   const before=f.rangeIO;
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
   const ok=!v.ok&&v.stoppedAt==='VERIFY_TERMINAL_AUDIT'&&
    p.session.verifierSession.lastBatchReceipt!==null&&
    p.session.pendingAuditDescriptor===null&&f.v25Events.every(x=>x.eventType!=='VERIFY_BATCH_SUCCEEDED')&&
    p.session.auditAmbiguous===true;
   if(!ok)throw new Error('TERMINAL_PERSIST_DIAG '+JSON.stringify({v:v,receipt:p.session.verifierSession.lastBatchReceipt,
    pending:p.session.pendingAuditDescriptor,auditAmbiguous:p.session.auditAmbiguous,events:f.v25Events,
    revision:p.revision,failBefore:f.store.state.failBeforeWrite}));
   return true;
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
    p.session.verifierSession.lastBatchReceipt.identity.batchKey===d.payload.batchKey&&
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
  v24ReceiptSemanticsApplied:true,v25CompactReceiptProjection:true,stage2DescriptorContractComposed:true,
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
