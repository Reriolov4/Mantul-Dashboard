'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=n=>fs.readFileSync(path.join(root,n),'utf8');
const files={
 session:read('FactCompactionProductionRestoreSessionCore.gs'),
 verifier:read('FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs'),
 coordinator:read('FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs'),
 persistence:read('FactCompactionProductionRestorePersistenceAuditContract.gs'),
 descriptor:read('FactCompactionProductionRestoreEventDescriptorContract.gs'),
 v25:read('FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs'),
 v30:read('FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs'),
 v34:read('FactCompactionProductionRestoreV34CoordinatorAuditEnvelopeBridgeContract.gs'),
 stage1:read('FactCompactionProductionRestoreRuntimeAdapterStage1.gs'),
 indexed:read('MantulAuditEventIdIndexRuntimeAdapterV1.gs'),
 stage2:read('MantulRestoreAuditRuntimeAdapterStage2.gs'),
 a2a:read('MantulRestoreAuditStage4CandidateA2a.gs'),
 restoreEntry:read('FactCompactionProductionRestore.gs'),
 restoreCore:read('FactCompactionProductionRestoreCore.gs'),
 fakeAdapter:read('FactCompactionProductionRestoreFakeRuntimeAdapter.gs')
};
function body(source,name){
 const at=source.indexOf('function '+name+'(');
 if(at<0)throw new Error('FUNCTION_NOT_FOUND_'+name);
 const next=source.indexOf('\nfunction ',at+10);
 return source.slice(at,next<0?source.length:next);
}
let checks=0;const failures=[];
function check(name,ok,detail){checks++;if(!ok)failures.push({name,detail:detail||'source mapping assertion failed'});}
const persist=body(files.coordinator,'mantulProdRestoreCrossLayerPersist_');
const legacyAudit=body(files.coordinator,'mantulProdRestoreCrossLayerAudit_');
const writer=body(files.coordinator,'mantulProdRestoreCrossLayerRunWriter_');
const verifierRun=body(files.coordinator,'mantulProdRestoreCrossLayerRunVerifier_');
const startVerifier=body(files.coordinator,'mantulProdRestoreCrossLayerStartVerifier_');
const writerPrepare=body(files.session,'mantulProdRestorePrepareWriteBatch_');
const writerRelease=body(files.session,'mantulProdRestoreReleaseWorkerLease_');
const verifyPrepare=body(files.verifier,'mantulProdRestoreVerifyPrepareBatch_');
const verifyCompare=body(files.verifier,'mantulProdRestoreVerifyCompareBatch_');
const stage1Save=body(files.stage1,'mantulRestoreStage1SaveVerified_');
const v25Install=body(files.v25,'mantulRestoreV25InstallBridge_');
const v30Commit=body(files.v30,'mantulRestoreV30Commit_');
const v30Load=body(files.v30,'mantulRestoreV30Load_');

check('CROSS_LAYER_COORDINATOR_IS_EXPLICITLY_TEST_ONLY',
 /Test-only coordinator harness/.test(files.coordinator)&&
 /No Apps Script services/.test(files.coordinator),
 'Cross-layer coordinator contract is an in-memory test harness, not an operational runtime coordinator.');
