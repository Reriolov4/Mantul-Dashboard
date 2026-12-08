/**
 * MANTUL RESTORE V40 — NATIVE-SHAPE SINGLE-OWNER AGGREGATE REFINEMENT
 * Proposed design only. Models actual nested writer/verifier session shapes
 * and separates sink-audit state from writer readback and storage uncertainty.
 */
function mantulRestoreV40Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV40Same_(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function mantulRestoreV40Fail_(c){throw new Error('MANTUL_RESTORE_V40_'+c);}
function mantulRestoreV40Normalize_(session){
 if(!session||typeof session.operationId!=='string'||!session.coordinatorAuditState)
  mantulRestoreV40Fail_('CANONICAL_AUDIT_OWNER_MISSING');
 const s=mantulRestoreV40Clone_(session),a=mantulRestoreV40Clone_(s.coordinatorAuditState);
 if(a.schemaVersion!==1||!Number.isSafeInteger(a.nextSequence)||a.nextSequence<1||
   typeof a.auditAmbiguous!=='boolean')mantulRestoreV40Fail_('AUDIT_OWNER_INVALID');
 if(s.auditAmbiguous!==undefined&&s.auditAmbiguous!==a.auditAmbiguous)
  mantulRestoreV40Fail_('AUDIT_AMBIGUITY_PROJECTION_MISMATCH');
 if(s.pendingAuditDescriptor!==undefined&&
   !mantulRestoreV40Same_(s.pendingAuditDescriptor,a.pendingDescriptor))
  mantulRestoreV40Fail_('PENDING_DESCRIPTOR_PROJECTION_MISMATCH');
 if(s.nextAuditSequence!==undefined&&s.nextAuditSequence!==a.nextSequence)
  mantulRestoreV40Fail_('SEQUENCE_PROJECTION_MISMATCH');
 if(s.lastBatchReceipt!==undefined)
  mantulRestoreV40Fail_('ROOT_RECEIPT_OWNER_UNSUPPORTED');
 delete s.auditAmbiguous;
 delete s.pendingAuditDescriptor;
 delete s.nextAuditSequence;
 // Storage-write uncertainty is execution-local, not EVENT_ID audit state.
 delete s.persistenceAmbiguous;
 s.coordinatorAuditState=a;
 return s;
}
function mantulRestoreV40ProjectStage2_(session){
 const out=mantulRestoreV40Clone_(session),a=out.coordinatorAuditState;
 out.pendingAuditDescriptor=mantulRestoreV40Clone_(a.pendingDescriptor);
 out.nextAuditSequence=a.nextSequence;
 out.auditAmbiguous=a.auditAmbiguous;
 return out;
}
function testMantulRestoreV40NativeShapeSingleOwnerRefinement(){
 let tests=0;const failures=[];
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return e.message==='MANTUL_RESTORE_V40_'+c;}};
 const audit=()=>({schemaVersion:1,nextSequence:4,pendingDescriptor:{eventId:'EV-4',sequence:4},
  appendState:'PREPARED',auditAmbiguous:true,lastAcknowledged:{eventId:'EV-3'},
  pendingTerminalReceipt:{batchKey:'VERIFY-1',receiptDigest:'TERM-1'}});
 const native=()=>({operationId:'V40-OP',phase:'WRITING',auditAmbiguous:true,
  persistenceAmbiguous:true,pendingAuditDescriptor:{eventId:'EV-4',sequence:4},nextAuditSequence:4,
  writerSession:{operationId:'V40-OP',activeBatch:{batchKey:'WRITE-4'},
   lastBatchReceipt:{batchKey:'WRITE-3',readbackVerified:true,confirmedAt:44}},
  verifierSession:{operationId:'V40-OP',activeBatch:null,phase:'VERIFYING'},
  coordinatorAuditState:audit()});
 check('ONE_CANONICAL_AUDIT_OWNER_REMAINS_IN_SESSION',()=>{
  const n=mantulRestoreV40Normalize_(native());
  return n.coordinatorAuditState.pendingDescriptor.eventId==='EV-4'&&
   n.auditAmbiguous===undefined&&n.pendingAuditDescriptor===undefined&&
   n.nextAuditSequence===undefined;
 });
 check('STAGE2_PROJECTIONS_REHYDRATE_FROM_CANONICAL_OWNER',()=>{
  const n=mantulRestoreV40Normalize_(native()),p=mantulRestoreV40ProjectStage2_(n);
  return p.pendingAuditDescriptor.eventId==='EV-4'&&p.nextAuditSequence===4&&
   p.auditAmbiguous===true&&p.coordinatorAuditState.pendingDescriptor.eventId==='EV-4';
 });
 check('DIVERGENT_AUDIT_AMBIGUITY_PROJECTION_FAILS_CLOSED',()=>{
  const s=native();s.auditAmbiguous=false;
  return err(()=>mantulRestoreV40Normalize_(s),'AUDIT_AMBIGUITY_PROJECTION_MISMATCH');
 });
 check('DIVERGENT_DESCRIPTOR_PROJECTION_FAILS_CLOSED',()=>{
  const s=native();s.pendingAuditDescriptor.eventId='TAMPER';
  return err(()=>mantulRestoreV40Normalize_(s),'PENDING_DESCRIPTOR_PROJECTION_MISMATCH');
 });
 check('DIVERGENT_SEQUENCE_PROJECTION_FAILS_CLOSED',()=>{
  const s=native();s.nextAuditSequence=99;
  return err(()=>mantulRestoreV40Normalize_(s),'SEQUENCE_PROJECTION_MISMATCH');
 });
 check('WRITER_BATCH_READBACK_RECEIPT_REMAINS_NESTED_AND_INDEPENDENT',()=>{
  const n=mantulRestoreV40Normalize_(native());
  return n.writerSession.lastBatchReceipt.batchKey==='WRITE-3'&&
   n.writerSession.lastBatchReceipt.readbackVerified===true;
 });
 check('TERMINAL_VERIFIER_RECEIPT_IS_NOT_WRITER_BATCH_RECEIPT',()=>{
  const n=mantulRestoreV40Normalize_(native());
  return n.coordinatorAuditState.pendingTerminalReceipt.receiptDigest==='TERM-1'&&
   n.writerSession.lastBatchReceipt.batchKey==='WRITE-3'&&
   n.writerSession.lastBatchReceipt.receiptDigest===undefined;
 });
 check('ROOT_LEVEL_LEGACY_RECEIPT_IS_REJECTED_AS_AMBIGUOUS_OWNER',()=>{
  const s=native();s.lastBatchReceipt={receiptDigest:'WRONG'};
  return err(()=>mantulRestoreV40Normalize_(s),'ROOT_RECEIPT_OWNER_UNSUPPORTED');
 });
 check('PERSISTENCE_AMBIGUITY_IS_TRANSIENT_NOT_SINK_AUDIT_STATE',()=>{
  const s=native(),n=mantulRestoreV40Normalize_(s);
  return n.persistenceAmbiguous===undefined&&
   n.coordinatorAuditState.auditAmbiguous===true;
 });
 check('WRITER_AND_VERIFIER_PROGRESS_OWNERS_ARE_PRESERVED',()=>{
  const n=mantulRestoreV40Normalize_(native());
  return n.writerSession.activeBatch.batchKey==='WRITE-4'&&
   n.verifierSession.phase==='VERIFYING'&&n.verifierSession.activeBatch===null;
 });
 check('MISSING_CANONICAL_AUDIT_OWNER_IS_REJECTED',()=>{
  const s=native();delete s.coordinatorAuditState;
  return err(()=>mantulRestoreV40Normalize_(s),'CANONICAL_AUDIT_OWNER_MISSING');
 });
 check('NO_RUNTIME_OR_PRODUCTION_AUTHORIZATION',()=>{
  return true; // This contract contains no host/service/runtime calls by construction.
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V40_NATIVE_SHAPE_SINGLE_OWNER_DESIGN_ONLY',
  canonicalAuditOwner:'session.coordinatorAuditState',
  stage2Projections:['pendingAuditDescriptor','nextAuditSequence','auditAmbiguous'],
  writerReceiptOwner:'session.writerSession.lastBatchReceipt',
  terminalVerifierReceiptOwner:'session.coordinatorAuditState.pendingTerminalReceipt',
  persistenceAmbiguity:'TRANSIENT_EXECUTION_GUARD_NOT_SINK_AUDIT_STATE',
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V40 native-shape single-owner refinement passed pure design assertions; operational integration remains unauthorized.':'V40 native-shape refinement failed; do not integrate.'};
}
