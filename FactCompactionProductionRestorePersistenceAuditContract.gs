/**
 * MANTUL PRODUCTION RESTORE — PERSISTENCE / AUDIT CONTRACT CORE
 *
 * TEST-ONLY contract. No Apps Script services or production entrypoints.
 * Real persistence, locking, audit transport and restore integration are NOT
 * implemented here. Digests are injected; this module does not authenticate.
 */

const MANTUL_RESTORE_PERSISTENCE_SCHEMA_V1_ = 1;
const MANTUL_RESTORE_PERSISTENCE_KIND_V1_ = 'MANTUL_PRODUCTION_RESTORE_PERSISTENCE';
const MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_ = 8000;

function mantulRestoreContractFail_(code) {
  throw new Error('MANTUL_RESTORE_CONTRACT_' + code);
}

function mantulRestoreCanonical_(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(mantulRestoreCanonical_).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + mantulRestoreCanonical_(value[k])).join(',') + '}';
}

function mantulRestoreEnvelopePayload_(envelope) {
  return {
    schemaVersion:envelope.schemaVersion,
    kind:envelope.kind,
    operationId:envelope.operationId,
    revision:envelope.revision,
    session:envelope.session,
    workerLease:envelope.workerLease === undefined ? null : envelope.workerLease,
    updatedAt:envelope.updatedAt
  };
}

function mantulRestoreBuildEnvelope_(input, computeDigest) {
  if (!input || typeof computeDigest !== 'function') mantulRestoreContractFail_('INPUT_INVALID');
  const operationId=String(input.operationId||'');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(operationId)) mantulRestoreContractFail_('OPERATION_ID_INVALID');
  if (!Number.isSafeInteger(input.revision)||input.revision<1 ||
      !Number.isSafeInteger(input.updatedAt)||input.updatedAt<1 ||
      !input.session || typeof input.session!=='object' ||
      input.session.operationId!==operationId) mantulRestoreContractFail_('ENVELOPE_FIELDS_INVALID');
  const envelope={
    schemaVersion:MANTUL_RESTORE_PERSISTENCE_SCHEMA_V1_,
    kind:MANTUL_RESTORE_PERSISTENCE_KIND_V1_,
    operationId:operationId,
    revision:input.revision,
    session:JSON.parse(JSON.stringify(input.session)),
    workerLease:input.workerLease===undefined?null:JSON.parse(JSON.stringify(input.workerLease)),
    updatedAt:input.updatedAt
  };
  envelope.digest=String(computeDigest(mantulRestoreCanonical_(mantulRestoreEnvelopePayload_(envelope))));
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(envelope.digest)) mantulRestoreContractFail_('DIGEST_INVALID');
  const serialized=mantulRestoreCanonical_(envelope);
  if (serialized.length>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_) mantulRestoreContractFail_('ENVELOPE_TOO_LARGE');
  return {envelope:envelope,serialized:serialized};
}

function mantulRestoreParseEnvelope_(serialized, expectedOperationId, computeDigest) {
  if (typeof serialized!=='string'||!serialized.length ||
      serialized.length>MANTUL_RESTORE_PERSISTENCE_MAX_CHARS_) {
    mantulRestoreContractFail_('SERIALIZED_SIZE_INVALID');
  }
  let envelope;
  try { envelope=JSON.parse(serialized); }
  catch(e) { mantulRestoreContractFail_('JSON_CORRUPT'); }
  if (!envelope || envelope.schemaVersion!==MANTUL_RESTORE_PERSISTENCE_SCHEMA_V1_ ||
      envelope.kind!==MANTUL_RESTORE_PERSISTENCE_KIND_V1_) {
    mantulRestoreContractFail_('SCHEMA_UNKNOWN');
  }
  if (envelope.operationId!==expectedOperationId ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(String(envelope.operationId||''))) {
    mantulRestoreContractFail_('OPERATION_BINDING_MISMATCH');
  }
  if (!Number.isSafeInteger(envelope.revision)||envelope.revision<1 ||
      !Number.isSafeInteger(envelope.updatedAt)||envelope.updatedAt<1 ||
      !envelope.session||envelope.session.operationId!==envelope.operationId ||
      (envelope.workerLease!==null && typeof envelope.workerLease!=='object') ||
      typeof computeDigest!=='function') {
    mantulRestoreContractFail_('ENVELOPE_FIELDS_INVALID');
  }
  const expected=String(computeDigest(mantulRestoreCanonical_(mantulRestoreEnvelopePayload_(envelope))));
  if (expected!==envelope.digest) mantulRestoreContractFail_('DIGEST_MISMATCH');
  return JSON.parse(JSON.stringify(envelope));
}

