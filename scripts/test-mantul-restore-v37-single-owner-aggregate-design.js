'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const persistence=read('FactCompactionProductionRestorePersistenceAuditContract.gs');
const v30=read('FactCompactionProductionRestoreV30PersistedCoordinatorAuditStateContract.gs');
const v34=read('FactCompactionProductionRestoreV34CoordinatorAuditEnvelopeBridgeContract.gs');
const cross=read('FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs');
const stage1=read('FactCompactionProductionRestoreRuntimeAdapterStage1.gs');
const v37=read('FactCompactionProductionRestoreV37SingleOwnerAggregateDesignContract.gs');
const checks=[
 ['v1_envelope_has_fixed_session_worker_lease_revision_fields',
  persistence.includes('session:envelope.session')&&persistence.includes('workerLease:envelope.workerLease')&&persistence.includes('revision:envelope.revision')],
 ['v30_carries_observed_revision',
  v30.includes('observedRevision:snapshot.revision')&&v30.includes('store.commit(loaded.observedRevision,next)')],
 ['stage1_store_checks_caller_expected_revision',
  stage1.includes('current.revision !== expectedRevision')],
 ['crosslayer_current_code_rebases_from_fresh_revision',
  cross.includes('expectedRevision:current.revision')],
 ['v34_nested_audit_but_keeps_stage2_owner_fields',
  v34.includes('session.coordinatorAuditState=')&&v34.includes('session.pendingAuditDescriptor')===false],
 ['v37_contract_declares_transient_stage2_projection',
  v37.includes('pendingAuditDescriptor / nextAuditSequence')&&v37.includes('delete session.pendingAuditDescriptor')],
 ['v37_contract_never_changes_operational_sources',
  v37.includes('operationalCoordinatorModified:false')&&v37.includes('safeToIntegrate:false')]
];
const failed=checks.filter(x=>!x[1]).map(x=>x[0]);
if(failed.length){console.error('V37 STATIC SOURCE ASSERTIONS FAILED',JSON.stringify(failed));process.exit(1);}
const sandbox={};vm.createContext(sandbox);
vm.runInContext(persistence+'\n'+v37,sandbox,{timeout:5000});
const result=vm.runInContext('testMantulRestoreV37SingleOwnerAggregateDesign()',sandbox,{timeout:5000});
if(!result||result.ok!==true||result.tests!==12||result.failures.length||
 result.runtimeAdapterInvoked!==false||result.appsScriptServicesAccessed!==false||
 result.spreadsheetAccessed!==false||result.scriptPropertiesAccessed!==false||
 result.realLockAccessed!==false||result.realSinkCreated!==false||
 result.productionAccessed!==false||result.backupAccessed!==false||
 result.deployment!==false||result.phase5Allowed!==false||result.phase6Allowed!==false||
 result.exactlyOnceClaimed!==false){
 console.error('V37 SINGLE OWNER AGGREGATE DESIGN FAILED',JSON.stringify(result));process.exit(1);
}
console.log('V37 SINGLE OWNER AGGREGATE DESIGN PASS',JSON.stringify({
 ok:result.ok,tests:result.tests,failures:result.failures.length,
 staticSourceAssertions:checks.length,operationalCoordinatorModified:false,
 runtimeAdapterInvoked:false,servicesAccessed:false,productionAccessed:false,
 deployment:false,exactlyOnceClaimed:false
}));
