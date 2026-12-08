/**
 * MANTUL RESTORE V58 — CHECKPOINT COMPACTION / TRUSTED ANCHOR ROTATION
 * Deterministic in-memory fake only. Digests are fingerprints, not cryptography.
 */
function mantulV58Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulV58Digest_(x){return JSON.stringify(x);}
function mantulV58Fail_(c){throw new Error('MANTUL_V58_'+c);}
function mantulV58Entry_(g,id,pg,pid,pd,rev,phase,commitId){
 const payload={schema:'MANTUL_V58_STATE_V1',generation:g,generationId:id,parentGeneration:pg,
  parentGenerationId:pid,parentDigest:pd,revision:rev,phase};
 return {generation:g,generationId:id,parentGeneration:pg,parentGenerationId:pid,parentDigest:pd,
  payload,digest:mantulV58Digest_(payload),commitId};
}
function mantulV58Witness_(checkpoint){
 return {schema:'MANTUL_V58_WITNESS_V1',checkpointId:checkpoint.checkpointId,
  generation:checkpoint.generation,generationId:checkpoint.generationId,digest:checkpoint.digest,
  historyRoot:checkpoint.historyRoot,coveredThrough:checkpoint.coveredThrough,epoch:checkpoint.epoch,
  previousCheckpointId:checkpoint.previousCheckpointId,previousCheckpointDigest:checkpoint.previousCheckpointDigest};
}
function mantulV58Initial_(){
 const e=mantulV58Entry_(1,'G1-ROOT',0,'GENESIS','ROOT',1,'GENESIS','ROOT-COMMIT');
 const cp={schema:'MANTUL_V58_CHECKPOINT_V1',checkpointId:'CP-ROOT',generation:1,generationId:e.generationId,
  digest:e.digest,historyRoot:mantulV58Digest_([e]),coveredThrough:1,epoch:1,
  previousCheckpointId:null,previousCheckpointDigest:null,record:e};
 const witness=mantulV58Witness_(cp);
 return {schema:'MANTUL_V58_ENVELOPE_V1',checkpoint:cp,history:[e],
  marker:{generation:1,generationId:e.generationId,digest:e.digest,commitId:e.commitId},
  committed:{payload:mantulV58Clone_(e.payload),digest:e.digest},consumed:['ROOT-COMMIT'],witness:mantulV58Clone_(witness)};
}
function mantulV58ValidateWitness_(w){
 if(!w||w.schema!=='MANTUL_V58_WITNESS_V1'||!w.checkpointId||!w.generationId||!w.digest||!w.historyRoot||
  !Number.isInteger(w.generation)||!Number.isInteger(w.epoch))mantulV58Fail_('WITNESS_INVALID');
 return true;
}
function mantulV58Validate_(e,pinnedWitness){
 if(!e||e.schema!=='MANTUL_V58_ENVELOPE_V1'||!e.checkpoint||!Array.isArray(e.history)||
  !e.history.length||!e.marker||!e.committed||!Array.isArray(e.consumed))mantulV58Fail_('ENVELOPE_INVALID');
 const cp=e.checkpoint,w=pinnedWitness||e.witness;
 mantulV58ValidateWitness_(w);
 const cpFields=['checkpointId','generation','generationId','digest','historyRoot','coveredThrough','epoch'];
 for(const k of cpFields)if(cp[k]!==w[k])mantulV58Fail_('CHECKPOINT_WITNESS_MISMATCH');
 if(e.witness.checkpointId!==w.checkpointId||e.witness.digest!==w.digest||e.witness.epoch!==w.epoch)
  mantulV58Fail_('ENVELOPE_WITNESS_MISMATCH');
 if(cp.schema!=='MANTUL_V58_CHECKPOINT_V1'||!cp.record||cp.record.generation!==cp.generation||
  cp.record.generationId!==cp.generationId||cp.record.digest!==cp.digest||
  cp.historyRoot!==mantulV58Digest_([cp.record])&&cp.coveredThrough===1)
  mantulV58Fail_('CHECKPOINT_RECORD_INVALID');
 const first=e.history[0];
 if(first.generation!==cp.generation||first.generationId!==cp.generationId||first.digest!==cp.digest)
  mantulV58Fail_('CHECKPOINT_HISTORY_START');
 if(e.history.length!==e.consumed.length)mantulV58Fail_('CONSUMED_LENGTH_MISMATCH');
 const ids=new Set(),commits=new Set();let prev=null;
 for(let i=0;i<e.history.length;i++){
  const x=e.history[i],p=x.payload;
  if(!x||!p||x.digest!==mantulV58Digest_(p)||p.generation!==x.generation||
   p.generationId!==x.generationId||p.parentGeneration!==x.parentGeneration||
   p.parentGenerationId!==x.parentGenerationId||p.parentDigest!==x.parentDigest)
   mantulV58Fail_('HISTORY_BINDING');
  if(ids.has(x.generationId)||commits.has(x.commitId)||e.consumed[i]!==x.commitId)
   mantulV58Fail_('HISTORY_ID_OR_COMMIT_DUPLICATE');
  ids.add(x.generationId);commits.add(x.commitId);
  if(i===0){
   if(x.digest!==cp.digest||x.generation!==cp.generation)mantulV58Fail_('CHECKPOINT_START_MISMATCH');
  }else if(x.generation!==prev.generation+1||x.parentGeneration!==prev.generation||
   x.parentGenerationId!==prev.generationId||x.parentDigest!==prev.digest||
   p.revision!==prev.payload.revision+1)mantulV58Fail_('POST_CHECKPOINT_CHAIN_BROKEN');
  prev=x;
 }
 const last=e.history[e.history.length-1];
 if(last.generation!==e.marker.generation||last.generationId!==e.marker.generationId||
  last.digest!==e.marker.digest||last.commitId!==e.marker.commitId||
  e.committed.digest!==last.digest||mantulV58Digest_(e.committed.payload)!==last.digest)
  mantulV58Fail_('HEAD_MARKER_MISMATCH');
 if(w.generation>last.generation)mantulV58Fail_('BELOW_WITNESS_HIGH_WATER');
 return true;
}
function mantulV58Append_(e,commitId,phase,pinnedWitness){
 mantulV58Validate_(e,pinnedWitness);
 if(e.consumed.includes(commitId))mantulV58Fail_('COMMIT_REPLAY');
 const p=e.committed.payload,m=e.marker;
 const x=mantulV58Entry_(m.generation+1,'G'+(m.generation+1)+'-'+commitId,m.generation,m.generationId,
  m.digest,p.revision+1,phase,commitId);
 e.history.push(x);e.consumed.push(commitId);e.marker={generation:x.generation,generationId:x.generationId,digest:x.digest,commitId};
 e.committed={payload:mantulV58Clone_(x.payload),digest:x.digest};return e;
}
function mantulV58Compact_(e,newCheckpointId,newEpoch,pinnedWitness){
 mantulV58Validate_(e,pinnedWitness);
 if(!newCheckpointId||!Number.isInteger(newEpoch)||newEpoch<=e.checkpoint.epoch)mantulV58Fail_('CHECKPOINT_EPOCH_INVALID');
 const old=e.checkpoint,last=e.history[e.history.length-1];
 const root=mantulV58Digest_(e.history);
 const cp={schema:'MANTUL_V58_CHECKPOINT_V1',checkpointId:newCheckpointId,generation:last.generation,
  generationId:last.generationId,digest:last.digest,historyRoot:root,coveredThrough:last.generation,
  epoch:newEpoch,previousCheckpointId:old.checkpointId,previousCheckpointDigest:old.digest,record:mantulV58Clone_(last)};
 e.checkpoint=cp;e.history=[mantulV58Clone_(last)];e.consumed=[last.commitId];
 e.witness=mantulV58Witness_(cp);
 return {envelope:e,witness:mantulV58Clone_(e.witness)};
}
function mantulV58RotateWitness_(current,next){
 mantulV58ValidateWitness_(current);mantulV58ValidateWitness_(next);
 if(next.epoch!==current.epoch+1||next.generation<current.generation||
  next.previousCheckpointId!==current.checkpointId||next.previousCheckpointDigest!==current.digest)
  mantulV58Fail_('WITNESS_ROTATION_NOT_CONTIGUOUS_'+JSON.stringify({currentEpoch:current.epoch,nextEpoch:next.epoch,currentId:current.checkpointId,nextParentId:next.previousCheckpointId,currentDigest:current.digest,nextParentDigest:next.previousCheckpointDigest,nextGeneration:next.generation,currentGeneration:current.generation}));
 return mantulV58Clone_(next);
}
function mantulV58Recover_(candidate,accepted,pinnedWitness){
 mantulV58Validate_(candidate,pinnedWitness);mantulV58Validate_(accepted,pinnedWitness);
 if(candidate.marker.generation<accepted.marker.generation)mantulV58Fail_('RECOVERY_ROLLBACK');
 if(candidate.marker.generation===accepted.marker.generation&&candidate.marker.digest!==accepted.marker.digest)
  mantulV58Fail_('RECOVERY_FORK');
 const found=candidate.history.some(x=>x.generation===accepted.marker.generation&&
  x.generationId===accepted.marker.generationId&&x.digest===accepted.marker.digest);
 if(!found&&candidate.marker.generation>accepted.marker.generation)mantulV58Fail_('RECOVERY_LINEAGE_MISSING');
 return {accepted:true,generation:candidate.marker.generation,checkpointId:candidate.checkpoint.checkpointId};
}
function mantulV58Fork_(a,b,pinnedWitness){
 mantulV58Validate_(a,pinnedWitness);mantulV58Validate_(b,pinnedWitness);
 if(a.marker.generation===b.marker.generation&&a.marker.digest!==b.marker.digest)mantulV58Fail_('RECOVERY_FORK');
 if(a.marker.generationId===b.marker.generationId&&a.marker.digest!==b.marker.digest)mantulV58Fail_('RECOVERY_IDENTITY_CONFLICT');
 return a.marker.generation>=b.marker.generation?mantulV58Clone_(a):mantulV58Clone_(b);
}
function testMantulRestoreV58CheckpointCompactionRotation(){
 let tests=0;const failures=[];const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return String(e&&e.message||e).includes('MANTUL_V58_'+c);}};
 const base=()=>mantulV58Initial_(),long=()=>mantulV58Append_(mantulV58Append_(base(),'C2','TWO'),'C3','THREE');
 check('INITIAL_CHECKPOINT_AND_WITNESS_VALID',()=>mantulV58Validate_(base())===true);
 check('MULTI_GENERATION_PRECOMPACTION_CHAIN_VALID',()=>mantulV58Validate_(long())===true);
 check('COMPACTION_RETURNS_NEW_WITNESS',()=>{const x=long(),old=x.witness,r=mantulV58Compact_(x,'CP-G3',2,old);return r.witness.epoch===2&&r.envelope.history.length===1&&r.envelope.checkpoint.coveredThrough===3;});
 check('COMPACTED_CHECKPOINT_VALIDATES_WITH_PINNED_WITNESS',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);return mantulV58Validate_(r.envelope,r.witness)===true;});
 check('COMPACTION_RETAINS_FULL_PREFIX_FINGERPRINT',()=>{const x=long(),root=mantulV58Digest_(x.history),r=mantulV58Compact_(x,'CP-G3',2,x.witness);return r.envelope.checkpoint.historyRoot===root;});
 check('POST_COMPACTION_APPEND_CONTINUES_GENERATION',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);mantulV58Append_(r.envelope,'C4','FOUR',r.witness);return r.envelope.marker.generation===4&&mantulV58Validate_(r.envelope,r.witness);});
 check('OLD_PRECOMPACTION_SNAPSHOT_REJECTED_BY_ROTATED_WITNESS',()=>{const old=long(),r=mantulV58Compact_(mantulV58Clone_(old),'CP-G3',2,old.witness);return err(()=>mantulV58Validate_(old,r.witness),'CHECKPOINT_WITNESS_MISMATCH');});
 check('SELF_ASSERTED_CHECKPOINT_CANNOT_OVERRIDE_PINNED_WITNESS',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);r.envelope.checkpoint.checkpointId='CP-FORGED';return err(()=>mantulV58Validate_(r.envelope,r.witness),'CHECKPOINT_WITNESS_MISMATCH');});
 check('CHECKPOINT_DIGEST_TAMPER_REJECTED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);r.envelope.checkpoint.digest='BAD';return err(()=>mantulV58Validate_(r.envelope,r.witness),'CHECKPOINT_WITNESS_MISMATCH');});
 check('CHECKPOINT_HISTORY_ROOT_TAMPER_REJECTED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);r.envelope.checkpoint.historyRoot='BAD';return err(()=>mantulV58Validate_(r.envelope,r.witness),'CHECKPOINT_WITNESS_MISMATCH');});
 check('CHECKPOINT_COVERAGE_TAMPER_REJECTED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);r.envelope.checkpoint.coveredThrough=2;return err(()=>mantulV58Validate_(r.envelope,r.witness),'CHECKPOINT_WITNESS_MISMATCH');});
 check('CHECKPOINT_PREVIOUS_LINK_RECORDED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);return r.envelope.checkpoint.previousCheckpointId==='CP-ROOT'&&r.envelope.checkpoint.previousCheckpointDigest===oldDigestForTest_(base());});
 check('WITNESS_ROTATION_REQUIRES_NEXT_EPOCH',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness),bad=mantulV58Clone_(r.witness);bad.epoch=4;return err(()=>mantulV58RotateWitness_(x.witness,bad),'WITNESS_ROTATION_NOT_CONTIGUOUS');});
 check('WITNESS_ROTATION_REQUIRES_PREVIOUS_CHECKPOINT_LINK',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness),bad=mantulV58Clone_(r.witness);bad.previousCheckpointId='OTHER';return err(()=>mantulV58RotateWitness_(x.witness,bad),'WITNESS_ROTATION_NOT_CONTIGUOUS');});
 check('WITNESS_ROTATION_ACCEPTS_CONTIGUOUS_CHECKPOINT',()=>{const x=long(),old=mantulV58Clone_(x.witness),r=mantulV58Compact_(x,'CP-G3',2,old);return mantulV58RotateWitness_(old,r.witness).checkpointId==='CP-G3';});
 check('OLDER_SNAPSHOT_ROLLBACK_REJECTED_AFTER_ROTATION',()=>{const old=long(),r=mantulV58Compact_(mantulV58Clone_(old),'CP-G3',2,old.witness);return err(()=>mantulV58Recover_(old,r.envelope,r.witness),'CHECKPOINT_WITNESS_MISMATCH');});
 check('DESCENDANT_RECOVERY_AFTER_CHECKPOINT_ACCEPTED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness),older=mantulV58Clone_(r.envelope);mantulV58Append_(r.envelope,'C4','FOUR',r.witness);return mantulV58Recover_(r.envelope,older,r.witness).accepted===true;});
 check('SAME_CHECKPOINT_FORK_REJECTED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness),a=mantulV58Clone_(r.envelope),b=mantulV58Clone_(r.envelope);mantulV58Append_(a,'LEFT','LEFT',r.witness);mantulV58Append_(b,'RIGHT','RIGHT',r.witness);return err(()=>mantulV58Fork_(a,b,r.witness),'RECOVERY_FORK');});
 check('IDENTICAL_COMPACTED_COPIES_RECONCILE',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness),copy=mantulV58Clone_(r.envelope);return mantulV58Fork_(r.envelope,copy,r.witness).marker.digest===r.envelope.marker.digest;});
 check('CHECKPOINT_EPOCH_MUST_INCREASE',()=>{const x=long();return err(()=>mantulV58Compact_(x,'CP-BAD',1,x.witness),'CHECKPOINT_EPOCH_INVALID');});
 check('DUPLICATE_COMMIT_AFTER_COMPACTION_REJECTED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);return err(()=>mantulV58Append_(r.envelope,'C3','REPLAY',r.witness),'COMMIT_REPLAY');});
 check('COMPACTED_HISTORY_START_MUST_MATCH_CHECKPOINT',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);r.envelope.history[0].generationId='FORGED';return err(()=>mantulV58Validate_(r.envelope,r.witness),'CHECKPOINT_HISTORY_START');});
 check('POST_CHECKPOINT_PARENT_LINK_TAMPER_REJECTED',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);mantulV58Append_(r.envelope,'C4','FOUR',r.witness);r.envelope.history[1].parentDigest='BAD';return err(()=>mantulV58Validate_(r.envelope,r.witness),'HISTORY_BINDING');});
 check('CHECKPOINT_ROTATION_RESTART_READ_ONLY',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness),before=JSON.stringify(r.envelope),copy=mantulV58Clone_(r.envelope);mantulV58Validate_(copy,r.witness);return JSON.stringify(r.envelope)===before;});
 check('COMPACTED_ENVELOPE_CAN_BE_COMPACTED_AGAIN',()=>{const x=long(),r=mantulV58Compact_(x,'CP-G3',2,x.witness);mantulV58Append_(r.envelope,'C4','FOUR',r.witness);const r2=mantulV58Compact_(r.envelope,'CP-G4',3,r.witness);return r2.envelope.history.length===1&&r2.envelope.checkpoint.previousCheckpointId==='CP-G3'&&mantulV58Validate_(r2.envelope,r2.witness);});
 check('COMPACTION_REQUIRES_VALID_PRIOR_WITNESS',()=>{const x=long(),bad=mantulV58Clone_(x.witness);bad.digest='BAD';return err(()=>mantulV58Compact_(x,'CP-X',2,bad),'CHECKPOINT_WITNESS_MISMATCH');});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V58_CHECKPOINT_COMPACTION_TRUSTED_ANCHOR_ROTATION',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,realSinkAppendAttempted:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V58 checkpoint compaction and trusted anchor rotation fake contract passed.':'V58 fake contract failed.'};
}
function oldDigestForTest_(e){return e.checkpoint.digest;}