function mantulRestoreNextEnvelope_(current, update, computeDigest) {
  if (!current || !update || update.operationId!==current.operationId) {
    mantulRestoreContractFail_('UPDATE_BINDING_MISMATCH');
  }
  if (update.expectedRevision!==current.revision) mantulRestoreContractFail_('REVISION_CONFLICT');
  return mantulRestoreBuildEnvelope_({
    operationId:current.operationId,revision:current.revision+1,
    session:update.session,workerLease:update.workerLease,updatedAt:update.updatedAt
  },computeDigest);
}

/** Fake property store. The injected digest is a test checksum, not a MAC. */
function mantulRestoreFakeDigest_(text) {
  let h=2166136261;
  for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}
  return 'F'+(h>>>0).toString(16).padStart(8,'0');
}

function mantulRestoreFakeStore_() {
  const state={raw:null,lockDepth:0,lockCalls:0,saveCalls:0,
    failBeforeWrite:false,failAfterWrite:false,failReadback:false,lockBusy:false,
    auditRows:[],failAuditAfterAppend:false,auditAppendCalls:0};
  const withLock=fn=>{
    if(state.lockBusy||state.lockDepth!==0) mantulRestoreContractFail_('LOCK_UNAVAILABLE');
    state.lockDepth++;state.lockCalls++;
    try{return fn();}finally{state.lockDepth--;}
  };
  const read=()=>{
    if(state.lockDepth!==1) mantulRestoreContractFail_('PROPERTY_READ_OUTSIDE_LOCK');
    if(state.failReadback){state.failReadback=false;mantulRestoreContractFail_('PROPERTY_READBACK_AMBIGUOUS');}
    return state.raw;
  };
  const save=raw=>{
    if(state.lockDepth!==1) mantulRestoreContractFail_('PROPERTY_WRITE_OUTSIDE_LOCK');
    state.saveCalls++;
    if(state.failBeforeWrite){state.failBeforeWrite=false;mantulRestoreContractFail_('PROPERTY_WRITE_FAILED_BEFORE_APPLY');}
    state.raw=raw;
    if(state.failAfterWrite){state.failAfterWrite=false;mantulRestoreContractFail_('PROPERTY_WRITE_OUTCOME_AMBIGUOUS');}
  };
  const saveVerified=(serialized,expectedOperationId)=>{
    return withLock(()=>{
      const before=state.raw===null?null:mantulRestoreParseEnvelope_(state.raw,expectedOperationId,mantulRestoreFakeDigest_);
      const next=mantulRestoreParseEnvelope_(serialized,expectedOperationId,mantulRestoreFakeDigest_);
      if(before && next.revision!==before.revision+1) mantulRestoreContractFail_('REVISION_NOT_MONOTONIC');
      if(!before && next.revision!==1) mantulRestoreContractFail_('INITIAL_REVISION_INVALID');
      save(serialized);
      const back=read();
      if(back!==serialized) mantulRestoreContractFail_('PROPERTY_READBACK_MISMATCH');
      return mantulRestoreParseEnvelope_(back,expectedOperationId,mantulRestoreFakeDigest_);
    });
  };
  const appendAudit=(event)=>{
    if(state.lockDepth!==0) mantulRestoreContractFail_('AUDIT_NESTED_WITH_METADATA_LOCK');
    if(!event||!/^[A-Za-z0-9_-]{8,128}$/.test(String(event.eventId||'')) ||
       !event.payload||typeof event.payload!=='object') mantulRestoreContractFail_('AUDIT_EVENT_INVALID');
    const canonical=mantulRestoreCanonical_(event.payload);
    const existing=state.auditRows.find(x=>x.eventId===event.eventId);
    if(existing){
      if(existing.payloadCanonical!==canonical) mantulRestoreContractFail_('AUDIT_EVENT_ID_CONFLICT');
      return {ok:true,duplicate:true,eventId:event.eventId};
    }
    state.auditAppendCalls++;
    state.auditRows.push({eventId:event.eventId,payloadCanonical:canonical});
    if(state.failAuditAfterAppend){state.failAuditAfterAppend=false;mantulRestoreContractFail_('AUDIT_APPEND_OUTCOME_AMBIGUOUS');}
    return {ok:true,duplicate:false,eventId:event.eventId};
  };
  return {state,withLock,read,save,saveVerified,appendAudit};
}

