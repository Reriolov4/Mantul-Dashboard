/**
 * MANTUL RESTORE V31 — ADVERSARIAL RELOAD / TAMPER / CUT-POINT CONTRACT
 * Fake-only model layered over V30 proposal. No operational integration.
 */
function mantulRestoreV31Fail_(c){throw new Error('MANTUL_RESTORE_V31_'+c);}
function mantulRestoreV31Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV31Canonical_(x){
 if(x===null||typeof x!=='object')return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(mantulRestoreV31Canonical_).join(',')+']';
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+mantulRestoreV31Canonical_(x[k])).join(',')+'}';
}
function mantulRestoreV31Seal_(d){
 const body={operationId:d.operationId,sequence:d.sequence,eventType:d.eventType,
  batchKey:d.batchKey,eventId:d.eventId,envelopeCanonical:d.envelopeCanonical};
 d.descriptorCanonical=mantulRestoreV31Canonical_(body);return d;
}
function mantulRestoreV31Verify_(d){
 if(!d||typeof d.descriptorCanonical!=='string')mantulRestoreV31Fail_('DESCRIPTOR_SEAL_MISSING');
 const body={operationId:d.operationId,sequence:d.sequence,eventType:d.eventType,
  batchKey:d.batchKey,eventId:d.eventId,envelopeCanonical:d.envelopeCanonical};
 if(mantulRestoreV31Canonical_(body)!==d.descriptorCanonical)
  mantulRestoreV31Fail_('DESCRIPTOR_TAMPERED');
 return true;
}
function mantulRestoreV31ValidateState_(s){
 mantulRestoreV30Validate_(s);
 if(s.coordinatorAudit.pendingDescriptor)mantulRestoreV31Verify_(s.coordinatorAudit.pendingDescriptor);
 if(s.coordinatorAudit.lastAcknowledged){
  const a=s.coordinatorAudit.lastAcknowledged;
  if(typeof a.eventId!=='string'||!Number.isSafeInteger(a.sequence)||
     typeof a.envelopeCanonical!=='string')mantulRestoreV31Fail_('ACK_RECEIPT_INVALID');
 }
 const t=s.coordinatorAudit.pendingTerminalReceipt;
 if(t!==null&&t!==undefined){
  if(!s.session.lastBatchReceipt||
     t.batchKey!==s.session.lastBatchReceipt.batchKey||
     t.receiptDigest!==s.session.lastBatchReceipt.receiptDigest)
   mantulRestoreV31Fail_('TERMINAL_RECEIPT_BINDING_INVALID');
 }
 return true;
}
function mantulRestoreV31Serialize_(s){
 mantulRestoreV31ValidateState_(s);
 const serialized=mantulRestoreV31Canonical_(s);
 if(serialized.length>8000)mantulRestoreV31Fail_('PERSISTENCE_LIMIT_EXCEEDED');
 return serialized;
}
function mantulRestoreV31Reload_(serialized){
 if(typeof serialized!=='string'||serialized.length>8000)
  mantulRestoreV31Fail_('SERIALIZED_SIZE_INVALID');
 let s;try{s=JSON.parse(serialized);}catch(e){mantulRestoreV31Fail_('JSON_CORRUPT');}
 mantulRestoreV31ValidateState_(s);return s;
}
function mantulRestoreV31CutStore_(initial,mode){
 let raw=mantulRestoreV31Clone_(initial),fail=mode||'NONE';
 return {
  read:()=>mantulRestoreV31Clone_(raw),
  commit:(expected,next)=>{
   if(raw.revision!==expected)mantulRestoreV30Fail_('REVISION_CONFLICT');
   if(fail==='BEFORE_WRITE')mantulRestoreV31Fail_('COMMIT_FAILED_BEFORE_WRITE');
   raw=mantulRestoreV31Clone_(next);
   if(fail==='AFTER_WRITE')mantulRestoreV31Fail_('COMMIT_OUTCOME_UNKNOWN_AFTER_WRITE');
   return mantulRestoreV31Clone_(raw);
  }
 };
}
function testMantulRestoreV31AdversarialReloadContract(){
 let tests=0;const failures=[];
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+e.message);}};
 const err=(f,c)=>{try{f();return false;}catch(e){return e.message==='MANTUL_RESTORE_V31_'+c||e.message==='MANTUL_RESTORE_V30_'+c;}};
 const state=()=>mantulRestoreV30Initial_('V31-OP');
 const desc=s=>mantulRestoreV31Seal_({operationId:s.operationId,sequence:1,
  eventType:'WRITER_BATCH_STARTED',batchKey:'BATCH-1',eventId:'V31-EVENT-1',
  envelopeCanonical:'{"operationId":"V31-OP","sequence":1,"eventType":"WRITER_BATCH_STARTED"}'});
 check('PENDING_DESCRIPTOR_SURVIVES_JSON_SERIALIZE_RELOAD',()=>{
  const s=state();s.coordinatorAudit.pendingDescriptor=desc(s);s.coordinatorAudit.appendState='DISPATCH_MAY_HAVE_STARTED';s.coordinatorAudit.auditAmbiguous=true;
  const re=mantulRestoreV31Reload_(mantulRestoreV31Serialize_(s));
  return re.coordinatorAudit.pendingDescriptor.descriptorCanonical===s.coordinatorAudit.pendingDescriptor.descriptorCanonical&&
   re.coordinatorAudit.auditAmbiguous===true&&re.coordinatorAudit.nextSequence===1;
 });
 check('EVENT_ID_TAMPERING_IS_REJECTED_AFTER_RELOAD',()=>{
  const s=state();s.coordinatorAudit.pendingDescriptor=desc(s);s.coordinatorAudit.appendState='PREPARED';
  const tampered=mantulRestoreV31Clone_(s);tampered.coordinatorAudit.pendingDescriptor.eventId='FORGED';
  return err(()=>mantulRestoreV31Serialize_(tampered),'DESCRIPTOR_TAMPERED');
 });
 check('SEQUENCE_TAMPERING_IS_REJECTED_AFTER_RELOAD',()=>{
  const s=state();s.coordinatorAudit.pendingDescriptor=desc(s);s.coordinatorAudit.appendState='PREPARED';
  const tampered=mantulRestoreV31Clone_(s);tampered.coordinatorAudit.pendingDescriptor.sequence=9;
  return err(()=>mantulRestoreV31ValidateState_(tampered),'DESCRIPTOR_TAMPERED')||
   err(()=>mantulRestoreV30Validate_(tampered),'DESCRIPTOR_STATE_INVALID');
 });
 check('BATCH_IDENTITY_TAMPERING_IS_REJECTED',()=>{
  const s=state();s.coordinatorAudit.pendingDescriptor=desc(s);s.coordinatorAudit.appendState='PREPARED';
  const tampered=mantulRestoreV31Clone_(s);tampered.coordinatorAudit.pendingDescriptor.batchKey='OTHER';
  return err(()=>mantulRestoreV31ValidateState_(tampered),'DESCRIPTOR_TAMPERED');
 });
 check('ENVELOPE_CANONICAL_TAMPERING_IS_REJECTED',()=>{
  const s=state();s.coordinatorAudit.pendingDescriptor=desc(s);s.coordinatorAudit.appendState='PREPARED';
  const tampered=mantulRestoreV31Clone_(s);tampered.coordinatorAudit.pendingDescriptor.envelopeCanonical+=' ';
  return err(()=>mantulRestoreV31ValidateState_(tampered),'DESCRIPTOR_TAMPERED');
 });
 check('CORRUPT_JSON_IS_FAIL_CLOSED',()=>err(()=>mantulRestoreV31Reload_('{"revision":'),'JSON_CORRUPT'));
 check('PENDING_STATE_WITHOUT_DESCRIPTOR_IS_REJECTED',()=>{
  const s=state();s.coordinatorAudit.appendState='DISPATCH_MAY_HAVE_STARTED';s.coordinatorAudit.auditAmbiguous=true;
  return err(()=>mantulRestoreV31ValidateState_(s),'PENDING_STATE_INCONSISTENT');
 });
 check('BEFORE_WRITE_FAILURE_RELOADS_OLD_STATE',()=>{
  const st=mantulRestoreV31CutStore_(state(),'BEFORE_WRITE'),l=mantulRestoreV30Load_(st);
  const d=desc(l.snapshot),next=mantulRestoreV30Prepare_(l,d);
  if(!err(()=>mantulRestoreV30Commit_(st,l,next),'COMMIT_FAILED_BEFORE_WRITE'))return false;
  return st.read().revision===1&&st.read().coordinatorAudit.pendingDescriptor===null;
 });
 check('AFTER_WRITE_EXCEPTION_RELOADS_NEW_PENDING_STATE',()=>{
  const st=mantulRestoreV31CutStore_(state(),'AFTER_WRITE'),l=mantulRestoreV30Load_(st);
  const d=desc(l.snapshot),next=mantulRestoreV30Prepare_(l,d);
  if(!err(()=>mantulRestoreV30Commit_(st,l,next),'COMMIT_OUTCOME_UNKNOWN_AFTER_WRITE'))return false;
  const re=st.read();
  return re.revision===2&&re.coordinatorAudit.pendingDescriptor.eventId===d.eventId;
 });
 check('RELOAD_AFTER_UNKNOWN_COMMIT_NEVER_REUSES_OLD_REVISION',()=>{
  const st=mantulRestoreV31CutStore_(state(),'AFTER_WRITE'),l=mantulRestoreV30Load_(st);
  const next=mantulRestoreV30Prepare_(l,desc(l.snapshot));
  try{mantulRestoreV30Commit_(st,l,next);}catch(e){}
  const fresh=mantulRestoreV30Load_(st);
  return fresh.observedRevision===2&&
   err(()=>mantulRestoreV30Commit_(st,l,next),'REVISION_CONFLICT');
 });
 check('TERMINAL_RECEIPT_MISMATCH_IS_REJECTED',()=>{
  const s=state();s.session.activeBatch=null;s.session.lastBatchReceipt={batchKey:'BATCH-1',receiptDigest:'DIGEST-A'};
  s.coordinatorAudit.pendingTerminalReceipt={batchKey:'BATCH-1',receiptDigest:'DIGEST-B'};
  return err(()=>mantulRestoreV31ValidateState_(s),'TERMINAL_RECEIPT_BINDING_INVALID');
 });
 check('TERMINAL_RECEIPT_ROUNDTRIPS_WITH_MATCHING_BATCH',()=>{
  const s=state(),receipt={batchKey:'BATCH-1',receiptDigest:'DIGEST-A'};
  s.session.activeBatch=null;s.session.lastBatchReceipt=receipt;
  s.coordinatorAudit.pendingTerminalReceipt=receipt;
  const re=mantulRestoreV31Reload_(mantulRestoreV31Serialize_(s));
  return re.coordinatorAudit.pendingTerminalReceipt.receiptDigest==='DIGEST-A';
 });
 check('ACK_SEQUENCE_AND_IDENTITY_ROUNDTRIP',()=>{
  const s=state();s.coordinatorAudit.appendState='ACK_PERSISTED';s.coordinatorAudit.nextSequence=2;
  s.coordinatorAudit.lastAcknowledged={eventId:'V31-EVENT-1',sequence:1,envelopeCanonical:'CANON'};
  const re=mantulRestoreV31Reload_(mantulRestoreV31Serialize_(s));
  return re.coordinatorAudit.nextSequence===2&&re.coordinatorAudit.lastAcknowledged.sequence===1;
 });
 check('PERSISTENCE_CAP_IS_NOT_SILENTLY_RAISED',()=>{
  const s=state();s.padding='x'.repeat(8100);
  return err(()=>mantulRestoreV31Serialize_(s),'PERSISTENCE_LIMIT_EXCEEDED');
 });
 check('SERIALIZED_ENVELOPE_SIZE_IS_MEASURED',()=>{
  const s=state(),serialized=mantulRestoreV31Serialize_(s);
  return serialized.length<=8000&&serialized.length===mantulRestoreV31Canonical_(s).length;
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V31_ADVERSARIAL_FAKE_MODEL_NOT_OPERATIONAL',
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V31 adversarial serialization, tamper, cut-point, and size tests passed in fake-only model.':'V31 exposed one or more contract gaps; do not integrate.'};
}
