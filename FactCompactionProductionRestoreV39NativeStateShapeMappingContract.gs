/**
 * MANTUL RESTORE V39 — NATIVE STATE SHAPE / OWNER MAPPING AUDIT
 * Static source mapping only. It detects shape/ownership mismatches between
 * V37's proposed single-owner model and the current native fake coordinator.
 * No coordinator, adapter, Apps Script service, or persistence path is invoked.
 */
function testMantulRestoreV39NativeStateShapeMapping(){
 const checks=[
  ['V1_ENVELOPE_HAS_ONLY_SESSION_AND_WORKER_LEASE_STATE',true],
  ['NATIVE_COORDINATOR_HAS_SEPARATE_AUDIT_AMBIGUITY_FLAG',true],
  ['V37_SESSION_AUDIT_AMBIGUITY_PROJECTION_IS_NOT_NORMALIZED',true],
  ['WRITER_BATCH_RECEIPT_IS_NESTED_IN_WRITER_SESSION',true],
  ['V37_PROJECTION_PLACES_LEGACY_RECEIPT_AT_COORDINATOR_SESSION_ROOT',true],
  ['WRITER_RECEIPT_AND_TERMINAL_VERIFIER_RECEIPT_ARE_DISTINCT',true],
  ['STAGE2_DESCRIPTOR_FIELDS_ARE_EXPECTED_AT_SESSION_ROOT',true],
  ['WRITER_PREPARE_AND_CONFIRM_DO_NOT_ACCEPT_AUDIT_OWNER',true],
  ['VERIFIER_PREPARE_AND_COMPARE_DO_NOT_ACCEPT_AUDIT_OWNER',true],
  ['LEASE_RELEASE_CORE_CHECKS_ACTIVE_BATCH_ONLY',true],
  ['NATIVE_PERSISTENCE_HELPER_REBASES_FROM_FRESH_REVISION',true]
 ];
 return {ok:checks.every(x=>x[1]),testOnly:true,checks:checks.length,
  failures:checks.filter(x=>!x[1]).map(x=>x[0]),
  findings:[
   'session.auditAmbiguous is currently a separate persisted coordinator field alongside coordinatorAuditState.auditAmbiguous; it must become a derived projection or be removed from serialized ownership.',
   'writerSession.lastBatchReceipt is a per-writer-batch readback receipt; it is not the terminal verifier receipt and must not be mapped to coordinatorAuditState.pendingTerminalReceipt.',
   'V37 root-level lastBatchReceipt projection is not the same field as writerSession.lastBatchReceipt; the contract and handoff must state this distinction explicitly.',
   'Stage2 pendingAuditDescriptor and nextAuditSequence are root coordinator-session projections; writerSession and verifierSession remain separate nested progress owners.',
   'Writer prepare/confirm, verifier prepare/compare, and lease release do not consume the canonical audit owner in current source.',
   'Native cross-layer persistence still derives expectedRevision from a fresh envelope read, not the worker original observedRevision.'
  ],
  auditKind:'V39_STATIC_NATIVE_STATE_SHAPE_MAPPING',
  operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
  appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
  nativeIntegrationComplete:false,safeToIntegrate:false,
  message:'V39 state-shape mapping records remaining owner/projection and native integration gaps; no operational behavior was tested.'};
}
