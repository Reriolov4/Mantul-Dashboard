'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const persistence=read('FactCompactionProductionRestorePersistenceAuditContract.gs');
const coordinator=read('FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs');
const writer=read('FactCompactionProductionRestoreSessionCore.gs');
const verifier=read('FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs');
const stage2=read('FactCompactionProductionRestoreEventDescriptorContract.gs');
const v37=read('FactCompactionProductionRestoreV37SingleOwnerAggregateDesignContract.gs');
const checks=[
 ['V1_ENVELOPE_HAS_ONLY_SESSION_AND_WORKER_LEASE_STATE',
  persistence.includes('session:envelope.session')&&persistence.includes('workerLease:envelope.workerLease')],
 ['NATIVE_COORDINATOR_HAS_SEPARATE_AUDIT_AMBIGUITY_FLAG',
  coordinator.includes('auditAmbiguous:false,persistenceAmbiguous:false')],
 ['V37_SESSION_AUDIT_AMBIGUITY_PROJECTION_IS_NOT_NORMALIZED',
  coordinator.includes('auditAmbiguous:false')&&v37.includes('delete session.pendingAuditDescriptor;')&&!v37.includes('delete session.auditAmbiguous;')],
 ['WRITER_BATCH_RECEIPT_IS_NESTED_IN_WRITER_SESSION',
  writer.includes('next.lastBatchReceipt={')&&coordinator.includes('writerSession:writerSession')],
 ['V37_PROJECTION_PLACES_LEGACY_RECEIPT_AT_COORDINATOR_SESSION_ROOT',
  v37.includes('out.lastBatchReceipt=mantulRestoreV37Clone_(audit.pendingTerminalReceipt)')],
 ['WRITER_RECEIPT_AND_TERMINAL_VERIFIER_RECEIPT_ARE_DISTINCT',
  writer.includes('readbackVerified:true,confirmedAt:at')&&v37.includes('pendingTerminalReceipt')],
 ['STAGE2_DESCRIPTOR_FIELDS_ARE_EXPECTED_AT_SESSION_ROOT',
  stage2.includes('session.nextAuditSequence')&&stage2.includes('session.pendingAuditDescriptor')],
 ['WRITER_PREPARE_AND_CONFIRM_DO_NOT_ACCEPT_AUDIT_OWNER',
  /function mantulProdRestorePrepareWriteBatch_\(session, lease, maxRows\)/.test(writer)&&
  /function mantulProdRestoreConfirmWriteBatch_\(session, lease, receipt, confirmedAt\)/.test(writer)],
 ['VERIFIER_PREPARE_AND_COMPARE_DO_NOT_ACCEPT_AUDIT_OWNER',
  /function mantulProdRestoreVerifyPrepareBatch_\(session, batchSize\)/.test(verifier)&&
  /function mantulProdRestoreVerifyCompareBatch_\(session, batch, backupMatrix, targetMatrix, confirmedAt\)/.test(verifier)],
 ['LEASE_RELEASE_CORE_CHECKS_ACTIVE_BATCH_ONLY',
  /function mantulProdRestoreReleaseWorkerLease_\(session, lease\)[\s\S]*?if \(session\.activeBatch!==null\)/.test(writer)],
 ['NATIVE_PERSISTENCE_HELPER_REBASES_FROM_FRESH_REVISION',
  coordinator.includes('expectedRevision:current.revision')]
];
const failures=checks.filter(x=>!x[1]).map(x=>x[0]);
const sandbox={};
vm.createContext(sandbox);
vm.runInContext(read('FactCompactionProductionRestoreV39NativeStateShapeMappingContract.gs'),sandbox,{timeout:5000});
const result=vm.runInContext('testMantulRestoreV39NativeStateShapeMapping()',sandbox,{timeout:5000});
if(failures.length||!result||result.ok!==true||result.checks!==11||
 result.failures.length||result.nativeIntegrationComplete!==false||
 result.safeToIntegrate!==false||result.runtimeAdapterInvoked!==false||
 result.appsScriptServicesAccessed!==false||result.spreadsheetAccessed!==false||
 result.scriptPropertiesAccessed!==false||result.realLockAccessed!==false||
 result.realSinkCreated!==false||result.productionAccessed!==false||
 result.backupAccessed!==false||result.deployment!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V39 FAILED:',JSON.stringify({failures,result}));process.exit(1);
}
console.log('MANTUL RESTORE V39 PASS:',JSON.stringify({ok:true,checks:checks.length,findings:result.findings.length,
 auditKind:result.auditKind,operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
 productionAccessed:false,deployment:false,exactlyOnceClaimed:false}));
module.exports={ok:true,tests:checks.length,failures:[],findings:result.findings};
