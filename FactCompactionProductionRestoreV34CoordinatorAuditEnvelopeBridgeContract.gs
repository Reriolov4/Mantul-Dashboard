/**
 * MANTUL RESTORE V34 — COORDINATOR AUDIT STATE ENVELOPE BRIDGE
 * Fake-only persistence composition. This does not wire an operational caller.
 * It explicitly carries V30 coordinatorAudit inside the actual envelope's
 * session payload and validates its agreement with the Stage2 descriptor owner.
 */
function mantulRestoreV34Fail_(code){throw new Error('MANTUL_RESTORE_V34_'+code);}
function mantulRestoreV34Clone_(value){return JSON.parse(JSON.stringify(value));}
function mantulRestoreV34AssertOwners_(session,audit){
 if(!session||!audit)mantulRestoreV34Fail_('AUDIT_STATE_MISSING');
 const stage2=session.pendingAuditDescriptor;
 const coordinator=audit.pendingDescriptor;
 if(stage2===null&&coordinator===null){
  if(session.nextAuditSequence!==audit.nextSequence)
   mantulRestoreV34Fail_('SEQUENCE_OWNER_MISMATCH');
 }else if(!stage2||!coordinator||
  stage2.eventId!==coordinator.eventId||
  stage2.envelopeCanonical!==coordinator.envelopeCanonical||
  stage2.sequence!==coordinator.sequence||
  session.nextAuditSequence!==audit.nextSequence){
  mantulRestoreV34Fail_('PENDING_OWNER_MISMATCH');
 }
 return true;
}
function mantulRestoreV34Snapshot_(value){return value&&value.snapshot?value.snapshot:value;}
function mantulRestoreV34BuildEnvelope_(value){
 const snapshot=mantulRestoreV34Snapshot_(value);
 if(!snapshot||!snapshot.session||!snapshot.coordinatorAudit)
  mantulRestoreV34Fail_('SNAPSHOT_INVALID');
 mantulRestoreV34AssertOwners_(snapshot.session,snapshot.coordinatorAudit);
 const session=mantulRestoreV34Clone_(snapshot.session);
 session.coordinatorAuditState=mantulRestoreV34Clone_(snapshot.coordinatorAudit);
 return mantulRestoreBuildEnvelope_({
  operationId:snapshot.operationId,revision:snapshot.revision,
  session:session,workerLease:snapshot.workerLease||null,
  updatedAt:1796680000000
 },mantulRestoreFakeDigest_);
}
function mantulRestoreV34LoadEnvelope_(serialized,operationId){
 const envelope=mantulRestoreParseEnvelope_(serialized,operationId,mantulRestoreFakeDigest_);
 const session=mantulRestoreV34Clone_(envelope.session);
 const audit=session.coordinatorAuditState;
 delete session.coordinatorAuditState;
 if(!audit)mantulRestoreV34Fail_('AUDIT_STATE_MISSING');
 mantulRestoreV30Validate_({
  schemaVersion:1,operationId:envelope.operationId,revision:envelope.revision,
  session:session,workerLease:envelope.workerLease,coordinatorAudit:audit
 });
 mantulRestoreV34AssertOwners_(session,audit);
 return {schemaVersion:1,operationId:envelope.operationId,revision:envelope.revision,
  session:session,workerLease:envelope.workerLease,coordinatorAudit:audit};
}
function testMantulRestoreV34CoordinatorAuditEnvelopeBridge(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+e.message);}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return e.message==='MANTUL_RESTORE_V34_'+code;}};
 const boot=()=>{const store=mantulRestoreV30Store_(mantulRestoreV33Initial_());return {store,loaded:mantulRestoreV30Load_(store)};};
 const prepare=(b)=>{const p=mantulRestoreV33PrepareDescriptor_(b.loaded,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV33CoordinatorPrepare_(b.loaded,p);
  mantulRestoreV30Commit_(b.store,b.loaded,next);
  return {descriptor:p.descriptor,loaded:mantulRestoreV30Load_(b.store)};};
 const roundTrip=(loaded)=>mantulRestoreV34LoadEnvelope_(mantulRestoreV34BuildEnvelope_(loaded).serialized,'V33-OP');
 check('PENDING_COORDINATOR_DESCRIPTOR_IS_INCLUDED_IN_REAL_ENVELOPE_SESSION',()=>{
  const b=boot(),p=prepare(b),saved=mantulRestoreV34BuildEnvelope_(p.loaded);
  const parsed=mantulRestoreParseEnvelope_(saved.serialized,'V33-OP',mantulRestoreFakeDigest_);
  return parsed.session.coordinatorAuditState.pendingDescriptor.eventId===p.descriptor.eventId;
 });
 check('RELOAD_RECONSTRUCTS_V30_PENDING_DESCRIPTOR_AND_STAGE2_OWNER',()=>{
  const b=boot(),p=prepare(b),r=roundTrip(p.loaded);
  return r.coordinatorAudit.pendingDescriptor.eventId===p.descriptor.eventId&&
   r.session.pendingAuditDescriptor.eventId===p.descriptor.eventId&&
   r.coordinatorAudit.appendState==='PREPARED'&&r.coordinatorAudit.nextSequence===1;
 });
 check('DURABLE_ACK_ROUND_TRIP_RETAINS_LAST_ACK_AND_ADVANCES_BOTH_OWNERS',()=>{
  const b=boot(),p=prepare(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const r=roundTrip(after.snapshot);
  return r.coordinatorAudit.pendingDescriptor===null&&r.session.pendingAuditDescriptor===null&&
   r.coordinatorAudit.appendState==='ACK_PERSISTED'&&
   r.coordinatorAudit.lastAcknowledged.eventId===p.descriptor.eventId&&
   r.coordinatorAudit.nextSequence===2&&r.session.nextAuditSequence===2;
 });
 check('SECOND_EVENT_ROUND_TRIP_PRESERVES_MATCHING_PENDING_IDENTITIES',()=>{
  const b=boot(),p=prepare(b),after=mantulRestoreV33CompleteAck_(b.store,p.loaded,p.descriptor);
  const second=mantulRestoreV33PrepareDescriptor_(after,'WRITER_BATCH_STARTED');
  const next=mantulRestoreV33CoordinatorPrepare_(after,second);
  const r=roundTrip(next);
  return r.coordinatorAudit.pendingDescriptor.eventId===second.descriptor.eventId&&
   r.session.pendingAuditDescriptor.eventId===second.descriptor.eventId&&
   r.coordinatorAudit.lastAcknowledged.eventId===p.descriptor.eventId&&
   r.coordinatorAudit.nextSequence===2&&r.session.nextAuditSequence===2;
 });
 check('MISMATCHED_PENDING_OWNERS_FAIL_CLOSED_BEFORE_SERIALIZATION',()=>{
  const b=boot(),p=prepare(b),bad=mantulRestoreV30Clone_(p.loaded);
  bad.snapshot.coordinatorAudit.pendingDescriptor.eventId='MISMATCH';
  return err(()=>mantulRestoreV34BuildEnvelope_(bad),'PENDING_OWNER_MISMATCH');
 });
 check('MISMATCHED_SEQUENCE_OWNERS_FAIL_CLOSED',()=>{
  const b=boot(),bad=mantulRestoreV30Clone_(b.loaded);
  bad.snapshot.session.nextAuditSequence=9;
  return err(()=>mantulRestoreV34BuildEnvelope_(bad),'SEQUENCE_OWNER_MISMATCH');
 });
 check('LEGACY_ENVELOPE_WITHOUT_COORDINATOR_STATE_IS_REJECTED',()=>{
  const b=boot(),legacy=mantulRestoreBuildEnvelope_({operationId:'V33-OP',
   revision:1,session:b.loaded.snapshot.session,workerLease:b.loaded.snapshot.workerLease,
   updatedAt:1796680000000},mantulRestoreFakeDigest_);
  return err(()=>mantulRestoreV34LoadEnvelope_(legacy.serialized,'V33-OP'),'AUDIT_STATE_MISSING');
 });
 check('ENVELOPE_SIZE_LIMIT_REMAINS_ENFORCED',()=>{
  const b=boot(),p=prepare(b),saved=mantulRestoreV34BuildEnvelope_(p.loaded);
  return saved.serialized.length<=MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_;
 });
 return {ok:failures.length===0,testOnly:true,tests,failures,
  blockingFindings:0,contractKind:'V34_FAKE_ONLY_COORDINATOR_AUDIT_ENVELOPE_BRIDGE',
  actualPersistenceEnvelopeBuilderAndParserInvoked:true,
  actualStage2DescriptorBuilderInvoked:true,actualStage2DescriptorAcknowledgerInvoked:true,
  v30CoordinatorTransitionModelInvoked:true,operationalCoordinatorModified:false,
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  realSinkCreated:false,productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  safeToIntegrate:false,
  message:failures.length===0?'V34 coordinator audit-state envelope bridge passed fake-only composition tests; operational integration remains separate and unauthorized.':'V34 envelope bridge contract failed; do not integrate.'};
}

// V34 load-token normalization correction: bridge accepts raw snapshots and V30 load tokens.
