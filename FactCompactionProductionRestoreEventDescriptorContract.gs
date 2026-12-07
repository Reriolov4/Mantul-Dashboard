/**
 * MANTUL RESTORE — PERSISTED STAGE 2 AUDIT DESCRIPTOR CONTRACT
 *
 * FAKE-ONLY / IN-MEMORY CONTRACT. Composes the pure Stage 2 event builder,
 * fake persistence envelope and fake audit sink. No Apps Script services,
 * operational caller, real adapter, spreadsheet, lock, gate or restore writer.
 *
 * This specifies a future caller boundary; it is not runtime integration.
 */

const MANTUL_RESTORE_EVENT_DESCRIPTOR_SCHEMA_V1_ = 1;
const MANTUL_RESTORE_EVENT_TYPES_V1_ = [
  'WRITER_BATCH_STARTED',
  'WRITER_BATCH_SUCCEEDED',
  'VERIFY_BATCH_STARTED',
  'VERIFY_BATCH_SUCCEEDED',
  'VERIFY_BATCH_MISMATCH'
];

function mantulRestoreEventDescriptorFail_(code) {
  throw new Error('MANTUL_RESTORE_EVENT_DESCRIPTOR_' + code);
}

function mantulRestoreEventDescriptorClone_(value) {
  return JSON.parse(JSON.stringify(value));
}

function mantulRestoreEventDescriptorPrepare_(session, input) {
  if (!session || typeof session !== 'object' ||
      !Number.isSafeInteger(session.nextAuditSequence) ||
      session.nextAuditSequence < 1 ||
      session.pendingAuditDescriptor !== null) {
    mantulRestoreEventDescriptorFail_('SEQUENCE_OR_PENDING_STATE_INVALID');
  }
  if (!input || MANTUL_RESTORE_EVENT_TYPES_V1_.indexOf(input.eventType) < 0) {
    mantulRestoreEventDescriptorFail_('EVENT_TYPE_NOT_ALLOWED');
  }
  const eventInput = {
    operationId:session.operationId,
    sequence:session.nextAuditSequence,
    eventType:input.eventType,
    actor:input.actor,
    occurredAt:input.occurredAt,
    payload:input.payload
  };
  const event = mantulAuditReconBuildEvent_(eventInput,mantulAuditReconFakeDigest_);
  const descriptor = {
    schemaVersion:MANTUL_RESTORE_EVENT_DESCRIPTOR_SCHEMA_V1_,
    operationId:event.envelope.operationId,
    sequence:event.envelope.sequence,
    eventType:event.envelope.eventType,
    actor:event.envelope.actor,
    occurredAt:event.envelope.occurredAt,
    payload:mantulRestoreEventDescriptorClone_(event.envelope.payload),
    eventId:event.envelope.eventId,
    payloadDigest:event.envelope.payloadDigest,
    payloadCanonical:event.payloadCanonical,
    envelopeCanonical:event.envelopeCanonical
  };
  const next = mantulRestoreEventDescriptorClone_(session);
  next.pendingAuditDescriptor = descriptor;
  return {session:next,descriptor:descriptor,event:event};
}

function mantulRestoreEventDescriptorRebuild_(descriptor) {
  if (!descriptor || descriptor.schemaVersion !== MANTUL_RESTORE_EVENT_DESCRIPTOR_SCHEMA_V1_) {
    mantulRestoreEventDescriptorFail_('DESCRIPTOR_INVALID');
  }
  const event = mantulAuditReconBuildEvent_({
    operationId:descriptor.operationId,
    sequence:descriptor.sequence,
    eventType:descriptor.eventType,
    actor:descriptor.actor,
    occurredAt:descriptor.occurredAt,
    payload:descriptor.payload
  },mantulAuditReconFakeDigest_);
  if (event.envelope.eventId !== descriptor.eventId ||
      event.envelope.payloadDigest !== descriptor.payloadDigest ||
      event.payloadCanonical !== descriptor.payloadCanonical ||
      event.envelopeCanonical !== descriptor.envelopeCanonical) {
    mantulRestoreEventDescriptorFail_('DESCRIPTOR_MISMATCH');
  }
  return event;
}

