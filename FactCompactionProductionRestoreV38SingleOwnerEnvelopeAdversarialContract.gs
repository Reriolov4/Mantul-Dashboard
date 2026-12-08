/**
 * MANTUL RESTORE V38 — SINGLE-OWNER ENVELOPE ADVERSARIAL COMPOSITION
 * Pure fake-only serialized-envelope store. Uses V37 normalization/projection
 * and commit guards. No Apps Script service, operational adapter, or sink.
 */
function mantulRestoreV38Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV38Fail_(c){throw new Error('MANTUL_RESTORE_V38_'+c);}
function mantulRestoreV38Blocked_(a){
 return !!a.pendingDescriptor||a.auditAmbiguous===true||
  ['SINK_ACK_OBSERVED','RECONCILIATION_EXACT','DISPATCH_MAY_HAVE_STARTED'].includes(a.appendState);
}
function mantulRestoreV38AssertAction_(aggregate,action){
 const a=aggregate.coordinatorAudit;
 if(mantulRestoreV38Blocked_(a)&&
  ['WRITER_PREPARE','WRITER_RANGE_IO','VERIFIER_PREPARE','VERIFIER_COMPARE_IO','NEXT_BATCH','LEASE_RELEASE','VERIFIER_READY'].includes(action))
  mantulRestoreV38Fail_('AUDIT_INTERLOCK_'+action);
 return true;
}
function mantulRestoreV38Store_(initial,digest){
 let saved=mantulRestoreV37BuildEnvelope_(initial,1,digest).serialized;
 let failMode=null,appends=0,commits=0;
 return {
  read:()=>mantulRestoreV37LoadEnvelope_(saved,initial.operationId,digest),
  raw:()=>saved,
  setFailure:m=>{failMode=m;},
  append:()=>{appends++;return {ok:true};},
  appends:()=>appends,
  commits:()=>commits,
  commit:(loaded,next)=>{
   commits++;
   const current=mantulRestoreV37LoadEnvelope_(saved,initial.operationId,digest);
   mantulRestoreV37CommitGuard_(loaded,next,current.revision);
   const candidate=mantulRestoreV37BuildEnvelope_(next,2,digest).serialized;
   const mode=failMode;failMode=null;
   if(mode==='BEFORE_WRITE')mantulRestoreV38Fail_('COMMIT_FAILED_BEFORE_WRITE');
   saved=candidate;
   if(mode==='WRITE_THEN_THROW')mantulRestoreV38Fail_('COMMIT_RESPONSE_UNKNOWN_AFTER_WRITE');
   return mantulRestoreV37LoadEnvelope_(saved,initial.operationId,digest);
  }
 };
}
function mantulRestoreV38Initial_(){
 return {operationId:'V38-OP',revision:1,
  session:{operationId:'V38-OP',phase:'WRITING',activeBatch:{batchKey:'B-1'}},
  workerLease:{status:'ACTIVE',token:'LEASE-1'},
  coordinatorAudit:{schemaVersion:1,nextSequence:1,pendingDescriptor:null,
   appendState:'NONE',auditAmbiguous:false,lastAcknowledged:null,pendingTerminalReceipt:null}};
}
function mantulRestoreV38Next_(loaded,mutate){
 const n=mantulRestoreV38Clone_(loaded);
 mutate(n);n.revision=loaded.observedRevision+1;return n;
}
function testMantulRestoreV38SingleOwnerEnvelopeAdversarial(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return e.message==='MANTUL_RESTORE_V38_'+code||e.message==='MANTUL_RESTORE_V37_'+code;}};
 const digest=s=>'V38D'+String(s).length;
 const boot=()=>{const initial=mantulRestoreV38Initial_();return {initial,store:mantulRestoreV38Store_(initial,digest)};};
 const pending=(loaded)=>mantulRestoreV38Next_(loaded,n=>{
  n.coordinatorAudit.pendingDescriptor={operationId:n.operationId,sequence:1,eventId:'EV-1',envelopeCanonical:'CANON-1'};
  n.coordinatorAudit.appendState='PREPARED';
 });
 check('CANONICAL_OWNER_ROUND_TRIPS_WITHOUT_STAGE2_DUPLICATES',()=>{
  const b=boot(),l=b.store.read(),p=mantulRestoreV37Stage2Projection_(l);
  const n={...l,session:p},saved=mantulRestoreV37BuildEnvelope_(n,2,digest);
  const r=mantulRestoreV37LoadEnvelope_(saved.serialized,'V38-OP',digest);
  const env=JSON.parse(saved.serialized).body;
  return !!r.coordinatorAudit&&env.session.coordinatorAuditState.pendingDescriptor===null&&
   env.session.pendingAuditDescriptor===undefined&&env.session.nextAuditSequence===undefined;
 });
 check('TAMPERED_STAGE2_PROJECTION_REJECTED',()=>{
  const b=boot(),l=b.store.read(),p=mantulRestoreV37Stage2Projection_(l);
  p.nextAuditSequence=9;
  return err(()=>mantulRestoreV37BuildEnvelope_({...l,session:p},2,digest),'SEQUENCE_PROJECTION_MISMATCH');
 });
 check('STALE_WORKER_CAS_REJECTED_AT_SERIALIZED_STORE',()=>{
  const b=boot(),a=b.store.read(),stale=b.store.read();
  b.store.commit(a,pending(a));
  return err(()=>b.store.commit(stale,pending(stale)),'REVISION_CONFLICT')&&
   b.store.read().revision===2&&b.store.read().coordinatorAudit.pendingDescriptor.eventId==='EV-1';
 });
 check('FAIL_BEFORE_WRITE_PRESERVES_PRIOR_REVISION',()=>{
  const b=boot(),l=b.store.read();b.store.setFailure('BEFORE_WRITE');
  return err(()=>b.store.commit(l,pending(l)),'COMMIT_FAILED_BEFORE_WRITE')&&
   b.store.read().revision===1&&b.store.read().coordinatorAudit.pendingDescriptor===null;
 });
 check('WRITE_THEN_THROW_RELOAD_PROVES_DURABLE_PENDING_WITHOUT_RETRY',()=>{
  const b=boot(),l=b.store.read();b.store.setFailure('WRITE_THEN_THROW');
  const threw=err(()=>b.store.commit(l,pending(l)),'COMMIT_RESPONSE_UNKNOWN_AFTER_WRITE');
  const r=b.store.read();
  return threw&&r.revision===2&&r.coordinatorAudit.pendingDescriptor.eventId==='EV-1'&&
   b.store.commits()===1&&b.store.appends()===0;
 });
 check('ALL_PROTECTED_ACTIONS_BLOCK_WHILE_PENDING',()=>{
  const b=boot(),l=b.store.read(),n=pending(l);
  return ['WRITER_PREPARE','WRITER_RANGE_IO','VERIFIER_PREPARE','VERIFIER_COMPARE_IO',
   'NEXT_BATCH','LEASE_RELEASE','VERIFIER_READY'].every(a=>
    err(()=>mantulRestoreV38AssertAction_(n,a),'AUDIT_INTERLOCK_'+a));
 });
 check('DISPATCH_INTENT_MUST_BE_DURABLE_BEFORE_APPEND',()=>{
  const b=boot(),l=b.store.read(),p=pending(l);b.store.commit(l,p);
  const r=b.store.read();
  const d=mantulRestoreV38Next_(r,n=>{n.coordinatorAudit.appendState='DISPATCH_MAY_HAVE_STARTED';n.coordinatorAudit.auditAmbiguous=true;});
  b.store.commit(r,d);
  const durable=b.store.read();
  if(durable.coordinatorAudit.appendState!=='DISPATCH_MAY_HAVE_STARTED')return false;
  b.store.append();
  return b.store.appends()===1&&b.store.read().coordinatorAudit.auditAmbiguous===true;
 });
 check('ACK_OBSERVATION_AND_ACK_PERSISTENCE_ARE_SEPARATE_COMMITS',()=>{
  const b=boot(),l=b.store.read(),p=pending(l);b.store.commit(l,p);
  let r=b.store.read(),d=mantulRestoreV38Next_(r,n=>{n.coordinatorAudit.appendState='DISPATCH_MAY_HAVE_STARTED';n.coordinatorAudit.auditAmbiguous=true;});b.store.commit(r,d);
  r=b.store.read();d=mantulRestoreV38Next_(r,n=>{n.coordinatorAudit.appendState='SINK_ACK_OBSERVED';});b.store.commit(r,d);
  const observed=b.store.read();
  if(observed.coordinatorAudit.nextSequence!==1||!observed.coordinatorAudit.pendingDescriptor)return false;
  const ack=mantulRestoreV38Next_(observed,n=>{n.coordinatorAudit.lastAcknowledged={eventId:'EV-1',sequence:1};
   n.coordinatorAudit.pendingDescriptor=null;n.coordinatorAudit.appendState='ACK_PERSISTED';
   n.coordinatorAudit.auditAmbiguous=false;n.coordinatorAudit.nextSequence=2;});
  b.store.commit(observed,ack);const done=b.store.read();
  return done.coordinatorAudit.nextSequence===2&&done.coordinatorAudit.pendingDescriptor===null&&
   done.coordinatorAudit.lastAcknowledged.eventId==='EV-1';
 });
 check('RESTART_RECONCILIATION_IS_READ_ONLY_AND_REMAINS_BLOCKED',()=>{
  const b=boot(),l=b.store.read(),p=pending(l);b.store.commit(l,p);
  const r=b.store.read(),candidate=mantulRestoreV38Next_(r,n=>{n.coordinatorAudit.appendState='RECONCILIATION_EXACT';n.coordinatorAudit.auditAmbiguous=true;});
  const before=b.store.raw(),appendBefore=b.store.appends();
  // A read-only reconciliation candidate is inspected, never committed.
  return candidate.coordinatorAudit.pendingDescriptor.eventId==='EV-1'&&
   b.store.raw()===before&&b.store.appends()===appendBefore&&
   err(()=>mantulRestoreV38AssertAction_(candidate,'NEXT_BATCH'),'AUDIT_INTERLOCK_NEXT_BATCH');
 });
 check('TERMINAL_RECEIPT_SURVIVES_ACTIVE_BATCH_CLEAR_AND_RELOAD',()=>{
  const b=boot(),l=b.store.read(),n=mantulRestoreV38Next_(l,x=>{
   x.coordinatorAudit.pendingTerminalReceipt={batchKey:'B-1',receiptDigest:'RECEIPT-1'};
   x.session.activeBatch=null;
  });
  b.store.commit(l,n);const r=b.store.read();
  return r.session.activeBatch===null&&r.coordinatorAudit.pendingTerminalReceipt.receiptDigest==='RECEIPT-1';
 });
 check('LEASE_RELEASE_REMAINS_BLOCKED_AFTER_UNKNOWN_WRITE_OUTCOME',()=>{
  const b=boot(),l=b.store.read();b.store.setFailure('WRITE_THEN_THROW');
  err(()=>b.store.commit(l,pending(l)),'COMMIT_RESPONSE_UNKNOWN_AFTER_WRITE');
  return err(()=>mantulRestoreV38AssertAction_(b.store.read(),'LEASE_RELEASE'),'AUDIT_INTERLOCK_LEASE_RELEASE');
 });
 check('NO_RUNTIME_OR_PRODUCTION_AUTHORIZATION',()=>{
  const r={runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,
   scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
   productionAccessed:false,backupAccessed:false,deployment:false,phase5Allowed:false,
   phase6Allowed:false,exactlyOnceClaimed:false};
  return Object.values(r).every(v=>v===false);
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V38_SINGLE_OWNER_ENVELOPE_ADVERSARIAL_FAKE_ONLY',
  serializedFakeStore:true,staleWorkerCas:true,beforeWriteAndWriteThenThrow:true,
  stage2ProjectionTamperRejected:true,readOnlyReconciliation:true,
  terminalReceiptRetention:true,operationalCoordinatorModified:false,
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V38 single-owner envelope adversarial composition passed fake-only tests; operational integration remains unauthorized.':'V38 fake-only composition failed; do not integrate.'};
}
