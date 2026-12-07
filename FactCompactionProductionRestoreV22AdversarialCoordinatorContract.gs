/**
 * MANTUL RESTORE — V22 ADVERSARIAL DESCRIPTOR / COORDINATOR CONTRACT
 *
 * Fake-only composition boundary. Binds V21 persisted Stage 2 descriptors to
 * immutable writer/verifier batch identities and coordinator blockers.
 * No runtime adapter, Apps Script services, or production resources.
 */
function mantulRestoreV22Fail_(code) {
  throw new Error('MANTUL_RESTORE_V22_' + code);
}
function mantulRestoreV22Session_(operationId, activeBatch) {
  return {operationId:operationId,nextAuditSequence:1,pendingAuditDescriptor:null,
    activeBatch:activeBatch,coordinatorPhase:'WRITING',auditAmbiguous:false,
    persistenceAmbiguous:false,lease:{status:'ACTIVE',token:'V22-LEASE'}};
}
function mantulRestoreV22Prepare_(session, eventType, batch, extra) {
  if(session.auditAmbiguous===true || session.persistenceAmbiguous===true) {
    mantulRestoreV22Fail_('UNRESOLVED_COORDINATOR_STATE');
  }
  if(!session.activeBatch || !batch ||
     session.activeBatch.batchKey!==batch.batchKey ||
     session.activeBatch.kind!==batch.kind ||
     session.activeBatch.sheetName!==batch.sheetName ||
     session.activeBatch.startRow!==batch.startRow ||
     session.activeBatch.endRow!==batch.endRow) {
    mantulRestoreV22Fail_('EVENT_BATCH_BINDING_MISMATCH');
  }
  const payload=Object.assign({batchKey:batch.batchKey,batchKind:batch.kind,
    sheetName:batch.sheetName,startRow:batch.startRow,endRow:batch.endRow,
    operationId:session.operationId},extra||{});
  return mantulRestoreEventDescriptorPrepare_(session,{
    eventType:eventType,actor:'restore-worker@example.invalid',
    occurredAt:1796659200000+session.nextAuditSequence,
    payload:payload
  });
}
function testMantulRestoreV22AdversarialCoordinatorDescriptorContract() {
  let tests=0; const failures=[];
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}
    catch(e){failures.push(name+':'+String(e&&e.message||e));}};
  const batch=(key,kind)=>({batchKey:key,kind:kind,sheetName:'P2_OUTLET_FACT',
    startRow:2,endRow:3});
  const ack=(s,p)=>mantulRestoreEventDescriptorAcknowledge_(p.session,p.descriptor);
  const event=(p)=>mantulRestoreEventDescriptorRebuild_(p.descriptor);
  const sink=()=>mantulAuditReconFakeSink_();

  check('WRITER_STARTED_DESCRIPTOR_BINDS_EXACT_ACTIVE_BATCH',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b);
    return p.descriptor.payload.batchKey===s.activeBatch.batchKey &&
      p.descriptor.payload.startRow===s.activeBatch.startRow &&
      p.descriptor.operationId===s.operationId;
  });
  check('WRITER_TERMINAL_EVENT_CANNOT_BE_REBOUND_TO_NEXT_BATCH',()=>{
    const b1=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b1);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b1),a=ack(s,p);
    a.activeBatch=batch('WB-2','WRITE_VALUES');
    try { mantulRestoreV22Prepare_(a,'WRITER_BATCH_SUCCEEDED',b1); return false; }
    catch(e) { return e.message==='MANTUL_RESTORE_V22_EVENT_BATCH_BINDING_MISMATCH'; }
  });
  check('MULTI_BATCH_SEQUENCE_ADVANCES_ONLY_AFTER_ACK',()=>{
    const b1=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b1);
    const p1=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b1);
    const a1=ack(s,p1),p2=mantulRestoreV22Prepare_(a1,'WRITER_BATCH_SUCCEEDED',b1);
    const a2=ack(a1,p2),b2=batch('WB-2','CLEAR_TAIL');a2.activeBatch=b2;
    const p3=mantulRestoreV22Prepare_(a2,'WRITER_BATCH_STARTED',b2);
    return [p1.descriptor.sequence,p2.descriptor.sequence,p3.descriptor.sequence].join(',')==='1,2,3' &&
      p3.descriptor.payload.batchKey==='WB-2';
  });
  check('WRITER_BATCH_ID_TAMPER_IS_DETECTED_BY_REBUILD',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b);
    const d=mantulRestoreEventDescriptorClone_(p.descriptor);d.payload.batchKey='WB-OTHER';
    try{event({descriptor:d});return false;}
    catch(e){return e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_DESCRIPTOR_MISMATCH';}
  });
  check('PROPERTY_WRITE_BEFORE_APPLY_FAILURE_RETAINS_PREVIOUS_STATE',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b);
    const store=mantulRestoreFakeStore_();store.state.failBeforeWrite=true;
    const env=mantulRestoreEventDescriptorFakePersist_(p.session,s.lease,1,100);
    let failed=false;try{store.saveVerified(env.serialized,'V22-OP');}
    catch(e){failed=e.message==='MANTUL_RESTORE_CONTRACT_PROPERTY_WRITE_FAILED_BEFORE_APPLY';}
    return failed&&store.state.raw===null&&p.session.pendingAuditDescriptor.eventId===p.descriptor.eventId;
  });
  check('PROPERTY_WRITE_AFTER_APPLY_RESTART_RELOADS_SAME_DESCRIPTOR',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b);
    const store=mantulRestoreFakeStore_(),env=mantulRestoreEventDescriptorFakePersist_(p.session,s.lease,1,100);
    store.state.failAfterWrite=true;let failed=false;
    try{store.saveVerified(env.serialized,'V22-OP');}catch(e){failed=true;}
    const loaded=mantulRestoreParseEnvelope_(store.state.raw,'V22-OP',mantulRestoreFakeDigest_);
    const replay=event({descriptor:loaded.session.pendingAuditDescriptor});
    return failed&&replay.envelope.eventId===p.descriptor.eventId&&
      loaded.session.pendingAuditDescriptor.payload.batchKey==='WB-1'&&
      loaded.workerLease.token===s.lease.token;
  });
  check('APPEND_AMBIGUITY_RESTART_RECONCILES_READ_ONLY_SAME_EVENT',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b),st=sink();
    st.state.failAppendAfter=true;
    const append=mantulAuditReconAppendOnce_(st,event(p),mantulAuditReconFakeDigest_);
    const saved=mantulRestoreEventDescriptorFakePersist_(p.session,s.lease,1,100);
    const loaded=mantulRestoreParseEnvelope_(saved.serialized,'V22-OP',mantulRestoreFakeDigest_);
    const before=st.state.appendCalls;
    const recon=mantulAuditReconReadOnly_(st,event({descriptor:loaded.session.pendingAuditDescriptor}),mantulAuditReconFakeDigest_);
    return append.status==='OUTCOME_UNKNOWN'&&recon.status==='ALREADY_RECORDED_EXACT'&&
      st.state.appendCalls===before&&recon.acknowledged===true&&
      loaded.session.pendingAuditDescriptor.eventId===p.descriptor.eventId;
  });
  check('ABSENT_EVENT_RECONCILIATION_NEVER_DISPATCHES_SECOND_APPEND',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b),st=sink();
    const recon=mantulAuditReconReadOnly_(st,event(p),mantulAuditReconFakeDigest_);
    return recon.status==='OUTCOME_UNKNOWN'&&recon.acknowledged===false&&st.state.appendCalls===0;
  });
  check('LEASE_AND_ACTIVE_BATCH_REMAIN_BLOCKED_WHILE_DESCRIPTOR_PENDING',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b);
    const saved=mantulRestoreEventDescriptorFakePersist_(p.session,s.lease,1,100);
    const loaded=mantulRestoreParseEnvelope_(saved.serialized,'V22-OP',mantulRestoreFakeDigest_);
    return loaded.session.pendingAuditDescriptor!==null&&
      loaded.session.activeBatch.batchKey==='WB-1'&&loaded.workerLease.status==='ACTIVE'&&
      mantulRestoreFakeRequireError_(()=>mantulRestoreFakeWorkerDecision_(loaded,'RELEASE'),'UNRESOLVED_BATCH_BLOCKS_RELEASE');
  });
  check('VERIFIER_STARTED_DESCRIPTOR_BINDS_ACTIVE_VERIFY_BATCH',()=>{
    const b=batch('VB-1','VERIFY'),s=mantulRestoreV22Session_('V22-OP',b);
    s.coordinatorPhase='VERIFYING';
    const p=mantulRestoreV22Prepare_(s,'VERIFY_BATCH_STARTED',b);
    return p.descriptor.payload.batchKey==='VB-1'&&p.descriptor.payload.batchKind==='VERIFY';
  });
  check('VERIFIER_SUCCESS_DESCRIPTOR_ADVANCES_SEQUENCE_AFTER_ACK',()=>{
    const b=batch('VB-1','VERIFY'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'VERIFY_BATCH_STARTED',b),a=ack(s,p);
    const q=mantulRestoreV22Prepare_(a,'VERIFY_BATCH_SUCCEEDED',b);
    return q.descriptor.sequence===2&&q.descriptor.payload.batchKey==='VB-1';
  });
  check('VERIFIER_MISMATCH_ACK_DOES_NOT_CLEAR_RECOVERY_REQUIRED',()=>{
    const b=batch('VB-1','VERIFY'),s=mantulRestoreV22Session_('V22-OP',b);
    s.coordinatorPhase='RECOVERY_REQUIRED';
    const p=mantulRestoreV22Prepare_(s,'VERIFY_BATCH_MISMATCH',b,{mismatchCode:'CELL_MISMATCH'});
    const st=sink(),result=mantulAuditReconAppendOnce_(st,event(p),mantulAuditReconFakeDigest_);
    return result.status==='ACKNOWLEDGED'&&s.coordinatorPhase==='RECOVERY_REQUIRED'&&
      p.descriptor.payload.mismatchCode==='CELL_MISMATCH';
  });
  check('AUDIT_AMBIGUITY_BLOCKS_SEQUENCE_AND_LEASE_RELEASE',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b);
    p.session.auditAmbiguous=true;
    const canAdvance=(()=>{try{mantulRestoreV22Prepare_(p.session,'WRITER_BATCH_SUCCEEDED',b);return true;}catch(e){return false;}})();
    const saved=mantulRestoreEventDescriptorFakePersist_(p.session,s.lease,1,100);
    const loaded=mantulRestoreParseEnvelope_(saved.serialized,'V22-OP',mantulRestoreFakeDigest_);
    return !canAdvance&&loaded.session.pendingAuditDescriptor.eventId===p.descriptor.eventId&&
      loaded.workerLease.token===s.lease.token;
  });
  check('OPERATOR_AUTHORIZATION_EVENTS_REMAIN_OUTSIDE_DESCRIPTOR_STREAM',()=>{
    const s=mantulRestoreV22Session_('V22-OP',batch('WB-1','WRITE_VALUES'));
    return ['AUTHORIZED','OPERATION_STARTED','RESTORE_AUTHORIZED'].every(t=>{
      try{mantulRestoreV22Prepare_(s,t,s.activeBatch);return false;}
      catch(e){return e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_EVENT_TYPE_NOT_ALLOWED';}
    });
  });
  check('DESCRIPTOR_OPERATION_ID_MISMATCH_REJECTED_BY_PERSISTENCE',()=>{
    const b=batch('WB-1','WRITE_VALUES'),s=mantulRestoreV22Session_('V22-OP',b);
    const p=mantulRestoreV22Prepare_(s,'WRITER_BATCH_STARTED',b);
    const bad=mantulRestoreEventDescriptorFakePersist_(p.session,s.lease,1,100);
    try{mantulRestoreParseEnvelope_(bad.serialized,'OTHER-OP',mantulRestoreFakeDigest_);return false;}
    catch(e){return e.message==='MANTUL_RESTORE_CONTRACT_OPERATION_BINDING_MISMATCH';}
  });
  const report={ok:failures.length===0,testOnly:true,tests,failures,
    runtimeIntegrated:false,adapterInvoked:false,spreadsheetAccessed:false,
    scriptPropertiesAccessed:false,lockServiceAccessed:false,sinkCreated:false,
    productionAccessed:false,backupAccessed:false,gateAccessed:false,
    rangeIOPerformed:false,productionMutationAllowed:false,phase5Allowed:false,
    phase6Allowed:false,exactlyOnceClaimed:false,
    message:failures.length===0
      ? 'V22 adversarial descriptor/coordinator fake contract passed; no runtime adapter or production resource was accessed.'
      : 'V22 adversarial descriptor/coordinator fake contract failed; no runtime adapter or production resource was accessed.'};
  return report;
}
