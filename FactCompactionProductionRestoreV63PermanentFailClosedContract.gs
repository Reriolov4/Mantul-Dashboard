/**
 * MANTUL RESTORE V63 — PERMANENT FAIL-CLOSED GOVERNANCE POLICY
 * Deterministic in-memory fake only. This selects no emergency override.
 * JSON fingerprints and approval records are not cryptography or signatures.
 */
function mantulV63Fail_(code){throw new Error('MANTUL_V63_'+code);}
function mantulV63NormalTransition_(currentPolicy,proposal,normalApprovals,recoveryRequest){
 // A non-null emergency/recovery request is always rejected. There is no fallback root.
 if(recoveryRequest!==null&&recoveryRequest!==undefined)
  mantulV63Fail_('EMERGENCY_OVERRIDE_PROHIBITED');
 // Delegate only to the established normal-governance quorum validator.
 return mantulV60Approve_(currentPolicy,proposal,normalApprovals);
}
function testMantulRestoreV63PermanentFailClosed(){
 let tests=0;const failures=[];
 const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}catch(e){failures.push(name+':'+String(e&&e.message||e));}};
 const err=(fn,code)=>{try{fn();return false;}catch(e){return String(e&&e.message||e).indexOf('MANTUL_V63_'+code)>=0||String(e&&e.message||e).indexOf('MANTUL_V60_'+code)>=0;}};
 const p=mantulV60Policy_(1,['A','B','C'],2,2,null);
 const proposal=mantulV60Proposal_(p,['A','B','D'],2,2);
 const valid=[{authority:'A',proposalDigest:proposal.digest},{authority:'B',proposalDigest:proposal.digest}];
 const below=[{authority:'A',proposalDigest:proposal.digest}];
 check('NORMAL_QUORUM_APPROVES_VALID_TRANSITION',()=>mantulV63NormalTransition_(p,proposal,valid,null).policy.epoch===2);
 check('NORMAL_QUORUM_MISSING_FAILS_CLOSED',()=>err(()=>mantulV63NormalTransition_(p,proposal,below,null),'GOVERNANCE_QUORUM_UNAVAILABLE'));
 check('EMPTY_NORMAL_APPROVALS_FAILS_CLOSED',()=>err(()=>mantulV63NormalTransition_(p,proposal,[],null),'GOVERNANCE_QUORUM_UNAVAILABLE'));
 check('MISSING_NORMAL_APPROVALS_FAILS_CLOSED',()=>err(()=>mantulV63NormalTransition_(p,proposal,null,null),'APPROVALS_INVALID'));
 check('EMERGENCY_OVERRIDE_ALWAYS_PROHIBITED',()=>err(()=>mantulV63NormalTransition_(p,proposal,valid,{enabled:true}),'EMERGENCY_OVERRIDE_PROHIBITED'));
 check('RECOVERY_ROOT_CANNOT_BYPASS_NORMAL_QUORUM',()=>err(()=>mantulV63NormalTransition_(p,proposal,[],{rootId:'ROOT',quorum:1,approvals:['R1']}),'EMERGENCY_OVERRIDE_PROHIBITED'));
 check('RECOVERY_REQUEST_REJECTED_EVEN_WITH_NORMAL_QUORUM',()=>err(()=>mantulV63NormalTransition_(p,proposal,valid,{incidentId:'INC'}),'EMERGENCY_OVERRIDE_PROHIBITED'));
 check('EMPTY_OBJECT_IS_STILL_AN_EMERGENCY_REQUEST',()=>err(()=>mantulV63NormalTransition_(p,proposal,valid,{}),'EMERGENCY_OVERRIDE_PROHIBITED'));
 check('FALSE_FLAG_DOES_NOT_CREATE_AN_OVERRIDE_CHANNEL',()=>err(()=>mantulV63NormalTransition_(p,proposal,valid,{enabled:false}),'EMERGENCY_OVERRIDE_PROHIBITED'));
 check('OUTSIDER_NORMAL_APPROVAL_REJECTED',()=>err(()=>mantulV63NormalTransition_(p,proposal,[valid[0],{authority:'X',proposalDigest:proposal.digest}],null),'APPROVAL_FROM_UNAUTHORIZED_AUTHORITY'));
 check('DUPLICATE_NORMAL_APPROVAL_REJECTED',()=>err(()=>mantulV63NormalTransition_(p,proposal,[valid[0],valid[0]],null),'APPROVAL_DUPLICATE_OR_INVALID'));
 check('WRONG_PROPOSAL_APPROVAL_REJECTED',()=>err(()=>mantulV63NormalTransition_(p,proposal,[valid[0],{authority:'B',proposalDigest:'OTHER'}],null),'APPROVAL_PROPOSAL_MISMATCH'));
 check('STALE_POLICY_TRANSITION_REJECTED',()=>{const q=mantulV60Clone_(proposal);q.previousPolicyDigest='OLD';return err(()=>mantulV63NormalTransition_(p,q,valid,null),'POLICY_TRANSITION_STALE');});
 check('TAMPERED_PROPOSAL_REJECTED',()=>{const q=mantulV60Clone_(proposal);q.authorities=['A','B','X'];return err(()=>mantulV63NormalTransition_(p,q,valid,null),'PROPOSAL_DIGEST_INVALID');});
 check('SKIPPED_EPOCH_REJECTED',()=>{const q=mantulV60Clone_(proposal);q.epoch=3;return err(()=>mantulV63NormalTransition_(p,q,valid,null),'POLICY_TRANSITION_STALE');});
 check('NORMAL_TRANSITION_DOES_NOT_MUTATE_INPUT_POLICY',()=>{const before=JSON.stringify(p);mantulV63NormalTransition_(p,proposal,valid,null);return JSON.stringify(p)===before;});
 check('NORMAL_TRANSITION_DOES_NOT_MUTATE_APPROVALS',()=>{const before=JSON.stringify(valid);mantulV63NormalTransition_(p,proposal,valid,null);return JSON.stringify(valid)===before;});
 check('RECOVERY_DENIAL_DOES_NOT_MUTATE_POLICY_OR_PROPOSAL',()=>{const a=JSON.stringify(p),b=JSON.stringify(proposal);try{mantulV63NormalTransition_(p,proposal,valid,{rootId:'R'});}catch(e){}return JSON.stringify(p)===a&&JSON.stringify(proposal)===b;});
 check('V62_COMPARISON_PATH_IS_NOT_USED_BY_V63',()=>mantulV63NormalTransition_.toString().indexOf('mantulV62EmergencyTransition_')<0);
 check('NO_RECOVERY_APPROVAL_CAN_SUBSTITUTE_FOR_NORMAL_APPROVAL',()=>err(()=>mantulV63NormalTransition_(p,proposal,[{authority:'R1',proposalDigest:proposal.digest},{authority:'R2',proposalDigest:proposal.digest}],null),'APPROVAL_FROM_UNAUTHORIZED_AUTHORITY'));
 check('QUORUM_POLICY_REMAINS_CURRENT_POLICY_AUTHORITY',()=>p.governanceQuorum===2&&p.authorities.length===3&&mantulV63NormalTransition_(p,proposal,valid,null).approvedBy.length===2);
 return {ok:failures.length===0,testOnly:true,tests,failures,
  contractKind:'V63_PERMANENT_FAIL_CLOSED_NO_EMERGENCY_OVERRIDE',
  emergencyOverrideSupported:false,independentRecoveryRootAdopted:false,
  v62RecoveryPathProductionAuthorized:false,
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,
  scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,
  productionAccessed:false,backupAccessed:false,deployment:false,
  phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V63 permanent fail-closed fake contract passed.':'V63 fake contract failed.'};
}
