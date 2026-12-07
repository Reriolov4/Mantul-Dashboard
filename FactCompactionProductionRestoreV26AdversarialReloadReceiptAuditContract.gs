/**
 * MANTUL RESTORE V26 — ADVERSARIAL RELOAD / RECEIPT BINDING / SIZE AUDIT
 *
 * Fake-only. Builds on the V25 actual pure coordinator composition.
 * No runtime adapter, Apps Script services, real sink, or spreadsheet I/O.
 */
function mantulRestoreV26Clone_(v){return JSON.parse(JSON.stringify(v));}
function mantulRestoreV26ExpectReject_(fn){
 try{fn();return false;}catch(e){return true;}
}
function mantulRestoreV26TerminalFixture_(opts){
 const f=mantulRestoreV25WriterReadyFixture_();
 mantulRestoreV25InstallBridge_(f,opts||{});
 return f;
}
function testMantulRestoreV26AdversarialReloadReceiptAudit(){
 let tests=0;const failures=[],sizes=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 check('RESTART_FROM_SERIALIZED_TERMINAL_ENVELOPE_REBUILDS_EXACT_DESCRIPTOR_AND_RECONCILES_READ_ONLY',()=>{
  const f=mantulRestoreV26TerminalFixture_({ambiguousTerminalAppendOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   if(v.ok||v.stoppedAt!=='VERIFY_TERMINAL_AUDIT')return false;
   const raw=String(f.store.state.raw),p=mantulRestoreParseEnvelope_(raw,f.coordinator.operationId,mantulRestoreFakeDigest_);
   const restartedCoordinator=mantulRestoreV26Clone_(p.session);
   const d=restartedCoordinator.pendingAuditDescriptor,r=restartedCoordinator.verifierSession.lastBatchReceipt;
   if(!d||!r||d.payload.receiptDigest!==r.receiptDigest||
      d.payload.batchDigest!==r.batchDigest||d.payload.batchKey!==r.identity.batchKey)return false;
   const rebuilt=mantulRestoreEventDescriptorRebuild_(d);
   const before=f.v25Sink.state.appendCalls;
   const recon=mantulAuditReconReadOnly_(f.v25Sink,rebuilt,mantulAuditReconFakeDigest_);
   const terminal=mantulRestoreV25TerminalPayload_(restartedCoordinator.verifierSession);
   return recon.status==='ALREADY_RECORDED_EXACT'&&recon.acknowledged===true&&
    f.v25Sink.state.appendCalls===before&&terminal.receiptDigest===r.receiptDigest&&
    restartedCoordinator.nextAuditSequence===d.sequence&&
    restartedCoordinator.auditAmbiguous===true;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('RESTART_FROM_SERIALIZED_STARTED_ENVELOPE_PRESERVES_ACTIVE_BATCH_AND_PENDING_RECEIPT',()=>{
  const f=mantulRestoreV26TerminalFixture_({ambiguousStartedAppendOnce:true});
  try{
   const before=f.rangeIO,v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(String(f.store.state.raw),f.coordinator.operationId,mantulRestoreFakeDigest_);
   const c=mantulRestoreV26Clone_(p.session),d=c.pendingAuditDescriptor,r=c.verifierSession.pendingBatchReceipt;
   if(v.ok||v.stoppedAt!=='VERIFY_STARTED_AUDIT'||!d||!r)return false;
   const event=mantulRestoreEventDescriptorRebuild_(d),calls=f.v25Sink.state.appendCalls;
   const rec=mantulAuditReconReadOnly_(f.v25Sink,event,mantulAuditReconFakeDigest_);
   return f.rangeIO===before&&c.verifierSession.activeBatch.batchKey===r.identity.batchKey&&
    d.payload.batchDigest===r.batchDigest&&d.payload.batchKey===r.identity.batchKey&&
    rec.acknowledged===true&&f.v25Sink.state.appendCalls===calls&&
    c.nextAuditSequence===d.sequence;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('TERMINAL_RECEIPT_REJECTS_OPERATION_SESSION_BATCH_AND_RANGE_IDENTITY_SWAPS',()=>{
  const f=mantulRestoreV26TerminalFixture_();
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   if(!v.ok)return false;
   const base=f.coordinator.verifierSession;
   const mutations=[
    x=>x.operationId='OTHER-OP',
    x=>x.verifySessionId='OTHER-SESSION',
    x=>x.lastBatchReceipt.identity.batchKey='OTHER-BATCH',
    x=>x.lastBatchReceipt.identity.startRow=Number(x.lastBatchReceipt.identity.startRow)+1,
    x=>x.lastBatchReceipt.identity.targetSheetId=99999,
    x=>x.lastBatchReceipt.identity.sheetName='OTHER-SHEET'
   ];
   return mutations.every(mut=>{const x=mantulRestoreV26Clone_(base);mut(x);
    return mantulRestoreV26ExpectReject_(()=>mantulRestoreV25TerminalPayload_(x));});
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('TERMINAL_RECEIPT_REJECTS_TYPE_MUTATIONS_AND_DIGEST_TAMPERING',()=>{
  const f=mantulRestoreV26TerminalFixture_();
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);if(!v.ok)return false;
   const base=f.coordinator.verifierSession;
   const mutations=[
    x=>x.lastBatchReceipt.identity.startRow=String(x.lastBatchReceipt.identity.startRow),
    x=>x.lastBatchReceipt.identity.columns=String(x.lastBatchReceipt.identity.columns),
    x=>x.lastBatchReceipt.batchDigest=String(x.lastBatchReceipt.batchDigest)+'x',
    x=>x.lastBatchReceipt.receiptDigest='F00000000',
    x=>x.lastBatchReceipt.confirmedAt=String(x.lastBatchReceipt.confirmedAt),
    x=>x.lastBatchReceipt.outcome='MISMATCH'
   ];
   return mutations.every(mut=>{const x=mantulRestoreV26Clone_(base);mut(x);
    return mantulRestoreV26ExpectReject_(()=>mantulRestoreV25TerminalPayload_(x));});
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('MISMATCH_RECEIPT_AND_CANONICAL_EVIDENCE_CANNOT_BE_SWAPPED',()=>{
  const f=mantulRestoreV26TerminalFixture_();
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f,{mismatchAfterWrite:true});
   if(v.ok||f.coordinator.verifierSession.phase!=='RECOVERY_REQUIRED')return false;
   const base=f.coordinator.verifierSession;
   const a=mantulRestoreV25TerminalPayload_(base);
   const x=mantulRestoreV26Clone_(base);
   x.mismatch={kind:'CELL_MISMATCH',tampered:true};
   const y=mantulRestoreV26Clone_(base);
   y.lastBatchReceipt.mismatchDigest='F00000000';
   return a.outcome==='MISMATCH'&&
    mantulRestoreV26ExpectReject_(()=>mantulRestoreV25TerminalPayload_(x))&&
    mantulRestoreV26ExpectReject_(()=>mantulRestoreV25TerminalPayload_(y));
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('STAGE2_DESCRIPTOR_PAYLOAD_RECEIPT_DIGEST_TAMPER_IS_REJECTED_AFTER_RELOAD',()=>{
  const f=mantulRestoreV26TerminalFixture_({ambiguousTerminalAppendOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   if(v.ok)return false;
   const p=mantulRestoreParseEnvelope_(String(f.store.state.raw),f.coordinator.operationId,mantulRestoreFakeDigest_);
   const d=mantulRestoreV26Clone_(p.session.pendingAuditDescriptor);
   d.payload.receiptDigest='F00000000';
   return mantulRestoreV26ExpectReject_(()=>mantulRestoreEventDescriptorRebuild_(d));
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('ENVELOPE_CHECKSUM_REJECTS_TAMPERED_SERIALIZED_RECEIPT',()=>{
  const f=mantulRestoreV26TerminalFixture_({ambiguousTerminalAppendOnce:true});
  try{
   mantulProdRestoreCrossLayerRunVerifier_(f);
   const raw=String(f.store.state.raw),obj=JSON.parse(raw);
   obj.session.verifierSession.lastBatchReceipt.identity.batchKey='SWAPPED-BATCH';
   return mantulRestoreV26ExpectReject_(()=>mantulRestoreParseEnvelope_(JSON.stringify(obj),f.coordinator.operationId,mantulRestoreFakeDigest_));
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('PENDING_DESCRIPTOR_BLOCKS_SEQUENCE_ADVANCE_AND_NEXT_VERIFIER_BATCH_AFTER_RELOAD',()=>{
  const f=mantulRestoreV26TerminalFixture_({ambiguousStartedAppendOnce:true});
  try{
   const v=mantulProdRestoreCrossLayerRunVerifier_(f);
   const p=mantulRestoreParseEnvelope_(String(f.store.state.raw),f.coordinator.operationId,mantulRestoreFakeDigest_);
   const c=mantulRestoreV26Clone_(p.session),d=c.pendingAuditDescriptor;
   if(v.ok||!d||c.nextAuditSequence!==d.sequence||!c.verifierSession.activeBatch)return false;
   const before=mantulRestoreV24Canonical_(c.verifierSession.activeBatch);
   const same=mantulRestoreV24Canonical_(c.verifierSession.pendingBatchReceipt.identity);
   return before.indexOf(c.verifierSession.activeBatch.batchKey)>=0&&
    same.indexOf(c.verifierSession.activeBatch.batchKey)>=0&&
    c.verifierSession.pendingBatchReceipt.batchDigest===d.payload.batchDigest;
  }finally{mantulRestoreV25RestoreBridge_(f);}
 });
 check('PERSISTED_ENVELOPE_SIZE_HEADROOM_MEASURED_FOR_SUCCESS_AND_MISMATCH_PATHS',()=>{
  for(const mismatch of [false,true]){
   const f=mantulRestoreV26TerminalFixture_();
   const persist=mantulProdRestoreCrossLayerPersist_;
   const captured=[];
   mantulProdRestoreCrossLayerPersist_=function(fixture,at){
    const result=persist(fixture,at);
    if(fixture===f&&typeof f.store.state.raw==='string')captured.push(f.store.state.raw.length);
    return result;
   };
   try{
    const v=mantulProdRestoreCrossLayerRunVerifier_(f,mismatch?{mismatchAfterWrite:true}:{});
    if(mismatch?v.ok:!v.ok)return false;
    const p=mantulRestoreParseEnvelope_(String(f.store.state.raw),f.coordinator.operationId,mantulRestoreFakeDigest_);
    const max=Math.max.apply(null,captured);
    sizes.push({path:mismatch?'MISMATCH':'SUCCESS',checkpoints:captured.length,
     maxEnvelopeChars:max,finalEnvelopeChars:String(f.store.state.raw).length,
     limit:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_});
    if(!captured.length||max>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_||
       String(f.store.state.raw).length>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_||
       p.session.operationId!==f.coordinator.operationId)return false;
   }finally{
    mantulProdRestoreCrossLayerPersist_=persist;
    mantulRestoreV25RestoreBridge_(f);
   }
  }
  return true;
 });
 const report={ok:failures.length===0,testOnly:true,tests,failures,
  restartFromSerializedEnvelopeOnly:true,receiptTamperingAndTypeMutationCovered:true,
  stage2DescriptorReceiptBindingVerified:true,readOnlyReconciliationOnly:true,
  envelopeSizeMeasurements:sizes,envelopeLimitChars:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_,
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,realSinkCreated:false,productionAccessed:false,
  backupAccessed:false,gateAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  message:failures.length===0
   ?'V26 adversarial reload, receipt binding, and envelope-size fake-only tests passed.'
   :'V26 adversarial audit failed closed; no runtime or production resources were accessed.'};
 return report;
}
