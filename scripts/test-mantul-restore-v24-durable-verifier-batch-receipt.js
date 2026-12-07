'use strict';
// V24 Node VM runner; pure verifier only, no Apps Script services.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),sandbox={console};vm.createContext(sandbox);
[
'FactCompactionProductionRestore.gs',
'MantulRestoreAuditReconciliationContractStage2.gs',
'FactCompactionProductionRestorePersistenceAuditContract.gs',
'FactCompactionProductionRestoreIndependentVerifierRecoveryContract.gs',
'FactCompactionProductionRestoreV24DurableVerifierBatchReceiptContract.gs'
].forEach(file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{timeout:10000,filename:file}));
const result=vm.runInContext('testMantulRestoreV24DurableVerifierBatchReceiptContract()',sandbox,{timeout:15000});
if(!result||result.ok!==true||result.tests!==13||result.failures.length!==0||
 result.actualPureVerifierPrepareAndCompareInvoked!==true||result.coreModified!==false||
 result.runtimeAdapterInvoked!==false||result.appsScriptServicesAccessed!==false||
 result.spreadsheetAccessed!==false||result.productionAccessed!==false||
 result.backupAccessed!==false||result.deployment!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V24 FAILED:',JSON.stringify(result));process.exit(1);
}
console.log('MANTUL RESTORE V24 PASS:',JSON.stringify(result));module.exports=result;
