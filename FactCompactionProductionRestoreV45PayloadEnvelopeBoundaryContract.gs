/**
 * MANTUL RESTORE V45 — AUDIT PAYLOAD / ENVELOPE BOUNDARY COMPATIBILITY
 * Fake-only sizing study. Finds the largest Stage2 payload that fits the
 * canonical-only native session envelope without truncation or cap bypass.
 */
function mantulRestoreV45Pending_(blobLength){
 const b=mantulRestoreV41Boot_(),session=b.loaded.snapshot.session;
 const payload={blob:'x'.repeat(blobLength)};
 const prepared=mantulRestoreEventDescriptorPrepare_(session,{
  eventType:'WRITER_BATCH_STARTED',actor:'restore.operator@example.invalid',
  occurredAt:1796680000000,payload:payload
 });
 const descriptor=mantulRestoreEventDescriptorClone_(prepared.descriptor);
 descriptor.batchKey=b.writerBatch.batchKey;
 b.loaded.snapshot.session=prepared.session;
 const next=mantulRestoreV30Prepare_(b.loaded,descriptor);
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 return {loaded:mantulRestoreV30Load_(b.store),descriptor:descriptor,
  payloadCanonicalChars:descriptor.payloadCanonical.length};
}
function mantulRestoreV45FindFit_(){
 const max= MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_-
  mantulAuditReconCanonical_({blob:''}).length;
 let low=0,high=max,best=-1,bestSize=null;
 while(low<=high){
  const mid=Math.floor((low+high)/2);
  const trial=mantulRestoreV45Pending_(mid);
  const size=mantulRestoreV42Measure_(trial.loaded);
  if(size<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_){
   best=mid;bestSize=size;low=mid+1;
  }else high=mid-1;
 }
 return {maxAllowedBlobChars:max,maxFitBlobChars:best,maxFitEnvelopeChars:bestSize,
  maxFitPayloadCanonicalChars:best<0?null:mantulAuditReconCanonical_({blob:'x'.repeat(best)}).length};
}
function testMantulRestoreV45PayloadEnvelopeBoundaryCompatibility(){
 let tests=0;const failures=[],metrics={};
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf(code)>=0;}};
 const maxAllowedBlob=MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_-
  mantulAuditReconCanonical_({blob:''}).length;
 check('STAGE2_ACCEPTS_ITS_DECLARED_MAXIMUM_PAYLOAD_CANONICAL_LENGTH',()=>{
  const b=mantulRestoreV45Pending_(maxAllowedBlob);
  metrics.maxAllowedPayloadCanonicalChars=b.payloadCanonicalChars;
  return b.payloadCanonicalChars===MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_;
 });
 check('DECLARED_MAXIMUM_EVENT_PAYLOAD_DOES_NOT_FIT_ENVELOPE_V1',()=>{
  const b=mantulRestoreV45Pending_(maxAllowedBlob);
  metrics.maxAllowedEnvelopeChars=mantulRestoreV42Measure_(b.loaded);
  return metrics.maxAllowedEnvelopeChars>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_&&
   err(()=>mantulRestoreV42Build_(b.loaded),'ENVELOPE_TOO_LARGE');
 });
 let fit=null;
 check('BINARY_SEARCH_FINDS_LARGEST_UNTRUNCATED_PAYLOAD_THAT_FITS',()=>{
  fit=mantulRestoreV45FindFit_();
  metrics.maxFitBlobChars=fit.maxFitBlobChars;
  metrics.maxFitPayloadCanonicalChars=fit.maxFitPayloadCanonicalChars;
  metrics.maxFitEnvelopeChars=fit.maxFitEnvelopeChars;
  return fit.maxFitBlobChars>=0&&fit.maxFitEnvelopeChars<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_&&
   fit.maxFitPayloadCanonicalChars<=MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_;
 });
 check('MAXIMUM_FITTING_PAYLOAD_ROUNDTRIPS_WITHOUT_TRUNCATION',()=>{
  const b=mantulRestoreV45Pending_(fit.maxFitBlobChars);
  const saved=mantulRestoreV42Build_(b.loaded);
  const parsed=mantulRestoreParseEnvelope_(saved.serialized,b.loaded.operationId,mantulRestoreFakeDigest_);
  return parsed.session.coordinatorAuditState.pendingDescriptor.payloadCanonical.length===
   fit.maxFitPayloadCanonicalChars&&
   parsed.session.coordinatorAuditState.pendingDescriptor.payload.blob.length===fit.maxFitBlobChars;
 });
 check('ONE_CHARACTER_ABOVE_FIT_THRESHOLD_IS_REJECTED_BY_REAL_ENVELOPE_GUARD',()=>{
  const b=mantulRestoreV45Pending_(fit.maxFitBlobChars+1);
  return mantulRestoreV42Measure_(b.loaded)>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_&&
   err(()=>mantulRestoreV42Build_(b.loaded),'ENVELOPE_TOO_LARGE');
 });
 check('NO_PAYLOAD_TRUNCATION_OR_DIGEST_REWRITING_IS_USED',()=>{
  const b=mantulRestoreV45Pending_(fit.maxFitBlobChars);
  const rebuilt=mantulRestoreEventDescriptorRebuild_(b.loaded.snapshot.session.pendingAuditDescriptor);
  return rebuilt.payloadCanonical===b.descriptor.payloadCanonical&&
   rebuilt.envelopeCanonical===b.descriptor.envelopeCanonical;
 });
 check('CANONICAL_COORDINATOR_OWNER_RETAINS_WRITER_BATCH_BINDING',()=>{
  const b=mantulRestoreV45Pending_(fit.maxFitBlobChars);
  return b.loaded.snapshot.coordinatorAudit.pendingDescriptor.batchKey===
   b.loaded.snapshot.session.writerSession.activeBatch.batchKey;
 });
 check('PAYLOAD_AND_ENVELOPE_LIMITS_ARE_REPORTED_SEPARATELY',()=>{
  return MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_===12000&&
   MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_===8000&&
   metrics.maxAllowedEnvelopeChars>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_;
 });
 const fitChars=metrics.maxFitPayloadCanonicalChars;
 return {ok:failures.length===0,testOnly:true,tests,failures,metrics,
  declaredPayloadCanonicalMax:MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_,
  envelopeMaxChars:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_,
  maxFittingPayloadCanonicalChars:fitChars,
  contractKind:'V45_PAYLOAD_ENVELOPE_BOUNDARY_COMPATIBILITY',
  actualStage2DescriptorBuilderRebuildInvoked:true,
  actualV42CanonicalOnlyNormalizerInvoked:true,
  actualPersistenceEnvelopeBuilderParserInvoked:true,
  noTruncation:true,noDigestBypass:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V45 measured the payload/envelope compatibility boundary using actual pure builders; declared maximum payload is not necessarily persistable in the 8k envelope.':'V45 payload/envelope boundary audit failed.'};
}
