/**
 * MANTUL RESTORE V37 — SINGLE-OWNER COORDINATOR AGGREGATE DESIGN
 *
 * Design contract only. It does not change or invoke operational coordinator
 * code. The existing V1 persistence envelope remains the outer container.
 *
 * Canonical persisted owners:
 *   envelope.revision     -> sole concurrency revision
 *   envelope.workerLease  -> sole worker-lease record
 *   envelope.session      -> writer/verifier and operation session
 *   session.coordinatorAuditState -> sole EVENT_ID lifecycle / receipt owner
 *
 * Stage2-compatible pendingAuditDescriptor / nextAuditSequence and the legacy
 * lastBatchReceipt are transient projections only. They are stripped before
 * serialization and reconstructed from coordinatorAuditState after reload.
 */
function mantulRestoreV37Fail_(code){throw new Error('MANTUL_RESTORE_V37_'+code);}
function mantulRestoreV37Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV37Same_(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function mantulRestoreV37Normalize_(aggregate){
 if(!aggregate||typeof aggregate.operationId!=='string'||
    !Number.isSafeInteger(aggregate.revision)||aggregate.revision<1||
    !aggregate.session||!aggregate.coordinatorAudit)
  mantulRestoreV37Fail_('AGGREGATE_INVALID');
 const session=mantulRestoreV37Clone_(aggregate.session);
 const audit=mantulRestoreV37Clone_(aggregate.coordinatorAudit);
 if(session.operationId!==aggregate.operationId||
    audit.schemaVersion!==1||!Number.isSafeInteger(audit.nextSequence)||
    audit.nextSequence<1)mantulRestoreV37Fail_('OWNER_INVALID');
 // If a legacy/transient Stage2 projection is supplied, it must agree before
 // being removed. It is never allowed to become a second persisted owner.
 if(session.pendingAuditDescriptor!==undefined&&
    !mantulRestoreV37Same_(session.pendingAuditDescriptor,audit.pendingDescriptor))
  mantulRestoreV37Fail_('PENDING_PROJECTION_MISMATCH');
 if(session.nextAuditSequence!==undefined&&
    session.nextAuditSequence!==audit.nextSequence)
  mantulRestoreV37Fail_('SEQUENCE_PROJECTION_MISMATCH');
 if(session.lastBatchReceipt!==undefined&&
    !mantulRestoreV37Same_(session.lastBatchReceipt,audit.pendingTerminalReceipt))
  mantulRestoreV37Fail_('RECEIPT_PROJECTION_MISMATCH');
 if(session.coordinatorAuditState!==undefined&&
    !mantulRestoreV37Same_(session.coordinatorAuditState,audit))
  mantulRestoreV37Fail_('DUPLICATE_AUDIT_OWNER_MISMATCH');
 delete session.pendingAuditDescriptor;
 delete session.nextAuditSequence;
 delete session.lastBatchReceipt;
 delete session.coordinatorAuditState;
 session.coordinatorAuditState=audit;
 return {operationId:aggregate.operationId,revision:aggregate.revision,
  session:session,workerLease:aggregate.workerLease===undefined?null:
   mantulRestoreV37Clone_(aggregate.workerLease)};
}
function mantulRestoreV37BuildEnvelope_(aggregate,updatedAt,digest){
 const normalized=mantulRestoreV37Normalize_(aggregate);
 return mantulRestoreBuildEnvelope_({
  operationId:normalized.operationId,revision:normalized.revision,
  session:normalized.session,workerLease:normalized.workerLease,
  updatedAt:updatedAt
 },digest);
}
function mantulRestoreV37LoadEnvelope_(serialized,operationId,digest){
 const envelope=mantulRestoreParseEnvelope_(serialized,operationId,digest);
 const session=mantulRestoreV37Clone_(envelope.session);
 const audit=session.coordinatorAuditState;
 if(!audit)mantulRestoreV37Fail_('AUDIT_OWNER_MISSING');
 delete session.coordinatorAuditState;
 return {operationId:envelope.operationId,revision:envelope.revision,
  session:session,workerLease:envelope.workerLease,
  coordinatorAudit:audit,observedRevision:envelope.revision};
}
function mantulRestoreV37Stage2Projection_(aggregate){
 const out=mantulRestoreV37Clone_(aggregate.session);
 const audit=aggregate.coordinatorAudit;
 out.pendingAuditDescriptor=mantulRestoreV37Clone_(audit.pendingDescriptor);
 out.nextAuditSequence=audit.nextSequence;
 out.lastBatchReceipt=mantulRestoreV37Clone_(audit.pendingTerminalReceipt);
 return out;
}
function mantulRestoreV37CommitGuard_(loaded,next,currentRevision){
 if(!loaded||!next||loaded.observedRevision!==currentRevision||
    next.revision!==loaded.observedRevision+1)
  mantulRestoreV37Fail_('REVISION_CONFLICT');
 return true;
}
function testMantulRestoreV37SingleOwnerAggregateDesign(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return e.message==='MANTUL_RESTORE_V37_'+code;}};
 const digest=s=>'D'+String(s).length.toString().padStart(8,'0');
 const audit=()=>({schemaVersion:1,nextSequence:3,pendingDescriptor:{
  operationId:'V37-OP',sequence:3,eventId:'EV-3',envelopeCanonical:'CANON-3'},
  appendState:'PREPARED',auditAmbiguous:false,lastAcknowledged:{eventId:'EV-2'},
  pendingTerminalReceipt:{batchKey:'B-2',receiptDigest:'R-2'}});
 const aggregate=()=>({operationId:'V37-OP',revision:7,
  session:{operationId:'V37-OP',phase:'WRITING',activeBatch:{batchKey:'B-3'}},
  workerLease:{status:'ACTIVE',token:'L-1'},coordinatorAudit:audit()});
 check('NORMALIZED_ENVELOPE_HAS_ONE_AUDIT_OWNER',()=>{
  const n=mantulRestoreV37Normalize_(aggregate());
  return n.session.coordinatorAuditState.pendingDescriptor.eventId==='EV-3'&&
   n.session.pendingAuditDescriptor===undefined&&n.session.nextAuditSequence===undefined&&
   n.session.lastBatchReceipt===undefined;
 });
 check('STAGE2_FIELDS_ARE_TRANSIENT_PROJECTIONS_NOT_PERSISTED',()=>{
  const a=aggregate(),p=mantulRestoreV37Stage2Projection_(a);
  const n=mantulRestoreV37Normalize_({...a,session:p});
  return p.pendingAuditDescriptor.eventId==='EV-3'&&p.nextAuditSequence===3&&
   n.session.pendingAuditDescriptor===undefined&&n.session.nextAuditSequence===undefined;
 });
 check('DIVERGENT_PENDING_PROJECTION_REJECTED',()=>{
  const a=aggregate(),p=mantulRestoreV37Stage2Projection_(a);p.pendingAuditDescriptor.eventId='OTHER';
  return err(()=>mantulRestoreV37Normalize_({...a,session:p}),'PENDING_PROJECTION_MISMATCH');
 });
 check('DIVERGENT_SEQUENCE_PROJECTION_REJECTED',()=>{
  const a=aggregate(),p=mantulRestoreV37Stage2Projection_(a);p.nextAuditSequence=99;
  return err(()=>mantulRestoreV37Normalize_({...a,session:p}),'SEQUENCE_PROJECTION_MISMATCH');
 });
 check('DIVERGENT_TERMINAL_RECEIPT_PROJECTION_REJECTED',()=>{
  const a=aggregate(),p=mantulRestoreV37Stage2Projection_(a);p.lastBatchReceipt.receiptDigest='OTHER';
  return err(()=>mantulRestoreV37Normalize_({...a,session:p}),'RECEIPT_PROJECTION_MISMATCH');
 });
 check('V1_ENVELOPE_ROUND_TRIP_PRESERVES_SINGLE_OWNER_AND_LEASE',()=>{
  const a=aggregate(),saved=mantulRestoreV37BuildEnvelope_(a,100,digest);
  const r=mantulRestoreV37LoadEnvelope_(saved.serialized,'V37-OP',digest);
  return r.revision===7&&r.observedRevision===7&&r.workerLease.token==='L-1'&&
   r.coordinatorAudit.pendingDescriptor.eventId==='EV-3'&&
   r.session.pendingAuditDescriptor===undefined&&r.session.nextAuditSequence===undefined;
 });
 check('WORKER_OBSERVED_REVISION_IS_THE_ONLY_COMMIT_BASIS',()=>{
  const loaded={observedRevision:7},next={revision:8};
  return mantulRestoreV37CommitGuard_(loaded,next,7)===true&&
   err(()=>mantulRestoreV37CommitGuard_(loaded,next,8),'REVISION_CONFLICT');
 });
 check('STALE_WORKER_CANNOT_REBASE_TO_FRESH_REVISION',()=>{
  const loaded={observedRevision:7},next={revision:8};
  return err(()=>mantulRestoreV37CommitGuard_(loaded,next,8),'REVISION_CONFLICT');
 });
 check('WORKER_SESSION_AUDIT_AND_LEASE_SHARE_ONE_ENVELOPE',()=>{
  const n=mantulRestoreV37Normalize_(aggregate());
  return n.revision===7&&n.session.activeBatch.batchKey==='B-3'&&
   n.session.coordinatorAuditState.pendingDescriptor.eventId==='EV-3'&&
   n.workerLease.token==='L-1';
 });
 check('DUPLICATE_AUDIT_OWNER_MUST_MATCH_OR_FAIL_CLOSED',()=>{
  const a=aggregate(),p=mantulRestoreV37Stage2Projection_(a);
  p.coordinatorAuditState={schemaVersion:1,nextSequence:44};
  return err(()=>mantulRestoreV37Normalize_({...a,session:p}),'DUPLICATE_AUDIT_OWNER_MISMATCH');
 });
 check('NO_IMPLICIT_REVISION_INCREMENT_OR_REBASE',()=>{
  const a=aggregate(),n=mantulRestoreV37Normalize_(a);
  return n.revision===a.revision&&n.revision!==a.revision+1;
 });
 check('AUDIT_OWNER_REQUIRED_ON_RELOAD',()=>{
  const saved=mantulRestoreBuildEnvelope_({operationId:'V37-OP',revision:1,
   session:{operationId:'V37-OP'},workerLease:null,updatedAt:100},digest);
  return err(()=>mantulRestoreV37LoadEnvelope_(saved.serialized,'V37-OP',digest),'AUDIT_OWNER_MISSING');
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V37_SINGLE_OWNER_AGGREGATE_DESIGN_ONLY',
  envelopeSchemaVersion:1,operationalCoordinatorModified:false,
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,scriptPropertiesAccessed:false,realLockAccessed:false,
  realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V37 single-owner aggregate design passed pure/fake-only assertions; operational integration remains unauthorized.':'V37 single-owner aggregate design failed; do not integrate.'};
}
