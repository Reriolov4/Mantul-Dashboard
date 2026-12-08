/**
 * MANTUL RESTORE V42 — CANONICAL-ONLY PERSISTENCE / SIZE RECONCILIATION
 * Design-only fake composition. Persist coordinatorAuditState once and
 * regenerate Stage2 compatibility projections only in memory after reload.
 * Uses actual pure envelope builder/parser and V40 owner normalization.
 */
function mantulRestoreV42Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV42Stage2DescriptorProjection_(descriptor){
 if(descriptor===null)return null;
 const out=mantulRestoreV42Clone_(descriptor);
 // batchKey binds the coordinator event to the writer batch; it is not a
 // Stage2 descriptor field and remains only in the canonical audit owner.
 delete out.batchKey;
 return out;
}
function mantulRestoreV42AssertProjections_(session,audit){
 if(session.pendingAuditDescriptor!==undefined&&
  JSON.stringify(session.pendingAuditDescriptor)!==JSON.stringify(
   mantulRestoreV42Stage2DescriptorProjection_(audit.pendingDescriptor)))
  throw new Error('MANTUL_RESTORE_V42_STAGE2_DESCRIPTOR_PROJECTION_MISMATCH');
 if(session.nextAuditSequence!==undefined&&session.nextAuditSequence!==audit.nextSequence)
  throw new Error('MANTUL_RESTORE_V42_STAGE2_SEQUENCE_PROJECTION_MISMATCH');
 if(session.auditAmbiguous!==undefined&&session.auditAmbiguous!==audit.auditAmbiguous)
  throw new Error('MANTUL_RESTORE_V42_STAGE2_AMBIGUITY_PROJECTION_MISMATCH');
 return true;
}
function mantulRestoreV42PersistableSession_(session,audit){
 mantulRestoreV42AssertProjections_(session,audit);
 const source=mantulRestoreV42Clone_(session);
 delete source.pendingAuditDescriptor;
 delete source.nextAuditSequence;
 delete source.auditAmbiguous;
 delete source.persistenceAmbiguous;
 delete source.activeBatch;
 source.coordinatorAuditState=mantulRestoreV42Clone_(audit);
 return mantulRestoreV40Normalize_(source);
}
function mantulRestoreV42Build_(loaded){
 const session=mantulRestoreV42PersistableSession_(loaded.snapshot.session,loaded.snapshot.coordinatorAudit);
 return mantulRestoreBuildEnvelope_({operationId:loaded.operationId,
  revision:loaded.snapshot.revision,session:session,
  workerLease:loaded.snapshot.workerLease||null,updatedAt:1796680000000},mantulRestoreFakeDigest_);
}
function mantulRestoreV42Measure_(loaded){
 const session=mantulRestoreV42PersistableSession_(loaded.snapshot.session,loaded.snapshot.coordinatorAudit);
 const envelope={schemaVersion:MANTUL_RESTORE_PERSISTENCE_SCHEMA_V1_,
  kind:MANTUL_RESTORE_PERSISTENCE_KIND_V1_,operationId:loaded.operationId,
  revision:loaded.snapshot.revision,session:session,
  workerLease:loaded.snapshot.workerLease||null,updatedAt:1796680000000};
 envelope.digest=mantulRestoreFakeDigest_(mantulRestoreCanonical_(mantulRestoreEnvelopePayload_(envelope)));
 return mantulRestoreCanonical_(envelope).length;
}
function mantulRestoreV42Reload_(loaded){
 const saved=mantulRestoreV42Build_(loaded);
 const parsed=mantulRestoreParseEnvelope_(saved.serialized,loaded.operationId,mantulRestoreFakeDigest_);
 const normalized=mantulRestoreV40Normalize_(parsed.session);
 const stage2=mantulRestoreV40ProjectStage2_(normalized);
 stage2.pendingAuditDescriptor=mantulRestoreV42Stage2DescriptorProjection_(
  stage2.pendingAuditDescriptor);
 return {saved:saved,parsed:parsed,normalized:normalized,stage2:stage2};
}
function testMantulRestoreV42CanonicalOnlyEnvelopeSizeReconciliation(){
 let tests=0;const failures=[],sizes={};
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const capture=(name,b)=>{
  const size=mantulRestoreV42Measure_(b.loaded);sizes[name]=size;
  if(size<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_){
   const r=mantulRestoreV42Reload_(b.loaded);
   return {size:size,ok:r.saved.serialized.length===size||r.saved.serialized.length<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_};
  }
  let rejected=false;
  try{mantulRestoreV42Build_(b.loaded);}catch(e){rejected=String(e.message||e).indexOf('ENVELOPE_TOO_LARGE')>=0;}
  return {size:size,ok:rejected};
 };
 const prepared=()=>mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_());
 const acknowledged=()=>mantulRestoreV41FinishAck_(prepared());
 const writerComplete=()=>mantulRestoreV41CompleteWriter_(acknowledged());
 const verified=()=>mantulRestoreV41VerifyAll_(writerComplete());
 const terminal=()=>mantulRestoreV41BuildTerminalReceipt_(verified());
 check('CANONICAL_ONLY_PREPARED_ENVELOPE_FITS_AND_ROUNDTRIPS',()=>{
  const b=prepared(),r=capture('prepared',b);
  return r.ok&&r.size<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_;
 });
 check('STAGE2_PENDING_DESCRIPTOR_REHYDRATES_AFTER_CANONICAL_ONLY_RELOAD',()=>{
  const b=prepared(),r=mantulRestoreV42Reload_(b.loaded);
  const d=mantulRestoreEventDescriptorRebuild_(r.stage2.pendingAuditDescriptor);
  return d.envelope.eventId===b.descriptor.eventId&&
   r.stage2.nextAuditSequence===1&&r.stage2.auditAmbiguous===false;
 });
 check('ROOT_COMPATIBILITY_PROJECTIONS_ARE_NOT_SERIALIZED',()=>{
  const b=prepared(),r=mantulRestoreV42Reload_(b.loaded),s=r.parsed.session;
  return s.pendingAuditDescriptor===undefined&&s.nextAuditSequence===undefined&&
   s.auditAmbiguous===undefined&&s.activeBatch===undefined&&
   !!s.coordinatorAuditState.pendingDescriptor;
 });
 check('WRITER_ACKNOWLEDGED_ENVELOPE_SIZE_IS_MEASURED_WITHOUT_DUPLICATE_PROJECTIONS',()=>{
  const b=acknowledged(),r=capture('acknowledged',b);
  return r.ok;
 });
 check('FULL_NATIVE_WRITER_COMPLETE_ENVELOPE_SIZE_IS_MEASURED',()=>{
  const b=writerComplete(),r=capture('writerComplete',b);
  return r.ok;
 });
 check('FULL_NATIVE_VERIFIER_COMPLETE_ENVELOPE_SIZE_IS_MEASURED',()=>{
  const b=verified(),r=capture('verified',b);
  return r.ok;
 });
 check('TERMINAL_RECEIPT_ENVELOPE_SIZE_IS_MEASURED',()=>{
  const b=terminal(),r=capture('terminal',b);
  return r.ok;
 });
 check('WRITER_AND_TERMINAL_RECEIPTS_REMAIN_SEPARATE_AFTER_RELOAD',()=>{
  const b=terminal(),r=mantulRestoreV42Reload_(b.loaded);
  return r.normalized.writerSession.lastBatchReceipt.readbackVerified===true&&
   r.normalized.coordinatorAuditState.pendingTerminalReceipt.receiptDigest===b.terminalReceipt.receiptDigest&&
   r.normalized.writerSession.lastBatchReceipt.receiptDigest===undefined;
 });
 check('CANONICAL_ONLY_ENVELOPE_CAS_REJECTS_STALE_WORKER',()=>{
  const b=acknowledged(),saved=mantulRestoreV42Build_(b.loaded);
  const w1=mantulRestoreParseEnvelope_(saved.serialized,b.loaded.operationId,mantulRestoreFakeDigest_);
  const w2=mantulRestoreParseEnvelope_(saved.serialized,b.loaded.operationId,mantulRestoreFakeDigest_);
  const n1=mantulRestoreNextEnvelope_(w1,{operationId:w1.operationId,expectedRevision:w1.revision,
   session:w1.session,workerLease:w1.workerLease,updatedAt:1796680000001},mantulRestoreFakeDigest_);
  const n2=mantulRestoreNextEnvelope_(w2,{operationId:w2.operationId,expectedRevision:w2.revision,
   session:w2.session,workerLease:w2.workerLease,updatedAt:1796680000002},mantulRestoreFakeDigest_);
  let raw=saved.serialized;
  const commit=(expected,next)=>{
   const current=mantulRestoreParseEnvelope_(raw,b.loaded.operationId,mantulRestoreFakeDigest_);
   if(current.revision!==expected)throw new Error('V42_FAKE_REVISION_CONFLICT');
   raw=next.serialized;
  };
  commit(w1.revision,n1);
  try{commit(w2.revision,n2);return false;}catch(e){return e.message==='V42_FAKE_REVISION_CONFLICT';}
 });
 check('PERSISTED_CANONICAL_OWNER_HAS_NO_SECOND_AUDIT_AMBIGUITY_OWNER',()=>{
  const b=acknowledged(),r=mantulRestoreV42Reload_(b.loaded);
  return r.parsed.session.coordinatorAuditState.auditAmbiguous===false&&
   r.parsed.session.auditAmbiguous===undefined&&r.normalized.auditAmbiguous===undefined;
 });
 check('STAGE2_PROJECTION_DIVERGENCE_IS_REJECTED_BEFORE_SERIALIZATION',()=>{
  const b=prepared();
  b.loaded.snapshot.session.pendingAuditDescriptor.eventId='TAMPERED';
  try{mantulRestoreV42Build_(b.loaded);return false;}
  catch(e){return String(e.message||e).indexOf('STAGE2_DESCRIPTOR_PROJECTION_MISMATCH')>=0;}
 });
 const blocking=Object.keys(sizes).filter(k=>sizes[k]>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_);
 return {ok:failures.length===0,testOnly:true,tests,failures,sizes,
  envelopeMaxChars:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_,blockingStages:blocking,
  contractKind:'V42_CANONICAL_ONLY_ENVELOPE_SIZE_RECONCILIATION',
  actualPersistenceEnvelopeBuilderParserInvoked:true,actualV40NormalizerInvoked:true,
  actualStage2RebuilderInvoked:true,actualV41NativeWriterVerifierFakesInvoked:true,
  actualV30AuditTransitionsInvoked:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V42 canonical-only persistence model was measured across lifecycle stages; any oversized stages remain explicit blockers.':'V42 canonical-only persistence reconciliation failed.'};
}
