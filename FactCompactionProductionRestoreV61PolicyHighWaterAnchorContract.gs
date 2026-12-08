/**
 * MANTUL RESTORE V61 — TRUSTED POLICY HIGH-WATER ANCHOR / ROLLBACK RECOVERY
 * Deterministic in-memory fake only. Anchor fingerprints are not cryptography.
 * Requires V60 policy helpers to be loaded in the same isolated test context.
 */
function mantulV61Fail_(c){throw new Error('MANTUL_V61_'+c);}
function mantulV61Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulV61Anchor_(policy,version,previousAnchorId,previousAnchorDigest){
 const d=mantulV60PolicyDigest_(policy);
 const a={schema:'MANTUL_V61_POLICY_ANCHOR_V1',anchorId:'PA-'+policy.epoch+'-'+version,
  version,policyEpoch:policy.epoch,policyDigest:d,
  previousAnchorId:previousAnchorId||null,previousAnchorDigest:previousAnchorDigest||null};
 a.anchorDigest=JSON.stringify(a);return a;
}
function mantulV61ValidateAnchor_(a){
 if(!a||a.schema!=='MANTUL_V61_POLICY_ANCHOR_V1'||typeof a.anchorId!=='string'||
  !Number.isInteger(a.version)||a.version<1||!Number.isInteger(a.policyEpoch)||a.policyEpoch<1||
  typeof a.policyDigest!=='string'||!a.policyDigest||typeof a.anchorDigest!=='string')
  mantulV61Fail_('ANCHOR_INVALID');
 const expected=JSON.stringify({schema:a.schema,anchorId:a.anchorId,version:a.version,
  policyEpoch:a.policyEpoch,policyDigest:a.policyDigest,
  previousAnchorId:a.previousAnchorId||null,previousAnchorDigest:a.previousAnchorDigest||null});
 if(a.anchorDigest!==expected)mantulV61Fail_('ANCHOR_DIGEST_MISMATCH');
 return true;
}
function mantulV61ValidatePolicyAgainstAnchor_(policy,anchor){
 mantulV60ValidatePolicy_(policy);mantulV61ValidateAnchor_(anchor);
 if(policy.epoch!==anchor.policyEpoch||mantulV60PolicyDigest_(policy)!==anchor.policyDigest)
  mantulV61Fail_('POLICY_ANCHOR_MISMATCH');
 return true;
}
function mantulV61AdvanceAnchor_(anchor,currentPolicy,proposal,approvals){
 mantulV61ValidatePolicyAgainstAnchor_(currentPolicy,anchor);
 const accepted=mantulV60Approve_(currentPolicy,proposal,approvals);
 return {policy:accepted.policy,anchor:mantulV61Anchor_(accepted.policy,anchor.version+1,
  anchor.anchorId,anchor.anchorDigest),approvedBy:accepted.approvedBy};
}
function mantulV61AnchorReplica_(authority,anchor){
 return {schema:'MANTUL_V61_ANCHOR_REPLICA_V1',authority,anchor:mantulV61Clone_(anchor)};
}
function mantulV61ResolveAnchorReplicas_(replicas,quorum){
 if(!Array.isArray(replicas)||!Number.isInteger(quorum)||quorum<1)mantulV61Fail_('ANCHOR_QUORUM_POLICY_INVALID');
 const valid=[],seen=new Set();
 for(const r of replicas){
  try{
   if(!r||r.schema!=='MANTUL_V61_ANCHOR_REPLICA_V1'||typeof r.authority!=='string'||!r.authority)
    mantulV61Fail_('ANCHOR_REPLICA_INVALID');
   mantulV61ValidateAnchor_(r.anchor);const authorityVersion=r.authority+'#'+r.anchor.version;
   if(seen.has(authorityVersion))mantulV61Fail_('ANCHOR_DUPLICATE_AUTHORITY');
   seen.add(authorityVersion);valid.push(r);
  }catch(e){const m=String(e&&e.message||e);if(m.includes('ANCHOR_DUPLICATE_AUTHORITY'))throw e;}
 }
 if(valid.length<quorum)mantulV61Fail_('ANCHOR_QUORUM_UNAVAILABLE');
 const byVersion={};
 for(const r of valid){const k=String(r.anchor.version);(byVersion[k]||(byVersion[k]=new Set())).add(r.anchor.anchorDigest);}
 Object.keys(byVersion).forEach(k=>{if(byVersion[k].size>1)mantulV61Fail_('ANCHOR_SPLIT_BRAIN');});
 const versions=valid.map(r=>r.anchor.version).filter((v,i,a)=>a.indexOf(v)===i).sort((a,b)=>a-b);
 for(let i=1;i<versions.length;i++){
  if(versions[i]!==versions[i-1]+1)mantulV61Fail_('ANCHOR_CHAIN_GAP');
  if(versions[i]===versions[i-1]+1){
   const prev=valid.find(r=>r.anchor.version===versions[i-1]).anchor;
   const next=valid.find(r=>r.anchor.version===versions[i]).anchor;
   if(next.previousAnchorId!==prev.anchorId||next.previousAnchorDigest!==prev.anchorDigest)
    mantulV61Fail_('ANCHOR_CHAIN_BROKEN');
  }
 }
 const high=Math.max.apply(null,valid.map(r=>r.anchor.version));
 const latest=valid.filter(r=>r.anchor.version===high);
 if(latest.length<quorum)mantulV61Fail_('LATEST_ANCHOR_QUORUM_UNAVAILABLE');
 return mantulV61Clone_(latest[0].anchor);
}
function mantulV61RecoverPolicy_(candidates,replicas,quorum){
 const trusted=mantulV61ResolveAnchorReplicas_(replicas,quorum);
 if(!Array.isArray(candidates))mantulV61Fail_('POLICY_CANDIDATES_INVALID');
 const matches=candidates.filter(p=>p&&p.epoch===trusted.policyEpoch&&
  mantulV60PolicyDigest_(p)===trusted.policyDigest);
 if(matches.length!==1)mantulV61Fail_(matches.length?'POLICY_CANDIDATE_AMBIGUOUS':'POLICY_HIGH_WATER_UNAVAILABLE');
 mantulV61ValidatePolicyAgainstAnchor_(matches[0],trusted);
 return {accepted:true,policy:mantulV61Clone_(matches[0]),anchorId:trusted.anchorId,
  anchorVersion:trusted.version};
}
function testMantulRestoreV61PolicyHighWater(){
 let tests=0;const failures=[];const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return String(e&&e.message||e).includes(c);}};
 const p1=mantulV60Policy_(1,['A','B','C'],2,2,null),a1=mantulV61Anchor_(p1,1,null,null);
 const prop=mantulV60Proposal_(p1,['A','B','D'],2,2);
 const appr=[{authority:'A',proposalDigest:prop.digest},{authority:'B',proposalDigest:prop.digest}];
 const advanced=mantulV61AdvanceAnchor_(a1,p1,prop,appr),p2=advanced.policy,a2=advanced.anchor;
 const r1=[mantulV61AnchorReplica_('A',a1),mantulV61AnchorReplica_('B',a1)];
 const r2=[mantulV61AnchorReplica_('A',a2),mantulV61AnchorReplica_('B',a2)];
 check('INITIAL_POLICY_MATCHES_PINNED_ANCHOR',()=>mantulV61ValidatePolicyAgainstAnchor_(p1,a1)===true);
 check('VALID_POLICY_TRANSITION_ADVANCES_ANCHOR_VERSION',()=>a2.version===2&&a2.policyEpoch===2);
 check('ANCHOR_LINKS_PREVIOUS_ID_AND_DIGEST',()=>a2.previousAnchorId===a1.anchorId&&a2.previousAnchorDigest===a1.anchorDigest);
 check('CURRENT_POLICY_REJECTS_OLD_ANCHOR_AFTER_ROTATION',()=>err(()=>mantulV61ValidatePolicyAgainstAnchor_(p1,a2),'POLICY_ANCHOR_MISMATCH'));
 check('NEW_POLICY_MATCHES_NEW_ANCHOR',()=>mantulV61ValidatePolicyAgainstAnchor_(p2,a2)===true);
 check('ANCHOR_QUORUM_RESOLVES_HIGHEST_VERSION',()=>mantulV61ResolveAnchorReplicas_(r1.concat(r2),2).version===2);
 check('OLD_POLICY_CANDIDATE_CANNOT_ROLL_BACK_HIGH_WATER',()=>err(()=>mantulV61RecoverPolicy_([p1],r1.concat(r2),2),'POLICY_HIGH_WATER_UNAVAILABLE'));
 check('NEW_POLICY_RECOVERS_FROM_HIGH_WATER',()=>mantulV61RecoverPolicy_([p1,p2],r1.concat(r2),2).policy.epoch===2);
 check('MISSING_ANCHOR_REPLICAS_FAIL_CLOSED',()=>err(()=>mantulV61ResolveAnchorReplicas_([],1),'ANCHOR_QUORUM_UNAVAILABLE'));
 check('BELOW_ANCHOR_QUORUM_FAILS_CLOSED',()=>err(()=>mantulV61ResolveAnchorReplicas_([r2[0]],2),'ANCHOR_QUORUM_UNAVAILABLE'));
 check('DUPLICATE_ANCHOR_AUTHORITY_REJECTED',()=>err(()=>mantulV61ResolveAnchorReplicas_([r2[0],r2[0]],2),'ANCHOR_DUPLICATE_AUTHORITY'));
 check('SAME_VERSION_DIFFERENT_ANCHOR_SPLIT_BRAIN',()=>{const fork=mantulV61Clone_(r2[1]);fork.authority='C';fork.anchor.anchorId='FORK';fork.anchor.anchorDigest=JSON.stringify({schema:fork.anchor.schema,anchorId:fork.anchor.anchorId,version:fork.anchor.version,policyEpoch:fork.anchor.policyEpoch,policyDigest:fork.anchor.policyDigest,previousAnchorId:fork.anchor.previousAnchorId,previousAnchorDigest:fork.anchor.previousAnchorDigest});return err(()=>mantulV61ResolveAnchorReplicas_([r2[0],r2[1],fork],2),'ANCHOR_SPLIT_BRAIN');});
 check('LATEST_VERSION_WITHOUT_QUORUM_REJECTED',()=>{const one=[r2[0],mantulV61AnchorReplica_('C',a1)];return err(()=>mantulV61ResolveAnchorReplicas_(one,2),'LATEST_ANCHOR_QUORUM_UNAVAILABLE');});
 check('ANCHOR_DIGEST_TAMPERING_REJECTED',()=>{const bad=mantulV61Clone_(a2);bad.policyDigest='TAMPER';return err(()=>mantulV61ValidateAnchor_(bad),'ANCHOR_DIGEST_MISMATCH');});
 check('ANCHOR_POLICY_EPOCH_TAMPERING_REJECTED',()=>{const bad=mantulV61Clone_(a2);bad.policyEpoch=1;return err(()=>mantulV61ValidateAnchor_(bad),'ANCHOR_DIGEST_MISMATCH');});
 check('POLICY_MEMBERSHIP_TAMPERING_REJECTED',()=>{const bad=mantulV60Policy_(2,['A','B','C'],2,2,p2.previousPolicyDigest);return err(()=>mantulV61ValidatePolicyAgainstAnchor_(bad,a2),'POLICY_ANCHOR_MISMATCH');});
 check('POLICY_THRESHOLD_TAMPERING_REJECTED',()=>{const bad=mantulV60Policy_(2,['A','B','D'],1,2,p2.previousPolicyDigest);return err(()=>mantulV61ValidatePolicyAgainstAnchor_(bad,a2),'POLICY_ANCHOR_MISMATCH');});
 check('TRANSITION_REQUIRES_CURRENT_POLICY_ANCHOR',()=>err(()=>mantulV61AdvanceAnchor_(a1,p2,prop,appr),'POLICY_ANCHOR_MISMATCH'));
 check('TRANSITION_WITHOUT_OLD_GOVERNANCE_QUORUM_REJECTED',()=>{const q=mantulV60Proposal_(p1,['A','D'],2,2);return err(()=>mantulV61AdvanceAnchor_(a1,p1,q,[{authority:'A',proposalDigest:q.digest}]),'GOVERNANCE_QUORUM_UNAVAILABLE');});
 check('TRANSITION_APPROVAL_MUST_BIND_PROPOSAL',()=>{const q=mantulV60Proposal_(p1,['A','D'],2,2);return err(()=>mantulV61AdvanceAnchor_(a1,p1,q,[{authority:'A',proposalDigest:'BAD'},{authority:'B',proposalDigest:q.digest}]),'APPROVAL_PROPOSAL_MISMATCH');});
 check('SKIPPED_ANCHOR_VERSION_CHAIN_REJECTED',()=>{const skip=mantulV61Anchor_(p2,3,a1.anchorId,a1.anchorDigest);return err(()=>mantulV61ResolveAnchorReplicas_(r1.concat([mantulV61AnchorReplica_('C',skip),mantulV61AnchorReplica_('D',skip)]),2),'ANCHOR_CHAIN_GAP');});
 check('STALE_ANCHOR_CANNOT_AUTHORIZE_NEW_POLICY',()=>err(()=>mantulV61RecoverPolicy_([p2],r1,2),'POLICY_HIGH_WATER_UNAVAILABLE'));
 check('NO_SELF_ASSERTED_POLICY_WITHOUT_ANCHOR',()=>err(()=>mantulV61RecoverPolicy_([p2],[],1),'ANCHOR_QUORUM_UNAVAILABLE'));
 check('ANCHOR_REPLICA_ORDER_DOES_NOT_CHANGE_HIGH_WATER',()=>mantulV61ResolveAnchorReplicas_(r2.concat(r1),2).anchorId===mantulV61ResolveAnchorReplicas_(r1.concat(r2),2).anchorId);
 check('RECOVERY_IS_READ_ONLY',()=>{const a=JSON.stringify(r1.concat(r2)),b=JSON.stringify([p1,p2]);mantulV61RecoverPolicy_([p1,p2],r1.concat(r2),2);return JSON.stringify(r1.concat(r2))===a&&JSON.stringify([p1,p2])===b;});
 check('ANCHOR_ROTATION_IS_READ_ONLY',()=>{const a=JSON.stringify(a1),b=JSON.stringify(p1),c=JSON.stringify(prop),d=JSON.stringify(appr);mantulV61AdvanceAnchor_(a1,p1,prop,appr);return JSON.stringify(a1)===a&&JSON.stringify(p1)===b&&JSON.stringify(prop)===c&&JSON.stringify(appr)===d;});
 check('POLICY_CANDIDATE_AMBIGUITY_FAILS',()=>err(()=>mantulV61RecoverPolicy_([p2,mantulV60Policy_(2,['A','B','D'],2,2,p2.previousPolicyDigest)],r2,2),'POLICY_CANDIDATE_AMBIGUOUS'));
 check('INVALID_REPLICA_DOES_NOT_COUNT_TOWARD_QUORUM',()=>mantulV61ResolveAnchorReplicas_([{schema:'BAD',authority:'X'}].concat(r2),2).version===2);
 check('ANCHOR_PREVIOUS_DIGEST_IS_BOUND',()=>{const bad=mantulV61Clone_(a2);bad.previousAnchorDigest='BAD';return err(()=>mantulV61ValidateAnchor_(bad),'ANCHOR_DIGEST_MISMATCH');});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V61_TRUSTED_POLICY_HIGH_WATER_ANCHOR_ROLLBACK_RECOVERY',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V61 policy high-water anchor fake contract passed.':'V61 fake contract failed.'};
}