function mantulRestoreFakeRequireError_(fn, expected) {
  try{fn();return false;}catch(e){return e.message==='MANTUL_RESTORE_CONTRACT_'+expected;}
}

/** Fake-only admission decisions for an unresolved persisted restore batch. */
function mantulRestoreFakeWorkerDecision_(envelope, action, proposedBatchKey) {
  if (!envelope || !envelope.session || !envelope.workerLease) {
    mantulRestoreContractFail_('WORKER_STATE_INVALID');
  }
  const active=envelope.session.activeBatch;
  if (action==='RELEASE' && active!==null) {
    mantulRestoreContractFail_('UNRESOLVED_BATCH_BLOCKS_RELEASE');
  }
  if (action==='ACQUIRE' && envelope.workerLease.status==='ACTIVE') {
    mantulRestoreContractFail_('WORKER_LEASE_ALREADY_ACTIVE');
  }
  if (action==='PREPARE' && active!==null) {
    return {ok:true,replay:true,batchKey:active.batchKey,
      proposedBatchKey:proposedBatchKey||null};
  }
  return {ok:true,replay:false,batchKey:proposedBatchKey||null};
}

function mantulRestoreFakeUnresolvedFixture_() {
  const session={operationId:'OP-CONTRACT-1',phase:'WRITING',
    activeBatch:{batchKey:'BATCH-UNRESOLVED-1',action:'WRITE_VALUES',
      sheetName:'P2_OUTLET_FACT',startRow:2,endRow:10}};
  const workerLease={status:'ACTIVE',workerId:'WORKER-1',token:'LEASE-1'};
  return {session:session,workerLease:workerLease};
}

