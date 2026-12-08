'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),context={JSON,Number,Error,Object,Array,String,Set,Math};
vm.createContext(context);
for(const file of ['FactCompactionProductionRestoreV60AuthorityGovernanceContract.gs','FactCompactionProductionRestoreV61PolicyHighWaterAnchorContract.gs','FactCompactionProductionRestoreV62GovernanceDeadlockRecoveryContract.gs']){
 vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{timeout:5000});
}
const r=context.testMantulRestoreV62GovernanceDeadlockRecovery();
if(!r||r.ok!==true||r.tests!==28||!Array.isArray(r.failures)||r.failures.length||
 r.runtimeAdapterInvoked!==false||r.appsScriptServicesAccessed!==false||r.spreadsheetAccessed!==false||
 r.scriptPropertiesAccessed!==false||r.realLockAccessed!==false||r.realSinkCreated!==false||
 r.productionAccessed!==false||r.backupAccessed!==false||r.deployment!==false||
 r.phase5Allowed!==false||r.phase6Allowed!==false||r.operationalIntegrationAuthorized!==false||
 r.productionRestoreReady!==false||r.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V62 FAILED:',JSON.stringify(r));process.exit(1);
}
console.log('MANTUL RESTORE V62 PASS:',JSON.stringify({ok:true,tests:r.tests,failures:r.failures.length,
 contractKind:r.contractKind,operationalIntegrationAuthorized:false,productionRestoreReady:false}));
module.exports=r;