check('CROSS_LAYER_PERSISTENCE_REBASES_TO_FRESH_STORE_REVISION',
 /expectedRevision\s*:\s*current\.revision/.test(persist)&&
 /mantulRestoreParseEnvelope_\(store\.state\.raw/.test(persist),
 'Persist reads latest envelope then uses that revision, rather than a revision token captured by the worker before its state transition.');
check('V30_REVISION_TOKEN_MODEL_BINDS_CALLER_OBSERVED_REVISION',
 /observedRevision/.test(v30Load)&&/loaded\.observedRevision/.test(v30Commit)&&/store\.commit\(loaded\.observedRevision,next\)/.test(v30Commit),
 'V30 model requires a caller-observed revision token; verify this is not yet used by the cross-layer coordinator.');
check('STAGE1_SAVE_ADAPTER_HAS_LOCKED_EXPECTED_REVISION_CAS',
 /mantulRestoreStage1WithScriptLock_/.test(stage1Save)&&
 /current\.revision\s*!==\s*expectedRevision/.test(stage1Save)&&
 /next\.revision\s*!==\s*current\.revision\s*\+\s*1/.test(stage1Save),
 'Stage1 isolated smoke adapter checks expected revision and monotonic increment under its ScriptLock.');
check('STAGE1_ADAPTER_IS_NAMESPACED_SMOKE_TEST_NOT_COORDINATOR_STORE',
 /ISOLATED TEST PROJECT ONLY/.test(files.stage1)&&
 /MANTUL_RESTORE_STAGE1_TEST_/.test(files.stage1)&&
 !/mantulProdRestoreCrossLayerPersist_/.test(files.stage1)&&
 !/mantulRestoreV30Commit_/.test(files.stage1),
 'Stage1 uses temporary namespaced Script Properties keys and is not called by coordinator persistence.');
check('LEGACY_COORDINATOR_AUDIT_USES_VOLATILE_COUNTER_AND_FAKE_SINK',
 /f\.auditSequence\+\+/.test(legacyAudit)&&
 /f\.store\.appendAudit\(/.test(legacyAudit)&&
 !/mantulRestoreEventDescriptorPrepare_/.test(legacyAudit),
 'Legacy audit callback increments fixture-local sequence and appends to fake store without Stage2 descriptor lifecycle.');
check('WRITER_COORDINATOR_STILL_CALLS_LEGACY_AUDIT',
 /mantulProdRestoreCrossLayerAudit_\(f,'STARTED'/.test(writer)&&
 /mantulProdRestoreCrossLayerAudit_\(f,'SUCCEEDED'/.test(writer)&&
 !/mantulRestoreEventDescriptorPrepare_/.test(writer),
 'Writer coordinator invokes legacy callback and does not prepare/ACK Stage2 descriptor.');
check('VERIFIER_COORDINATOR_STILL_CALLS_LEGACY_AUDIT',
 /mantulProdRestoreCrossLayerAudit_\(f,'VERIFY_STARTED'/.test(verifierRun)&&
 /mantulProdRestoreCrossLayerAudit_\(f,'VERIFY_SUCCEEDED'/.test(verifierRun)&&
 !/mantulRestoreEventDescriptorPrepare_/.test(verifierRun),
 'Verifier coordinator uses legacy callback; Stage2 integration only exists in V25 injected test bridge.');
check('V25_STAGE2_LIFECYCLE_IS_CALLBACK_MONKEY_PATCH_TEST_BRIDGE',
 /f\.v25OriginalAudit\s*=\s*mantulProdRestoreCrossLayerAudit_/.test(v25Install)&&
 /mantulProdRestoreCrossLayerAudit_=function/.test(v25Install)&&
 /mantulRestoreEventDescriptorPrepare_/.test(v25Install),
 'V25 composes Stage2 by replacing the legacy callback in a fake fixture; it does not wire the native coordinator.');
check('STAGE2_DESCRIPTOR_PRIMITIVES_ARE_PURE_AND_SEPARATE',
 /function mantulRestoreEventDescriptorPrepare_/.test(files.descriptor)&&
 /function mantulRestoreEventDescriptorRebuild_/.test(files.descriptor)&&
 /function mantulRestoreEventDescriptorAcknowledge_/.test(files.descriptor)&&
 !/mantulRestoreEventDescriptorPrepare_/.test(legacyAudit),
 'Stage2 descriptor primitives exist, but no native cross-layer caller uses them.');
check('WRITER_PREPARE_HAS_NO_AUDIT_PENDING_OR_AMBIGUITY_INTERLOCK',
 /session\.activeBatch/.test(writerPrepare)&&
 !/pendingAuditDescriptor|auditAmbiguous|coordinatorAudit/.test(writerPrepare),
 'Writer session prepare is unaware of coordinator audit state.');
check('VERIFIER_PREPARE_HAS_NO_AUDIT_PENDING_OR_AMBIGUITY_INTERLOCK',
 /session\.activeBatch/.test(verifyPrepare)&&
 !/pendingAuditDescriptor|auditAmbiguous|coordinatorAudit/.test(verifyPrepare),
 'Verifier prepare is unaware of coordinator audit state.');
check('VERIFIER_COMPARE_HAS_NO_DURABLE_TERMINAL_AUDIT_RECEIPT',
 /next\.activeBatch\s*=\s*null/.test(verifyCompare)&&
 !/pendingBatchReceipt|lastBatchReceipt|pendingAuditDescriptor/.test(verifyCompare),
 'Verifier compare clears activeBatch without native durable terminal receipt linkage.');
check('LEASE_RELEASE_GUARD_ONLY_CHECKS_ACTIVE_BATCH',
 /session\.activeBatch\s*!==\s*null/.test(writerRelease)&&
 !/pendingAuditDescriptor|auditAmbiguous|coordinatorAudit/.test(writerRelease),
 'Worker lease release does not interlock coordinator audit pending/ambiguity.');
check('VERIFY_START_GATE_CHECKS_FLAGS_BUT_NOT_PENDING_DESCRIPTOR',
 /f\.coordinator\.auditAmbiguous/.test(startVerifier)&&
 /f\.coordinator\.persistenceAmbiguous/.test(startVerifier)&&
 !/pendingAuditDescriptor|coordinatorAudit|appendState/.test(startVerifier),
 'Verifier admission checks coarse ambiguity booleans but not descriptor owner or append-state lifecycle.');
check('V34_ENVELOPE_BRIDGE_IS_NOT_REFERENCED_BY_NATIVE_COORDINATOR',
 /coordinatorAuditState/.test(files.v34)&&
 !/coordinatorAuditState|mantulRestoreV34/.test(files.coordinator),
 'V34 embeds state under session for tests, but native cross-layer persistence does not call that bridge.');
check('NO_NATIVE_COORDINATOR_RECONCILIATION_OR_RESUME_ENTRYPOINT',
 !/function mantulProdRestoreCrossLayer(Reconcile|Resume|RecoverAudit)\w*_?\s*\(/.test(files.coordinator),
 'No native cross-layer read-only reconciliation/resume entrypoint is declared.');
check('INDEXED_ADAPTER_IS_SOURCE_ONLY_AND_REQUIRES_REVIEWED_CONFIG',
 /SOURCE IMPLEMENTATION ONLY/.test(files.indexed)&&
 /not invoked by existing workflows/.test(files.indexed)&&
 /caller must supply an explicit reviewed config/.test(files.indexed),
 'Indexed runtime adapter is a separate source implementation, not currently called by restore coordinator.');
check('INDEXED_ADAPTER_RECONCILIATION_IS_READ_ONLY_NO_ACK_NO_RETRY',
 /function reconcileMantulRestoreAuditEventIndexedV1/.test(files.indexed)&&
 /acknowledged:false,automaticRetry:false/.test(body(files.indexed,'reconcileMantulRestoreAuditEventIndexedV1'))&&
 /never writes, retries, repairs, or resizes/.test(files.indexed),
 'Indexed adapter has a separate read-only reconcile function; it does not repair or ACK.');
check('STAGE2_REAL_ADAPTER_IS_PINNED_TO_ISOLATED_TEST_SINK',
 /ISOLATED TEST PROJECT ONLY/.test(files.stage2)&&
 /MANTUL_AUDIT_RT2_PROP_/.test(files.stage2)&&/MANTUL_RESTORE_STAGE2_TEST_SINK_SPREADSHEET_ID/.test(files.stage2)&&
 /1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw/.test(files.stage2),
 'Stage2 runtime adapter is bound to its dedicated test sink, not production.');
check('A2A_IS_ISOLATED_CANDIDATE_WITH_SEPARATE_PROPERTY_AND_DENYLIST',
 /Isolated project only/.test(files.a2a)&&
 /MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID/.test(files.a2a)&&
 /MANTUL_AUDIT_RT4A2A_DENY_IDS_/.test(files.a2a)&&
 /OUTCOME_UNKNOWN/.test(files.a2a),
 'A2a is a separately guarded isolated candidate; it is not native coordinator integration.');
check('RESTORE_ENTRYPOINT_DECLARATION_REMAINS_PREFLIGHT_AND_REHEARSAL_ONLY',
 /PREFLIGHT \+ ISOLATED REHEARSAL ONLY/.test(files.restoreEntry)&&
 /Production restore\/promotion is intentionally NOT implemented/.test(files.restoreEntry),
 'Restore entry file still explicitly excludes production restore/promotion.');
check('RESTORE_CORE_REMAINS_READ_ONLY_PLAN_ONLY',
 /PURE IN-PLACE PREFLIGHT PLANNER/.test(files.restoreCore)&&
 /contains no Apps Script service adapter and performs no writes/.test(files.restoreCore),
 'Core is a read-only planner, not an in-place writer.');
check('FAKE_RUNTIME_ADAPTER_IS_EXPLICITLY_TEST_ONLY',
 /ISOLATED FAKE RUNTIME ADAPTER/.test(files.fakeAdapter)&&
 /contract for tests only/.test(files.fakeAdapter),
 'Fake runtime adapter is not a production runtime adapter.');

const result={ok:failures.length===0,testOnly:true,checks,failures,
 auditKind:'V36_STATIC_NATIVE_INTEGRATION_GAP_MAPPING',
 operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
 appsScriptServicesAccessed:false,spreadsheetAccessed:false,
 scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
 productionAccessed:false,backupAccessed:false,deployment:false,
 phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
 nativeCoordinatorIntegrated:false,
 keyFindings:{
  coordinatorPersistenceRevision:'FRESH_READ_REBASES_STALE_WORKER_STATE',
  stage1PersistenceAdapter:'EXPECTED_REVISION_CHECK_EXISTS_BUT_ONLY_IN_ISOLATED_SMOKE_TEST',
  auditLifecycle:'LEGACY_VOLATILE_CALLBACK; V25_REPLACES_CALLBACK_ONLY_IN_FAKE_TEST',
  writerVerifierInterlocks:'NOT_CONNECTED_TO_V30_COORDINATOR_AUDIT_STATE',
  v34EnvelopeBridge:'TEST_ONLY_NOT_CALLED_BY_NATIVE_COORDINATOR',
  nativeReconciliation:'NOT_PRESENT',
  productionRestore:'NOT_IMPLEMENTED'
 },
 message:failures.length===0
  ?'V36 static source-to-contract mapping reproduced the native integration gaps; no runtime or production resources were accessed.'
  :'V36 static source mapping found changed source assumptions; review failures before drawing integration conclusions.'};
console.log('MANTUL RESTORE V36 NATIVE INTEGRATION GAP AUDIT:',JSON.stringify(result));
if(!result.ok)process.exit(1);
module.exports=result;
