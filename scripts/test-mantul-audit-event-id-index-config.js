'use strict';

// Pure config validation and public-entry short-circuit tests. No service access.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const sandbox={console,Date,JSON,Math,Number,String,Object,Array,RegExp,Error,Set};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root,'MantulAuditEventIdIndexDesignContract.gs'),'utf8'),sandbox,{timeout:5000});
vm.runInContext(fs.readFileSync(path.join(root,'MantulAuditEventIdIndexRuntimeAdapterV1.gs'),'utf8'),sandbox,{timeout:5000});
const valid={spreadsheetId:'fake-spreadsheet',ledgerTitle:'FAKE_LEDGER',indexTitle:'FAKE_INDEX',
 ledgerSheetId:11,indexSheetId:22,ledgerCapacity:10,indexCapacity:16,maxProbe:4,
 reserveCells:0,workbookCellLimit:10000,hashVersion:'MRA1_SHA256_PREFIX32_V1'};
let tests=0;const failures=[];
function check(name,ok,detail){tests++;if(!ok)failures.push({name,detail:detail||null});}
function invalid(input,code){
 try{sandbox.mantulAuditIdxRT1Config_(input);return false;}
 catch(e){return String(e&&e.message||e)==='MANTUL_AUDIT_IDX_RT1_'+code;}
}
const copy=sandbox.mantulAuditIdxRT1Config_(valid);
copy.ledgerTitle='MUTATED';
check('valid_config_is_validated_and_defensively_copied',copy.ledgerTitle==='MUTATED'&&valid.ledgerTitle==='FAKE_LEDGER');

check('blank_required_string_is_rejected',invalid({...valid,spreadsheetId:'  '},'CONFIG_SPREADSHEETID_INVALID'));
check('unsafe_numeric_config_is_rejected',invalid({...valid,workbookCellLimit:Infinity},'CONFIG_WORKBOOKCELLLIMIT_INVALID'));
check('duplicate_sheet_ids_are_rejected',invalid({...valid,indexSheetId:11},'CONFIG_INCONSISTENT'));
check('non_power_of_two_index_capacity_is_rejected',invalid({...valid,indexCapacity:15},'CONFIG_INCONSISTENT'));
check('probe_limit_above_contract_maximum_is_rejected',invalid({...valid,maxProbe:65},'CONFIG_INCONSISTENT'));
check('same_tab_titles_are_rejected',invalid({...valid,indexTitle:'FAKE_LEDGER'},'CONFIG_INCONSISTENT'));
check('unsupported_hash_version_is_rejected',invalid({...valid,hashVersion:'OTHER'},'CONFIG_INCONSISTENT'));

let preflightCalls=0,lockCalls=0;
sandbox.mantulAuditRT2Validate_=()=>({envelope:{eventId:'MRA1_'+'0'.repeat(64),payloadDigest:'b'.repeat(64),actor:'a',eventType:'TEST',occurredAt:1}});
sandbox.mantulAuditIdxRT1Preflight_=()=>{preflightCalls++;throw new Error('must not run');};
sandbox.LockService={getScriptLock(){lockCalls++;throw new Error('must not run');}};
const result=sandbox.appendMantulRestoreAuditEventIndexedV1({}, {...valid,indexCapacity:15});
check('public_append_invalid_config_stops_before_preflight_and_lock',
 result.status==='INPUT_OR_CONFIG_INVALID'&&result.acknowledged===false&&preflightCalls===0&&lockCalls===0);

module.exports={ok:failures.length===0,tests,failures,testOnly:true,
 spreadsheetAccess:false,advancedSheetsAccess:false,realLockAccess:false,
 productionAccess:false,backupAccess:false,sinkCreated:false,productionMutation:false};
