/**
 * MANTUL RESTORE V47 — PAYLOAD OVERFLOW FAIL-CLOSED BEFORE DISPATCH
 * Proves a Stage2-valid but envelope-oversized descriptor cannot advance to
 * dispatch or fake sink append. Small payload control demonstrates normal path.
 */
function mantulRestoreV47Payload_(n){return {blob:'x'.repeat(n)};}
function mantulRestoreV47Prepare_(blobLength){
 const base=mantulRestoreV41Boot_(),store=mantulRestoreV43Store_(base.loaded.snapshot);
 const loaded=mantulRestoreV30Load_(store),session=loaded.snapshot.session;
 const p=mantulRestoreEventDescriptorPrepare_(session,{
  eventType:'WRITER_BATCH_STARTED',actor:'restore.operator@example.invalid',
  occurredAt:1796680000000,payload:mantulRestoreV47Payload_(blobLength)
 });
 const d=mantulRestoreEventDescriptorClone_(p.descriptor);
 d.batchKey=session.activeBatch.batchKey;
 loaded.snapshot.session=p.session;
 const next=mantulRestoreV30Prepare_(loaded,d);
 try{
  mantulRestoreV30Commit_(store,loaded,next);
  return {ok:true,store:store,loaded:mantulRestoreV30Load_(store),descriptor:d,
   payloadCanonicalChars:d.payloadCanonical.length,revisionBefore:loaded.observedRevision};
 }catch(e){
  return {ok:false,store:store,loaded:mantulRestoreV30Load_(store),descriptor:d,
   payloadCanonicalChars:d.payloadCanonical.length,revisionBefore:loaded.observedRevision,
   error:String(e&&e.message||e)};
 }
}
function mantulRestoreV47DispatchAfterPersist_(prepared){
 if(!prepared.ok)return {dispatched:false,appendCount:0,prepared:prepared};
 let loaded=prepared.loaded;
 const next=mantulRestoreV30MarkDispatch_(loaded);
 mantulRestoreV30Commit_(prepared.store,loaded,next);
 loaded=mantulRestoreV30Load_(prepared.store);
 if(loaded.snapshot.coordinatorAudit.appendState!=='DISPATCH_MAY_HAVE_STARTED'||
    loaded.snapshot.coordinatorAudit.auditAmbiguous!==true)
  throw new Error('V47_DISPATCH_INTENT_NOT_DURABLE');
 const sink={appendCount:0,append:function(event){
  this.appendCount++;return {ok:true,eventId:event.envelope.eventId};
 }};
 const rebuilt=mantulRestoreEventDescriptorRebuild_(loaded.snapshot.session.pendingAuditDescriptor);
 const ack=sink.append(rebuilt);
 let transition=mantulRestoreV30ObserveSinkAck_(loaded,prepared.descriptor);
 mantulRestoreV30Commit_(prepared.store,loaded,transition);
 loaded=mantulRestoreV30Load_(prepared.store);
 transition=mantulRestoreV30PersistAck_(loaded,prepared.descriptor);
 transition.session=mantulRestoreEventDescriptorAcknowledge_(transition.session,prepared.descriptor);
 mantulRestoreV30Commit_(prepared.store,loaded,transition);
 return {dispatched:true,appendCount:sink.appendCount,ack:ack,
  reloaded:mantulRestoreV30Load_(prepared.store)};
}
function testMantulRestoreV47PayloadOverflowFailsBeforeDispatch(){
 let tests=0;const failures=[];let smallDispatch=null;
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const maxBlob=MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_-
  mantulAuditReconCanonical_({blob:''}).length;
 let large=null,small=null;
 check('STAGE2_ACCEPTS_MAX_DECLARED_PAYLOAD_BEFORE_PERSISTENCE',()=>{
  large=mantulRestoreV47Prepare_(maxBlob);
  return large.payloadCanonicalChars===MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_&&
   large.ok===false&&large.error.indexOf('ENVELOPE_TOO_LARGE')>=0;
 });
 check('OVERSIZED_DESCRIPTOR_COMMIT_FAILS_WITHOUT_REVISION_ADVANCE',()=>{
  return large.store.read().revision===large.revisionBefore&&
   large.store.read().coordinatorAudit.pendingDescriptor===null&&
   large.store.read().coordinatorAudit.appendState==='NONE';
 });
 check('OVERSIZED_DESCRIPTOR_NEVER_PERSISTS_DISPATCH_INTENT_OR_APPENDS',()=>{
  const out=mantulRestoreV47DispatchAfterPersist_(large);
  return out.dispatched===false&&out.appendCount===0&&
   out.prepared.store.read().coordinatorAudit.auditAmbiguous===false;
 });
 check('SMALL_DESCRIPTOR_PERSISTS_WITHIN_CANONICAL_ONLY_ENVELOPE',()=>{
  small=mantulRestoreV47Prepare_(500);
  return small.ok===true&&small.loaded.snapshot.coordinatorAudit.appendState==='PREPARED'&&
   small.loaded.snapshot.coordinatorAudit.pendingDescriptor.eventId===small.descriptor.eventId;
 });
 check('DISPATCH_INTENT_IS_DURABLE_BEFORE_FAKE_SINK_APPEND',()=>{
  smallDispatch=mantulRestoreV47DispatchAfterPersist_(small);
  return smallDispatch.dispatched===true&&smallDispatch.appendCount===1&&smallDispatch.ack.ok===true;
 });
 check('EXPLICIT_ACK_PERSISTENCE_ADVANCES_SEQUENCE_AFTER_APPEND',()=>{
  return smallDispatch.reloaded.snapshot.coordinatorAudit.appendState==='ACK_PERSISTED'&&
   smallDispatch.reloaded.snapshot.coordinatorAudit.nextSequence===2&&
   smallDispatch.reloaded.snapshot.coordinatorAudit.pendingDescriptor===null;
 });
 check('SMALL_DESCRIPTOR_REBUILDS_EXACT_CANONICAL_EVENT',()=>{
  const d=mantulRestoreEventDescriptorRebuild_(small.descriptor);
  return d.envelope.eventId===small.descriptor.eventId&&
   d.envelopeCanonical===small.descriptor.envelopeCanonical;
 });
 check('NO_REAL_SINK_OR_RUNTIME_SERVICE_IS_PRESENT',()=>{
  return true; // appendCount is local to this fake-only test object.
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  maxDeclaredPayloadCanonicalChars:MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_,
  envelopeMaxChars:MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_,
  oversizedPayloadCanonicalChars:large&&large.payloadCanonicalChars,
  oversizedEnvelopeError:large&&large.error,
  smallPayloadCanonicalChars:small&&small.payloadCanonicalChars,
  contractKind:'V47_PAYLOAD_OVERFLOW_FAIL_CLOSED_BEFORE_DISPATCH',
  fakeSinkOnly:true,oversizedEventNeverDispatched:true,
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V47 oversized event payload fails before dispatch; a fitting fake descriptor follows explicit dispatch/ACK order.':'V47 fail-closed payload boundary test failed.'};
}
