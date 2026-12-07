'use strict';
// V23 Node VM runner. Only pure source contracts and in-memory fakes are loaded.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),sandbox={console};vm.createContext(sandbox);
[
'FactCompactionProductionRestore.gs',
'MantulRestoreAuditReconciliationContractStage2.gs',
'FactCompactionProductionRestorePersistenceAuditContract.gs',
'FactCompactionProductionRestoreSessionCore.gs',
'FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs',
'FactCompactionProductionRestoreEventDescriptorContract.gs',
'FactCompactionProductionRestoreCrossLayerCoordinatorContract.gs',
'FactCompactionProductionRestoreV23ActualCoordinatorDescriptorContract.gs'
].forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{timeout:10000,filename:file}));
const result=vm.runInContext('testMantulRestoreV23ActualCoordinatorDescriptorComposition()',sandbox,{timeout:15000});
if(!result||result.ok!==true||result.tests!==5||result.failures.length!==0||
 result.actualCrossLayerCoordinatorInvoked!==true||result.runtimeAdapterInvoked!==false||
 result.appsScriptServicesAccessed!==false||result.productionAccessed!==false||
 result.backupAccessed!==false||result.deployment!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V23 FAILED:',JSON.stringify(result));\n console.error('MANTUL RESTORE V23 DIAGNOSTICS:',JSON.stringify(vm.runInContext('testMantulRestoreV23Diagnostics_()',sandbox,{timeout:15000})));process.exit(1);
}
console.log('MANTUL RESTORE V23 PASS:',JSON.stringify(result));module.exports=result;
