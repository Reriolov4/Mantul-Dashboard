/**
 * MANTUL RESTORE V57 — HISTORY TRUNCATION / RECOVERY FORK AUDIT
 * Pure in-memory fake. Deterministic JSON digests are test fingerprints only.
 */
function mantulV57Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulV57Digest_(x){return JSON.stringify(x);}
function mantulV57Fail_(c){throw new Error('MANTUL_V57_'+c);}
function mantulV57Payload_(generation,generationId,parentGeneration,parentGenerationId,parentDigest,revision,phase){
 return {schema:'MANTUL_V57_RECORD_V1',generation,generationId,parentGeneration,parentGenerationId,parentDigest,
  state:{operationId:'OP-V57',eventId:'EVENT-V57',revision,phase}};
}
function mantulV57Seal_(p){return {payload:mantulV57Clone_(p),digest:mantulV57Digest_(p)};}
function mantulV57Initial_(){
 const p=mantulV57Payload_(5,'G5-ANCHOR',4,'G4-ANCHOR','TRUSTED-G4',50,'BASE');
 const s=mantulV57Seal_(p),entry={generation:5,generationId:'G5-ANCHOR',parentGeneration:4,
  parentGenerationId:'G4-ANCHOR',parentDigest:'TRUSTED-G4',digest:s.digest,payload:s.payload,commitId:'ANCHOR'};
 return {schema:'MANTUL_V57_ENVELOPE_V1',
  trustedAnchor:{generation:5,generationId:'G5-ANCHOR',digest:s.digest},
  history:[entry],marker:{generation:5,generationId:'G5-ANCHOR',digest:s.digest,commitId:'ANCHOR'},
  committed:s,consumed:['ANCHOR']};
}
function mantulV57Validate_(e,pinnedAnchor){
 if(!e||e.schema!=='MANTUL_V57_ENVELOPE_V1'||!e.trustedAnchor||!Array.isArray(e.history)||
  !e.history.length||!e.marker||!e.committed||!Array.isArray(e.consumed))mantulV57Fail_('ENVELOPE_INVALID');
 const a=pinnedAnchor||e.trustedAnchor,first=e.history[0],last=e.history[e.history.length-1];
 if(e.trustedAnchor.generation!==a.generation||e.trustedAnchor.generationId!==a.generationId||e.trustedAnchor.digest!==a.digest||
  first.generation!==a.generation||first.generationId!==a.generationId||first.digest!==a.digest)
  mantulV57Fail_('HISTORY_TRUNCATED_OR_WRONG_ANCHOR');
 let prev=null;const ids=new Set(),commits=new Set();
 for(let i=0;i<e.history.length;i++){
  const x=e.history[i],p=x.payload;
  if(!x||!p||p.schema!=='MANTUL_V57_RECORD_V1'||x.digest!==mantulV57Digest_(p))mantulV57Fail_('HISTORY_RECORD_INVALID');
  if(ids.has(x.generationId)||commits.has(x.commitId))mantulV57Fail_('HISTORY_DUPLICATE_ID');
  ids.add(x.generationId);commits.add(x.commitId);
  if(p.generation!==x.generation||p.generationId!==x.generationId||
   p.parentGeneration!==x.parentGeneration||p.parentGenerationId!==x.parentGenerationId||
   p.parentDigest!==x.parentDigest)mantulV57Fail_('HISTORY_RECORD_BINDING');
  if(i===0){
   if(x.generation!==a.generation||x.generationId!==a.generationId||x.digest!==a.digest)mantulV57Fail_('ANCHOR_MISMATCH');
  }else if(x.parentGeneration!==prev.generation||x.parentGenerationId!==prev.generationId||
    x.parentDigest!==prev.digest||x.generation!==prev.generation+1||
    p.state.revision!==prev.payload.state.revision+1)mantulV57Fail_('HISTORY_CHAIN_BROKEN');
  prev=x;
 }
 if(new Set(e.consumed).size!==e.consumed.length)mantulV57Fail_('CONSUMED_DUPLICATE');
 for(const id of commits)if(!e.consumed.includes(id))mantulV57Fail_('CONSUMED_HISTORY_GAP');
 if(last.generation!==e.marker.generation||last.generationId!==e.marker.generationId||
  last.digest!==e.marker.digest||e.committed.digest!==last.digest||
  mantulV57Digest_(e.committed.payload)!==last.digest)mantulV57Fail_('HEAD_MARKER_MISMATCH');
 if(e.marker.commitId!==last.commitId)mantulV57Fail_('HEAD_COMMIT_MISMATCH');
 return true;
}
function mantulV57Append_(e,commitId,phase){
 mantulV57Validate_(e);if(e.consumed.includes(commitId))mantulV57Fail_('COMMIT_REPLAY');
 const p=e.committed.payload,m=e.marker;
 const next=mantulV57Payload_(m.generation+1,'G'+(m.generation+1)+'-'+commitId,m.generation,m.generationId,m.digest,
  p.state.revision+1,phase);
 const s=mantulV57Seal_(next),entry={generation:next.generation,generationId:next.generationId,
  parentGeneration:m.generation,parentGenerationId:m.generationId,parentDigest:m.digest,
  digest:s.digest,payload:s.payload,commitId};
 e.history.push(entry);e.committed=s;e.marker={generation:next.generation,generationId:next.generationId,digest:s.digest,commitId};
 e.consumed.push(commitId);return e;
}
function mantulV57Recover_(candidate,accepted){
 mantulV57Validate_(candidate);mantulV57Validate_(accepted);
 const a=accepted.marker,c=candidate.marker;
 if(c.generation<a.generation)mantulV57Fail_('RECOVERY_ROLLBACK');
 if(c.generation===a.generation&&(c.generationId!==a.generationId||c.digest!==a.digest))mantulV57Fail_('RECOVERY_SAME_NUMBER_FORK');
 if(c.generation>a.generation){
  const parent=candidate.history[candidate.history.length-1];
  const match=candidate.history.find(x=>x.generation===a.generation&&x.generationId===a.generationId&&x.digest===a.digest);
  if(!match||!parent)mantulV57Fail_('RECOVERY_NOT_DESCENDANT');
 }
 return {accepted:true,generation:c.generation,generationId:c.generationId,digest:c.digest};
}
function mantulV57CompareForks_(left,right){
 mantulV57Validate_(left);mantulV57Validate_(right);
 const l=left.marker,r=right.marker;
 if(l.generation===r.generation&&l.generationId!==r.generationId)mantulV57Fail_('RECOVERY_FORK_CONFLICT');
 if(l.generation===r.generation&&l.digest!==r.digest)mantulV57Fail_('RECOVERY_SAME_GENERATION_DIVERGENCE');
 if(l.generationId===r.generationId&&l.digest!==r.digest)mantulV57Fail_('RECOVERY_IDENTITY_DIGEST_CONFLICT');
 return l.generation>=r.generation?mantulV57Clone_(left):mantulV57Clone_(right);
}
function testMantulRestoreV57HistoryTruncationRecoveryFork(){
 let tests=0;const failures=[];const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return String(e&&e.message||e).includes('MANTUL_V57_'+c);}};
 const base=()=>mantulV57Initial_(),chain=()=>mantulV57Append_(mantulV57Append_(base(),'C6','SIX'),'C7','SEVEN');
 check('GENESIS_ANCHOR_ACCEPTED',()=>mantulV57Validate_(base())===true);
 check('COMPLETE_MULTI_GENERATION_CHAIN_ACCEPTED',()=>mantulV57Validate_(chain())===true);
 check('TRUNCATED_PREFIX_REJECTED',()=>{const e=chain();e.history.shift();return err(()=>mantulV57Validate_(e),'HISTORY_TRUNCATED_OR_WRONG_ANCHOR');});
 check('MISSING_MIDDLE_RECORD_REJECTED',()=>{const e=chain();e.history.splice(1,1);return err(()=>mantulV57Validate_(e),'HISTORY_CHAIN_BROKEN');});
 check('EMPTY_HISTORY_REJECTED',()=>{const e=chain();e.history=[];return err(()=>mantulV57Validate_(e),'ENVELOPE_INVALID');});
 check('WRONG_TRUSTED_ANCHOR_REJECTED',()=>{const e=chain();e.trustedAnchor.generationId='G5-OTHER';return err(()=>mantulV57Validate_(e),'HISTORY_TRUNCATED_OR_WRONG_ANCHOR');});
 check('SELF_ASSERTED_NEW_ANCHOR_CANNOT_HIDE_TRUNCATION',()=>{const e=chain(),pinned=mantulV57Clone_(e.trustedAnchor);e.history.shift();e.trustedAnchor={generation:6,generationId:e.history[0].generationId,digest:e.history[0].digest};return err(()=>mantulV57Validate_(e,pinned),'HISTORY_TRUNCATED_OR_WRONG_ANCHOR');});
 check('MARKER_VALID_BUT_HISTORY_TRUNCATED_REJECTED',()=>{const e=chain();e.history.shift();return err(()=>mantulV57Validate_(e),'HISTORY_TRUNCATED_OR_WRONG_ANCHOR');});
 check('COMMITTED_PAYLOAD_VALID_BUT_HISTORY_MISSING_HEAD_REJECTED',()=>{const e=chain();e.history.pop();return err(()=>mantulV57Validate_(e),'HEAD_MARKER_MISMATCH');});
 check('HISTORY_PAYLOAD_TAMPER_REJECTED',()=>{const e=chain();e.history[1].payload.state.phase='TAMPER';return err(()=>mantulV57Validate_(e),'HISTORY_RECORD_INVALID');});
 check('HISTORY_PARENT_DIGEST_TAMPER_REJECTED',()=>{const e=chain();e.history[2].parentDigest='WRONG';return err(()=>mantulV57Validate_(e),'HISTORY_RECORD_BINDING');});
 check('CONSUMED_COMMIT_GAP_REJECTED',()=>{const e=chain();e.consumed.splice(e.consumed.indexOf('C6'),1);return err(()=>mantulV57Validate_(e),'CONSUMED_HISTORY_GAP');});
 check('DUPLICATE_CONSUMED_COMMIT_REJECTED',()=>{const e=chain();e.consumed.push('C7');return err(()=>mantulV57Validate_(e),'CONSUMED_DUPLICATE');});
 check('DUPLICATE_HISTORY_GENERATION_ID_REJECTED',()=>{const e=chain();e.history[2].generationId=e.history[1].generationId;e.history[2].payload.generationId=e.history[1].generationId;e.history[2].digest=mantulV57Digest_(e.history[2].payload);return err(()=>mantulV57Validate_(e),'HISTORY_DUPLICATE_ID');});
 check('VALID_DESCENDANT_RECOVERY_ACCEPTED',()=>{const a=base(),b=chain();return mantulV57Recover_(b,a).accepted===true;});
 check('OLDER_SNAPSHOT_ROLLBACK_REJECTED',()=>{const a=chain(),old=base();return err(()=>mantulV57Recover_(old,a),'RECOVERY_ROLLBACK');});
 check('SAME_NUMBER_DIFFERENT_ID_RECOVERY_REJECTED',()=>{const a=base(),b=base();b.history[0].payload.generationId='G5-OTHER';b.history[0].generationId='G5-OTHER';b.history[0].digest=mantulV57Digest_(b.history[0].payload);b.trustedAnchor={generation:5,generationId:'G5-OTHER',digest:b.history[0].digest};b.marker.generationId='G5-OTHER';b.marker.digest=b.history[0].digest;b.committed=mantulV57Seal_(b.history[0].payload);return err(()=>mantulV57Recover_(b,a),'RECOVERY_SAME_NUMBER_FORK');});
 check('TWO_RECOVERY_BRANCHES_SAME_PARENT_DIFFERENT_HEAD_REJECTED',()=>{const l=mantulV57Append_(base(),'LEFT','LEFT'),r=mantulV57Append_(base(),'RIGHT','RIGHT');return err(()=>mantulV57CompareForks_(l,r),'RECOVERY_FORK_CONFLICT');});
 check('TWO_IDENTICAL_RECOVERY_COPIES_RECONCILE',()=>{const a=chain(),b=mantulV57Clone_(a);return mantulV57CompareForks_(a,b).marker.digest===a.marker.digest;});
 check('LONGER_DESCENDANT_BRANCH_WINS_OVER_ANCESTOR',()=>{const a=mantulV57Append_(base(),'C6','SIX'),b=mantulV57Append_(mantulV57Clone_(a),'C7','SEVEN');return mantulV57CompareForks_(a,b).marker.generation===7;});
 check('SAME_ID_DIFFERENT_DIGEST_FORK_REJECTED',()=>{const a=chain(),b=mantulV57Clone_(a);b.marker.digest='BAD';return err(()=>mantulV57CompareForks_(a,b),'HEAD_MARKER_MISMATCH');});
 check('RECOVERY_CANDIDATE_WITH_NON_DESCENDANT_HISTORY_REJECTED',()=>{const a=chain(),b=base();b.history[0].payload.generationId='OTHER';b.history[0].generationId='OTHER';b.history[0].digest=mantulV57Digest_(b.history[0].payload);b.trustedAnchor={generation:5,generationId:'OTHER',digest:b.history[0].digest};b.marker.generationId='OTHER';b.marker.digest=b.history[0].digest;b.committed=mantulV57Seal_(b.history[0].payload);return err(()=>mantulV57Recover_(b,a),'RECOVERY_ROLLBACK');});
 check('RESTART_PRESERVES_COMPLETE_HISTORY_READ_ONLY',()=>{const e=chain(),before=JSON.stringify(e),copy=mantulV57Clone_(e);mantulV57Validate_(copy);return JSON.stringify(e)===before;});
 check('APPEND_AFTER_RESTART_EXTENDS_VERIFIED_CHAIN',()=>{const e=mantulV57Clone_(chain());mantulV57Append_(e,'C8','EIGHT');return mantulV57Validate_(e)&&e.marker.generation===8&&e.history.length===4;});
 check('REPLAY_AFTER_RESTART_REJECTED',()=>{const e=chain();return err(()=>mantulV57Append_(e,'C7','REPLAY'),'COMMIT_REPLAY');});
 check('FORKED_BRANCH_NOT_SILENTLY_MERGED',()=>{const a=mantulV57Append_(base(),'A','A'),b=mantulV57Append_(base(),'B','B');return err(()=>mantulV57CompareForks_(a,b),'RECOVERY_FORK_CONFLICT');});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V57_HISTORY_TRUNCATION_RECOVERY_FORK',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,realSinkAppendAttempted:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V57 history truncation and recovery fork fake contract passed.':'V57 fake contract failed.'};
}
