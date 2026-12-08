'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const p=path.join(__dirname,'..','FactCompactionProductionRestoreV40NativeShapeSingleOwnerRefinementContract.gs');
const sandbox={};vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(p,'utf8'),sandbox,{filename:p,timeout:5000});
const r=vm.runInContext('testMantulRestoreV40NativeShapeSingleOwnerRefinement()',sandbox,{timeout:5000});
if(!r||r.ok!==true||r.tests!==12||r.failures.length||
 r.operationalCoordinatorModified!==false||r.runtimeAdapterInvoked!==false||
 r.appsScriptServicesAccessed!==false||r.spreadsheetAccessed!==false||
 r.scriptPropertiesAccessed!==false||r.realLockAccessed!==false||
 r.realSinkCreated!==false||r.productionAccessed!==false||
 r.backupAccessed!==false||r.deployment!==false||
 r.phase5Allowed!==false||r.phase6Allowed!==false||r.exactlyOnceClaimed!==false||
 r.safeToIntegrate!==false){
 console.error('MANTUL RESTORE V40 FAILED:',JSON.stringify(r));process.exit(1);
}
console.log('MANTUL RESTORE V40 PASS:',JSON.stringify(r));
module.exports=r;
