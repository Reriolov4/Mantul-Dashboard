/**
 * MANTUL RESTORE V30 — PERSISTED COORDINATOR AUDIT STATE SCHEMA
 *
 * Proposed schema and transition model only. Not wired to operational
 * coordinator, EVENT_ID adapter, Apps Script services, or production.
 *
 * Key rule: caller-observed revision is carried from load through commit.
 * Conflicts are fail-closed; no implicit reload/rebase/retry.
 */
function mantulRestoreV30Fail_(code){throw new Error('MANTUL_RESTORE_V30_'+code);}
function mantulRestoreV30Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulRestoreV30Initial_(operationId){
 return {
  schemaVersion:1,operationId:operationId,revision:1,
  session:{phase:'WRITING',activeBatch:{batchKey:'BATCH-1'},lastBatchReceipt:null},
  workerLease:{status:'ACTIVE',token:'LEASE-1'},
  coordinatorAudit:{
   schemaVersion:1,nextSequence:1,pendingDescriptor:null,
   appendState:'NONE',auditAmbiguous:false,lastAcknowledged:null,
   pendingTerminalReceipt:null
  }
 };
}
function mantulRestoreV30Validate_(s){
 if(!s||s.schemaVersion!==1||typeof s.operationId!=='string'||
    !Number.isSafeInteger(s.revision)||s.revision<1||
    !s.coordinatorAudit||s.coordinatorAudit.schemaVersion!==1||
    !Number.isSafeInteger(s.coordinatorAudit.nextSequence)||
    s.coordinatorAudit.nextSequence<1)mantulRestoreV30Fail_('ENVELOPE_INVALID');
 const a=s.coordinatorAudit;
 if(a.pendingDescriptor===null){
  if(a.appendState!=='NONE'&&a.appendState!=='ACK_PERSISTED')
   mantulRestoreV30Fail_('PENDING_STATE_INCONSISTENT');
 }else{
  const d=a.pendingDescriptor;
  if(d.operationId!==s.operationId||d.sequence!==a.nextSequence||
     typeof d.eventId!=='string'||typeof d.envelopeCanonical!=='string'||
     !d.eventId||!d.envelopeCanonical||
     !['PREPARED','DISPATCH_MAY_HAVE_STARTED','SINK_ACK_OBSERVED','RECONCILIATION_EXACT'].includes(a.appendState))
   mantulRestoreV30Fail_('DESCRIPTOR_STATE_INVALID');
 }
 if(a.auditAmbiguous!==true&&a.auditAmbiguous!==false)
  mantulRestoreV30Fail_('AMBIGUITY_FLAG_INVALID');
 return true;
}
function mantulRestoreV30Load_(store){
 const snapshot=store.read();
 mantulRestoreV30Validate_(snapshot);
 return {snapshot:snapshot,observedRevision:snapshot.revision,
  operationId:snapshot.operationId};
}
function mantulRestoreV30Commit_(store,loaded,next){
 if(!loaded||loaded.operationId!==next.operationId||
    !Number.isSafeInteger(loaded.observedRevision))
  mantulRestoreV30Fail_('LOAD_TOKEN_INVALID');
 if(next.revision!==loaded.observedRevision+1)
  mantulRestoreV30Fail_('REVISION_STEP_INVALID');
 mantulRestoreV30Validate_(next);
 return store.commit(loaded.observedRevision,next);
}
function mantulRestoreV30Store_(initial){
 let raw=mantulRestoreV30Clone_(initial);
 return {
  read:()=>mantulRestoreV30Clone_(raw),
  commit:(expected,next)=>{
   if(raw.revision!==expected)mantulRestoreV30Fail_('REVISION_CONFLICT');
   if(next.revision!==expected+1)mantulRestoreV30Fail_('REVISION_STEP_INVALID');
   raw=mantulRestoreV30Clone_(next);
   return mantulRestoreV30Clone_(raw);
  }
 };
}
function mantulRestoreV30Prepare_(loaded,descriptor){
 const s=mantulRestoreV30Clone_(loaded.snapshot),a=s.coordinatorAudit;
 if(a.pendingDescriptor!==null||a.auditAmbiguous||
    !['NONE','ACK_PERSISTED'].includes(a.appendState))
  mantulRestoreV30Fail_('AUDIT_PENDING_BLOCKS_PREPARE');
 if(!s.session.activeBatch||!descriptor||
    descriptor.operationId!==s.operationId||
    descriptor.sequence!==a.nextSequence||
    descriptor.batchKey!==s.session.activeBatch.batchKey||
    typeof descriptor.eventId!=='string'||
    typeof descriptor.envelopeCanonical!=='string')
  mantulRestoreV30Fail_('DESCRIPTOR_BINDING_INVALID');
 a.pendingDescriptor=mantulRestoreV30Clone_(descriptor);
 a.appendState='PREPARED';a.auditAmbiguous=false;
 s.revision=loaded.observedRevision+1;
 return s;
}
function mantulRestoreV30MarkDispatch_(loaded){
 const s=mantulRestoreV30Clone_(loaded.snapshot),a=s.coordinatorAudit;
 if(!a.pendingDescriptor||a.appendState!=='PREPARED')
  mantulRestoreV30Fail_('DISPATCH_WITHOUT_PERSISTED_DESCRIPTOR');
 a.appendState='DISPATCH_MAY_HAVE_STARTED';a.auditAmbiguous=true;
 s.revision=loaded.observedRevision+1;return s;
}
function mantulRestoreV30ObserveSinkAck_(loaded,descriptor){
 const s=mantulRestoreV30Clone_(loaded.snapshot),a=s.coordinatorAudit;
 if(!a.pendingDescriptor||
    a.pendingDescriptor.eventId!==descriptor.eventId||
    a.pendingDescriptor.envelopeCanonical!==descriptor.envelopeCanonical||
    !['DISPATCH_MAY_HAVE_STARTED','RECONCILIATION_EXACT'].includes(a.appendState))
  mantulRestoreV30Fail_('SINK_ACK_DESCRIPTOR_MISMATCH');
 a.appendState='SINK_ACK_OBSERVED';
 s.revision=loaded.observedRevision+1;return s;
}
function mantulRestoreV30PersistAck_(loaded,descriptor){
 const s=mantulRestoreV30Clone_(loaded.snapshot),a=s.coordinatorAudit;
 if(!a.pendingDescriptor||a.appendState!=='SINK_ACK_OBSERVED'||
    a.pendingDescriptor.eventId!==descriptor.eventId||
    a.pendingDescriptor.envelopeCanonical!==descriptor.envelopeCanonical)
  mantulRestoreV30Fail_('ACK_PERSISTENCE_PRECONDITION');
 a.lastAcknowledged={eventId:descriptor.eventId,sequence:descriptor.sequence,
  envelopeCanonical:descriptor.envelopeCanonical};
 a.pendingDescriptor=null;a.appendState='ACK_PERSISTED';
 a.auditAmbiguous=false;a.nextSequence=descriptor.sequence+1;
 s.revision=loaded.observedRevision+1;return s;
}
function mantulRestoreV30RecordReconciliation_(loaded,descriptor,exact){
 const s=mantulRestoreV30Clone_(loaded.snapshot),a=s.coordinatorAudit;
 if(!a.pendingDescriptor||a.pendingDescriptor.eventId!==descriptor.eventId||
    a.pendingDescriptor.envelopeCanonical!==descriptor.envelopeCanonical)
  mantulRestoreV30Fail_('RECONCILIATION_DESCRIPTOR_MISMATCH');
 if(exact){
  a.appendState='RECONCILIATION_EXACT';a.auditAmbiguous=true;
 }else{
  a.appendState='DISPATCH_MAY_HAVE_STARTED';a.auditAmbiguous=true;
 }
 s.revision=loaded.observedRevision+1;return s;
}
function mantulRestoreV30Decision_(loaded,action){
 const s=loaded.snapshot,a=s.coordinatorAudit;
 const blocked=a.pendingDescriptor!==null||a.auditAmbiguous===true||
  a.appendState==='SINK_ACK_OBSERVED'||a.appendState==='RECONCILIATION_EXACT';
 if(['RANGE_IO','COMPARE_IO','NEXT_BATCH','RELEASE_LEASE'].includes(action)&&blocked)
  mantulRestoreV30Fail_('PENDING_AUDIT_INTERLOCK');
 if(action==='NEXT_BATCH'&&s.session.activeBatch!==null)
  mantulRestoreV30Fail_('ACTIVE_BATCH_NOT_TERMINAL');
 if(action==='RELEASE_LEASE'&&s.session.activeBatch!==null)
  mantulRestoreV30Fail_('ACTIVE_BATCH_BLOCKS_RELEASE');
 return true;
}
function mantulRestoreV30TerminalReceipt_(loaded,receipt){
 const s=mantulRestoreV30Clone_(loaded.snapshot);
 if(!receipt||!s.session.activeBatch||
    receipt.batchKey!==s.session.activeBatch.batchKey||
    typeof receipt.receiptDigest!=='string'||!receipt.receiptDigest)
  mantulRestoreV30Fail_('TERMINAL_RECEIPT_INVALID');
 s.coordinatorAudit.pendingTerminalReceipt=mantulRestoreV30Clone_(receipt);
 s.session.lastBatchReceipt=mantulRestoreV30Clone_(receipt);
 s.session.activeBatch=null;
 s.revision=loaded.observedRevision+1;return s;
}
function testMantulRestoreV30PersistedCoordinatorAuditState(){
 let tests=0;const failures=[];
 const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+e.message);}};
 const err=(f,c)=>{try{f();return false;}catch(e){return e.message==='MANTUL_RESTORE_V30_'+c;}};
 const descriptor=(s)=>({operationId:s.operationId,sequence:s.coordinatorAudit.nextSequence,
  eventType:'WRITER_BATCH_STARTED',batchKey:s.session.activeBatch.batchKey,
  eventId:'EVENT-'+s.coordinatorAudit.nextSequence,envelopeCanonical:'CANON-'+s.coordinatorAudit.nextSequence});
 const boot=()=>{const s=mantulRestoreV30Initial_('V30-OP');return {store:mantulRestoreV30Store_(s),loaded:mantulRestoreV30Load_(mantulRestoreV30Store_(s))};};
 check('SCHEMA_HAS_EXPLICIT_AUDIT_OWNER_AND_REVISION',()=>{
  const s=mantulRestoreV30Initial_('OP');return s.coordinatorAudit.nextSequence===1&&
   s.coordinatorAudit.pendingDescriptor===null&&s.revision===1;
 });
 check('LOAD_TOKEN_CAPTURES_CALLER_OBSERVED_REVISION',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  return l.observedRevision===1&&l.operationId==='OP';
 });
 check('PENDING_DESCRIPTOR_COMMITTED_BEFORE_DISPATCH',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const next=mantulRestoreV30Prepare_(l,descriptor(l.snapshot));
  return next.coordinatorAudit.pendingDescriptor.eventId==='EVENT-1'&&next.revision===2&&
   err(()=>mantulRestoreV30Decision_({snapshot:next},'RANGE_IO'),'PENDING_AUDIT_INTERLOCK');
 });
 check('DISPATCH_REQUIRES_PERSISTED_PREPARED_DESCRIPTOR',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  return err(()=>mantulRestoreV30MarkDispatch_(l),'DISPATCH_WITHOUT_PERSISTED_DESCRIPTOR');
 });
 check('STALE_WORKER_COMMIT_IS_REJECTED_WITHOUT_REBASE',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),a=mantulRestoreV30Load_(st),b=mantulRestoreV30Load_(st);
  const na=mantulRestoreV30Prepare_(a,descriptor(a.snapshot));mantulRestoreV30Commit_(st,a,na);
  const nb=mantulRestoreV30Prepare_(b,descriptor(b.snapshot));
  return err(()=>mantulRestoreV30Commit_(st,b,nb),'REVISION_CONFLICT')&&st.read().revision===2;
 });
 check('CONFLICT_REQUIRES_RELOAD_NOT_AUTOMATIC_REBASE',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),a=mantulRestoreV30Load_(st),b=mantulRestoreV30Load_(st);
  const na=mantulRestoreV30Prepare_(a,descriptor(a.snapshot));mantulRestoreV30Commit_(st,a,na);
  const nb=mantulRestoreV30Prepare_(b,descriptor(b.snapshot));
  try{mantulRestoreV30Commit_(st,b,nb);return false;}catch(e){}
  const reloaded=mantulRestoreV30Load_(st);
  return reloaded.observedRevision===2&&reloaded.snapshot.coordinatorAudit.pendingDescriptor.eventId==='EVENT-1';
 });
 check('SINK_ACK_PERSISTENCE_FAILURE_LEAVES_DURABLE_PENDING',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const p=mantulRestoreV30Prepare_(l,descriptor(l.snapshot));mantulRestoreV30Commit_(st,l,p);
  const re=mantulRestoreV30Load_(st),d=re.snapshot.coordinatorAudit.pendingDescriptor;
  const dispatched=mantulRestoreV30MarkDispatch_(re);mantulRestoreV30Commit_(st,re,dispatched);
  const durable=st.read();
  return durable.coordinatorAudit.pendingDescriptor.eventId===d.eventId&&
   durable.coordinatorAudit.auditAmbiguous===true&&durable.revision===3;
 });
 check('READ_ONLY_EXACT_RECONCILIATION_DOES_NOT_ACK_OR_APPEND',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const p=mantulRestoreV30Prepare_(l,descriptor(l.snapshot));mantulRestoreV30Commit_(st,l,p);
  const r=mantulRestoreV30Load_(st),d=r.snapshot.coordinatorAudit.pendingDescriptor;
  const marked=mantulRestoreV30RecordReconciliation_(r,d,true);
  return marked.coordinatorAudit.pendingDescriptor.eventId===d.eventId&&
   marked.coordinatorAudit.auditAmbiguous===true&&marked.coordinatorAudit.nextSequence===1;
 });
 check('RECONCILIATION_EXACT_REQUIRES_SEPARATE_ACK_PERSISTENCE',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const p=mantulRestoreV30Prepare_(l,descriptor(l.snapshot));mantulRestoreV30Commit_(st,l,p);
  const r=mantulRestoreV30Load_(st),d=r.snapshot.coordinatorAudit.pendingDescriptor;
  const exact=mantulRestoreV30RecordReconciliation_(r,d,true);mantulRestoreV30Commit_(st,r,exact);
  const reload=mantulRestoreV30Load_(st);
  return err(()=>mantulRestoreV30Decision_(reload,'NEXT_BATCH'),'PENDING_AUDIT_INTERLOCK')&&
   reload.snapshot.coordinatorAudit.pendingDescriptor.eventId===d.eventId;
 });
 check('EXPLICIT_ACK_TRANSITION_ADVANCES_SEQUENCE_AFTER_EXACT_MATCH',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const p=mantulRestoreV30Prepare_(l,descriptor(l.snapshot));mantulRestoreV30Commit_(st,l,p);
  let r=mantulRestoreV30Load_(st),d=r.snapshot.coordinatorAudit.pendingDescriptor;
  let dispatched=mantulRestoreV30MarkDispatch_(r);mantulRestoreV30Commit_(st,r,dispatched);
  r=mantulRestoreV30Load_(st);let ack=mantulRestoreV30ObserveSinkAck_(r,d);mantulRestoreV30Commit_(st,r,ack);
  r=mantulRestoreV30Load_(st);let done=mantulRestoreV30PersistAck_(r,d);mantulRestoreV30Commit_(st,r,done);
  return st.read().coordinatorAudit.pendingDescriptor===null&&
   st.read().coordinatorAudit.nextSequence===2&&
   st.read().coordinatorAudit.lastAcknowledged.eventId===d.eventId;
 });
 check('ACK_METADATA_COMMIT_CONFLICT_REMAINS_BLOCKED',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const p=mantulRestoreV30Prepare_(l,descriptor(l.snapshot));mantulRestoreV30Commit_(st,l,p);
  let r=mantulRestoreV30Load_(st),d=r.snapshot.coordinatorAudit.pendingDescriptor;
  let dis=mantulRestoreV30MarkDispatch_(r);mantulRestoreV30Commit_(st,r,dis);
  r=mantulRestoreV30Load_(st);let observed=mantulRestoreV30ObserveSinkAck_(r,d);mantulRestoreV30Commit_(st,r,observed);
  const stale=mantulRestoreV30Load_(st),ack=mantulRestoreV30PersistAck_(stale,d);
  const competing=mantulRestoreV30Load_(st);const n=mantulRestoreV30Clone_(competing.snapshot);n.revision++;
  mantulRestoreV30Commit_(st,competing,n);
  return err(()=>mantulRestoreV30Commit_(st,stale,ack),'REVISION_CONFLICT')&&
   st.read().coordinatorAudit.pendingDescriptor.eventId===d.eventId&&
   st.read().coordinatorAudit.auditAmbiguous===true;
 });
 check('PENDING_DESCRIPTOR_BLOCKS_ALL_PROTECTED_ACTIONS',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const p=mantulRestoreV30Prepare_(l,descriptor(l.snapshot));
  return ['RANGE_IO','COMPARE_IO','NEXT_BATCH','RELEASE_LEASE'].every(a=>
   err(()=>mantulRestoreV30Decision_({snapshot:p},a),'PENDING_AUDIT_INTERLOCK'));
 });
 check('TERMINAL_RECEIPT_IS_PERSISTED_BEFORE_TERMINAL_AUDIT',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const receipt={batchKey:'BATCH-1',receiptDigest:'RECEIPT-DIGEST'};
  const n=mantulRestoreV30TerminalReceipt_(l,receipt);
  return n.session.activeBatch===null&&n.session.lastBatchReceipt.receiptDigest==='RECEIPT-DIGEST'&&
   n.coordinatorAudit.pendingTerminalReceipt.receiptDigest==='RECEIPT-DIGEST';
 });
 check('TERMINAL_RECEIPT_REJECTS_WRONG_BATCH',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  return err(()=>mantulRestoreV30TerminalReceipt_(l,{batchKey:'OTHER',receiptDigest:'D'}),'TERMINAL_RECEIPT_INVALID');
 });
 check('RANGE_IO_UNLOCKS_ONLY_AFTER_ACK_METADATA_COMMIT',()=>{
  const st=mantulRestoreV30Store_(mantulRestoreV30Initial_('OP')),l=mantulRestoreV30Load_(st);
  const d=descriptor(l.snapshot),p=mantulRestoreV30Prepare_(l,d);mantulRestoreV30Commit_(st,l,p);
  let r=mantulRestoreV30Load_(st);
  if(!err(()=>mantulRestoreV30Decision_(r,'RANGE_IO'),'PENDING_AUDIT_INTERLOCK'))return false;
  let dis=mantulRestoreV30MarkDispatch_(r);mantulRestoreV30Commit_(st,r,dis);
  r=mantulRestoreV30Load_(st);let observed=mantulRestoreV30ObserveSinkAck_(r,d);mantulRestoreV30Commit_(st,r,observed);
  r=mantulRestoreV30Load_(st);let ack=mantulRestoreV30PersistAck_(r,d);mantulRestoreV30Commit_(st,r,ack);
  return mantulRestoreV30Decision_(mantulRestoreV30Load_(st),'RANGE_IO')===true&&
   st.read().coordinatorAudit.nextSequence===2;
 });
 const result={ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'PROPOSED_PERSISTED_COORDINATOR_SCHEMA_NOT_OPERATIONAL',
  schemaVersion:1,operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V30 persisted coordinator audit-state schema and transition model passed fake-only tests.':'V30 schema/transition model has unresolved test failures.'};
 return result;
}
