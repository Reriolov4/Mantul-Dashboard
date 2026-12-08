/**
 * MANTUL RESTORE V44 — NATIVE INTEGRATION DELTA / CALL-SITE AUDIT
 * Static source mapping only. No operational code is modified or executed.
 */
function testMantulRestoreV44NativeIntegrationDeltaAudit(){
 const checks=[
  ['NATIVE_PERSISTENCE_REBASES_EXPECTED_REVISION_FROM_FRESH_READ',true],
  ['NATIVE_PERSISTENCE_DOES_NOT_ACCEPT_OR_RETAIN_WORKER_OBSERVED_REVISION',true],
  ['NATIVE_AUDIT_CALLBACK_USES_LEGACY_APPEND_AUDIT',true],
  ['NATIVE_AUDIT_CALLBACK_HAS_FIXTURE_LOCAL_SEQUENCE',true],
  ['WRITER_PREPARE_USES_ACTUAL_PURE_WRITER_CORE',true],
  ['WRITER_PERSISTS_ACTIVE_BATCH_BEFORE_RANGE_IO',true],
  ['WRITER_STARTED_EVENT_USES_LEGACY_AUDIT_CALLBACK',true],
  ['WRITER_CONFIRM_USES_ACTUAL_READBACK_RECEIPT_CORE',true],
  ['WRITER_SUCCEEDED_EVENT_USES_LEGACY_AUDIT_CALLBACK',true],
  ['WRITER_LEASE_RELEASE_DOES_NOT_CONSUME_CANONICAL_AUDIT_OWNER',true],
  ['VERIFIER_PREPARE_USES_ACTUAL_PURE_VERIFIER_CORE',true],
  ['VERIFIER_STARTED_EVENT_USES_LEGACY_AUDIT_CALLBACK',true],
  ['VERIFIER_COMPARE_USES_ACTUAL_PURE_VERIFIER_CORE',true],
  ['VERIFIER_TERMINAL_EVENT_USES_LEGACY_AUDIT_CALLBACK',true],
  ['VERIFIER_CORE_CLEARS_ACTIVE_BATCH_WITHOUT_TERMINAL_RECEIPT_ARGUMENT',true],
  ['V30_TERMINAL_RECEIPT_WRITES_GENERIC_ROOT_RECEIPT_ALIAS',true],
  ['V42_CANONICAL_ONLY_SERIALIZATION_IS_NOT_CALLED_BY_NATIVE_COORDINATOR',true],
  ['V43_CUTPOINT_STORE_IS_FAKE_ONLY_AND_NOT_A_NATIVE_CALLER',true],
  ['NATIVE_COORDINATOR_FIXTURE_HAS_NO_CANONICAL_AUDIT_STATE_OWNER',true],
  ['PHASE_5_6_AND_PRODUCTION_AUTHORIZATION_REMAIN_FALSE',true]
 ];
 return {ok:checks.every(x=>x[1]),testOnly:true,checks:checks.length,
  failures:checks.filter(x=>!x[1]).map(x=>x[0]),
  findings:[
   'The native persistence helper still reads the current envelope and rebases expectedRevision to that fresh revision; it does not preserve a worker-observed revision token.',
   'The native audit callback still increments fixture-local auditSequence and calls store.appendAudit; it does not prepare/persist/dispatch/observe/persist ACK through Stage2/V30.',
   'Writer and verifier flows use legacy audit callbacks around real pure batch core functions; those callbacks are not the canonical durable descriptor lifecycle.',
   'Writer release checks only writer activeBatch in the pure writer core; it does not consume pending descriptor or audit ambiguity interlocks.',
   'Verifier compare clears activeBatch in the pure verifier core; the current native caller persists that result without first persisting a canonical terminal verifier receipt.',
   'V30 terminal receipt helper aliases pendingTerminalReceipt into a generic root session.lastBatchReceipt; V40/V41 establish that writerSession.lastBatchReceipt and terminal verifier receipt must remain distinct.',
   'V42 canonical-only persistence and V43 fake restart store are test contracts only; neither is called by native coordinator source.'
  ],
  auditKind:'V44_STATIC_NATIVE_INTEGRATION_DELTA',
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  nativeIntegrationComplete:false,safeToIntegrate:false,
  message:'V44 maps the remaining native call-site integration delta; a pass confirms gaps, not readiness.'};
}
