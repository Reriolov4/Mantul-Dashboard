/**
 * MANTUL RESTORE V59 — CHECKPOINT WITNESS LOSS / CORRUPTION / DISASTER RECOVERY
 * Deterministic in-memory fake only. Fingerprints are not cryptography.
 */
function mantulV59Clone_(x){return JSON.parse(JSON.stringify(x));}
function mantulV59Fp_(x){return JSON.stringify(x);}
function mantulV59Fail_(c){throw new Error('MANTUL_V59_'+c);}
function mantulV59Witness_(id,epoch,generation,digest,prevId,prevDigest){
 return {schema:'MANTUL_V59_WITNESS_V1',authority:id,checkpointId:'CP-'+generation+'-'+epoch,
  epoch,generation,generationId:'G'+generation,digest,historyRoot:'ROOT-'+generation,
  previousCheckpointId:prevId||null,previousCheckpointDigest:prevDigest||null};
}
function mantulV59ValidWitness_(w){
 if(!w||w.schema!=='MANTUL_V59_WITNESS_V1'||typeof w.authority!=='string'||!w.authority||
  typeof w.checkpointId!=='string'||!w.checkpointId||!Number.isInteger(w.epoch)||w.epoch<1||
  !Number.isInteger(w.generation)||w.generation<1||typeof w.generationId!=='string'||
  typeof w.digest!=='string'||!w.digest||typeof w.historyRoot!=='string'||!w.historyRoot)
  mantulV59Fail_('WITNESS_INVALID');
 return true;
}
function mantulV59Key_(w){
 return mantulV59Fp_({checkpointId:w.checkpointId,epoch:w.epoch,generation:w.generation,
  generationId:w.generationId,digest:w.digest,historyRoot:w.historyRoot,
  previousCheckpointId:w.previousCheckpointId,previousCheckpointDigest:w.previousCheckpointDigest});
}
function mantulV59Resolve_(witnesses,quorum){
 if(!Array.isArray(witnesses)||!Number.isInteger(quorum)||quorum<1)mantulV59Fail_('TRUST_POLICY_INVALID');
 const valid=[],seen=new Set();
 for(const w of witnesses){
  try{mantulV59ValidWitness_(w);const authorityEpoch=w.authority+'#'+w.epoch;if(seen.has(authorityEpoch))mantulV59Fail_('DUPLICATE_AUTHORITY');seen.add(authorityEpoch);valid.push(w);}
  catch(e){if(String(e.message||e).includes('DUPLICATE_AUTHORITY'))throw e;}
 }
 if(valid.length<quorum)mantulV59Fail_('TRUST_QUORUM_UNAVAILABLE');
 const byEpoch={};
 for(const w of valid){const k=String(w.epoch);(byEpoch[k]||(byEpoch[k]=new Set())).add(mantulV59Key_(w));}
 Object.keys(byEpoch).forEach(k=>{if(byEpoch[k].size>1)mantulV59Fail_('SAME_EPOCH_CONFLICT');});
 const epochs=valid.map(w=>w.epoch).filter((v,i,a)=>a.indexOf(v)===i).sort((a,b)=>a-b);
 for(let i=1;i<epochs.length;i++){if(epochs[i]===epochs[i-1]+1){const prior=valid.find(w=>w.epoch===epochs[i-1]),next=valid.find(w=>w.epoch===epochs[i]);
  if(next.previousCheckpointId!==prior.checkpointId||next.previousCheckpointDigest!==prior.digest)mantulV59Fail_('WITNESS_CHAIN_BROKEN');}}
 const highest=Math.max.apply(null,valid.map(w=>w.epoch));
 const latest=valid.filter(w=>w.epoch===highest),keys=new Set(latest.map(mantulV59Key_));
 if(keys.size!==1||latest.length<quorum)mantulV59Fail_('LATEST_WITNESS_QUORUM_UNAVAILABLE');
 return mantulV59Clone_(latest[0]);
}
function mantulV59Envelope_(w){
 return {schema:'MANTUL_V59_BACKUP_V1',checkpoint:{checkpointId:w.checkpointId,epoch:w.epoch,
  generation:w.generation,generationId:w.generationId,digest:w.digest,historyRoot:w.historyRoot,
  previousCheckpointId:w.previousCheckpointId,previousCheckpointDigest:w.previousCheckpointDigest},
  head:{generation:w.generation,generationId:w.generationId,digest:w.digest}};
}
function mantulV59ValidateBackup_(backup,w){
 if(!backup||backup.schema!=='MANTUL_V59_BACKUP_V1'||!backup.checkpoint||!backup.head)mantulV59Fail_('BACKUP_INVALID');
 const c=backup.checkpoint;
 for(const k of ['checkpointId','epoch','generation','generationId','digest','historyRoot','previousCheckpointId','previousCheckpointDigest'])
  if(c[k]!==w[k])mantulV59Fail_('BACKUP_WITNESS_MISMATCH');
 if(backup.head.generation!==w.generation||backup.head.generationId!==w.generationId||backup.head.digest!==w.digest)
  mantulV59Fail_('BACKUP_HEAD_MISMATCH');
 return true;
}
function mantulV59Recover_(backup,witnesses,quorum){
 const trusted=mantulV59Resolve_(witnesses,quorum);
 mantulV59ValidateBackup_(backup,trusted);
 return {accepted:true,checkpointId:trusted.checkpointId,epoch:trusted.epoch,
  generation:trusted.generation,usedBackupWitness:trusted.authority};
}
function mantulV59RecoverWithFallback_(primary,backup,witnesses,quorum){
 const trusted=mantulV59Resolve_(witnesses,quorum);
 if(primary){try{mantulV59ValidateBackup_(primary,trusted);return {accepted:true,source:'PRIMARY',checkpointId:trusted.checkpointId};}
  catch(e){if(!String(e.message||e).includes('BACKUP_INVALID'))throw e;}}
 mantulV59ValidateBackup_(backup,trusted);
 return {accepted:true,source:'BACKUP',checkpointId:trusted.checkpointId};
}
function testMantulRestoreV59WitnessDisasterRecovery(){
 let tests=0;const failures=[];const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const err=(f,c)=>{try{f();return false;}catch(e){return String(e&&e.message||e).includes('MANTUL_V59_'+c);}};
 const old=mantulV59Witness_('A',1,10,'D10'),newA=mantulV59Witness_('A',2,20,'D20','CP-10-1','D10'),
  newB=mantulV59Clone_(newA);newB.authority='B';
 const stale=mantulV59Clone_(old),backupOld=mantulV59Envelope_(old),backupNew=mantulV59Envelope_(newA);
 const quorum=[newA,newB];
 check('VALID_TWO_AUTHORITY_QUORUM_RESOLVES',()=>mantulV59Resolve_(quorum,2).epoch===2);
 check('MISSING_ALL_WITNESSES_FAILS_CLOSED',()=>err(()=>mantulV59Resolve_([],1),'TRUST_QUORUM_UNAVAILABLE'));
 check('ONE_OF_TWO_WITNESSES_BELOW_QUORUM_FAILS',()=>err(()=>mantulV59Resolve_([newA],2),'TRUST_QUORUM_UNAVAILABLE'));
 check('CORRUPT_WITNESS_IGNORED_WHEN_QUORUM_REMAINS',()=>{const bad=mantulV59Clone_(newA);bad.digest='';return mantulV59Resolve_([bad,newA,newB],2).epoch===2;});
 check('CORRUPT_WITNESS_CANNOT_SATISFY_QUORUM',()=>{const bad=mantulV59Clone_(newA);bad.digest='';return err(()=>mantulV59Resolve_([bad,newB],2),'TRUST_QUORUM_UNAVAILABLE');});
 check('DUPLICATE_AUTHORITY_REJECTED',()=>err(()=>mantulV59Resolve_([newA,mantulV59Clone_(newA)],2),'DUPLICATE_AUTHORITY'));
 check('SAME_EPOCH_CONFLICT_REJECTED',()=>{const fork=mantulV59Clone_(newB);fork.authority='C';fork.digest='FORK';return err(()=>mantulV59Resolve_([newA,newB,fork],2),'SAME_EPOCH_CONFLICT');});
 check('SAME_EPOCH_CHECKPOINT_ID_CONFLICT_REJECTED',()=>{const fork=mantulV59Clone_(newB);fork.authority='C';fork.checkpointId='OTHER';return err(()=>mantulV59Resolve_([newA,newB,fork],2),'SAME_EPOCH_CONFLICT');});
 check('OLDER_WITNESS_DOES_NOT_OVERRIDE_HIGH_WATER',()=>mantulV59Resolve_([old,newA,newB],2).epoch===2);
 check('BACKUP_MATCHING_TRUSTED_WITNESS_ACCEPTED',()=>mantulV59Recover_(backupNew,quorum,2).accepted===true);
 check('STALE_BACKUP_REJECTED_AGAINST_NEWER_WITNESS',()=>err(()=>mantulV59Recover_(backupOld,quorum,2),'BACKUP_WITNESS_MISMATCH'));
 check('BACKUP_DIGEST_CORRUPTION_REJECTED',()=>{const b=mantulV59Clone_(backupNew);b.checkpoint.digest='BAD';return err(()=>mantulV59Recover_(b,quorum,2),'BACKUP_WITNESS_MISMATCH');});
 check('BACKUP_EPOCH_CORRUPTION_REJECTED',()=>{const b=mantulV59Clone_(backupNew);b.checkpoint.epoch=1;return err(()=>mantulV59Recover_(b,quorum,2),'BACKUP_WITNESS_MISMATCH');});
 check('BACKUP_HEAD_IDENTITY_CORRUPTION_REJECTED',()=>{const b=mantulV59Clone_(backupNew);b.head.generationId='OTHER';return err(()=>mantulV59Recover_(b,quorum,2),'BACKUP_HEAD_MISMATCH');});
 check('BACKUP_MISSING_CHECKPOINT_FAILS',()=>err(()=>mantulV59Recover_({schema:'MANTUL_V59_BACKUP_V1'},quorum,2),'BACKUP_INVALID'));
 check('NO_TRUSTED_ANCHOR_NEVER_ACCEPTS_SELF_ASSERTED_BACKUP',()=>err(()=>mantulV59Recover_(backupOld,[],1),'TRUST_QUORUM_UNAVAILABLE'));
 check('BACKUP_WITNESS_CAN_RECOVER_WHEN_PRIMARY_MISSING',()=>mantulV59RecoverWithFallback_(null,backupNew,quorum,2).source==='BACKUP');
 check('PRIMARY_PREFERRED_WHEN_VALID',()=>mantulV59RecoverWithFallback_(backupNew,backupNew,quorum,2).source==='PRIMARY');
 check('FALLBACK_BACKUP_CANNOT_ROLL_BACK_HIGH_WATER',()=>err(()=>mantulV59RecoverWithFallback_(null,backupOld,quorum,2),'BACKUP_WITNESS_MISMATCH'));
 check('FALLBACK_REQUIRES_QUORUM',()=>err(()=>mantulV59RecoverWithFallback_(null,backupNew,[newA],2),'TRUST_QUORUM_UNAVAILABLE'));
 check('STALE_WITNESS_ALONE_CANNOT_AUTHORIZE_OLD_BACKUP',()=>{const newer=mantulV59Witness_('C',3,30,'D30','CP-20-2','D20');return err(()=>mantulV59Recover_(backupNew,[newA,newB,newer],2),'LATEST_WITNESS_QUORUM_UNAVAILABLE');});
 check('LATEST_EPOCH_WITHOUT_QUORUM_FAILS_CLOSED',()=>{const c=mantulV59Witness_('C',3,30,'D30','CP-20-2','D20');return err(()=>mantulV59Resolve_([newA,newB,c],2),'LATEST_WITNESS_QUORUM_UNAVAILABLE');});
 check('CONFLICTING_EPOCHS_FAIL_REGARDLESS_OF_ORDER',()=>{const f=mantulV59Clone_(newB);f.digest='X';return err(()=>mantulV59Resolve_([f,newA],2),'SAME_EPOCH_CONFLICT');});
 check('ORDERING_DOES_NOT_CHANGE_RESOLUTION',()=>mantulV59Resolve_([newB,old,newA],2).checkpointId===mantulV59Resolve_([old,newA,newB],2).checkpointId);
 check('QUORUM_ONE_ACCEPTS_SINGLE_AUTHORITY_POLICY',()=>mantulV59Resolve_([newA],1).authority==='A');
 check('QUORUM_ZERO_IS_INVALID',()=>err(()=>mantulV59Resolve_([newA],0),'TRUST_POLICY_INVALID'));
 check('WITNESS_SCHEMA_CORRUPTION_FAILS_CLOSED',()=>{const b=mantulV59Clone_(newA);b.schema='BAD';return err(()=>mantulV59Resolve_([b],1),'TRUST_QUORUM_UNAVAILABLE');});
 check('RECOVERY_IS_READ_ONLY',()=>{const before=JSON.stringify(backupNew),w=JSON.stringify(quorum);mantulV59Recover_(backupNew,quorum,2);return JSON.stringify(backupNew)===before&&JSON.stringify(quorum)===w;});
 check('FALLBACK_IS_READ_ONLY',()=>{const before=JSON.stringify(backupNew);mantulV59RecoverWithFallback_(null,backupNew,quorum,2);return JSON.stringify(backupNew)===before;});
 check('WITNESS_CHAIN_VALIDATES_PRIOR_CHECKPOINT_DIGEST',()=>{const a=mantulV59Clone_(newA),b=mantulV59Clone_(newB);a.previousCheckpointDigest='BAD';b.previousCheckpointDigest='BAD';return err(()=>mantulV59Resolve_([old,a,b],2),'WITNESS_CHAIN_BROKEN');});
 check('WITNESS_CHAIN_PREVIOUS_LINK_IS_BOUND',()=>{const wrong=mantulV59Clone_(newA),wrongB=mantulV59Clone_(newB);wrong.previousCheckpointId='OTHER';wrongB.previousCheckpointId='OTHER';return err(()=>mantulV59Resolve_([old,wrong,wrongB],2),'WITNESS_CHAIN_BROKEN');});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V59_WITNESS_LOSS_CORRUPTION_DISASTER_RECOVERY',
  runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,spreadsheetAccessed:false,scriptPropertiesAccessed:false,
  realLockAccessed:false,realSinkCreated:false,productionAccessed:false,backupAccessed:false,
  deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
  productionRestoreReady:false,exactlyOnceClaimed:false,
  message:failures.length===0?'V59 witness disaster recovery fake contract passed.':'V59 fake contract failed.'};
}
