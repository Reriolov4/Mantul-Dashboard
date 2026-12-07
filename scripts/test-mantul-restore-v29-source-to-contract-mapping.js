'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=n=>fs.readFileSync(path.join(root,n),'utf8');
const session=read('FactCompactionProductionRestoreSessionCore.gs');
const verifier=read('FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs');
const coordinator=read('FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs');
const persistence=read('FactCompactionProductionRestorePersistenceAuditContract.gs');
const descriptor=read('FactCompactionProductionRestoreEventDescriptorContract.gs');
const files={session,verifier,coordinator,persistence,descriptor};
const fn=(source,name)=>{
 const at=source.indexOf('function '+name+'(');
 if(at<0)throw new Error('FUNCTION_NOT_FOUND_'+name);
 const next=source.indexOf('\nfunction ',at+10);
 return source.slice(at,next<0?source.length:next);
};
const release=fn(session,'mantulProdRestoreReleaseWorkerLease_');
const prepareWriter=fn(session,'mantulProdRestorePrepareWriteBatch_');
const prepareVerify=fn(verifier,'mantulProdRestoreVerifyPrepareBatch_');
const compareVerify=fn(verifier,'mantulProdRestoreVerifyCompareBatch_');
const audit=fn(coordinator,'mantulProdRestoreCrossLayerAudit_');
const persist=fn(coordinator,'mantulProdRestoreCrossLayerPersist_');
const runVerifier=fn(coordinator,'mantulProdRestoreCrossLayerRunVerifier_');
const nextEnvelope=fn(persistence,'mantulRestoreNextEnvelope_');
const saveVerified=fn(persistence,'saveVerified');
let checks=0;const failures=[];
const check=(name,ok,detail)=>{checks++;if(!ok)failures.push({name,detail:detail||'source mapping assertion failed'});};
check('LEASE_RELEASE_CORE_ONLY_GUARDS_ACTIVE_BATCH',
 /session\.activeBatch\s*!==\s*null/.test(release)&&
 !/pendingAuditDescriptor|auditAmbiguous|nextAuditSequence/.test(release),
 'Lease release helper rejects activeBatch but has no audit descriptor/ambiguity interlock.');
check('WRITER_BATCH_PREPARATION_HAS_NO_AUDIT_INTERLOCK',
 /if\s*\(session\.activeBatch\)/.test(prepareWriter)&&
 !/pendingAuditDescriptor|auditAmbiguous/.test(prepareWriter),
 'Writer prepare replays/uses activeBatch without coordinator audit state.');
check('VERIFIER_BATCH_PREPARATION_HAS_NO_AUDIT_INTERLOCK',
 /if\s*\(session\.activeBatch\)/.test(prepareVerify)&&
 !/pendingAuditDescriptor|auditAmbiguous/.test(prepareVerify),
 'Verifier prepare checks verifier activeBatch only.');
check('VERIFIER_COMPARE_CLEARS_ACTIVE_BATCH_ON_TERMINAL',
 /next\.activeBatch\s*=\s*null/.test(compareVerify)&&
 /next\.phase\s*=\s*'RECOVERY_REQUIRED'/.test(compareVerify),
 'Verifier terminal transition clears activeBatch; durable receipt is external V25 bridge state.');
check('LEGACY_AUDIT_USES_VOLATILE_COUNTER_AND_FAKE_SINK',
 /f\.auditSequence\+\+/.test(audit)&&/f\.store\.appendAudit\(/.test(audit)&&
 !/mantulRestoreEventDescriptorPrepare_|pendingAuditDescriptor/.test(audit),
 'Legacy audit callback increments in-memory sequence and appends directly.');
check('COORDINATOR_VERIFIER_CALLS_LEGACY_AUDIT',
 /mantulProdRestoreCrossLayerAudit_\(f,'VERIFY_STARTED'/.test(runVerifier)&&
 /mantulProdRestoreCrossLayerAudit_\(f,'VERIFY_SUCCEEDED'/.test(runVerifier),
 'Actual pure verifier coordinator still calls legacy audit callback.');
check('COORDINATOR_PERSISTENCE_ENVELOPE_BINDS_SESSION_AND_LEASE',
 /session:state,workerLease:f\.workerLease/.test(persist)&&
 /mantulRestoreNextEnvelope_\(/.test(persist),
 'Envelope persists coordinator session and worker lease.');
check('PERSISTENCE_REVISION_EXPECTATION_IS_DERIVED_FROM_LATEST_STORE_READ',
 /expectedRevision:current\.revision/.test(persist)&&
 /update\.expectedRevision!==current\.revision/.test(nextEnvelope),
 'Revision helper validates its supplied revision, while coordinator obtains it from a fresh store read.');
check('FAKE_STORE_LOCK_SERIALIZES_SAVE_BUT_NOT_CROSS_EXECUTION_CAS',
 /const withLock\s*=\s*fn\s*=>/.test(persistence)&&
 /state\.lockDepth\+\+/.test(persistence)&&
 /saveVerified\s*=\s*\(serialized,expectedOperationId\)/.test(persistence),
 'Fake store has one in-memory lock; no native multi-execution CAS semantics are established.');
check('STAGE2_DESCRIPTOR_PRIMITIVES_EXIST_BUT_ARE_NOT_NATIVE_CALLER',
 /function mantulRestoreEventDescriptorPrepare_/.test(descriptor)&&
 !/mantulRestoreEventDescriptorPrepare_/.test(audit),
 'Stage 2 descriptor builder exists but legacy coordinator audit does not call it.');
check('NO_NATIVE_COORDINATOR_RECONCILIATION_ENTRYPOINT',
 !/function mantulProdRestoreCrossLayer(Reconcile|Resume|RecoverAudit)/.test(coordinator),
 'No native coordinator read-only resume/reconcile entry point is declared in coordinator source.');
check('V25_BRIDGE_IS_TEST_ONLY_EXTERNAL_COMPOSITION',
 /function mantulRestoreV25InstallBridge_/.test(read('FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs'))&&
 /mantulProdRestoreCrossLayerAudit_=function/.test(read('FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs')),
 'V25 supplies descriptor lifecycle by replacing callback in fake composition.');
const result={ok:failures.length===0,testOnly:true,checks,failures,
 mappingKind:'STATIC_SOURCE_TO_CONTRACT_AUDIT_NOT_RUNTIME',
 operationalCoordinatorModified:false,runtimeAdapterInvoked:false,
 appsScriptServicesAccessed:false,spreadsheetAccessed:false,realSinkCreated:false,
 productionAccessed:false,backupAccessed:false,deployment:false,
 phase5Allowed:false,phase6Allowed:false,exactlyOnceClaimed:false,
 findings:checks-failures.length,
 message:failures.length===0?'V29 source-to-contract mapping reproduced the known native ownership gaps.':'V29 source mapping assertions need review.'};
if(!result.ok){console.error('MANTUL RESTORE V29 MAPPING FAIL:',JSON.stringify(result));process.exit(1);}
console.log('MANTUL RESTORE V29 MAPPING PASS:',JSON.stringify(result));
module.exports=result;
