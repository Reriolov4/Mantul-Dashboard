/**
 * MANTUL RESTORE — AUDIT RECONCILIATION CONTRACT STAGE 2
 *
 * PURE / IN-MEMORY FAKE ONLY. No Apps Script services, spreadsheet, Drive,
 * Script Properties, LockService, Maintenance Gate, or restore writer access.
 * Digest is injected. Fake digest in tests is NOT cryptographic.
 *
 * This contract deliberately does NOT claim exactly-once append. A sheet-like
 * sink without atomic uniqueness can admit concurrent same-ID appends. The
 * contract detects duplicates and fails closed; runtime integration is gated.
 */

const MANTUL_AUDIT_RECON_SCHEMA_V1_ = 1;
const MANTUL_AUDIT_RECON_DOMAIN_V1_ = 'MANTUL_RESTORE_AUDIT_EVENT_V1';
const MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_ = 12000;

function mantulAuditReconFail_(code) {
  throw new Error('MANTUL_AUDIT_RECON_' + code);
}

function mantulAuditReconCanonical_(value, path) {
  const p = path || '$';
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return JSON.stringify(value);
  if (t === 'number') {
    if (!Number.isFinite(value)) mantulAuditReconFail_('UNSUPPORTED_NUMBER:' + p);
    return JSON.stringify(value);
  }
  if (t !== 'object') mantulAuditReconFail_('UNSUPPORTED_TYPE:' + p);
  if (value instanceof Date) mantulAuditReconFail_('UNSUPPORTED_DATE:' + p);
  if (Array.isArray(value)) {
    return '[' + value.map((v, i) => mantulAuditReconCanonical_(v, p + '[' + i + ']')).join(',') + ']';
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) mantulAuditReconFail_('UNSUPPORTED_OBJECT:' + p);
  const keys = Object.keys(value).sort();
  return '{' + keys.map(k => {
    if (typeof value[k] === 'undefined') mantulAuditReconFail_('UNSUPPORTED_UNDEFINED:' + p + '.' + k);
    return JSON.stringify(k) + ':' + mantulAuditReconCanonical_(value[k], p + '.' + k);
  }).join(',') + '}';
}

function mantulAuditReconNormalizeActor_(actor) {
  if (typeof actor !== 'string') mantulAuditReconFail_('ACTOR_INVALID');
  const normalized = actor.trim().toLowerCase();
  if (!normalized || normalized.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(normalized)) {
    mantulAuditReconFail_('ACTOR_INVALID');
  }
  return normalized;
}

function mantulAuditReconDigestHex_(text, digestFn) {
  if (typeof digestFn !== 'function') mantulAuditReconFail_('DIGEST_FUNCTION_REQUIRED');
  const digest = String(digestFn(text));
  if (!/^[A-Fa-f0-9]{64}$/.test(digest)) mantulAuditReconFail_('DIGEST_INVALID');
  return digest.toLowerCase();
}

function mantulAuditReconBuildEvent_(input, digestFn) {
  if (!input || typeof input !== 'object') mantulAuditReconFail_('INPUT_INVALID');
  const operationId = input.operationId;
  const sequence = input.sequence;
  const eventType = input.eventType;
  if (typeof operationId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(operationId)) {
    mantulAuditReconFail_('OPERATION_ID_INVALID');
  }
  if (!Number.isSafeInteger(sequence) || sequence < 1) mantulAuditReconFail_('SEQUENCE_INVALID');
  if (typeof eventType !== 'string' || !/^[A-Z][A-Z0-9_]{1,63}$/.test(eventType)) {
    mantulAuditReconFail_('EVENT_TYPE_INVALID');
  }
  if (!Number.isSafeInteger(input.occurredAt) || input.occurredAt < 1) {
    mantulAuditReconFail_('OCCURRED_AT_INVALID');
  }
  if (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload)) {
    mantulAuditReconFail_('PAYLOAD_INVALID');
  }
  const actor = mantulAuditReconNormalizeActor_(input.actor);
  const payloadCanonical = mantulAuditReconCanonical_(input.payload);
  if (payloadCanonical.length > MANTUL_AUDIT_RECON_MAX_CANONICAL_CHARS_) {
    mantulAuditReconFail_('PAYLOAD_TOO_LARGE');
  }
  const identity = mantulAuditReconCanonical_({
    domain:MANTUL_AUDIT_RECON_DOMAIN_V1_,
    operationId:operationId,
    sequence:sequence,
    eventType:eventType
  });
  const eventId = 'MRA1_' + mantulAuditReconDigestHex_(identity, digestFn);
  const payloadDigest = mantulAuditReconDigestHex_(payloadCanonical, digestFn);
  const envelope = {
    schemaVersion:MANTUL_AUDIT_RECON_SCHEMA_V1_,
    eventId:eventId,
    operationId:operationId,
    sequence:sequence,
    eventType:eventType,
    actor:actor,
    occurredAt:input.occurredAt,
    payload:JSON.parse(payloadCanonical),
    payloadDigest:payloadDigest
  };
  return {
    envelope:envelope,
    payloadCanonical:payloadCanonical,
    envelopeCanonical:mantulAuditReconCanonical_(envelope)
  };
}