function testMantulProductionRestorePersistenceAuditContract() {
  const failures=[];let tests=0;
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+e.message);}};
  const digest=mantulRestoreFakeDigest_;
  const baseSession={operationId:'OP-CONTRACT-1',phase:'READY_TO_WRITE',activeBatch:null};
  const make=()=>mantulRestoreBuildEnvelope_({operationId:'OP-CONTRACT-1',revision:1,
    session:baseSession,workerLease:null,updatedAt:100},digest);
  check('CANONICAL_KEY_ORDER_STABLE',()=>{
    return mantulRestoreCanonical_({b:2,a:1})===mantulRestoreCanonical_({a:1,b:2});
  });
  check('ENVELOPE_ROUND_TRIP',()=>{
    const x=make();const y=mantulRestoreParseEnvelope_(x.serialized,'OP-CONTRACT-1',digest);
    return y.revision===1&&y.session.operationId==='OP-CONTRACT-1'&&y.workerLease===null;
  });
  check('REVISION_INCREMENT',()=>{
    const x=make();const current=mantulRestoreParseEnvelope_(x.serialized,'OP-CONTRACT-1',digest);
    const n=mantulRestoreNextEnvelope_(current,{operationId:current.operationId,
      expectedRevision:1,session:{operationId:current.operationId,phase:'ACTIVE'},
      workerLease:{status:'ACTIVE'},updatedAt:101},digest);
    return n.envelope.revision===2;
  });
  check('REVISION_CONFLICT_REJECTED',()=>{
    const x=make(),c=mantulRestoreParseEnvelope_(x.serialized,'OP-CONTRACT-1',digest);
    return mantulRestoreFakeRequireError_(()=>mantulRestoreNextEnvelope_(c,{
      operationId:c.operationId,expectedRevision:0,session:baseSession,updatedAt:101},digest),'REVISION_CONFLICT');
  });
  check('CORRUPT_JSON_REJECTED',()=>mantulRestoreFakeRequireError_(
    ()=>mantulRestoreParseEnvelope_('{broken','OP-CONTRACT-1',digest),'JSON_CORRUPT'));
  check('UNKNOWN_SCHEMA_REJECTED',()=>{
    const x=make();const o=JSON.parse(x.serialized);o.schemaVersion=999;
    return mantulRestoreFakeRequireError_(()=>mantulRestoreParseEnvelope_(JSON.stringify(o),'OP-CONTRACT-1',digest),'SCHEMA_UNKNOWN');
  });
  check('WRONG_OPERATION_REJECTED',()=>{
    const x=make();return mantulRestoreFakeRequireError_(
      ()=>mantulRestoreParseEnvelope_(x.serialized,'OTHER-OP',digest),'OPERATION_BINDING_MISMATCH');
  });
  check('DIGEST_TAMPER_REJECTED',()=>{
    const x=make(),o=JSON.parse(x.serialized);o.session.phase='RESTORING';
    return mantulRestoreFakeRequireError_(()=>mantulRestoreParseEnvelope_(JSON.stringify(o),'OP-CONTRACT-1',digest),'DIGEST_MISMATCH');
  });
  check('OVERSIZED_ENVELOPE_REJECTED',()=>{
    const huge={operationId:'OP-CONTRACT-1',revision:1,updatedAt:1,
      session:{operationId:'OP-CONTRACT-1',blob:'x'.repeat(9000)}};
    return mantulRestoreFakeRequireError_(()=>mantulRestoreBuildEnvelope_(huge,digest),'ENVELOPE_TOO_LARGE');
  });
  check('SAVE_READBACK_VERIFIED',()=>{
    const s=mantulRestoreFakeStore_(),x=make();
    return s.saveVerified(x.serialized,'OP-CONTRACT-1').revision===1&&s.state.lockDepth===0;
  });
  check('PROPERTY_WRITE_FAIL_BEFORE_APPLY',()=>{
    const s=mantulRestoreFakeStore_(),x=make();s.state.failBeforeWrite=true;
    return mantulRestoreFakeRequireError_(()=>s.saveVerified(x.serialized,'OP-CONTRACT-1'),
      'PROPERTY_WRITE_FAILED_BEFORE_APPLY')&&s.state.raw===null;
  });
  check('PROPERTY_WRITE_AMBIGUOUS_AFTER_APPLY',()=>{
    const s=mantulRestoreFakeStore_(),x=make();s.state.failAfterWrite=true;
    const failed=mantulRestoreFakeRequireError_(()=>s.saveVerified(x.serialized,'OP-CONTRACT-1'),
      'PROPERTY_WRITE_OUTCOME_AMBIGUOUS');
    const recovered=mantulRestoreParseEnvelope_(s.state.raw,'OP-CONTRACT-1',digest);
    return failed&&recovered.revision===1;
  });
  check('PROPERTY_READBACK_AMBIGUOUS',()=>{
    const s=mantulRestoreFakeStore_(),x=make();s.state.failReadback=true;
    const failed=mantulRestoreFakeRequireError_(()=>s.saveVerified(x.serialized,'OP-CONTRACT-1'),
      'PROPERTY_READBACK_AMBIGUOUS');
    return failed&&s.state.raw===x.serialized;
  });
  check('LOCK_CONTENTION_FAILS_CLOSED',()=>{
    const s=mantulRestoreFakeStore_(),x=make();s.state.lockBusy=true;
    return mantulRestoreFakeRequireError_(()=>s.saveVerified(x.serialized,'OP-CONTRACT-1'),'LOCK_UNAVAILABLE');
  });
  check('LOCK_RELEASED_AFTER_FAILURE',()=>{
    const s=mantulRestoreFakeStore_(),x=make();s.state.failBeforeWrite=true;
    try{s.saveVerified(x.serialized,'OP-CONTRACT-1');}catch(e){}
    return s.state.lockDepth===0;
  });
  check('NO_NESTED_METADATA_LOCK',()=>{
    const s=mantulRestoreFakeStore_();
    return mantulRestoreFakeRequireError_(()=>s.withLock(()=>s.withLock(()=>true)),'LOCK_UNAVAILABLE');
  });
  check('AUDIT_APPEND_SUCCESS',()=>{
    const s=mantulRestoreFakeStore_(),r=s.appendAudit({eventId:'EVENT-0001',payload:{phase:'STARTED'}});
    return r.ok&&!r.duplicate&&s.state.auditRows.length===1;
  });
  check('AUDIT_DUPLICATE_SAME_PAYLOAD_IDEMPOTENT',()=>{
    const s=mantulRestoreFakeStore_(),e={eventId:'EVENT-0002',payload:{phase:'STARTED',n:1}};
    const a=s.appendAudit(e),b=s.appendAudit({eventId:e.eventId,payload:{n:1,phase:'STARTED'}});
    return a.ok&&b.ok&&b.duplicate&&s.state.auditRows.length===1;
  });
  check('AUDIT_DUPLICATE_CONFLICT_REJECTED',()=>{
    const s=mantulRestoreFakeStore_();s.appendAudit({eventId:'EVENT-0003',payload:{phase:'STARTED'}});
    return mantulRestoreFakeRequireError_(()=>s.appendAudit({
      eventId:'EVENT-0003',payload:{phase:'FAILED'}}),'AUDIT_EVENT_ID_CONFLICT');
  });
  check('AMBIGUOUS_AUDIT_APPEND_RECONCILES_IDEMPOTENTLY',()=>{
    const s=mantulRestoreFakeStore_();s.state.failAuditAfterAppend=true;
    const e={eventId:'EVENT-0004',payload:{phase:'AUTHORIZED'}};
    const failed=mantulRestoreFakeRequireError_(()=>s.appendAudit(e),'AUDIT_APPEND_OUTCOME_AMBIGUOUS');
    const retry=s.appendAudit(e);
    return failed&&retry.duplicate&&s.state.auditRows.length===1;
  });
  check('AUDIT_OUTSIDE_METADATA_LOCK',()=>{
    const s=mantulRestoreFakeStore_();
    return mantulRestoreFakeRequireError_(()=>s.withLock(()=>s.appendAudit({
      eventId:'EVENT-0005',payload:{phase:'STARTED'}})),'AUDIT_NESTED_WITH_METADATA_LOCK');
  });
  check('STARTED_AUDIT_FAILURE_PREVENTS_RANGE_IO',()=>{
    const s=mantulRestoreFakeStore_();let rangeIO=0;
    const started={eventId:'EVENT-0006',payload:{phase:'STARTED'}};
    s.state.failAuditAfterAppend=true;
    const blocked=mantulRestoreFakeRequireError_(()=>{s.appendAudit(started);rangeIO++;},
      'AUDIT_APPEND_OUTCOME_AMBIGUOUS');
    return blocked&&rangeIO===0&&s.state.auditRows.length===1;
  });
  check('TERMINAL_AUDIT_FAILURE_REMAINS_UNRESOLVED',()=>{
    const s=mantulRestoreFakeStore_();s.state.failAuditAfterAppend=true;
    const failed=mantulRestoreFakeRequireError_(()=>s.appendAudit({
      eventId:'EVENT-0007',payload:{phase:'SUCCEEDED'}}),'AUDIT_APPEND_OUTCOME_AMBIGUOUS');
    return failed&&s.state.auditRows.length===1;
  });
  check('NO_AUTOMATIC_LEASE_RELEASE',()=>{
    const store=mantulRestoreFakeStore_(),fixture=mantulRestoreFakeUnresolvedFixture_();
    const initial=mantulRestoreBuildEnvelope_({operationId:'OP-CONTRACT-1',revision:1,
      session:fixture.session,workerLease:fixture.workerLease,updatedAt:100},digest);
    store.saveVerified(initial.serialized,'OP-CONTRACT-1');
    const current=mantulRestoreParseEnvelope_(store.state.raw,'OP-CONTRACT-1',digest);
    const next=mantulRestoreNextEnvelope_(current,{operationId:current.operationId,
      expectedRevision:1,session:fixture.session,workerLease:fixture.workerLease,updatedAt:101},digest);
    store.state.failAfterWrite=true;
    const ambiguous=mantulRestoreFakeRequireError_(
      ()=>store.saveVerified(next.serialized,'OP-CONTRACT-1'),'PROPERTY_WRITE_OUTCOME_AMBIGUOUS');
    const persisted=mantulRestoreParseEnvelope_(store.state.raw,'OP-CONTRACT-1',digest);
    const releaseBlocked=mantulRestoreFakeRequireError_(
      ()=>mantulRestoreFakeWorkerDecision_(persisted,'RELEASE'),'UNRESOLVED_BATCH_BLOCKS_RELEASE');
    const takeoverBlocked=mantulRestoreFakeRequireError_(
      ()=>mantulRestoreFakeWorkerDecision_(persisted,'ACQUIRE'),'WORKER_LEASE_ALREADY_ACTIVE');
    const replay=mantulRestoreFakeWorkerDecision_(persisted,'PREPARE','BATCH-FRESH');
    return ambiguous&&persisted.revision===2&&
      persisted.session.activeBatch.batchKey==='BATCH-UNRESOLVED-1'&&
      persisted.workerLease.token==='LEASE-1'&&releaseBlocked&&takeoverBlocked&&
      replay.replay&&replay.batchKey==='BATCH-UNRESOLVED-1';
  });
  check('AMBIGUOUS_PROPERTY_READBACK_PRESERVES_LEASE_AND_BATCH',()=>{
    const store=mantulRestoreFakeStore_(),fixture=mantulRestoreFakeUnresolvedFixture_();
    const initial=mantulRestoreBuildEnvelope_({operationId:'OP-CONTRACT-1',revision:1,
      session:fixture.session,workerLease:fixture.workerLease,updatedAt:100},digest);
    store.saveVerified(initial.serialized,'OP-CONTRACT-1');
    const current=mantulRestoreParseEnvelope_(store.state.raw,'OP-CONTRACT-1',digest);
    const next=mantulRestoreNextEnvelope_(current,{operationId:current.operationId,
      expectedRevision:1,session:fixture.session,workerLease:fixture.workerLease,updatedAt:101},digest);
    store.state.failReadback=true;
    const ambiguous=mantulRestoreFakeRequireError_(
      ()=>store.saveVerified(next.serialized,'OP-CONTRACT-1'),'PROPERTY_READBACK_AMBIGUOUS');
    const persisted=mantulRestoreParseEnvelope_(store.state.raw,'OP-CONTRACT-1',digest);
    const releaseBlocked=mantulRestoreFakeRequireError_(
      ()=>mantulRestoreFakeWorkerDecision_(persisted,'RELEASE'),'UNRESOLVED_BATCH_BLOCKS_RELEASE');
    const takeoverBlocked=mantulRestoreFakeRequireError_(
      ()=>mantulRestoreFakeWorkerDecision_(persisted,'ACQUIRE'),'WORKER_LEASE_ALREADY_ACTIVE');
    return ambiguous&&persisted.session.activeBatch.batchKey==='BATCH-UNRESOLVED-1'&&
      persisted.workerLease.token==='LEASE-1'&&releaseBlocked&&takeoverBlocked;
  });
  check('AMBIGUOUS_AUDIT_PRESERVES_UNRESOLVED_WORKER_STATE',()=>{
    const store=mantulRestoreFakeStore_(),fixture=mantulRestoreFakeUnresolvedFixture_();
    const initial=mantulRestoreBuildEnvelope_({operationId:'OP-CONTRACT-1',revision:1,
      session:fixture.session,workerLease:fixture.workerLease,updatedAt:100},digest);
    store.saveVerified(initial.serialized,'OP-CONTRACT-1');
    store.state.failAuditAfterAppend=true;
    const ambiguous=mantulRestoreFakeRequireError_(()=>store.appendAudit({
      eventId:'EVENT-0008',payload:{operationId:'OP-CONTRACT-1',phase:'STARTED',
        batchKey:'BATCH-UNRESOLVED-1'}}),'AUDIT_APPEND_OUTCOME_AMBIGUOUS');
    const persisted=mantulRestoreParseEnvelope_(store.state.raw,'OP-CONTRACT-1',digest);
    const releaseBlocked=mantulRestoreFakeRequireError_(
      ()=>mantulRestoreFakeWorkerDecision_(persisted,'RELEASE'),'UNRESOLVED_BATCH_BLOCKS_RELEASE');
    const takeoverBlocked=mantulRestoreFakeRequireError_(
      ()=>mantulRestoreFakeWorkerDecision_(persisted,'ACQUIRE'),'WORKER_LEASE_ALREADY_ACTIVE');
    const replay=mantulRestoreFakeWorkerDecision_(persisted,'PREPARE','BATCH-FRESH');
    return ambiguous&&store.state.auditRows.length===1&&persisted.revision===1&&
      persisted.session.activeBatch.batchKey==='BATCH-UNRESOLVED-1'&&
      persisted.workerLease.token==='LEASE-1'&&releaseBlocked&&takeoverBlocked&&
      replay.replay&&replay.batchKey==='BATCH-UNRESOLVED-1';
  });

  check('NO_GATE_TRANSITION_OR_PRODUCTION_MUTATION',()=>{
    const s=mantulRestoreFakeStore_(),x=make();
    return s.state.raw===null&&s.state.auditRows.length===0&&
      x.envelope.schemaVersion===1&&x.envelope.kind===MANTUL_RESTORE_PERSISTENCE_KIND_V1_;
  });
  const report={ok:failures.length===0,testOnly:true,tests,failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,spreadsheetAccessed:false,
    scriptPropertiesAccessed:false,lockServiceAccessed:false,auditLedgerAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Persistence/audit contract tests passed using in-memory fakes only; no Apps Script service or production resource was accessed.'
      : 'Persistence/audit contract tests failed using in-memory fakes only; no Apps Script service or production resource was accessed.'};
  if(typeof Logger!=='undefined')Logger.log(
    'MANTUL PRODUCTION RESTORE PERSISTENCE / AUDIT CONTRACT TEST\\n'+
    JSON.stringify(report,null,2));
  return report;
}
