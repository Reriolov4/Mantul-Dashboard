function mantulRestoreV51Audit_(state,effects){
 const s=JSON.parse(JSON.stringify(state)),e=JSON.parse(JSON.stringify(effects));
 const id=s&&{operationId:s.operationId,batchId:s.batchId,eventId:s.eventId};
 const valid=!!(id&&id.operationId&&id.batchId&&id.eventId);
 if(!valid||!Array.isArray(e))return {classification:'AMBIGUOUS_STOP',reason:'MALFORMED_INPUT',mutated:false,writes:0,acks:0};
 const matches=e.filter(x=>x&&x.operationId===id.operationId&&x.batchId===id.batchId&&x.eventId===id.eventId);
 const foreign=e.filter(x=>!x||x.operationId!==id.operationId||x.batchId!==id.batchId||x.eventId!==id.eventId);
 const same=x=>!!(x&&x.operationId===id.operationId&&x.batchId===id.batchId&&x.eventId===id.eventId);
 const stop=reason=>({classification:'AMBIGUOUS_STOP',reason,matchingEffects:matches.length,foreignEffects:foreign.length,mutated:false,writes:0,acks:0});
 if(foreign.length)return stop('FOREIGN_EFFECT_EVIDENCE');
 if(matches.length>1)return stop('DUPLICATE_EFFECT_EVIDENCE');
 if(s.receipt&&!same(s.receipt))return stop('RECEIPT_IDENTITY_CONFLICT');
 if(s.terminalReceipt&&!same(s.terminalReceipt))return stop('TERMINAL_RECEIPT_IDENTITY_CONFLICT');
 if(s.ackObservation&&s.ackObservation.eventId!==id.eventId)return stop('ACK_IDENTITY_CONFLICT');
 if(s.receipt&&(!Number.isSafeInteger(s.receipt.revision)||s.receipt.revision<1))return stop('RECEIPT_REVISION_INVALID');
 if(s.terminalReceipt&&(!Number.isSafeInteger(s.terminalReceipt.ackRevision)||s.terminalReceipt.ackRevision<1))return stop('TERMINAL_REVISION_INVALID');
 if(s.phase==='ACK_PERSISTED'){
  if(matches.length!==1||!s.receipt||!s.terminalReceipt||!s.ackObservation)return stop('ACK_PERSISTED_EVIDENCE_INCOMPLETE');
  if(s.terminalReceipt.ackRevision!==s.revision||s.ackObservation.receiptRevision!==s.receipt.revision)return stop('ACK_REVISION_CHAIN_CONFLICT');
  if(s.terminalReceipt.ackRevision<=s.receipt.revision)return stop('ACK_REVISION_NOT_AFTER_RECEIPT');
  if(s.activeBatch!==null)return stop('TERMINAL_STATE_ACTIVE_BATCH_NOT_CLEARED');
  return {classification:'CONSISTENT_COMPLETE',reason:'ALL_EVIDENCE_MATCHES',matchingEffects:1,foreignEffects:0,mutated:false,writes:0,acks:0};
 }
 if(s.terminalReceipt||s.ackObservation)return stop('TERMINAL_OR_ACK_EVIDENCE_WITH_NONTERMINAL_PHASE');
 if(s.phase==='WRITE_APPLIED'){
  if(matches.length!==1||!s.receipt)return stop('WRITE_APPLIED_EVIDENCE_INCOMPLETE');
  if(s.receipt.effectCount!==1)return stop('RECEIPT_EFFECT_COUNT_CONFLICT');
  return {classification:'CONSISTENT_PENDING_ACK',reason:'EFFECT_RECEIPT_MATCH_ACK_NOT_OBSERVED',matchingEffects:1,foreignEffects:0,mutated:false,writes:0,acks:0};
 }
 if(s.phase==='COMMIT_INTENT'){
  if(matches.length||s.receipt)return stop('COMMIT_INTENT_CONTRADICTS_WRITE_EVIDENCE');
  return {classification:'CONSISTENT_NO_EFFECT_AMBIGUOUS',reason:'NO_EFFECT_EVIDENCE_RETRY_NOT_AUTHORIZED',matchingEffects:0,foreignEffects:0,mutated:false,writes:0,acks:0};
 }
 return stop('UNRECOGNIZED_PHASE');
}
function mantulRestoreV51Fixture_(){
 return {state:{revision:4,operationId:'OP-V51',batchId:'BATCH-V51',eventId:'EVENT-V51',phase:'ACK_PERSISTED',activeBatch:null,
 receipt:{operationId:'OP-V51',batchId:'BATCH-V51',eventId:'EVENT-V51',effectCount:1,revision:2},
 ackObservation:{eventId:'EVENT-V51',receiptRevision:2},
 terminalReceipt:{operationId:'OP-V51',batchId:'BATCH-V51',eventId:'EVENT-V51',ackRevision:4}},
 effects:[{operationId:'OP-V51',batchId:'BATCH-V51',eventId:'EVENT-V51'}]};
}
function testMantulRestoreV51ContradictoryEvidence(){
 let tests=0;const failures=[];const check=(n,f)=>{tests++;try{if(f()!==true)failures.push(n);}catch(e){failures.push(n+':'+String(e&&e.message||e));}};
 const fixture=()=>mantulRestoreV51Fixture_(),audit=x=>mantulRestoreV51Audit_(x.state,x.effects);
 const stopped=(x,reason)=>{const r=audit(x);return r.classification==='AMBIGUOUS_STOP'&&r.reason===reason&&r.mutated===false&&r.writes===0&&r.acks===0;};
 check('MATCHING_TERMINAL_RECEIPT_ACK_AND_SINGLE_EFFECT_COMPLETE',()=>audit(fixture()).classification==='CONSISTENT_COMPLETE');
 check('MISSING_EFFECT_WITH_ACK_PERSISTED_STOPS',()=>{const x=fixture();x.effects=[];return stopped(x,'ACK_PERSISTED_EVIDENCE_INCOMPLETE');});
 check('DUPLICATE_EFFECT_EVIDENCE_STOPS',()=>{const x=fixture();x.effects.push({...x.effects[0]});return stopped(x,'DUPLICATE_EFFECT_EVIDENCE');});
 check('FOREIGN_OPERATION_BATCH_OR_EVENT_EFFECT_STOPS',()=>{const x=fixture();x.effects.push({operationId:'OTHER',batchId:x.state.batchId,eventId:x.state.eventId});return stopped(x,'FOREIGN_EFFECT_EVIDENCE');});
 check('RECEIPT_IDENTITY_CONFLICT_STOPS',()=>{const x=fixture();x.state.receipt.eventId='OTHER';return stopped(x,'RECEIPT_IDENTITY_CONFLICT');});
 check('TERMINAL_RECEIPT_IDENTITY_CONFLICT_STOPS',()=>{const x=fixture();x.state.terminalReceipt.batchId='OTHER';return stopped(x,'TERMINAL_RECEIPT_IDENTITY_CONFLICT');});
 check('ACK_EVENT_ID_CONFLICT_STOPS',()=>{const x=fixture();x.state.ackObservation.eventId='OTHER';return stopped(x,'ACK_IDENTITY_CONFLICT');});
 check('ACK_REVISION_CHAIN_CONFLICT_STOPS',()=>{const x=fixture();x.state.terminalReceipt.ackRevision=3;return stopped(x,'ACK_REVISION_CHAIN_CONFLICT');});
 check('ACK_PERSISTED_WITH_ACTIVE_BATCH_STOPS',()=>{const x=fixture();x.state.activeBatch={batchId:'BATCH-V51'};return stopped(x,'TERMINAL_STATE_ACTIVE_BATCH_NOT_CLEARED');});
 check('ACK_PERSISTED_WITHOUT_TERMINAL_RECEIPT_STOPS',()=>{const x=fixture();x.state.terminalReceipt=null;return stopped(x,'ACK_PERSISTED_EVIDENCE_INCOMPLETE');});
 check('WRITE_APPLIED_WITH_MATCHING_RECEIPT_IS_PENDING_ACK',()=>{const x=fixture();x.state.phase='WRITE_APPLIED';x.state.terminalReceipt=null;x.state.ackObservation=null;x.state.activeBatch={batchId:'BATCH-V51'};x.state.revision=2;const r=audit(x);return r.classification==='CONSISTENT_PENDING_ACK'&&r.writes===0&&r.acks===0;});
 check('WRITE_APPLIED_WITHOUT_EFFECT_STOPS',()=>{const x=fixture();x.state.phase='WRITE_APPLIED';x.state.terminalReceipt=null;x.state.ackObservation=null;x.effects=[];return stopped(x,'WRITE_APPLIED_EVIDENCE_INCOMPLETE');});
 check('COMMIT_INTENT_WITH_EFFECT_EVIDENCE_STOPS',()=>{const x=fixture();x.state.phase='COMMIT_INTENT';x.state.terminalReceipt=null;x.state.ackObservation=null;x.state.receipt=null;x.state.activeBatch={batchId:'BATCH-V51'};return stopped(x,'COMMIT_INTENT_CONTRADICTS_WRITE_EVIDENCE');});
 check('COMMIT_INTENT_WITH_NO_EFFECT_REMAINS_AMBIGUOUS_NO_RETRY',()=>{const x=fixture();x.state.phase='COMMIT_INTENT';x.state.terminalReceipt=null;x.state.ackObservation=null;x.state.receipt=null;x.state.activeBatch={batchId:'BATCH-V51'};x.effects=[];const r=audit(x);return r.classification==='CONSISTENT_NO_EFFECT_AMBIGUOUS'&&r.writes===0&&r.acks===0;});
 check('INVALID_RECEIPT_REVISION_STOPS',()=>{const x=fixture();x.state.receipt.revision=0;return stopped(x,'RECEIPT_REVISION_INVALID');});
 check('READ_ONLY_AUDIT_DOES_NOT_MUTATE_INPUTS',()=>{const x=fixture(),before=JSON.stringify(x);audit(x);return JSON.stringify(x)===before;});
 check('UNKNOWN_PHASE_FAILS_CLOSED',()=>{const x=fixture();x.state.phase='MYSTERY';x.state.terminalReceipt=null;x.state.ackObservation=null;return stopped(x,'UNRECOGNIZED_PHASE');});
 return {ok:failures.length===0,testOnly:true,tests,failures,contractKind:'V51_CONTRADICTORY_EVIDENCE_READ_ONLY_AUDIT',classificationOnly:true,
 realSinkAppendAttempted:false,operationalCoordinatorModified:false,runtimeAdapterInvoked:false,appsScriptServicesAccessed:false,
 spreadsheetAccessed:false,scriptPropertiesAccessed:false,realLockAccessed:false,realSinkCreated:false,productionAccessed:false,
 backupAccessed:false,deployment:false,phase5Allowed:false,phase6Allowed:false,operationalIntegrationAuthorized:false,
 productionRestoreReady:false,exactlyOnceClaimed:false,
 message:failures.length===0?'V51 contradictory evidence audit passed using immutable input snapshots and read-only classification only.':'V51 contradictory evidence audit failed.'};
}