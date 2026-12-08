'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const sandbox={};
vm.createContext(sandbox);
vm.runInContext(`
function mantulRestoreBuildEnvelope_(value,digest){
 const body={schemaVersion:1,operationId:value.operationId,revision:value.revision,
  session:value.session,workerLease:value.workerLease===undefined?null:value.workerLease,
  updatedAt:value.updatedAt};
 const canonical=JSON.stringify(body);
 return {serialized:JSON.stringify({body:body,digest:digest(canonical)})};
}
function mantulRestoreParseEnvelope_(serialized,operationId,digest){
 const parsed=JSON.parse(serialized),body=parsed.body;
 if(!body||body.schemaVersion!==1||body.operationId!==operationId||
  parsed.digest!==digest(JSON.stringify(body)))throw new Error('FAKE_ENVELOPE_INVALID');
 return body;
}
`,sandbox);
for(const file of [
 'FactCompactionProductionRestoreV37SingleOwnerAggregateDesignContract.gs',
 'FactCompactionProductionRestoreV38SingleOwnerEnvelopeAdversarialContract.gs'
]){
 const p=path.join(root,file);
 vm.runInContext(fs.readFileSync(p,'utf8'),sandbox,{filename:p,timeout:5000});
}
const result=vm.runInContext('testMantulRestoreV38SingleOwnerEnvelopeAdversarial()',sandbox,{timeout:5000});
if(!result||result.ok!==true||result.tests!==12||result.failures.length||
 result.operationalCoordinatorModified!==false||result.runtimeAdapterInvoked!==false||
 result.appsScriptServicesAccessed!==false||result.spreadsheetAccessed!==false||
 result.scriptPropertiesAccessed!==false||result.realLockAccessed!==false||
 result.realSinkCreated!==false||result.productionAccessed!==false||
 result.backupAccessed!==false||result.deployment!==false||
 result.phase5Allowed!==false||result.phase6Allowed!==false||result.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V38 FAILED:',JSON.stringify(result));process.exit(1);
}
console.log('MANTUL RESTORE V38 PASS:',JSON.stringify(result));
module.exports=result;