function mantulAuditReconValidateEvent_(event, digestFn) {
  if (!event || typeof event !== 'object' || !event.envelope) mantulAuditReconFail_('EVENT_INVALID');
  const e = event.envelope;
  const rebuilt = mantulAuditReconBuildEvent_({
    operationId:e.operationId, sequence:e.sequence, eventType:e.eventType,
    actor:e.actor, occurredAt:e.occurredAt, payload:e.payload
  }, digestFn);
  if (e.schemaVersion !== MANTUL_AUDIT_RECON_SCHEMA_V1_ ||
      e.eventId !== rebuilt.envelope.eventId ||
      e.payloadDigest !== rebuilt.envelope.payloadDigest ||
      event.payloadCanonical !== rebuilt.payloadCanonical ||
      event.envelopeCanonical !== rebuilt.envelopeCanonical) {
    mantulAuditReconFail_('EVENT_ENVELOPE_MISMATCH');
  }
  return rebuilt;
}

function mantulAuditReconCompare_(stored, expected) {
  if (!stored || stored.eventId !== expected.envelope.eventId) return false;
  // Full canonical payload is authoritative; digest is an additional check.
  return stored.payloadCanonical === expected.payloadCanonical &&
    stored.payloadDigest === expected.envelope.payloadDigest &&
    stored.envelopeCanonical === expected.envelopeCanonical;
}

/** In-memory sink. Faults and concurrent interleavings are explicit controls. */
function mantulAuditReconFakeSink_() {
  const state = {
    rows:[], appendCalls:0, readCalls:0, failAppendBefore:false,
    failAppendAfter:false, failRead:false, concurrentPrecheckBarrier:false
  };
  const find = eventId => {
    state.readCalls++;
    if (state.failRead) { state.failRead=false; mantulAuditReconFail_('READ_FAILED'); }
    return state.rows.filter(r => r.eventId === eventId).map(r => JSON.parse(JSON.stringify(r)));
  };
  const append = event => {
    state.appendCalls++;
    if (state.failAppendBefore) {
      state.failAppendBefore=false;
      return {kind:'DEFINITE_NO_WRITE'};
    }
    state.rows.push({
      eventId:event.envelope.eventId,
      payloadCanonical:event.payloadCanonical,
      payloadDigest:event.envelope.payloadDigest,
      envelopeCanonical:event.envelopeCanonical
    });
    if (state.failAppendAfter) {
      state.failAppendAfter=false;
      return {kind:'AMBIGUOUS'};
    }
    return {kind:'WRITTEN'};
  };
  return {state,find,append};
}

function mantulAuditReconExactMatches_(rows, event) {
  if (rows.length > 1) return {status:'DUPLICATE_EVENT_ID',acknowledged:false,appendAllowed:false};
  if (rows.length === 1) {
    if (!mantulAuditReconCompare_(rows[0], event)) {
      return {status:'EVENT_ID_PAYLOAD_CONFLICT',acknowledged:false,appendAllowed:false};
    }
    return {status:'ALREADY_RECORDED_EXACT',acknowledged:true,appendAllowed:false};
  }
  return null;
}

/** One invocation: validate, precheck, append once, then read by eventId. */
function mantulAuditReconAppendOnce_(sink, event, digestFn) {
  const valid = mantulAuditReconValidateEvent_(event, digestFn);
  let rows;
  try { rows=sink.find(valid.envelope.eventId); }
  catch(e) { return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,appendCalls:sink.state.appendCalls}; }
  const pre = mantulAuditReconExactMatches_(rows, valid);
  if (pre) return Object.assign(pre,{appendCalls:sink.state.appendCalls});
  const write = sink.append(valid);
  if (write.kind === 'DEFINITE_NO_WRITE') {
    return {status:'APPEND_NOT_CONFIRMED',acknowledged:false,appendCalls:sink.state.appendCalls};
  }
  if (write.kind === 'AMBIGUOUS') {
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,appendCalls:sink.state.appendCalls};
  }
  let verify;
  try { verify=sink.find(valid.envelope.eventId); }
  catch(e) { return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,appendCalls:sink.state.appendCalls}; }
  const post = mantulAuditReconExactMatches_(verify, valid);
  if (post) {
    if (post.status === 'ALREADY_RECORDED_EXACT') {
      return {status:'ACKNOWLEDGED',acknowledged:true,appendCalls:sink.state.appendCalls};
    }
    return Object.assign(post,{appendCalls:sink.state.appendCalls});
  }
  return {status:'APPEND_NOT_CONFIRMED',acknowledged:false,appendCalls:sink.state.appendCalls};
}

