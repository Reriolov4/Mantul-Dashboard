'use strict';
// V22 isolated Node VM runner: pure contracts and in-memory fakes only.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),sandbox={console};vm.createContext(sandbox);
[
'MantulRestoreAuditReconciliationContractStage2.gs',
'FactCompactionProductionRestorePersistenceAuditContract.gs',
'FactCompactionProductionRestoreEventDescriptorContract.gs',
'FactCompactionProductionRestoreV22AdversarialCoordinatorContract.gs'
].forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{timeout:5000,filename:file}));
const result=vm.runInContext('testMantulRestoreV22AdversarialCoordinatorDescriptorContract()',sandbox,{timeout:5000});
if(!result||result.ok!==true||result.tests!==14||result.failures.length!==0||
 result.runtimeIntegrated!==false||result.adapterInvoked!==false||
 result.spreadsheetAccessed!==false||result.productionMutationAllowed!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V22 FAILED:',JSON.stringify(result));process.exit(1);
}
console.log('MANTUL RESTORE V22 PASS:',JSON.stringify(result));module.exports=result;
