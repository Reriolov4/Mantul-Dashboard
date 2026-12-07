'use strict';
// V27 audit-only lifecycle interlock review; no runtime services.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),sandbox={console};vm.createContext(sandbox);
[
'FactCompactionProductionRestore.gs',
'MantulRestoreAuditReconciliationContractStage2.gs',
'FactCompactionProductionRestorePersistenceAuditContract.gs',
'FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs',
'FactCompactionProductionRestoreSessionCore.gs',
'FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs',
'FactCompactionProductionRestoreEventDescriptorContract.gs',
'FactCompactionProductionRestoreV24DurableVerifierBatchReceiptContract.gs',
'FactCompactionProductionRestoreV25ActualCoordinatorDurableVerifierReceiptContract.gs',
'FactCompactionProductionRestoreV27LifecycleInterlockAuditContract.gs'
].forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{timeout:10000,filename:file}));
const result=vm.runInContext('testMantulRestoreV27LifecycleInterlockAudit()',sandbox,{timeout:30000});
if(!result||result.ok!==true||result.tests!==6||result.findings.length!==5||
 result.expectedGapsDetected!==true||result.runtimeAdapterInvoked!==false||
 result.appsScriptServicesAccessed!==false||result.spreadsheetAccessed!==false||
 result.realSinkCreated!==false||result.productionAccessed!==false||
 result.backupAccessed!==false||result.gateAccessed!==false||result.deployment!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V27 AUDIT FAILED:',JSON.stringify(result));process.exit(1);
}
console.log('MANTUL RESTORE V27 AUDIT PASS:',JSON.stringify(result));module.exports=result;
