/**
 * MANTUL RESTORE V62 — GOVERNANCE DEADLOCK / INDEPENDENT RECOVERY ROOT
 * Fake-only comparison contract. Recovery-root existence and trust are assumed.
 * No real break-glass mechanism is created or authorized by this model.
 */
function mantulV62Fail_(c){throw new Error('MANTUL_V62_'+c);}
function mantulV62Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulV62Root_(rootId,authorities,quorum,pinnedAnchorDigest){
 const r={schema:'MANTUL_V62_RECOVERY_ROOT_V1',rootId,epoch:1,
  authorities:authorities.slice().sort(),quorum,pinnedAnchorDigest};
 r.rootDigest=JSON.stringify(r);return r;
}
function mantulV62RootDigest_(r){
 return JSON.stringify({schema:r.schema,rootId:r.rootId,epoch:r.epoch,
  authorities:r.authorities.slice().sort(),quorum:r.quorum,pinnedAnchorDigest:r.pinnedAnchorDigest});
}
function mantulV62ValidateRoot_(r,currentPolicy,currentAnchor){
 if(!r||r.schema!=='MANTUL_V62_RECOVERY_ROOT_V1'||typeof r.rootId!=='string'||!r.rootId||
  r.epoch!==1||!Array.isArray(r.authorities)||!r.authorities.length||
  r.authorities.some(a=>typeof a!=='string'||!a.trim())||
  new Set(r.authorities).size!==r.authorities.length||
  !Number.isInteger(r.quorum)||r.quorum<1||r.quorum>r.authorities.length||
  typeof r.pinnedAnchorDigest!=='string'||!r.pinnedAnchorDigest)
  mantulV62Fail_('RECOVERY_ROOT_INVALID');
 if(r.rootDigest!==mantulV62RootDigest_(r))mantulV62Fail_('RECOVERY_ROOT_DIGEST_MISMATCH');
 if(r.pinnedAnchorDigest!==currentAnchor.anchorDigest)mantulV62Fail_('RECOVERY_ROOT_ANCHOR_MISMATCH');
 if(r.authorities.some(a=>currentPolicy.authorities.indexOf(a)>=0))
  mantulV62Fail_('RECOVERY_ROOT_NOT_INDEPENDENT');
 return true;
}
function mantulV62AuthorizationDigest_(root,currentPolicy,currentAnchor,targetPolicy,incidentId){
 return JSON.stringify({rootId:root.rootId,rootDigest:root.rootDigest,
  currentPolicyDigest:mantulV60PolicyDigest_(currentPolicy),
  currentAnchorDigest:currentAnchor.anchorDigest,
  targetPolicyDigest:mantulV60PolicyDigest_(targetPolicy),
  targetEpoch:targetPolicy.epoch,incidentId});
}
function mantulV62EmergencyTransition_(currentPolicy,currentAnchor,targetPolicy,root,
 recoveryApprovals,normalApprovals,incidentId,consumedIncidentIds){
 mantulV61ValidatePolicyAgainstAnchor_(currentPolicy,currentAnchor);
 mantulV62ValidateRoot_(root,currentPolicy,currentAnchor);
 if(!Array.isArray(normalApprovals)||!Array.isArray(recoveryApprovals))mantulV62Fail_('APPROVALS_INVALID');
 const normalSeen=new Set();
 for(const a of normalApprovals){if(!a||typeof a.authority!=='string'||currentPolicy.authorities.indexOf(a.authority)<0||normalSeen.has(a.authority))mantulV62Fail_('NORMAL_APPROVALS_INVALID');normalSeen.add(a.authority);}
 if(normalSeen.size>=currentPolicy.governanceQuorum)mantulV62Fail_('NORMAL_GOVERNANCE_AVAILABLE');
 if(typeof incidentId!=='string'||!incidentId.trim())mantulV62Fail_('INCIDENT_ID_INVALID');
 if(!Array.isArray(consumedIncidentIds))mantulV62Fail_('INCIDENT_LEDGER_INVALID');
 if(consumedIncidentIds.indexOf(incidentId)>=0)mantulV62Fail_('INCIDENT_REPLAY');
 mantulV60ValidatePolicy_(targetPolicy);
 if(root.authorities.some(a=>targetPolicy.authorities.indexOf(a)>=0))mantulV62Fail_('TARGET_POLICY_OVERLAPS_RECOVERY_ROOT');
 if(targetPolicy.epoch!==currentPolicy.epoch+1||
  targetPolicy.previousPolicyDigest!==mantulV60PolicyDigest_(currentPolicy))
  mantulV62Fail_('TARGET_POLICY_STALE');
 const authDigest=mantulV62AuthorizationDigest_(root,currentPolicy,currentAnchor,targetPolicy,incidentId);
 const seen=new Set();
 for(const a of recoveryApprovals){
  if(!a||typeof a.authority!=='string'||seen.has(a.authority))mantulV62Fail_('RECOVERY_APPROVAL_DUPLICATE_OR_INVALID');
  seen.add(a.authority);
  if(root.authorities.indexOf(a.authority)<0)mantulV62Fail_('RECOVERY_APPROVAL_UNAUTHORIZED');
  if(a.authorizationDigest!==authDigest)mantulV62Fail_('RECOVERY_APPROVAL_BINDING_MISMATCH');
 }
 if(seen.size<root.quorum)mantulV62Fail_('RECOVERY_QUORUM_UNAVAILABLE');
 return {accepted:true,policy:mantulV60Policy_(targetPolicy.epoch,targetPolicy.authorities,
  targetPolicy.witnessQuorum,targetPolicy.governanceQuorum,targetPolicy.previousPolicyDigest),
  anchor:mantulV61Anchor_(targetPolicy,currentAnchor.version+1,currentAnchor.anchorId,currentAnchor.anchorDigest),
  rootId:root.rootId,incidentId,consumedIncidentId:incidentId,
  recoveryApprovers:Array.from(seen).sort(),normalGovernanceBypassed:true};
}
function testMantulRestoreV62GovernanceDeadlockRecovery(){
 let tests=0;const failures=[];const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return String(e&&e.message||e).includes(c);}};
 const p1=mantulV60Policy_(1,['A','B','C'],2,2,null),a1=mantulV61Anchor_(p1,1,null,null);
 const root=mantulV62Root_('ROOT-OPS',['R1','R2','R3'],2,a1.anchorDigest);
 const target=mantulV60Policy_(2,['A','D','E'],2,2,mantulV60PolicyDigest_(p1));
 const incident='INC-2026-001',auth=mantulV62AuthorizationDigest_(root,p1,a1,target,incident);
 const recovery=[{authority:'R1',authorizationDigest:auth},{authority:'R2',authorizationDigest:auth}];
 const accepted=mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[] ,incident,[]);
 check('INDEPENDENT_RECOVERY_ROOT_APPROVES_DEADLOCK_TRANSITION',()=>accepted.accepted&&accepted.policy.epoch===2);
 check('EMERGENCY_ANCHOR_ADVANCES_MONOTONICALLY',()=>accepted.anchor.version===2&&accepted.anchor.previousAnchorDigest===a1.anchorDigest);
 check('RECOVERY_ROOT_IS_SEPARATE_FROM_ACTIVE_AUTHORITIES',()=>root.authorities.every(a=>p1.authorities.indexOf(a)<0));
 check('NORMAL_GOVERNANCE_AVAILABLE_BLOCKS_EMERGENCY_BYPASS',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[{authority:'A'},{authority:'B'}],incident,[]),'NORMAL_GOVERNANCE_AVAILABLE'));
 check('INSUFFICIENT_RECOVERY_QUORUM_FAILS_CLOSED',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,[recovery[0]],[],incident,[]),'RECOVERY_QUORUM_UNAVAILABLE'));
 check('MISSING_RECOVERY_APPROVALS_FAILS_CLOSED',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,[],[],incident,[]),'RECOVERY_QUORUM_UNAVAILABLE'));
 check('ACTIVE_AUTHORITY_CANNOT_SUBSTITUTE_FOR_RECOVERY_ROOT',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,[{authority:'A',authorizationDigest:auth},recovery[0]],[],incident,[]),'RECOVERY_APPROVAL_UNAUTHORIZED'));
 check('DUPLICATE_RECOVERY_APPROVER_REJECTED',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,[recovery[0],recovery[0]],[],incident,[]),'RECOVERY_APPROVAL_DUPLICATE_OR_INVALID'));
 check('RECOVERY_APPROVAL_MUST_BIND_EXACT_TARGET',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,[{authority:'R1',authorizationDigest:'BAD'},recovery[1]],[],incident,[]),'RECOVERY_APPROVAL_BINDING_MISMATCH'));
 check('RECOVERY_ROOT_OVERLAP_WITH_ACTIVE_SET_REJECTED',()=>{const overlap=mantulV62Root_('ROOT-BAD',['A','R2'],2,a1.anchorDigest);return err(()=>mantulV62EmergencyTransition_(p1,a1,target,overlap,recovery,[],incident,[]),'RECOVERY_ROOT_NOT_INDEPENDENT');});
 check('RECOVERY_ROOT_PINNED_TO_OLD_ANCHOR_REJECTED',()=>{const old=mantulV62Root_('ROOT-OLD',['R1','R2'],2,'OLD-ANCHOR');return err(()=>mantulV62EmergencyTransition_(p1,a1,target,old,recovery,[],incident,[]),'RECOVERY_ROOT_ANCHOR_MISMATCH');});
 check('RECOVERY_ROOT_TAMPERING_REJECTED',()=>{const bad=mantulV62Clone_(root);bad.quorum=1;return err(()=>mantulV62EmergencyTransition_(p1,a1,target,bad,recovery,[],incident,[]),'RECOVERY_ROOT_DIGEST_MISMATCH');});
 check('RECOVERY_ROOT_QUORUM_ABOVE_MEMBERS_REJECTED',()=>{const bad=mantulV62Root_('ROOT-BAD',['R1','R2'],3,a1.anchorDigest);return err(()=>mantulV62EmergencyTransition_(p1,a1,target,bad,recovery,[],incident,[]),'RECOVERY_ROOT_INVALID');});
 check('STALE_TARGET_POLICY_REJECTED',()=>{const bad=mantulV60Policy_(2,['A','D','E'],2,2,'STALE');return err(()=>mantulV62EmergencyTransition_(p1,a1,bad,root,recovery,[],incident,[]),'TARGET_POLICY_STALE');});
 check('SKIPPED_TARGET_POLICY_EPOCH_REJECTED',()=>{const bad=mantulV60Policy_(3,['A','D','E'],2,2,mantulV60PolicyDigest_(p1));return err(()=>mantulV62EmergencyTransition_(p1,a1,bad,root,recovery,[],incident,[]),'TARGET_POLICY_STALE');});
 check('EMPTY_INCIDENT_ID_REJECTED',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[],'',[]),'INCIDENT_ID_INVALID'));
 check('REPLAYED_INCIDENT_ID_REJECTED',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[],incident,[incident]),'INCIDENT_REPLAY'));
 check('INCIDENT_LEDGER_REQUIRED',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[],incident,null),'INCIDENT_LEDGER_INVALID'));
 check('RECOVERY_ROOT_MEMBERSHIP_AND_THRESHOLD_ARE_BOUND',()=>{const bad=mantulV62Clone_(root);bad.authorities=['R1','R2','R4'];return err(()=>mantulV62EmergencyTransition_(p1,a1,target,bad,recovery,[],incident,[]),'RECOVERY_ROOT_DIGEST_MISMATCH');});
 check('RECOVERY_APPROVALS_CANNOT_BE_REUSED_FOR_DIFFERENT_INCIDENT',()=>{const next='INC-2026-002';return err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[],next,[]),'RECOVERY_APPROVAL_BINDING_MISMATCH');});
 check('RECOVERY_APPROVALS_CANNOT_BE_REUSED_FOR_DIFFERENT_CURRENT_ANCHOR',()=>{const other=mantulV61Anchor_(p1,2,'PREV','DIGEST');return err(()=>mantulV62EmergencyTransition_(p1,other,target,root,recovery,[],incident,[]),'RECOVERY_ROOT_ANCHOR_MISMATCH');});
 check('RECOVERY_TRANSITION_IS_READ_ONLY',()=>{const a=JSON.stringify(p1),b=JSON.stringify(a1),c=JSON.stringify(target),d=JSON.stringify(root),e=JSON.stringify(recovery);mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[],incident,[]);return JSON.stringify(p1)===a&&JSON.stringify(a1)===b&&JSON.stringify(target)===c&&JSON.stringify(root)===d&&JSON.stringify(recovery)===e;});
 check('RECOVERY_ROOT_POLICY_IS_NOT_MUTATED',()=>{const before=JSON.stringify(root);mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[],incident,[]);return JSON.stringify(root)===before;});
 check('EMERGENCY_PATH_REQUIRES_CURRENT_POLICY_ANCHOR',()=>{const otherPolicy=mantulV60Policy_(1,['A','B','C'],1,2,null),bad=mantulV61Anchor_(otherPolicy,2,'OLD','OLD');return err(()=>mantulV62EmergencyTransition_(p1,bad,target,root,recovery,[],incident,[]),'POLICY_ANCHOR_MISMATCH');});
 check('NEW_POLICY_CANNOT_KEEP_RECOVERY_ROOT_AS_ACTIVE_AUTHORITY',()=>{const bad=mantulV60Policy_(2,['A','R1','E'],2,2,mantulV60PolicyDigest_(p1));const digest=mantulV62AuthorizationDigest_(root,p1,a1,bad,incident);const votes=[{authority:'R1',authorizationDigest:digest},{authority:'R2',authorizationDigest:digest}];return err(()=>mantulV62EmergencyTransition_(p1,a1,bad,root,votes,[],incident,[]),'TARGET_POLICY_OVERLAPS_RECOVERY_ROOT');});
 check('RECOVERY_APPROVER_THRESHOLD_IS_EXPLICIT',()=>accepted.recoveryApprovers.length===2&&root.quorum===2);
 check('NORMAL_GOVERNANCE_APPROVALS_BELOW_THRESHOLD_ALLOW_RECOVERY_REVIEW',()=>{const id='INC-2026-003',d=mantulV62AuthorizationDigest_(root,p1,a1,target,id),votes=[{authority:'R1',authorizationDigest:d},{authority:'R2',authorizationDigest:d}];return mantulV62EmergencyTransition_(p1,a1,target,root,votes,[{authority:'A'}],id,[]).accepted===true;});
 check('EMERGENCY_TRANSITION_BINDS_PRIOR_POLICY_DIGEST',()=>accepted.policy.previousPolicyDigest===mantulV60PolicyDigest_(p1));
 check('EMERGENCY_TRANSITION_RETURNS_CONSUMABLE_INCIDENT_ID',()=>accepted.consumedIncidentId===incident);
 check('RECOVERY_ROOT_EPOCH_IS_FIXED',()=>{const bad=mantulV62Clone_(root);bad.epoch=2;return err(()=>mantulV62EmergencyTransition_(p1,a1,target,bad,recovery,[],incident,[]),'RECOVERY_ROOT_INVALID');});
 check('INVALID_NORMAL_APPROVAL_DOES_NOT_PROVE_DEADLOCK',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[{authority:'X' }],incident,[]),'NORMAL_APPROVALS_INVALID'));
 check('DUPLICATE_NORMAL_APPROVAL_DOES_NOT_PROVE_DEADLOCK',()=>err(()=>mantulV62EmergencyTransition_(p1,a1,target,root,recovery,[{authority:'A'},{authority:'A'}],incident,[]),'NORMAL_APPROVALS_INVALID'));
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V62_GOVERNANCE_DEADLOCK_INDEPENDENT_RECOVERY_ROOT',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V62 governance deadlock recovery fake contract passed.':'V62 fake contract failed.'};
}