/** Read-only later reconciliation. It never appends. */
function mantulAuditReconReadOnly_(sink, event, digestFn) {
  const valid = mantulAuditReconValidateEvent_(event, digestFn);
  let rows;
  try { rows=sink.find(valid.envelope.eventId); }
  catch(e) { return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,appendCalls:sink.state.appendCalls}; }
  const result=mantulAuditReconExactMatches_(rows, valid);
  if (result) return Object.assign(result,{appendCalls:sink.state.appendCalls});
  return {status:'OUTCOME_UNKNOWN',acknowledged:false,appendCalls:sink.state.appendCalls};
}

/** Stable fake digest: 4 x 32-bit lanes, test-only and non-cryptographic. */
function mantulAuditReconFakeDigest_(text) {
  // Eight independent 32-bit lanes => 64 hexadecimal characters.
  // This is deterministic test data only, NOT a cryptographic SHA-256.
  const seeds=[2166136261,2246822519,3266489917,668265263,
    374761393,2654435761,1597334677,3812015801];
  return seeds.map((seed,lane)=>{
    let h=seed>>>0;
    for(let i=0;i<text.length;i++){
      h^=(text.charCodeAt(i)+lane*31);
      h=Math.imul(h,16777619);
      h^=h>>>13;
    }
    return (h>>>0).toString(16).padStart(8,'0');
  }).join('');
}

function mantulAuditReconFakeRequire_(fn, code) {
  try { fn(); return false; }
  catch(e) { return e.message === 'MANTUL_AUDIT_RECON_' + code; }
}

