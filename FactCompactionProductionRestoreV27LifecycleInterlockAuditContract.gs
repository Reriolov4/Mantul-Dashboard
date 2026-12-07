/**
 * MANTUL RESTORE V27 — LIFECYCLE INTERLOCK AUDIT
 *
 * Audit-only, fake/source-contract tests. Deliberately does not modify the
 * operational coordinator or claim that V25's injected bridge is a runtime
 * integration. Known gaps are reported as findings while the audit itself
 * passes when those gaps are detected accurately.
 */
function mantulRestoreV27Fail_(code){throw new Error('MANTUL_RESTORE_V27_'+code);}
function testMantulRestoreV27LifecycleInterlockAudit(){
 const checks=[],findings=[];
 const add=(name,fn)=>{try{const value=fn();checks.push({name,ok:value===true});if(value!==true)findings.push(name);}
  catch(e){checks.push({name,ok:false,error:String(e&&e.message||e)});findings.push(name);}};
 const writerRelease=mantulProdRestoreReleaseWorkerLease_.toString();
 const verifierRun=mantulProdRestoreCrossLayerRunVerifier_.toString();
 const verifierStart=mantulProdRestoreCrossLayerStartVerifier_.toString();
 const corePrepare=mantulProdRestoreVerifyPrepareBatch_.toString();
 const auditSource=mantulProdRestoreCrossLayerAudit_.toString();
 add('WRITER_RELEASE_CORE_ONLY_CHECKS_ACTIVE_BATCH',()=>{
  const detected=writerRelease.includes('session.activeBatch!==null')&&
   !writerRelease.includes('pendingAuditDescriptor')&&!writerRelease.includes('auditAmbiguous');
  if(detected)findings.push('LEASE_RELEASE_DOES_NOT_DIRECTLY_BIND_COORDINATOR_AUDIT_DESCRIPTOR');
  return detected;
 });
 add('ACTUAL_VERIFIER_LOOP_USES_LEGACY_AUDIT_CALLBACK',()=>{
  const detected=verifierRun.includes('mantulProdRestoreCrossLayerAudit_')&&
   !verifierRun.includes('mantulRestoreEventDescriptorAcknowledge_');
  if(detected)findings.push('STAGE2_DESCRIPTOR_IS_ONLY_INJECTED_BY_V25_TEST_BRIDGE_NOT_NATIVE_COORDINATOR');
  return detected;
 });
 add('NO_NATIVE_READ_ONLY_RESUME_ENTRYPOINT',()=>{
  const source=[verifierRun,verifierStart,corePrepare].join('\n');
  const detected=!/function\s+mantulProdRestoreCrossLayerResumeAuditDescriptorReadOnly_/.test(source)&&
   !/function\s+mantulProdRestoreCrossLayerReconcilePendingDescriptor_/.test(source);
  if(detected)findings.push('NO_NATIVE_COORDINATOR_READ_ONLY_RESUME_OR_RECONCILIATION_ENTRYPOINT');
  return detected;
 });
 add('LEGACY_AUDIT_CALLBACK_HAS_NO_PERSISTED_DESCRIPTOR_SEQUENCE',()=>{
  const detected=auditSource.includes('f.auditSequence++')&&
   !auditSource.includes('pendingAuditDescriptor')&&!auditSource.includes('nextAuditSequence');
  if(detected)findings.push('LEGACY_AUDIT_PATH_DOES_NOT_PERSIST_STAGE2_SEQUENCE_OR_DESCRIPTOR');
  return detected;
 });
 add('REVISION_HELPER_REJECTS_STALE_EXPECTED_REVISION',()=>{
  const current={operationId:'V27-OP',revision:8,session:{},workerLease:null,updatedAt:1};
  let rejected=false;
  try{mantulRestoreNextEnvelope_(current,{operationId:'V27-OP',expectedRevision:7,
   session:{},workerLease:null,updatedAt:2},mantulRestoreFakeDigest_);}
  catch(e){rejected=String(e.message||e).indexOf('REVISION_CONFLICT')>=0;}
  return rejected;
 });
 add('REVISION_GUARD_IS_NOT_A_CONCURRENCY_OR_RELOAD_CAS_PROOF',()=>{
  const source=mantulRestoreFakeStore_.toString();
  const detected=source.includes('const before=state.raw===null?null:mantulRestoreParseEnvelope_')&&
   source.includes('next.revision!==before.revision+1')&&
   !source.includes('expectedRevision')&&!source.includes('compareAndSwap');
  if(detected)findings.push('FAKE_STORE_SERIALIZES_SAVE_UNDER_ONE_IN_MEMORY_LOCK_AND_DOES_NOT_MODEL_STALE_WRITER_RACE');
  return detected;
 });
 const expected=[
 'LEASE_RELEASE_DOES_NOT_DIRECTLY_BIND_COORDINATOR_AUDIT_DESCRIPTOR',
 'STAGE2_DESCRIPTOR_IS_ONLY_INJECTED_BY_V25_TEST_BRIDGE_NOT_NATIVE_COORDINATOR',
 'NO_NATIVE_COORDINATOR_READ_ONLY_RESUME_OR_RECONCILIATION_ENTRYPOINT',
 'LEGACY_AUDIT_PATH_DOES_NOT_PERSIST_STAGE2_SEQUENCE_OR_DESCRIPTOR',
 'FAKE_STORE_SERIALIZES_SAVE_UNDER_ONE_IN_MEMORY_LOCK_AND_DOES_NOT_MODEL_STALE_WRITER_RACE'
 ];
 const detected=expected.every(x=>findings.includes(x));
 const report={ok:checks.every(x=>x.ok)&&detected,testOnly:true,tests:checks.length,
  checks:checks,findings:findings,expectedGapsDetected:detected,
  ackPersistenceAmbiguityStatus:'NOT_PROVEN_BY_NATIVE_COORDINATOR; V25 BRIDGE ONLY',
  staleRevisionStatus:'HELPER_REJECTS_STALE_REVISION; FAKE STORE DOES NOT MODEL CONCURRENT CAS',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  gateAccessed:false,deployment:false,phase5Allowed:false,phase6Allowed:false,
  exactlyOnceClaimed:false,
  message:detected
   ?'V27 lifecycle interlock audit detected the native integration and concurrency gaps; no operational source was changed.'
   :'V27 lifecycle interlock audit failed to detect all expected gaps.'};
 return report;
}
