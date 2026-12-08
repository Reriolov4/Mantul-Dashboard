/**
 * MANTUL RESTORE V60 — WITNESS AUTHORITY GOVERNANCE / QUORUM POLICY TRANSITION
 * Deterministic in-memory fake only. JSON fingerprints are not cryptography.
 */
function mantulV60Fail_(c){throw new Error('MANTUL_V60_'+c);}
function mantulV60Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulV60Policy_(epoch,authorities,witnessQuorum,governanceQuorum,previousPolicyDigest){
 return {schema:'MANTUL_V60_POLICY_V1',epoch,authorities:authorities.slice().sort(),
  witnessQuorum,governanceQuorum,previousPolicyDigest:previousPolicyDigest||null};
}
function mantulV60PolicyDigest_(p){
 return JSON.stringify({schema:p.schema,epoch:p.epoch,authorities:p.authorities.slice().sort(),
  witnessQuorum:p.witnessQuorum,governanceQuorum:p.governanceQuorum,
  previousPolicyDigest:p.previousPolicyDigest||null});
}
function mantulV60ValidatePolicy_(p){
 if(!p||p.schema!=='MANTUL_V60_POLICY_V1'||!Number.isInteger(p.epoch)||p.epoch<1||
  !Array.isArray(p.authorities)||!p.authorities.length||
  p.authorities.some(a=>typeof a!=='string'||!a.trim())||
  new Set(p.authorities).size!==p.authorities.length||
  !Number.isInteger(p.witnessQuorum)||p.witnessQuorum<1||p.witnessQuorum>p.authorities.length||
  !Number.isInteger(p.governanceQuorum)||p.governanceQuorum<1||p.governanceQuorum>p.authorities.length)
  mantulV60Fail_('POLICY_INVALID');
 return true;
}
function mantulV60Proposal_(current,nextAuthorities,nextWitnessQuorum,nextGovernanceQuorum){
 const proposal={schema:'MANTUL_V60_POLICY_PROPOSAL_V1',epoch:current.epoch+1,
  previousPolicyDigest:mantulV60PolicyDigest_(current),
  authorities:nextAuthorities.slice().sort(),witnessQuorum:nextWitnessQuorum,
  governanceQuorum:nextGovernanceQuorum};
 proposal.digest=JSON.stringify(proposal);
 return proposal;
}
function mantulV60Approve_(current,proposal,approvals){
 mantulV60ValidatePolicy_(current);
 if(!proposal||proposal.schema!=='MANTUL_V60_POLICY_PROPOSAL_V1'||
  proposal.epoch!==current.epoch+1||proposal.previousPolicyDigest!==mantulV60PolicyDigest_(current))
  mantulV60Fail_('POLICY_TRANSITION_STALE');
 const expected=JSON.stringify({schema:proposal.schema,epoch:proposal.epoch,
  previousPolicyDigest:proposal.previousPolicyDigest,authorities:proposal.authorities,
  witnessQuorum:proposal.witnessQuorum,governanceQuorum:proposal.governanceQuorum});
 if(proposal.digest!==expected)mantulV60Fail_('PROPOSAL_DIGEST_INVALID');
 const next=mantulV60Policy_(proposal.epoch,proposal.authorities,proposal.witnessQuorum,
  proposal.governanceQuorum,proposal.previousPolicyDigest);
 mantulV60ValidatePolicy_(next);
 if(!Array.isArray(approvals))mantulV60Fail_('APPROVALS_INVALID');
 const seen=new Set();
 for(const a of approvals){
  if(!a||typeof a.authority!=='string'||seen.has(a.authority))mantulV60Fail_('APPROVAL_DUPLICATE_OR_INVALID');
  seen.add(a.authority);
  if(current.authorities.indexOf(a.authority)<0)mantulV60Fail_('APPROVAL_FROM_UNAUTHORIZED_AUTHORITY');
  if(a.proposalDigest!==proposal.digest)mantulV60Fail_('APPROVAL_PROPOSAL_MISMATCH');
 }
 if(seen.size<current.governanceQuorum)mantulV60Fail_('GOVERNANCE_QUORUM_UNAVAILABLE');
 return {policy:next,policyDigest:mantulV60PolicyDigest_(next),approvedBy:Array.from(seen).sort()};
}
function mantulV60Witness_(authority,epoch,policy,checkpointId,digest){
 return {schema:'MANTUL_V60_WITNESS_V1',authority,epoch,policyEpoch:policy.epoch,
  policyDigest:mantulV60PolicyDigest_(policy),checkpointId,digest};
}
function mantulV60ResolveWitnesses_(witnesses,policy){
 mantulV60ValidatePolicy_(policy);
 if(!Array.isArray(witnesses))mantulV60Fail_('WITNESSES_INVALID');
 const valid=[],seen=new Set();
 for(const w of witnesses){
  if(!w||w.schema!=='MANTUL_V60_WITNESS_V1'||typeof w.authority!=='string'||
   !Number.isInteger(w.epoch)||w.epoch<1||typeof w.checkpointId!=='string'||
   typeof w.digest!=='string')continue;
  if(w.policyEpoch!==policy.epoch||w.policyDigest!==mantulV60PolicyDigest_(policy))
   mantulV60Fail_('WITNESS_POLICY_STALE_OR_MISMATCH');
  if(policy.authorities.indexOf(w.authority)<0)mantulV60Fail_('WITNESS_AUTHORITY_REVOKED');
  const key=w.authority+'#'+w.epoch;
  if(seen.has(key))mantulV60Fail_('WITNESS_DUPLICATE_AUTHORITY');
  seen.add(key);valid.push(w);
 }
 if(!valid.length)mantulV60Fail_('WITNESS_QUORUM_UNAVAILABLE');
 const highest=Math.max.apply(null,valid.map(w=>w.epoch));
 const latest=valid.filter(w=>w.epoch===highest);
 const claims=new Set(latest.map(w=>w.checkpointId+'|'+w.digest));
 if(claims.size!==1)mantulV60Fail_('WITNESS_SPLIT_BRAIN');
 if(latest.length<policy.witnessQuorum)mantulV60Fail_('WITNESS_QUORUM_UNAVAILABLE');
 return {epoch:highest,checkpointId:latest[0].checkpointId,digest:latest[0].digest,
  policyEpoch:policy.epoch,policyDigest:mantulV60PolicyDigest_(policy),authorities:latest.map(w=>w.authority).sort()};
}
function testMantulRestoreV60AuthorityGovernance(){
 let tests=0;const failures=[];const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return String(e&&e.message||e).includes('MANTUL_V60_'+c);}};
 const p1=mantulV60Policy_(1,['A','B','C'],2,2,null);
 const proposal=mantulV60Proposal_(p1,['A','B','D'],2,2);
 const approvals=[{authority:'A',proposalDigest:proposal.digest},{authority:'B',proposalDigest:proposal.digest}];
 const transition=mantulV60Approve_(p1,proposal,approvals),p2=transition.policy;
 const good=[mantulV60Witness_('A',8,p2,'CP8','D8'),mantulV60Witness_('B',8,p2,'CP8','D8')];
 check('VALID_OLD_POLICY_QUORUM_APPROVES_ROTATION',()=>transition.approvedBy.length===2&&p2.epoch===2);
 check('REVOKED_AUTHORITY_REMOVED_FROM_NEXT_POLICY',()=>p2.authorities.indexOf('C')<0);
 check('NEW_AUTHORITY_ADMITTED_BY_APPROVED_POLICY',()=>p2.authorities.indexOf('D')>=0);
 check('NEW_POLICY_WITNESS_QUORUM_RESOLVES',()=>mantulV60ResolveWitnesses_(good,p2).checkpointId==='CP8');
 check('REVOKED_AUTHORITY_CANNOT_SIGN_AFTER_TRANSITION',()=>err(()=>mantulV60ResolveWitnesses_([good[0],mantulV60Witness_('C',8,p2,'CP8','D8')],p2),'WITNESS_AUTHORITY_REVOKED'));
 check('OLD_POLICY_WITNESS_REJECTED_AFTER_TRANSITION',()=>err(()=>mantulV60ResolveWitnesses_([mantulV60Witness_('A',8,p1,'CP8','D8'),good[1]],p2),'WITNESS_POLICY_STALE_OR_MISMATCH'));
 check('OUTSIDER_CANNOT_APPROVE_POLICY',()=>err(()=>mantulV60Approve_(p1,proposal,[approvals[0],{authority:'X',proposalDigest:proposal.digest}]),'APPROVAL_FROM_UNAUTHORIZED_AUTHORITY'));
 check('REVOKED_MEMBER_CAN_ONLY_VOTE_BEFORE_EFFECTIVE_ROTATION',()=>mantulV60Approve_(p1,proposal,[approvals[0],{authority:'C',proposalDigest:proposal.digest}]).policy.epoch===2);
 check('DUPLICATE_APPROVAL_REJECTED',()=>err(()=>mantulV60Approve_(p1,proposal,[approvals[0],approvals[0]]),'APPROVAL_DUPLICATE_OR_INVALID'));
 check('APPROVAL_FOR_DIFFERENT_PROPOSAL_REJECTED',()=>err(()=>mantulV60Approve_(p1,proposal,[approvals[0],{authority:'B',proposalDigest:'OTHER'}]),'APPROVAL_PROPOSAL_MISMATCH'));
 check('BELOW_OLD_GOVERNANCE_THRESHOLD_REJECTED',()=>err(()=>mantulV60Approve_(p1,proposal,[approvals[0]]),'GOVERNANCE_QUORUM_UNAVAILABLE'));
 check('STALE_PREVIOUS_POLICY_DIGEST_REJECTED',()=>{const q=mantulV60Clone_(proposal);q.previousPolicyDigest='OLD';return err(()=>mantulV60Approve_(p1,q,approvals),'POLICY_TRANSITION_STALE');});
 check('SKIPPED_POLICY_EPOCH_REJECTED',()=>{const q=mantulV60Clone_(proposal);q.epoch=3;return err(()=>mantulV60Approve_(p1,q,approvals),'POLICY_TRANSITION_STALE');});
 check('PROPOSAL_TAMPERING_REJECTED',()=>{const q=mantulV60Clone_(proposal);q.authorities=['A','B','C','X'];return err(()=>mantulV60Approve_(p1,q,approvals),'PROPOSAL_DIGEST_INVALID');});
 check('DUPLICATE_NEW_AUTHORITY_REJECTED',()=>{const q=mantulV60Proposal_(p1,['A','A','B'],2,2);return err(()=>mantulV60Approve_(p1,q,approvals),'POLICY_INVALID');});
 check('ZERO_WITNESS_QUORUM_REJECTED',()=>{const q=mantulV60Proposal_(p1,['A','B'],0,2);return err(()=>mantulV60Approve_(p1,q,approvals),'POLICY_INVALID');});
 check('WITNESS_QUORUM_ABOVE_MEMBERS_REJECTED',()=>{const q=mantulV60Proposal_(p1,['A','B'],3,2);return err(()=>mantulV60Approve_(p1,q,approvals),'POLICY_INVALID');});
 check('GOVERNANCE_QUORUM_ABOVE_MEMBERS_REJECTED',()=>{const q=mantulV60Proposal_(p1,['A','B'],2,3);return err(()=>mantulV60Approve_(p1,q,approvals),'POLICY_INVALID');});
 check('NEW_POLICY_THRESHOLD_CHANGE_REQUIRES_OLD_POLICY_QUORUM',()=>{const q=mantulV60Proposal_(p1,['A','B','D'],1,1);return err(()=>mantulV60Approve_(p1,q,[{authority:'A',proposalDigest:q.digest}]),'GOVERNANCE_QUORUM_UNAVAILABLE');});
 check('APPROVED_THRESHOLD_CHANGE_IS_BOUND_TO_PROPOSAL',()=>{const q=mantulV60Proposal_(p1,['A','B','D'],1,1);return mantulV60Approve_(p1,q,[{authority:'A',proposalDigest:q.digest},{authority:'B',proposalDigest:q.digest}]).policy.witnessQuorum===1;});
 check('SAME_EPOCH_WITNESS_CONFLICT_REJECTED',()=>{const f=mantulV60Clone_(good[1]);f.checkpointId='FORK';return err(()=>mantulV60ResolveWitnesses_([good[0],f],p2),'WITNESS_SPLIT_BRAIN');});
 check('DUPLICATE_WITNESS_AUTHORITY_REJECTED',()=>err(()=>mantulV60ResolveWitnesses_([good[0],good[0]],p2),'WITNESS_DUPLICATE_AUTHORITY'));
 check('WITNESS_BELOW_NEW_QUORUM_REJECTED',()=>err(()=>mantulV60ResolveWitnesses_([good[0]],p2),'WITNESS_QUORUM_UNAVAILABLE'));
 check('INVALID_WITNESS_IGNORED_BUT_QUORUM_MUST_REMAIN',()=>{const bad={schema:'BAD'};return mantulV60ResolveWitnesses_([bad].concat(good),p2).epoch===8;});
 check('OLD_AUTHORITY_CANNOT_BE_REINTRODUCED_WITHOUT_NEW_GOVERNANCE_VOTE',()=>{const q=mantulV60Proposal_(p2,['A','B','C','D'],2,2);return mantulV60Approve_(p2,q,[{authority:'A',proposalDigest:q.digest},{authority:'B',proposalDigest:q.digest}]).policy.authorities.indexOf('C')>=0;});
 check('NEXT_ROTATION_MUST_USE_CURRENT_POLICY_APPROVALS',()=>{const q=mantulV60Proposal_(p2,['A','D'],2,2);return err(()=>mantulV60Approve_(p2,q,[{authority:'A',proposalDigest:q.digest},{authority:'C',proposalDigest:q.digest}]),'APPROVAL_FROM_UNAUTHORIZED_AUTHORITY');});
 check('POLICY_DIGEST_INCLUDES_MEMBERSHIP_AND_THRESHOLDS',()=>mantulV60PolicyDigest_(p1)!==mantulV60PolicyDigest_(p2));
 check('POLICY_TRANSITION_IS_READ_ONLY',()=>{const a=JSON.stringify(p1),b=JSON.stringify(proposal),c=JSON.stringify(approvals);mantulV60Approve_(p1,proposal,approvals);return JSON.stringify(p1)===a&&JSON.stringify(proposal)===b&&JSON.stringify(approvals)===c;});
 check('WITNESS_RESOLUTION_IS_READ_ONLY',()=>{const a=JSON.stringify(good);mantulV60ResolveWitnesses_(good,p2);return JSON.stringify(good)===a;});
 check('SAME_POLICY_EPOCH_FORKED_POLICY_DIGEST_REJECTED',()=>{const altered=mantulV60Clone_(p2);altered.witnessQuorum=1;return err(()=>mantulV60ResolveWitnesses_(good,altered),'WITNESS_POLICY_STALE_OR_MISMATCH');});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V60_WITNESS_AUTHORITY_GOVERNANCE_QUORUM_TRANSITION',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V60 witness authority governance fake contract passed.':'V60 fake contract failed.'};
}
