'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),context={JSON,Number,Error,Object,Array,String};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'FactCompactionProductionRestoreV54CrashConsistentEnvelopeContract.gs'),'utf8'),context,{timeout:5000});
const r=context.testMantulRestoreV54CrashConsistentEnvelope();
if(!r||r.ok!==true||r.tests!==20||r.failures.length||
 r.realSinkAppendAttempted!==false||r.operationalCoordinatorModified!==false||
 r.runtimeAdapterInvoked!==false||r.appsScriptServicesAccessed!==false||
 r.spreadsheetAccessed!==false||r.scriptPropertiesAccessed!==false||
 r.realLockAccessed!==false||r.realSinkCreated!==false||r.productionAccessed!==false||
 r.backupAccessed!==false||r.deployment!==false||r.phase5Allowed!==false||
 r.phase6Allowed!==false||r.operationalIntegrationAuthorized!==false||
 r.productionRestoreReady!==false||r.exactlyOnceClaimed!==false){
 console.error('MANTUL RESTORE V54 FAILED:',JSON.stringify(r));process.exit(1);
}
console.log('MANTUL RESTORE V54 PASS:',JSON.stringify({ok:true,tests:r.tests,failures:r.failures.length,contractKind:r.contractKind,crashCutpoints:r.crashCutpoints,operationalIntegrationAuthorized:false,productionRestoreReady:false}));
module.exports=r;
