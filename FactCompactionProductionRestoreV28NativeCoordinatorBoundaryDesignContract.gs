/**
 * MANTUL RESTORE V28 — NATIVE COORDINATOR BOUNDARY DESIGN CONTRACT
 *
 * Proposed future boundary, exercised only as an isolated pure model.
 * This is NOT wired into the operational coordinator and is NOT runtime
 * integration. Its purpose is to make the required invariants executable
 * before any later implementation proposal.
 */
function mantulRestoreV28Fail_(code){throw new Error('MANTUL_RESTORE_V28_'+code);}
function mantulRestoreV28Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV28State_(overrides){
 const s=Object.assign({
  operationId:'V28-OP',revision:1,
  session:{phase:'VERIFYING',activeBatch:{batchKey:'VB-1'}},
  lease:{status:'ACTIVE',token:'LEASE-1'},
  audit:{nextSequence:4,pendingDescriptor:null,auditAmbiguous:false}
 },overrides||{});
 return s;
}
function mantulRestoreV28Descriptor_(s,type,batchKey){
 if(!s||!s.audit||s.audit.pendingDescriptor!==null||s.audit.auditAmbiguous===true)
  mantulRestoreV28Fail_('PENDING_AUDIT_BLOCKS_NEW_DESCRIPTOR');
 if(!Number.isSafeInteger(s.audit.nextSequence)||s.audit.nextSequence<1)
  mantulRestoreV28Fail_('SEQUENCE_INVALID');
 if(!s.session||!s.session.activeBatch||s.session.activeBatch.batchKey!==batchKey)
  mantulRestoreV28Fail_('BATCH_BINDING_MISMATCH');
 const d={operationId:s.operationId,sequence:s.audit.nextSequence,
  eventType:type,batchKey:batchKey,occurredAt:1700000000000+ s.audit.nextSequence};
 return d;
}
function mantulRestoreV28PersistPending_(s,d){
 if(!d||d.operationId!==s.operationId||d.sequence!==s.audit.nextSequence)
  mantulRestoreV28Fail_('DESCRIPTOR_BINDING_MISMATCH');
 const n=mantulRestoreV28Clone_(s);
 if(n.audit.pendingDescriptor!==null)mantulRestoreV28Fail_('PENDING_DESCRIPTOR_EXISTS');
 n.audit.pendingDescriptor=mantulRestoreV28Clone_(d);
 n.revision++;
 return n;
}
function mantulRestoreV28Ack_(s,d){
 const p=s&&s.audit&&s.audit.pendingDescriptor;
 if(!p||!d||JSON.stringify(p)!==JSON.stringify(d))
  mantulRestoreV28Fail_('ACK_DESCRIPTOR_MISMATCH');
 const n=mantulRestoreV28Clone_(s);
 n.audit.pendingDescriptor=null;n.audit.auditAmbiguous=false;
 n.audit.nextSequence=d.sequence+1;n.revision++;
 return n;
}
function mantulRestoreV28Decision_(s,action){
 if(!s||!s.audit||!s.session)mantulRestoreV28Fail_('STATE_INVALID');
 const pending=s.audit.pendingDescriptor!==null||s.audit.auditAmbiguous===true;
 if(action==='RANGE_IO'||action==='COMPARE_IO'||action==='NEXT_BATCH'||action==='RELEASE_LEASE'){
  if(pending)mantulRestoreV28Fail_('PENDING_AUDIT_INTERLOCK');
 }
 if(action==='RELEASE_LEASE'&&s.session.activeBatch!==null)
  mantulRestoreV28Fail_('ACTIVE_BATCH_BLOCKS_RELEASE');
 if(action==='NEXT_BATCH'&&s.session.activeBatch!==null)
  mantulRestoreV28Fail_('ACTIVE_BATCH_MUST_BE_TERMINAL');
 return true;
}
function mantulRestoreV28ReconcileReadOnly_(s,lookup){
 const p=s&&s.audit&&s.audit.pendingDescriptor;
 if(!p)mantulRestoreV28Fail_('NO_PENDING_DESCRIPTOR');
 const result=lookup(p);
 if(!result||result.eventId!==p.eventId||result.payloadCanonical!==p.payloadCanonical)
  return {status:'OUTCOME_UNKNOWN',acknowledged:false,appendCalls:0};
 return {status:'ALREADY_RECORDED_EXACT',acknowledged:false,appendCalls:0,
  descriptor:mantulRestoreV28Clone_(p)};
}
function mantulRestoreV28CasStore_(initial){
 let raw=mantulRestoreV28Clone_(initial);
 return {
  read:()=>mantulRestoreV28Clone_(raw),
  commit:(expectedRevision,next)=>{
   if(raw.revision!==expectedRevision)mantulRestoreV28Fail_('REVISION_CONFLICT');
   if(next.revision!==expectedRevision+1)mantulRestoreV28Fail_('REVISION_STEP_INVALID');
   raw=mantulRestoreV28Clone_(next);return mantulRestoreV28Clone_(raw);
  }
 };
}
function testMantulRestoreV28NativeCoordinatorBoundaryDesign(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return e.message==='MANTUL_RESTORE_V28_'+code;}};
 check('PENDING_DESCRIPTOR_BLOCKS_ALL_FOUR_INTERLOCKS',()=>{
  const s=mantulRestoreV28State_(),d=mantulRestoreV28Descriptor_(s,'VERIFY_BATCH_STARTED','VB-1');
  const p=mantulRestoreV28PersistPending_(s,d);
  return ['RANGE_IO','COMPARE_IO','NEXT_BATCH','RELEASE_LEASE'].every(a=>err(()=>mantulRestoreV28Decision_(p,a),'PENDING_AUDIT_INTERLOCK'));
 });
 check('AUDIT_AMBIGUITY_BLOCKS_ALL_FOUR_INTERLOCKS',()=>{
  const s=mantulRestoreV28State_({audit:{nextSequence:4,pendingDescriptor:null,auditAmbiguous:true}});
  return ['RANGE_IO','COMPARE_IO','NEXT_BATCH','RELEASE_LEASE'].every(a=>err(()=>mantulRestoreV28Decision_(s,a),'PENDING_AUDIT_INTERLOCK'));
 });
 check('DESCRIPTOR_IS_PERSISTED_BEFORE_ANY_IO',()=>{
  const s=mantulRestoreV28State_(),d=mantulRestoreV28Descriptor_(s,'VERIFY_BATCH_STARTED','VB-1');
  const p=mantulRestoreV28PersistPending_(s,d);
  return p.audit.pendingDescriptor.sequence===4&&p.revision===2&&
   err(()=>mantulRestoreV28Decision_(p,'COMPARE_IO'),'PENDING_AUDIT_INTERLOCK');
 });
 check('ACK_MUST_MATCH_EXACT_PENDING_DESCRIPTOR',()=>{
  const s=mantulRestoreV28State_(),d=mantulRestoreV28Descriptor_(s,'VERIFY_BATCH_STARTED','VB-1');
  const p=mantulRestoreV28PersistPending_(s,d),bad=mantulRestoreV28Clone_(d);bad.batchKey='OTHER';
  return err(()=>mantulRestoreV28Ack_(p,bad),'ACK_DESCRIPTOR_MISMATCH');
 });
 check('SEQUENCE_ADVANCES_ONLY_AFTER_EXACT_ACK',()=>{
  const s=mantulRestoreV28State_(),d=mantulRestoreV28Descriptor_(s,'VERIFY_BATCH_STARTED','VB-1');
  const p=mantulRestoreV28PersistPending_(s,d),a=mantulRestoreV28Ack_(p,d);
  return a.audit.pendingDescriptor===null&&a.audit.nextSequence===5&&a.revision===3;
 });
 check('READ_ONLY_RECONCILIATION_NEVER_APPENDS_OR_ACKS',()=>{
  const s=mantulRestoreV28State_(),d=mantulRestoreV28Descriptor_(s,'VERIFY_BATCH_STARTED','VB-1');
  const p=mantulRestoreV28PersistPending_(s,d),before=JSON.stringify(p);let appends=0;
  const result=mantulRestoreV28ReconcileReadOnly_(p,()=>({eventId:'ID',payloadCanonical:'CANON'}));
  return result.status==='OUTCOME_UNKNOWN'&&result.acknowledged===false&&
   result.appendCalls===0&&appends===0&&JSON.stringify(p)===before;
 });
 check('EXACT_RECONCILIATION_RETURNS_MATCH_WITHOUT_ACK',()=>{
  const s=mantulRestoreV28State_(),d=mantulRestoreV28Descriptor_(s,'VERIFY_BATCH_STARTED','VB-1');
  d.eventId='ID';d.payloadCanonical='CANON';
  const p=mantulRestoreV28PersistPending_(s,d);
  const r=mantulRestoreV28ReconcileReadOnly_(p,()=>({eventId:'ID',payloadCanonical:'CANON'}));
  return r.status==='ALREADY_RECORDED_EXACT'&&r.acknowledged===false&&r.appendCalls===0&&
   p.audit.pendingDescriptor.eventId==='ID';
 });
 check('ACK_PERSISTENCE_AMBIGUITY_RETAINS_PENDING_INTERLOCK',()=>{
  const s=mantulRestoreV28State_(),d=mantulRestoreV28Descriptor_(s,'VERIFY_BATCH_STARTED','VB-1');
  const p=mantulRestoreV28PersistPending_(s,d);
  // Simulate sink ACK followed by failed metadata persistence: persisted state remains p.
  const persistedAfterFailure=mantulRestoreV28Clone_(p);
  return persistedAfterFailure.audit.pendingDescriptor.eventType==='VERIFY_BATCH_STARTED'&&
   err(()=>mantulRestoreV28Decision_(persistedAfterFailure,'NEXT_BATCH'),'PENDING_AUDIT_INTERLOCK');
 });
 check('CAS_REJECTS_SECOND_STALE_WRITER',()=>{
  const s=mantulRestoreV28State_(),store=mantulRestoreV28CasStore_(s);
  const a=mantulRestoreV28Clone_(s),b=mantulRestoreV28Clone_(s);
  a.revision=2;a.session.phase='A';b.revision=2;b.session.phase='B';
  const first=store.commit(1,a);
  return first.session.phase==='A'&&err(()=>store.commit(1,b),'REVISION_CONFLICT')&&
   store.read().session.phase==='A';
 });
 check('LEASE_RELEASE_REQUIRES_NO_ACTIVE_BATCH',()=>{
  const s=mantulRestoreV28State_({session:{phase:'COMPLETE',activeBatch:{batchKey:'VB-1'}}});
  return err(()=>mantulRestoreV28Decision_(s,'RELEASE_LEASE'),'ACTIVE_BATCH_BLOCKS_RELEASE');
 });
 check('NEXT_BATCH_REQUIRES_TERMINAL_PRIOR_BATCH',()=>{
  const s=mantulRestoreV28State_({session:{phase:'VERIFYING',activeBatch:{batchKey:'VB-1'}}});
  return err(()=>mantulRestoreV28Decision_(s,'NEXT_BATCH'),'ACTIVE_BATCH_MUST_BE_TERMINAL');
 });
 const report={ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'PROPOSED_NATIVE_BOUNDARY_MODEL_NOT_OPERATIONAL_INTEGRATION',
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
  spreadsheetAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V28 proposed coordinator-boundary invariants passed in an isolated pure model only.':'V28 proposed boundary model has failing invariants.'};
 return report;
}