function testMantulRestoreAuditReconciliationContractStage2() {
  const failures=[]; let tests=0;
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+e.message);}};
  const digest=mantulAuditReconFakeDigest_;
  const input=(overrides)=>Object.assign({
    operationId:'RESTORE-OP-001',sequence:7,eventType:'WRITE_STARTED',
    actor:' Operator@Example.com ',occurredAt:1796472000000,
    payload:{phase:'WRITING',batchKey:'BATCH-007',rows:9}
  },overrides||{});
  const make=(overrides)=>mantulAuditReconBuildEvent_(input(overrides),digest);
  const exactRow=event=>({
    eventId:event.envelope.eventId,payloadCanonical:event.payloadCanonical,
    payloadDigest:event.envelope.payloadDigest,envelopeCanonical:event.envelopeCanonical
  });
  check('SCHEMA_AND_ENVELOPE_VALID',()=>{
    const e=make();
    return e.envelope.schemaVersion===1 && e.envelope.eventId.indexOf('MRA1_')===0 &&
      e.envelope.actor==='operator@example.com' && mantulAuditReconValidateEvent_(e,digest).payloadCanonical===e.payloadCanonical;
  });
  check('CANONICAL_KEY_ORDER_STABLE',()=>{
    return mantulAuditReconCanonical_({b:2,a:1})===mantulAuditReconCanonical_({a:1,b:2});
  });
  check('NULL_ABSENT_AND_TYPE_DISTINCT',()=>{
    return mantulAuditReconCanonical_({x:null})!==mantulAuditReconCanonical_({}) &&
      mantulAuditReconCanonical_({x:1})!==mantulAuditReconCanonical_({x:'1'});
  });
  check('DETERMINISTIC_EVENT_ID_STABLE',()=>{
    return make().envelope.eventId===make().envelope.eventId;
  });
  check('EVENT_ID_CHANGES_WITH_SEQUENCE_OR_TYPE',()=>{
    return make().envelope.eventId!==make({sequence:8}).envelope.eventId &&
      make().envelope.eventId!==make({eventType:'WRITE_FINISHED'}).envelope.eventId;
  });
  check('RETRY_PRESERVES_ID_TIMESTAMP_SEQUENCE_AND_PAYLOAD_BYTES',()=>{
    const a=make(),b=make();
    return a.envelope.eventId===b.envelope.eventId &&
      a.envelope.occurredAt===b.envelope.occurredAt &&
      a.envelope.sequence===b.envelope.sequence &&
      a.payloadCanonical===b.payloadCanonical;
  });
  check('UNSUPPORTED_UNDEFINED_REJECTED',()=>mantulAuditReconFakeRequire_(
    ()=>mantulAuditReconCanonical_({x:undefined}),'UNSUPPORTED_UNDEFINED:$.x'));
  check('UNSUPPORTED_NONFINITE_REJECTED',()=>mantulAuditReconFakeRequire_(
    ()=>mantulAuditReconCanonical_({x:NaN}),'UNSUPPORTED_NUMBER:$.x'));
  check('UNSUPPORTED_DATE_REJECTED',()=>mantulAuditReconFakeRequire_(
    ()=>mantulAuditReconCanonical_({x:new Date(1)}),'UNSUPPORTED_DATE:$.x'));
  check('INVALID_SCHEMA_OR_EVENT_REJECTED_BEFORE_IO',()=>{
    const sink=mantulAuditReconFakeSink_();
    const bad=make();bad.envelope.schemaVersion=99;
    const rejected=mantulAuditReconFakeRequire_(()=>mantulAuditReconAppendOnce_(sink,bad,digest),'EVENT_ENVELOPE_MISMATCH');
    return rejected&&sink.state.readCalls===0&&sink.state.appendCalls===0;
  });
  check('PRECHECK_EXACT_MATCH_NO_APPEND',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();sink.state.rows.push(exactRow(e));
    const r=mantulAuditReconAppendOnce_(sink,e,digest);
    return r.status==='ALREADY_RECORDED_EXACT'&&r.acknowledged&&sink.state.appendCalls===0;
  });
  check('PRECHECK_SAME_ID_DIFFERENT_PAYLOAD_CONFLICT',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();
    sink.state.rows.push(exactRow(e));
    const changed=make({payload:{phase:'FAILED',batchKey:'BATCH-007',rows:9}});
    const r=mantulAuditReconAppendOnce_(sink,changed,digest);
    return changed.envelope.eventId===e.envelope.eventId &&
      r.status==='EVENT_ID_PAYLOAD_CONFLICT'&&sink.state.appendCalls===0;
  });
  check('PRECHECK_DUPLICATE_IDS_FAIL_CLOSED',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make(),row=exactRow(e);
    sink.state.rows.push(row,row);
    const r=mantulAuditReconAppendOnce_(sink,e,digest);
    return r.status==='DUPLICATE_EVENT_ID'&&!r.acknowledged&&sink.state.appendCalls===0;
  });
  check('ZERO_MATCH_APPENDS_EXACTLY_ONCE',()=>{
    const sink=mantulAuditReconFakeSink_(),r=mantulAuditReconAppendOnce_(sink,make(),digest);
    return r.status==='ACKNOWLEDGED'&&r.acknowledged&&sink.state.appendCalls===1&&sink.state.rows.length===1;
  });
  check('APPEND_READBACK_BY_EVENT_ID_ACKNOWLEDGES',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make(),r=mantulAuditReconAppendOnce_(sink,e,digest);
    return r.status==='ACKNOWLEDGED'&&sink.state.readCalls===2&&sink.state.rows[0].eventId===e.envelope.eventId;
  });
  check('DEFINITE_NO_WRITE_RETURNS_NOT_CONFIRMED',()=>{
    const sink=mantulAuditReconFakeSink_();sink.state.failAppendBefore=true;
    const r=mantulAuditReconAppendOnce_(sink,make(),digest);
    return r.status==='APPEND_NOT_CONFIRMED'&&!r.acknowledged&&sink.state.appendCalls===1&&sink.state.rows.length===0;
  });
  check('AMBIGUOUS_APPEND_DOES_NOT_RETRY_IN_CALL',()=>{
    const sink=mantulAuditReconFakeSink_();sink.state.failAppendAfter=true;
    const r=mantulAuditReconAppendOnce_(sink,make(),digest);
    return r.status==='OUTCOME_UNKNOWN'&&!r.acknowledged&&sink.state.appendCalls===1&&sink.state.rows.length===1;
  });
  check('LATER_READ_ONLY_RECONCILIATION_FINDS_COMMIT',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();sink.state.failAppendAfter=true;
    const first=mantulAuditReconAppendOnce_(sink,e,digest);
    const later=mantulAuditReconReadOnly_(sink,e,digest);
    return first.status==='OUTCOME_UNKNOWN'&&later.status==='ALREADY_RECORDED_EXACT'&&
      later.acknowledged&&sink.state.appendCalls===1;
  });
  check('NO_ROW_AFTER_AMBIGUOUS_REMAINS_UNKNOWN_NO_APPEND',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();sink.state.failAppendBefore=true;
    // Simulate a transport outcome marked ambiguous with no committed row.
    const original=sink.append;
    sink.append=event=>{sink.state.appendCalls++;return {kind:'AMBIGUOUS'};};
    const first=mantulAuditReconAppendOnce_(sink,e,digest);
    const later=mantulAuditReconReadOnly_(sink,e,digest);
    sink.append=original;
    return first.status==='OUTCOME_UNKNOWN'&&later.status==='OUTCOME_UNKNOWN'&&sink.state.appendCalls===1;
  });
  check('READ_FAILURE_FAILS_CLOSED_NO_APPEND',()=>{
    const sink=mantulAuditReconFakeSink_();sink.state.failRead=true;
    const r=mantulAuditReconAppendOnce_(sink,make(),digest);
    return r.status==='RECONCILIATION_UNAVAILABLE'&&!r.acknowledged&&sink.state.appendCalls===0;
  });
  check('READBACK_FAILURE_FAILS_CLOSED_AFTER_SINGLE_APPEND',()=>{
    const sink=mantulAuditReconFakeSink_(),original=sink.find;
    let calls=0;
    sink.find=id=>{calls++;if(calls===2)mantulAuditReconFail_('READ_FAILED');return original(id);};
    const r=mantulAuditReconAppendOnce_(sink,make(),digest);
    return r.status==='RECONCILIATION_UNAVAILABLE'&&!r.acknowledged&&sink.state.appendCalls===1&&sink.state.rows.length===1;
  });
  check('TAMPERED_PAYLOAD_DIGEST_REJECTED',()=>{
    const e=make();e.envelope.payloadDigest='0'.repeat(64);
    return mantulAuditReconFakeRequire_(()=>mantulAuditReconValidateEvent_(e,digest),'EVENT_ENVELOPE_MISMATCH');
  });
  check('EVENT_ID_REUSE_WITH_CHANGED_PAYLOAD_CONFLICTS',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();
    sink.state.rows.push(exactRow(e));
    const changed=make({payload:{phase:'FAILED',batchKey:'BATCH-007',rows:9}});
    const r=mantulAuditReconAppendOnce_(sink,changed,digest);
    return changed.envelope.eventId===e.envelope.eventId &&
      r.status==='EVENT_ID_PAYLOAD_CONFLICT'&&sink.state.appendCalls===0;
  });
  check('CONCURRENT_PRECHECK_RACE_PRODUCES_DUPLICATE_AND_FAILS_CLOSED',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();
    // Two writers both observe zero before either append; no sink uniqueness.
    const a=sink.find(e.envelope.eventId),b=sink.find(e.envelope.eventId);
    if(a.length!==0||b.length!==0)return false;
    sink.append(e);sink.append(e);
    const reconcile=mantulAuditReconReadOnly_(sink,e,digest);
    return reconcile.status==='DUPLICATE_EVENT_ID'&&!reconcile.acknowledged&&sink.state.rows.length===2;
  });
  check('CONCURRENT_LIMITATION_EXPLICIT_NOT_EXACTLY_ONCE',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();
    return sink.state.rows.length===0 &&
      mantulAuditReconReadOnly_(sink,e,digest).status==='OUTCOME_UNKNOWN';
  });
  check('ACK_ONLY_FOR_EXACT_OR_ACKNOWLEDGED',()=>{
    const sink=mantulAuditReconFakeSink_(),e=make();
    const unknown=mantulAuditReconReadOnly_(sink,e,digest);
    const ack=mantulAuditReconAppendOnce_(sink,e,digest);
    return unknown.acknowledged===false&&ack.status==='ACKNOWLEDGED'&&ack.acknowledged===true;
  });
  const report={
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,spreadsheetAccessed:false,driveAccessed:false,
    scriptPropertiesAccessed:false,lockServiceAccessed:false,
    maintenanceGateAccessed:false,restoreWriterAccessed:false,
    productionResourcesAccessed:false,productionMutationAllowed:false,
    exactlyOnceClaimed:false,concurrentUniquenessProven:false,
    message:failures.length===0
      ? 'Stage 2 pure audit reconciliation contract passed with in-memory fakes only. This does not prove real Spreadsheet concurrency or exactly-once append.'
      : 'Stage 2 pure audit reconciliation contract failed with in-memory fakes only.'
  };
  if(typeof Logger!=='undefined') Logger.log(
    'MANTUL RESTORE AUDIT RECONCILIATION STAGE 2: '+JSON.stringify(report));
  return report;
}
