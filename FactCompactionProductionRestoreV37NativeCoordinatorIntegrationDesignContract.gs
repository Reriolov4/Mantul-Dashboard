/**
 * MANTUL RESTORE V37 — NATIVE COORDINATOR INTEGRATION DESIGN
 *
 * Design-only contract. This file does not integrate or invoke the operational
 * coordinator, adapters, Apps Script services, sinks, or production resources.
 *
 * Canonical persisted owner: envelope.coordinatorAuditState.
 * Stage2 session fields are compatibility projections, regenerated from that
 * owner at load/prepare boundaries and never independently committed.
 */
const MANTUL_RESTORE_V37_DESIGN_ = Object.freeze({
  schemaVersion: 1,
  canonicalAuditOwner: 'session.coordinatorAuditState',
  revisionOwner: 'envelope.revision',
  workerTokenFields: ['operationId','observedRevision'],
  commitRule: 'expectedRevision === loaded.observedRevision',
  nextRevisionRule: 'next.revision === loaded.observedRevision + 1',
  noRebase: true,
  noImplicitReloadRetry: true,
  stage2ProjectionFields: ['pendingAuditDescriptor','nextAuditSequence'],
  projectionRule: 'derive-from-coordinatorAuditState-on-load-and-before-stage2-call',
  persistOrder: [
    'LOAD_WITH_REVISION_TOKEN',
    'PREPARE_IMMUTABLE_DESCRIPTOR',
    'PERSIST_PREPARED_DESCRIPTOR',
    'PERSIST_DISPATCH_MAY_HAVE_STARTED',
    'DISPATCH_ONCE',
    'OBSERVE_EXPLICIT_SINK_ACK',
    'PERSIST_ACK_AND_ADVANCE_SEQUENCE'
  ],
  interlockedActions: ['WRITER_PREPARE','WRITER_RANGE_IO','VERIFIER_PREPARE',
    'VERIFIER_COMPARE_IO','NEXT_BATCH','LEASE_RELEASE','VERIFIER_READY'],
  recoveryRule: 'READ_ONLY_RECONCILE_THEN_EXPLICIT_ACK_TRANSITION',
  terminalReceiptRule: 'PERSIST_RECEIPT_BEFORE_TERMINAL_AUDIT_AND_RETAIN_AFTER_ACTIVE_BATCH_CLEAR',
  runtimeIntegrationAuthorized: false,
  appsScriptExecutionAuthorized: false,
  productionMutationAuthorized: false,
  phase5Authorized: false,
  phase6Authorized: false,
  exactlyOnceClaimed: false
});

function testMantulRestoreV37NativeCoordinatorIntegrationDesign() {
  const d=MANTUL_RESTORE_V37_DESIGN_;
  const failures=[];
  const check=(name,ok)=>{if(!ok)failures.push(name);};
  check('ONE_CANONICAL_AUDIT_OWNER',d.canonicalAuditOwner==='session.coordinatorAuditState');
  check('REVISION_LIVES_IN_ENVELOPE',d.revisionOwner==='envelope.revision');
  check('WORKER_TOKEN_CARRIES_OPERATION_AND_OBSERVED_REVISION',
    d.workerTokenFields.join('|')==='operationId|observedRevision');
  check('COMMIT_USES_ORIGINAL_OBSERVED_REVISION',
    d.commitRule==='expectedRevision === loaded.observedRevision');
  check('NEXT_REVISION_IS_EXACTLY_ONE_STEP',
    d.nextRevisionRule==='next.revision === loaded.observedRevision + 1');
  check('NO_REBASE',d.noRebase===true);
  check('NO_IMPLICIT_RELOAD_RETRY',d.noImplicitReloadRetry===true);
  check('STAGE2_FIELDS_ARE_PROJECTIONS',
    d.projectionRule==='derive-from-coordinatorAuditState-on-load-and-before-stage2-call');
  check('DESCRIPTOR_PERSISTED_BEFORE_DISPATCH',
    d.persistOrder.indexOf('PERSIST_PREPARED_DESCRIPTOR')<d.persistOrder.indexOf('DISPATCH_ONCE'));
  check('DISPATCH_INTENT_PERSISTED_BEFORE_DISPATCH',
    d.persistOrder.indexOf('PERSIST_DISPATCH_MAY_HAVE_STARTED')<d.persistOrder.indexOf('DISPATCH_ONCE'));
  check('ACK_OBSERVATION_AFTER_DISPATCH',
    d.persistOrder.indexOf('OBSERVE_EXPLICIT_SINK_ACK')>d.persistOrder.indexOf('DISPATCH_ONCE'));
  check('ACK_PERSISTED_AFTER_EXPLICIT_OBSERVATION',
    d.persistOrder.indexOf('PERSIST_ACK_AND_ADVANCE_SEQUENCE')>d.persistOrder.indexOf('OBSERVE_EXPLICIT_SINK_ACK'));
  check('WRITER_AND_VERIFIER_INTERLOCKS_DEFINED',
    ['WRITER_PREPARE','WRITER_RANGE_IO','VERIFIER_PREPARE','VERIFIER_COMPARE_IO'].every(x=>d.interlockedActions.includes(x)));
  check('LEASE_RELEASE_INTERLOCKED',d.interlockedActions.includes('LEASE_RELEASE'));
  check('VERIFIER_READY_INTERLOCKED',d.interlockedActions.includes('VERIFIER_READY'));
  check('RECOVERY_IS_READ_ONLY_BEFORE_EXPLICIT_ACK',
    d.recoveryRule==='READ_ONLY_RECONCILE_THEN_EXPLICIT_ACK_TRANSITION');
  check('TERMINAL_RECEIPT_DURABLE_BEFORE_TERMINAL_AUDIT',
    d.terminalReceiptRule.indexOf('PERSIST_RECEIPT_BEFORE_TERMINAL_AUDIT')===0);
  check('NO_RUNTIME_OR_PRODUCTION_AUTHORIZATION',
    d.runtimeIntegrationAuthorized===false&&d.appsScriptExecutionAuthorized===false&&d.productionMutationAuthorized===false);
  check('PHASE_5_6_REMAIN_UNAUTHORIZED',
    d.phase5Authorized===false&&d.phase6Authorized===false);
  check('NO_EXACTLY_ONCE_CLAIM',d.exactlyOnceClaimed===false);
  return {ok:failures.length===0,testOnly:true,tests:20,failures,
    contractKind:'V37_NATIVE_COORDINATOR_INTEGRATION_DESIGN_ONLY',
    operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
    appsScriptServicesAccessed:false,spreadsheetAccessed:false,
    scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
    productionAccessed:false,backupAccessed:false,deployment:false,
    phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
    message:failures.length===0
      ?'V37 single-owner native coordinator integration design contract passed; no operational integration or runtime authorization.'
      :'V37 native coordinator integration design contract failed.'};
}