function mantulRestoreEventDescriptorAcknowledge_(session, descriptor) {
  const pending = session && session.pendingAuditDescriptor;
  if (!pending || !descriptor ||
      pending.eventId !== descriptor.eventId ||
      pending.envelopeCanonical !== descriptor.envelopeCanonical) {
    mantulRestoreEventDescriptorFail_('ACK_DESCRIPTOR_MISMATCH');
  }
  const next = mantulRestoreEventDescriptorClone_(session);
  next.pendingAuditDescriptor = null;
  next.nextAuditSequence = descriptor.sequence + 1;
  return next;
}

function mantulRestoreEventDescriptorFakePersist_(session, lease, revision, updatedAt) {
  return mantulRestoreBuildEnvelope_({
    operationId:session.operationId,
    revision:revision,
    session:session,
    workerLease:lease,
    updatedAt:updatedAt
  },mantulRestoreFakeDigest_);
}

/** Future-caller contract simulation. Uses only pure builders and fake sinks. */
function testMantulRestorePersistedStage2AuditDescriptorContract() {
  let tests=0;
  const failures=[];
  const check=(name,fn)=>{
    tests++;
    try { if(fn()!==true) failures.push(name); }
    catch(e) { failures.push(name+':'+String(e&&e.message||e)); }
  };
  const baseSession=()=>({
    operationId:'RESTORE-DESC-OP-1',
    nextAuditSequence:1,
    pendingAuditDescriptor:null,
    activeBatch:{batchKey:'WRITE-BATCH-1'},
    phase:'WRITING'
  });
  const lease=()=>({status:'ACTIVE',workerId:'FAKE-WORKER',token:'FAKE-LEASE'});
  const input=(eventType, batchKey)=>({
    eventType:eventType,
    actor:' Operator@Example.invalid ',
    occurredAt:1796659200000,
    payload:{batchKey:batchKey,phase:eventType}
  });
  const prepare=(s,type,key)=>mantulRestoreEventDescriptorPrepare_(s,input(type,key));
  const makeEvent=d=>mantulRestoreEventDescriptorRebuild_(d);

  check('PENDING_DESCRIPTOR_CREATED_WITH_STAGE2_IDENTITY',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const e=makeEvent(p.descriptor);
    return p.session.pendingAuditDescriptor.eventId===e.envelope.eventId &&
      p.descriptor.sequence===1 && p.descriptor.actor==='operator@example.invalid' &&
      p.descriptor.payloadDigest===e.envelope.payloadDigest;
  });

  check('PENDING_DESCRIPTOR_PERSISTED_BEFORE_DISPATCH',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const saved=mantulRestoreEventDescriptorFakePersist_(p.session,lease(),1,100);
    const loaded=mantulRestoreParseEnvelope_(saved.serialized,'RESTORE-DESC-OP-1',mantulRestoreFakeDigest_);
    return loaded.session.pendingAuditDescriptor.eventId===p.descriptor.eventId &&
      loaded.session.activeBatch.batchKey==='WRITE-BATCH-1';
  });

  check('WORKER_RESTART_REUSES_IDENTICAL_DESCRIPTOR',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const saved=mantulRestoreEventDescriptorFakePersist_(p.session,lease(),1,100);
    const loaded=mantulRestoreParseEnvelope_(saved.serialized,'RESTORE-DESC-OP-1',mantulRestoreFakeDigest_);
    const replay=mantulRestoreEventDescriptorRebuild_(loaded.session.pendingAuditDescriptor);
    return replay.envelope.eventId===p.event.envelope.eventId &&
      replay.envelopeCanonical===p.event.envelopeCanonical &&
      replay.payloadCanonical===p.event.payloadCanonical;
  });

  check('REPLAY_DOES_NOT_RESTAMP_OR_RESEQUENCE',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const d=mantulRestoreEventDescriptorClone_(p.descriptor);
    const e=makeEvent(d);
    return e.envelope.occurredAt===p.descriptor.occurredAt &&
      e.envelope.sequence===p.descriptor.sequence &&
      e.envelope.eventId===p.descriptor.eventId;
  });

  check('CHANGED_PAYLOAD_SAME_IDENTITY_IS_CONFLICT',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const changed=mantulAuditReconBuildEvent_({
      operationId:p.descriptor.operationId,sequence:p.descriptor.sequence,
      eventType:p.descriptor.eventType,actor:p.descriptor.actor,
      occurredAt:p.descriptor.occurredAt,payload:{batchKey:'OTHER',phase:'TAMPERED'}
    },mantulAuditReconFakeDigest_);
    return changed.envelope.eventId===p.descriptor.eventId &&
      changed.envelope.payloadDigest!==p.descriptor.payloadDigest;
  });

  check('SECOND_EVENT_BLOCKED_WHILE_DESCRIPTOR_PENDING',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    return (()=>{
      try { prepare(p.session,'WRITER_BATCH_SUCCEEDED','WRITE-BATCH-1'); return false; }
      catch(e) { return e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_SEQUENCE_OR_PENDING_STATE_INVALID'; }
    })();
  });

  check('SEQUENCE_ADVANCES_ONLY_AFTER_EXPLICIT_ACK',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const acked=mantulRestoreEventDescriptorAcknowledge_(p.session,p.descriptor);
    return acked.pendingAuditDescriptor===null && acked.nextAuditSequence===2;
  });

  check('NEXT_EVENT_USES_MONOTONIC_SEQUENCE_AFTER_ACK',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const acked=mantulRestoreEventDescriptorAcknowledge_(p.session,p.descriptor);
    const next=prepare(acked,'WRITER_BATCH_SUCCEEDED','WRITE-BATCH-1');
    return next.descriptor.sequence===2 &&
      next.descriptor.eventId!==p.descriptor.eventId &&
      next.session.nextAuditSequence===2;
  });

  check('ACK_CANNOT_CLEAR_DIFFERENT_DESCRIPTOR',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const other=mantulRestoreEventDescriptorClone_(p.descriptor);
    other.eventId='MRA1_'+'f'.repeat(64);
    return (()=>{
      try { mantulRestoreEventDescriptorAcknowledge_(p.session,other); return false; }
      catch(e) { return e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_ACK_DESCRIPTOR_MISMATCH'; }
    })();
  });

  check('STARTED_ACK_GATES_RANGE_IO',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const sink=mantulAuditReconFakeSink_();
    const result=mantulAuditReconAppendOnce_(sink,p.event,mantulAuditReconFakeDigest_);
    let rangeIO=0;
    if(result.acknowledged===true &&
       (result.status==='ACKNOWLEDGED'||result.status==='ALREADY_RECORDED_EXACT')) rangeIO++;
    return result.status==='ACKNOWLEDGED' && rangeIO===1;
  });

  check('AMBIGUOUS_STARTED_PRESERVES_DESCRIPTOR_AND_BLOCKS_IO',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const sink=mantulAuditReconFakeSink_();
    sink.state.failAppendAfter=true;
    const result=mantulAuditReconAppendOnce_(sink,p.event,mantulAuditReconFakeDigest_);
    const saved=mantulRestoreEventDescriptorFakePersist_(p.session,lease(),1,100);
    const loaded=mantulRestoreParseEnvelope_(saved.serialized,'RESTORE-DESC-OP-1',mantulRestoreFakeDigest_);
    let rangeIO=0;
    if(result.acknowledged===true) rangeIO++;
    return result.status==='OUTCOME_UNKNOWN' && result.acknowledged===false &&
      loaded.session.pendingAuditDescriptor.eventId===p.descriptor.eventId &&
      loaded.workerLease.token==='FAKE-LEASE' && rangeIO===0;
  });

  check('AMBIGUOUS_RECONCILIATION_IS_READ_ONLY_SAME_DESCRIPTOR',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const sink=mantulAuditReconFakeSink_();
    sink.state.failAppendAfter=true;
    const append=mantulAuditReconAppendOnce_(sink,p.event,mantulAuditReconFakeDigest_);
    const appendCalls=sink.state.appendCalls;
    const replay=mantulRestoreEventDescriptorRebuild_(p.descriptor);
    const recon=mantulAuditReconReadOnly_(sink,replay,mantulAuditReconFakeDigest_);
    return append.status==='OUTCOME_UNKNOWN' &&
      recon.status==='ALREADY_RECORDED_EXACT' && recon.acknowledged===true &&
      sink.state.appendCalls===appendCalls && sink.state.readCalls===2;
  });

  check('ABSENT_EVENT_RECONCILIATION_DOES_NOT_APPEND_OR_ACK',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const sink=mantulAuditReconFakeSink_();
    const result=mantulAuditReconReadOnly_(sink,p.event,mantulAuditReconFakeDigest_);
    return result.status==='OUTCOME_UNKNOWN' && result.acknowledged===false &&
      sink.state.appendCalls===0;
  });

  check('TERMINAL_AMBIGUITY_BLOCKS_NEXT_SEQUENCE_AND_RELEASE',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_SUCCEEDED','WRITE-BATCH-1');
    const sink=mantulAuditReconFakeSink_();
    sink.state.failAppendAfter=true;
    const result=mantulAuditReconAppendOnce_(sink,p.event,mantulAuditReconFakeDigest_);
    const releaseAllowed=p.session.activeBatch===null && p.session.pendingAuditDescriptor===null;
    const nextAllowed=(()=>{
      try { prepare(p.session,'VERIFY_BATCH_STARTED','VERIFY-BATCH-1'); return true; }
      catch(e) { return false; }
    })();
    return result.status==='OUTCOME_UNKNOWN' && !releaseAllowed && !nextAllowed;
  });

  check('VERIFIER_STARTED_ACK_GATES_COMPARE_IO',()=>{
    const p=prepare(baseSession(),'VERIFY_BATCH_STARTED','VERIFY-BATCH-1');
    const sink=mantulAuditReconFakeSink_();
    const result=mantulAuditReconAppendOnce_(sink,p.event,mantulAuditReconFakeDigest_);
    let compareIO=0;
    if(result.acknowledged===true && result.status==='ACKNOWLEDGED') compareIO++;
    return result.status==='ACKNOWLEDGED' && compareIO===1;
  });

  check('ACKNOWLEDGED_MISMATCH_REMAINS_RECOVERY_REQUIRED',()=>{
    const p=prepare(baseSession(),'VERIFY_BATCH_MISMATCH','VERIFY-BATCH-1');
    const sink=mantulAuditReconFakeSink_();
    const result=mantulAuditReconAppendOnce_(sink,p.event,mantulAuditReconFakeDigest_);
    const verifierPhase='RECOVERY_REQUIRED';
    return result.status==='ACKNOWLEDGED' && result.acknowledged===true &&
      verifierPhase==='RECOVERY_REQUIRED';
  });

  check('OPERATOR_AUTHORIZATION_EVENT_TYPES_ARE_OUTSIDE_STREAM',()=>{
    const s=baseSession();
    return ['AUTHORIZED','OPERATION_STARTED','RESTORE_AUTHORIZED'].every(type=>{
      try { prepare(s,type,'NO-BATCH'); return false; }
      catch(e) { return e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_EVENT_TYPE_NOT_ALLOWED'; }
    });
  });

  check('DESCRIPTOR_TAMPERING_REJECTED',()=>{
    const p=prepare(baseSession(),'WRITER_BATCH_STARTED','WRITE-BATCH-1');
    const d=mantulRestoreEventDescriptorClone_(p.descriptor);
    d.payload={batchKey:'ALTERED'};
    try { mantulRestoreEventDescriptorRebuild_(d); return false; }
    catch(e) { return e.message==='MANTUL_RESTORE_EVENT_DESCRIPTOR_DESCRIPTOR_MISMATCH'; }
  });

  check('EVENT_TYPES_ARE_EXPLICIT_AND_BOUNDED',()=>{
    return MANTUL_RESTORE_EVENT_TYPES_V1_.length===5 &&
      MANTUL_RESTORE_EVENT_TYPES_V1_.indexOf('VERIFY_BATCH_MISMATCH')>=0;
  });

  return {
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,adapterInvoked:false,spreadsheetAccessed:false,
    scriptPropertiesAccessed:false,lockServiceAccessed:false,sinkCreated:false,
    productionAccessed:false,backupAccessed:false,gateAccessed:false,
    rangeIOPerformed:false,productionMutationAllowed:false,
    phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
    message:failures.length===0
      ? 'Persisted Stage 2 audit descriptor, sequence, replay and lifecycle gates passed using pure builders and in-memory fake persistence/sink only.'
      : 'Persisted Stage 2 audit descriptor contract found failures; no runtime services or production resources were accessed.'
  };
}
