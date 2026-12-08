'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const native=read('FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs');
const writer=read('FactCompactionProductionRestoreSessionCore.gs');
const verifier=read('FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs');
const v30=read('FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs');
const v42=read('FactCompactionProductionRestoreV42CanonicalOnlyEnvelopeSizeReconciliationContract.gs');
const v43=read('FactCompactionProductionRestoreV43CanonicalOnlyRestartCutpointsContract.gs');
const checks=[
 ['NATIVE_PERSISTENCE_REBASES_EXPECTED_REVISION_FROM_FRESH_READ',
  native.includes('expectedRevision:current.revision')],
 ['NATIVE_PERSISTENCE_DOES_NOT_ACCEPT_OR_RETAIN_WORKER_OBSERVED_REVISION',
  /function mantulProdRestoreCrossLayerPersist_\(fixture, updatedAt\)/.test(native)&&
  !native.includes('observedRevision')],
 ['NATIVE_AUDIT_CALLBACK_USES_LEGACY_APPEND_AUDIT',
  native.includes('return f.store.appendAudit(')],
 ['NATIVE_AUDIT_CALLBACK_HAS_FIXTURE_LOCAL_SEQUENCE',
  native.includes('f.auditSequence++')],
 ['WRITER_PREPARE_USES_ACTUAL_PURE_WRITER_CORE',
  native.includes('mantulProdRestorePrepareWriteBatch_(')],
 ['WRITER_PERSISTS_ACTIVE_BATCH_BEFORE_RANGE_IO',
  native.indexOf('mantulProdRestoreCrossLayerPersist_(f,now++);',native.indexOf('function mantulProdRestoreCrossLayerRunWriter_'))<
  native.indexOf('f.rangeIO++;',native.indexOf('function mantulProdRestoreCrossLayerRunWriter_'))],
 ['WRITER_STARTED_EVENT_USES_LEGACY_AUDIT_CALLBACK',
  native.includes("mantulProdRestoreCrossLayerAudit_(f,'STARTED',prepared.batch.batchKey)")],
 ['WRITER_CONFIRM_USES_ACTUAL_READBACK_RECEIPT_CORE',
  native.includes('mantulProdRestoreConfirmWriteBatch_(')],
 ['WRITER_SUCCEEDED_EVENT_USES_LEGACY_AUDIT_CALLBACK',
  native.includes("mantulProdRestoreCrossLayerAudit_(f,'SUCCEEDED',b.batchKey)")],
 ['WRITER_LEASE_RELEASE_DOES_NOT_CONSUME_CANONICAL_AUDIT_OWNER',
  /function mantulProdRestoreReleaseWorkerLease_\(session, lease\)[\s\S]*?if \(session\.activeBatch!==null\)/.test(writer)],
 ['VERIFIER_PREPARE_USES_ACTUAL_PURE_VERIFIER_CORE',
  native.includes('mantulProdRestoreVerifyPrepareBatch_(')],
 ['VERIFIER_STARTED_EVENT_USES_LEGACY_AUDIT_CALLBACK',
  native.includes("mantulProdRestoreCrossLayerAudit_(f,'VERIFY_STARTED',prepared.batch.batchKey)")],
 ['VERIFIER_COMPARE_USES_ACTUAL_PURE_VERIFIER_CORE',
  native.includes('mantulProdRestoreVerifyCompareBatch_(')],
 ['VERIFIER_TERMINAL_EVENT_USES_LEGACY_AUDIT_CALLBACK',
  native.includes("mantulProdRestoreCrossLayerAudit_(f,'VERIFY_SUCCEEDED',prepared.batch.batchKey)")],
 ['VERIFIER_CORE_CLEARS_ACTIVE_BATCH_WITHOUT_TERMINAL_RECEIPT_ARGUMENT',
  /function mantulProdRestoreVerifyCompareBatch_\(session, batch, backupMatrix, targetMatrix, confirmedAt\)/.test(verifier)&&
  verifier.includes('next.activeBatch=null;next.updatedAt=at;')],
 ['V30_TERMINAL_RECEIPT_WRITES_GENERIC_ROOT_RECEIPT_ALIAS',
  v30.includes('s.coordinatorAudit.pendingTerminalReceipt=')&&
  v30.includes('s.session.lastBatchReceipt=')],
 ['V42_CANONICAL_ONLY_SERIALIZATION_IS_NOT_CALLED_BY_NATIVE_COORDINATOR',
  v42.includes('function mantulRestoreV42PersistableSession_')&&
  !native.includes('mantulRestoreV42PersistableSession_')],
 ['V43_CUTPOINT_STORE_IS_FAKE_ONLY_AND_NOT_A_NATIVE_CALLER',
  v43.includes('function mantulRestoreV43Store_')&&
  !native.includes('mantulRestoreV43Store_')],
 ['NATIVE_COORDINATOR_FIXTURE_HAS_NO_CANONICAL_AUDIT_STATE_OWNER',
  native.includes('auditAmbiguous:false,persistenceAmbiguous:false')&&
  !native.includes('coordinatorAuditState')],
 ['PHASE_5_6_AND_PRODUCTION_AUTHORIZATION_REMAIN_FALSE',
  native.includes('productionMutationAllowed:false')&&
  native.includes('gateTransitionAllowed:false')]
];
const failures=checks.filter(x=>!x[1]).map(x=>x[0]);
const sandbox={};vm.createContext(sandbox);
vm.runInContext(read('FactCompactionProductionRestoreV44NativeIntegrationDeltaContract.gs'),sandbox,{timeout:5000});
const result=vm.runInContext('testMantulRestoreV44NativeIntegrationDeltaAudit()',sandbox,{timeout:5000});
if(failures.length||!result||result.ok!==true||result.checks!==20||
 result.failures.length||result.nativeIntegrationComplete!==false||
 result.safeToIntegrate!==false||result.runtimeAdapterInvoked!==false||
 result.appsScriptServicesAccessed!==false||result.spreadsheetAccessed!==false||
 result.scriptPropertiesAccessed!==false||result.realLockAccessed!==false||
 result.realSinkCreated!==false||result.productionAccessed!==false||
 result.backupAccessed!==false||result.deployment!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V44 FAILED:',JSON.stringify({failures,result}));process.exit(1);
}
console.log('MANTUL RESTORE V44 PASS:',JSON.stringify({ok:true,checks:checks.length,findings:result.findings.length,
 auditKind:result.auditKind,operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
 productionAccessed:false,deployment:false,exactlyOnceClaimed:false}));
module.exports={ok:true,tests:checks.length,failures:[],findings:result.findings};
