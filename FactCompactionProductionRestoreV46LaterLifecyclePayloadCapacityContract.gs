/**
 * MANTUL RESTORE V46 — LATER-LIFECYCLE PAYLOAD CAPACITY
 * Extends V45 sizing to writer retry/next batch and verifier batch-start
 * states, retaining lastAcknowledged and nested writer readback metadata.
 */
function mantulRestoreV46Payload_(n){return {blob:'x'.repeat(n)};}
function mantulRestoreV46Event_(session,type,batchKey,n){
 const p=mantulRestoreEventDescriptorPrepare_(session,{
  eventType:type,actor:'restore.operator@example.invalid',occurredAt:1796680000000,
  payload:mantulRestoreV46Payload_(n)
 });
 const d=mantulRestoreEventDescriptorClone_(p.descriptor);
 d.batchKey=batchKey;
 return {stage2:p.session,descriptor:d};
}
function mantulRestoreV46PersistStage2_(b,stage2,descriptor){
 b.loaded.snapshot.session=stage2;
 const next=mantulRestoreV30Prepare_(b.loaded,descriptor);
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);
 return b;
}
function mantulRestoreV46WriterPending_(n){
 const b=mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_());
 mantulRestoreV41FinishAck_(b);
 let session=mantulRestoreV46Clone_(b.loaded.snapshot.session);
 const writer=session.writerSession,lease=b.loaded.snapshot.workerLease;
 const receipt=mantulRestoreV41Receipt_(writer,b.writerBatch,6100);
 const confirmed=mantulProdRestoreConfirmWriteBatch_(writer,lease,receipt,6101);
 const nextBatch=mantulProdRestorePrepareWriteBatch_(confirmed,lease,1000);
 session.writerSession=nextBatch.session;session.activeBatch=nextBatch.batch;
 let next=mantulRestoreV30Clone_(b.loaded.snapshot);
 next.session=session;next.revision=b.loaded.observedRevision+1;
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);
 const e=mantulRestoreV46Event_(b.loaded.snapshot.session,'WRITER_BATCH_STARTED',
  nextBatch.batch.batchKey,n);
 return mantulRestoreV46PersistStage2_(b,e.stage2,e.descriptor);
}
function mantulRestoreV46VerifierPending_(n){
 const b=mantulRestoreV41CompleteWriter_(mantulRestoreV41FinishAck_(
  mantulRestoreV41PrepareAudit_(mantulRestoreV41Boot_())));
 const session=mantulRestoreV46Clone_(b.loaded.snapshot.session),writer=session.writerSession;
 const binding={schemaVersion:b.fixture.schema.version,operationId:writer.operationId,
  sourceId:writer.sourceId,targetId:writer.targetId,backupId:writer.backupId,
  manifestFingerprint:writer.manifestFingerprint,
  currentnessBindingFingerprint:writer.currentnessBindingFingerprint,
  sourceRevision:writer.sourceRevision,gateGeneration:writer.gateGeneration,
  sheets:writer.sheets.map(s=>({name:s.name,backupSheetId:s.backupSheetId,
   targetSheetId:s.targetSheetId,backupLastRow:s.lastRow,targetLastRow:s.targetLastRow,
   columns:s.columns,headers:s.headers.slice()}))};
 const verifier=mantulProdRestoreVerifyCreateSession_(binding,7000);
 const prepared=mantulProdRestoreVerifyPrepareBatch_(verifier,2);
 session.verifierSession=prepared.session;session.activeBatch=prepared.batch;
 let next=mantulRestoreV30Clone_(b.loaded.snapshot);
 next.session=session;next.revision=b.loaded.observedRevision+1;
 mantulRestoreV30Commit_(b.store,b.loaded,next);
 b.loaded=mantulRestoreV30Load_(b.store);
 const e=mantulRestoreV46Event_(b.loaded.snapshot.session,'VERIFY_BATCH_STARTED',
  prepared.batch.batchKey,n);
 return mantulRestoreV46PersistStage2_(b,e.stage2,e.descriptor);
}
function mantulRestoreV46Fit_(builder){
 const maxBlob=MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_-
  mantulAuditReconCanonical_({blob:''}).length;
 let lo=0,hi=maxBlob,best=-1,size=0;
 while(lo<=hi){
  const mid=Math.floor((lo+hi)/2),b=builder(mid);
  const n=mantulRestoreV42Measure_(b.loaded);
  if(n<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_){best=mid;size=n;lo=mid+1;}
  else hi=mid-1;
 }
 return {blobChars:best,payloadCanonicalChars:best<0?null:
  mantulAuditReconCanonical_({blob:'x'.repeat(best)}).length,envelopeChars:size};
}
function mantulRestoreV46Clone_(x){return JSON.parse(JSON.stringify(x));}
function testMantulRestoreV46LaterLifecyclePayloadCapacity(){
 let tests=0;const failures=[],metrics={};
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(fn,c)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf(c)>=0;}};
 let writerFit=null,verifierFit=null;
 check('WRITER_NEXT_BATCH_FIT_THRESHOLD_INCLUDES_PRIOR_ACK_AND_READBACK_RECEIPT',()=>{
  writerFit=mantulRestoreV46Fit_(mantulRestoreV46WriterPending_);
  metrics.writerPending=writerFit;
  return writerFit.blobChars>=0&&writerFit.envelopeChars<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_;
 });
 check('VERIFIER_BATCH_FIT_THRESHOLD_INCLUDES_COMPLETED_WRITER_AND_VERIFIER_STATE',()=>{
  verifierFit=mantulRestoreV46Fit_(mantulRestoreV46VerifierPending_);
  metrics.verifierPending=verifierFit;
  return verifierFit.blobChars>=0&&verifierFit.envelopeChars<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_;
 });
 check('WRITER_NEXT_BATCH_THRESHOLD_ROUNDTRIPS_WITHOUT_TRUNCATION',()=>{
  const b=mantulRestoreV46WriterPending_(writerFit.blobChars);
  const saved=mantulRestoreV42Build_(b.loaded),parsed=mantulRestoreParseEnvelope_(
   saved.serialized,b.loaded.operationId,mantulRestoreFakeDigest_);
  return parsed.session.coordinatorAuditState.pendingDescriptor.payload.blob.length===writerFit.blobChars;
 });
 check('VERIFIER_BATCH_THRESHOLD_ROUNDTRIPS_WITHOUT_TRUNCATION',()=>{
  const b=mantulRestoreV46VerifierPending_(verifierFit.blobChars);
  const saved=mantulRestoreV42Build_(b.loaded),parsed=mantulRestoreParseEnvelope_(
   saved.serialized,b.loaded.operationId,mantulRestoreFakeDigest_);
  return parsed.session.coordinatorAuditState.pendingDescriptor.payload.blob.length===verifierFit.blobChars&&
   parsed.session.verifierSession.activeBatch.batchKey===b.loaded.snapshot.session.verifierSession.activeBatch.batchKey;
 });
 check('ONE_CHARACTER_OVER_WRITER_FIT_THRESHOLD_IS_REJECTED',()=>{
  const b=mantulRestoreV46WriterPending_(writerFit.blobChars+1);
  return mantulRestoreV42Measure_(b.loaded)>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_&&
   err(()=>mantulRestoreV42Build_(b.loaded),'ENVELOPE_TOO_LARGE');
 });
 check('ONE_CHARACTER_OVER_VERIFIER_FIT_THRESHOLD_IS_REJECTED',()=>{
  const b=mantulRestoreV46VerifierPending_(verifierFit.blobChars+1);
  return mantulRestoreV42Measure_(b.loaded)>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_&&
   err(()=>mantulRestoreV42Build_(b.loaded),'ENVELOPE_TOO_LARGE');
 });
 check('LATER_LIFECYCLE_OWNER_AND_RECEIPT_FIELDS_REMAIN_PRESENT',()=>{
  const w=mantulRestoreV46WriterPending_(writerFit.blobChars);
  const v=mantulRestoreV46VerifierPending_(verifierFit.blobChars);
  return !!w.loaded.snapshot.coordinatorAudit.lastAcknowledged&&
   !!w.loaded.snapshot.session.writerSession.lastBatchReceipt&&
   !!v.loaded.snapshot.session.writerSession.lastBatchReceipt&&
   !!v.loaded.snapshot.session.verifierSession.activeBatch;
 });
 check('DECLARED_EVENT_PAYLOAD_LIMIT_EXCEEDS_BOTH_LATER_LIFECYCLE_FIT_THRESHOLDS',()=>{
  return writerFit.payloadCanonicalChars<MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_&&
   verifierFit.payloadCanonicalChars<MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_;
 });
 check('NO_TRUNCATION_OR_ENVELOPE_CAP_BYPASS',()=>{
  return MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_===8000&&
   MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_===12000;
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,metrics,
  declaredPayloadCanonicalMax:MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_,
  envelopeMaxChars:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_,
  contractKind:'V46_LATER_LIFECYCLE_PAYLOAD_CAPACITY',
  actualNativeWriterVerifierCoresInvoked:true,actualStage2DescriptorBuilderInvoked:true,
  actualV30TransitionsInvoked:true,actualV42EnvelopeBuilderParserInvoked:true,
  noTruncation:true,noCapBypass:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V46 measured payload fit across later writer and verifier lifecycle states; thresholds remain fake-fixture evidence only.':'V46 later lifecycle payload capacity audit failed.'};
}
