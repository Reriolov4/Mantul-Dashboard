/**
 * MANTUL RESTORE — STAGE 4 CANDIDATE A
 * Isolated project only. No sink is provisioned by this file.
 *
 * Candidate A keeps the same-project ScriptLock across authoritative precheck,
 * append, flush and exact direct-row read-back. It removes the second full-ledger
 * EVENT_ID scan after append. It does not provide a Sheets unique constraint or
 * protection from manual/out-of-project writers.
 */
const MANTUL_AUDIT_RT4_SCRIPT_ID_ = '1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC';
const MANTUL_AUDIT_RT4_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A_SINK_ID';
const MANTUL_AUDIT_RT4_SHEET_ = 'AUDIT_EVENTS';
const MANTUL_AUDIT_RT4_HEADERS_ = ['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];

function mantulAuditRT4Fail_(code) { throw new Error('MANTUL_AUDIT_RT4_' + code); }
function mantulAuditRT4Guard_() {
  if (ScriptApp.getScriptId() !== MANTUL_AUDIT_RT4_SCRIPT_ID_) mantulAuditRT4Fail_('WRONG_SCRIPT_PROJECT');
}

/** One authoritative precheck scan. Matching rows are expanded to full envelopes. */
function mantulAuditRT4Find_(sh,eventId) {
  const lastStart=Date.now(),last=sh.getLastRow(),getLastRowMs=Date.now()-lastStart,matches=[];
  if(last<2) return {matches:matches,rowsScanned:0,lastRow:last,
    getLastRowMs:getLastRowMs,idReadMs:0,matchReadMs:0};
  const idStart=Date.now(),ids=sh.getRange(2,1,last-1,1).getValues(),idReadMs=Date.now()-idStart;
  let matchReadMs=0;
  for(let i=0;i<ids.length;i++) {
    if(String(ids[i][0])===eventId) {
      const matchStart=Date.now();
      matches.push({row:i+2,values:sh.getRange(i+2,1,1,7).getValues()[0]});
      matchReadMs+=Date.now()-matchStart;
    }
  }
  return {matches:matches,rowsScanned:ids.length,lastRow:last,
    getLastRowMs:getLastRowMs,idReadMs:idReadMs,matchReadMs:matchReadMs};
}
function mantulAuditRT4ExactValues_(values,expected) {
  const row=mantulAuditRT2Row_(expected)[0];
  if(!values || values.length!==7) return false;
  for(let i=0;i<7;i++) {
    if(i===5) { if(Number(values[i])!==Number(row[i])) return false; }
    else if(String(values[i])!==String(row[i])) return false;
  }
  return true;
}
function mantulAuditRT4Classify_(matches,expected) {
  if(matches.length>1) return {status:'DUPLICATE_EVENT_ID',acknowledged:false,matchCount:matches.length};
  if(matches.length===1) return mantulAuditRT4ExactValues_(matches[0].values,expected)
    ? {status:'ALREADY_RECORDED_EXACT',acknowledged:true,matchCount:1}
    : {status:'EVENT_ID_PAYLOAD_CONFLICT',acknowledged:false,matchCount:1};
  return null;
}

/**
 * Dependency-injected transaction core. getSheet() and schema/open setup run
 * before ScriptLock. All duplicate decision + append + flush + direct read-back
 * remain inside the same lock. Dependencies make the contract fake-testable.
 */
function mantulAuditRT4AppendWithDeps_(deps,event,options) {
  if(!deps || typeof deps.getSheet!=='function' || typeof deps.lockFactory!=='function' ||
     typeof deps.flush!=='function') mantulAuditRT4Fail_('DEPENDENCIES_INVALID');
  const expected=mantulAuditRT2Validate_(event),o=options||{};
  if((o.faultAfterFlush || o.lockTimeoutMs!==undefined) && o.testOnly!==true)
    mantulAuditRT4Fail_('TEST_CONTROL_NOT_ALLOWED');

  // Resolve/open/validate immutable sink setup before acquiring project lock.
  let sh;
  try { sh=deps.getSheet(); }
  catch(err) { return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,appendAttempted:false,
    error:String(err&&err.message||err),spreadsheetIo:true,lockHoldMs:0}; }
  if(!sh || typeof sh.getLastRow!=='function' || typeof sh.getRange!=='function')
    return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,appendAttempted:false,
      error:'SHEET_HANDLE_INVALID',spreadsheetIo:true,lockHoldMs:0};

  const started=Date.now(),lock=deps.lockFactory();
  if(!lock || typeof lock.tryLock!=='function' || typeof lock.releaseLock!=='function')
    return {status:'LOCK_UNAVAILABLE',acknowledged:false,appendAttempted:false,spreadsheetIo:false,lockHoldMs:0};
  const timeout=Number.isSafeInteger(o.lockTimeoutMs)?Math.max(1,Math.min(15000,o.lockTimeoutMs)):15000;
  if(!lock.tryLock(timeout)) return {status:'LOCK_UNAVAILABLE',acknowledged:false,
    lockWaitMs:Date.now()-started,lockHoldMs:0,spreadsheetIo:false,appendAttempted:false};

  const acquired=Date.now();
  let attempted=false,lookupMs=0,writeVerifyMs=0,rowsScanned=0,appendRow=null;
  let precheckMetrics={getLastRowMs:0,idReadMs:0,matchReadMs:0};
  let setValuesMs=0,flushMs=0,directReadbackMs=0;
  try {
    const lookupStart=Date.now(),pre=mantulAuditRT4Find_(sh,expected.envelope.eventId);
    lookupMs=Date.now()-lookupStart;rowsScanned+=pre.rowsScanned;
    precheckMetrics={getLastRowMs:pre.getLastRowMs,idReadMs:pre.idReadMs,matchReadMs:pre.matchReadMs};
    const classified=mantulAuditRT4Classify_(pre.matches,expected);
    if(classified) return Object.assign(classified,{lockWaitMs:acquired-started,
      lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,writeVerifyMs:0,rowsScanned:rowsScanned,
      precheckMetrics:precheckMetrics,setValuesMs:0,flushMs:0,directReadbackMs:0,
      appendAttempted:false,spreadsheetIo:true});

    // Reuse the authoritative precheck's lastRow snapshot; do not issue a second getLastRow().
    appendRow=pre.lastRow+1;
    attempted=true;
    const setStart=Date.now();
    sh.getRange(appendRow,1,1,7).setValues(mantulAuditRT2Row_(expected));
    setValuesMs=Date.now()-setStart;
    const flushStart=Date.now();
    deps.flush();
    flushMs=Date.now()-flushStart;
    if(o.faultAfterFlush) throw new Error('INJECTED_AFTER_FLUSH_BEFORE_READBACK');

    // Critical optimization: exact direct-row read-back, never a second ledger scan.
    const readbackStart=Date.now();
    const saved=sh.getRange(appendRow,1,1,7).getValues()[0];
    directReadbackMs=Date.now()-readbackStart;
    writeVerifyMs=Date.now()-setStart;
    if(mantulAuditRT4ExactValues_(saved,expected)) return {
      status:'ACKNOWLEDGED',acknowledged:true,matchCount:1,row:appendRow,
      lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,
      writeVerifyMs:writeVerifyMs,rowsScanned:rowsScanned,precheckMetrics:precheckMetrics,
      setValuesMs:setValuesMs,flushMs:flushMs,directReadbackMs:directReadbackMs,
      appendAttempted:true,spreadsheetIo:true
    };
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,matchCount:0,row:appendRow,
      lockWaitMs:acquired-started,lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,
      writeVerifyMs:writeVerifyMs,rowsScanned:rowsScanned,precheckMetrics:precheckMetrics,
      setValuesMs:setValuesMs,flushMs:flushMs,directReadbackMs:directReadbackMs,
      appendAttempted:true,spreadsheetIo:true};
  } catch(err) {
    writeVerifyMs=setValuesMs+flushMs+directReadbackMs;
    return {status:attempted?'OUTCOME_UNKNOWN':'RECONCILIATION_UNAVAILABLE',acknowledged:false,
      error:String(err&&err.message||err),row:appendRow,lockWaitMs:acquired-started,
      lockHoldMs:Date.now()-acquired,lookupMs:lookupMs,writeVerifyMs:writeVerifyMs,
      rowsScanned:rowsScanned,precheckMetrics:precheckMetrics,setValuesMs:setValuesMs,
      flushMs:flushMs,directReadbackMs:directReadbackMs,
      appendAttempted:attempted,spreadsheetIo:true};
  } finally { lock.releaseLock(); }
}

/**
 * Runtime wrapper intentionally fails closed until a NEW Stage 4 sink ID is
 * provisioned in this isolated project. No sink creation or spreadsheet write
 * is performed by this entrypoint.
 */
function appendMantulRestoreAuditCandidateAStage4(event) {
  mantulAuditRT4Guard_();
  const id=PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_RT4_PROP_);
  if(!id || !/^[-A-Za-z0-9_]{20,}$/.test(id))
    return {status:'SINK_NOT_CONFIGURED',acknowledged:false,testOnly:true,appendAttempted:false,
      productionAccess:false,backupAccess:false,gateAccess:false,factAccess:false,restoreWriterAccess:false,
      triggerAccess:false,deployment:false,productionMutation:false};

  const deps={
    getSheet:function(){
      const ss=SpreadsheetApp.openById(id);
      if(String(ss.getId())!==String(id)) mantulAuditRT4Fail_('SPREADSHEET_ID_MISMATCH');
      const tabs=ss.getSheets();
      if(tabs.length!==1 || tabs[0].getName()!==MANTUL_AUDIT_RT4_SHEET_)
        mantulAuditRT4Fail_('SHEET_LAYOUT_MISMATCH');
      const sh=tabs[0],headers=sh.getRange(1,1,1,7).getDisplayValues()[0];
      if(JSON.stringify(headers)!==JSON.stringify(MANTUL_AUDIT_RT4_HEADERS_))
        mantulAuditRT4Fail_('HEADER_MISMATCH');
      return sh;
    },
    lockFactory:function(){return LockService.getScriptLock();},
    flush:function(){SpreadsheetApp.flush();}
  };
  return mantulAuditRT4AppendWithDeps_(deps,event,null);
}

/** Fake-only contract suite: no SpreadsheetApp, PropertiesService, or real LockService. */
function testMantulRestoreAuditCandidateAContractsStage4() {
  mantulAuditRT4Guard_();
  let tests=0,failures=[];
  function check(name,condition,detail) {
    tests++;if(!condition)failures.push({name:name,detail:detail||null});
  }
  function makeFake(rows) {
    const state={rows:rows||[],scanCalls:0,directReads:0,appendRows:[],lockHeld:false,
      getSheetCalls:0,flushCalls:0,getLastRowCalls:0,readDuringLock:[],failDirectRead:false};
    const sh={
      getLastRow:function(){state.getLastRowCalls++;return state.rows.length+1;},
      getRange:function(row,col,numRows,numCols){
        return {
          getValues:function(){
            if(row===2 && col===1 && numCols===1) {
              state.scanCalls++;
              return state.rows.map(r=>[r[0]]);
            }
            if(numRows===1 && numCols===7) {
              state.directReads++;
              state.readDuringLock.push(state.lockHeld);
              if(state.failDirectRead) throw new Error('INJECTED_DIRECT_READ_FAILURE');
              return [state.rows[row-2].slice()];
            }
            throw new Error('UNEXPECTED_FAKE_RANGE_READ');
          },
          setValues:function(values){
            if(!state.lockHeld) throw new Error('APPEND_WITHOUT_LOCK');
            if(row!==state.rows.length+2 || col!==1 || numRows!==1 || numCols!==7)
              throw new Error('APPEND_ROW_CAPTURE_MISMATCH');
            state.appendRows.push(row);state.rows.push(values[0].slice());
          },
          getDisplayValues:function(){return [[]];}
        };
      }
    };
    const deps={
      getSheet:function(){state.getSheetCalls++;check('setup_before_lock',!state.lockHeld);return sh;},
      lockFactory:function(){return {
        tryLock:function(){state.lockHeld=true;return true;},
        releaseLock:function(){state.lockHeld=false;}
      };},
      flush:function(){if(!state.lockHeld)throw new Error('FLUSH_WITHOUT_LOCK');state.flushCalls++;}
    };
    return {state:state,deps:deps};
  }
  function event(id,revision) {
    return mantulAuditRT2Build_({operationId:id,sequence:1,eventType:'STAGE4_CANDIDATE_A_TEST',
      actor:'candidate-a@invalid.local',occurredAt:1700000000000,
      payload:{synthetic:true,revision:revision}});
  }

  const fresh=makeFake([]),e1=event('RT4_FIRST',1),first=mantulAuditRT4AppendWithDeps_(fresh.deps,e1,null);
  check('first_append_acknowledged',first.status==='ACKNOWLEDGED'&&first.appendAttempted);
  check('append_row_captured',first.row===2&&fresh.state.appendRows[0]===2);
  check('empty_ledger_skips_unneeded_scan',fresh.state.scanCalls===0&&first.rowsScanned===0);
  check('single_last_row_read_reused_for_append',fresh.state.getLastRowCalls===1);
  check('granular_timing_fields_present',first.precheckMetrics&&
    Number.isFinite(first.precheckMetrics.getLastRowMs)&&Number.isFinite(first.setValuesMs)&&
    Number.isFinite(first.flushMs)&&Number.isFinite(first.directReadbackMs));

  // A non-empty ledger with no matching ID must perform exactly one precheck scan.
  const seeded=makeFake([mantulAuditRT2Row_(event('RT4_EXISTING',1))[0]]);
  const seededAppend=mantulAuditRT4AppendWithDeps_(seeded.deps,event('RT4_NEW',1),null);
  check('one_precheck_scan_for_nonempty_ledger',seededAppend.status==='ACKNOWLEDGED'&&
    seeded.state.scanCalls===1&&seededAppend.rowsScanned===1&&seeded.state.rows.length===2);
  check('nonempty_append_uses_single_last_row_read',seeded.state.getLastRowCalls===1);
  check('direct_row_readback_inside_lock',fresh.state.directReads===1&&fresh.state.readDuringLock[0]===true);
  check('flush_inside_lock',fresh.state.flushCalls===1);

  const replay=mantulAuditRT4AppendWithDeps_(fresh.deps,e1,null);
  check('exact_replay_no_append',replay.status==='ALREADY_RECORDED_EXACT'&&!replay.appendAttempted&&fresh.state.rows.length===1);
  const conflict=mantulAuditRT4AppendWithDeps_(fresh.deps,event('RT4_FIRST',2),null);
  check('same_id_payload_conflict',conflict.status==='EVENT_ID_PAYLOAD_CONFLICT'&&!conflict.appendAttempted);
  const duplicateRows=makeFake([fresh.state.rows[0],fresh.state.rows[0]]);
  const duplicate=mantulAuditRT4AppendWithDeps_(duplicateRows.deps,e1,null);
  check('duplicate_precheck_fails_closed',duplicate.status==='DUPLICATE_EVENT_ID'&&!duplicate.appendAttempted);

  const ambiguous=makeFake([]),e2=event('RT4_AMBIGUOUS',1);
  const uncertain=mantulAuditRT4AppendWithDeps_(ambiguous.deps,e2,{testOnly:true,faultAfterFlush:true});
  check('ambiguous_after_flush_unknown',uncertain.status==='OUTCOME_UNKNOWN'&&uncertain.appendAttempted);
  const reconciled=mantulAuditRT4AppendWithDeps_(ambiguous.deps,e2,null);
  check('later_reconciliation_exact',reconciled.status==='ALREADY_RECORDED_EXACT'&&!reconciled.appendAttempted);
  check('ambiguous_path_did_not_blind_retry',ambiguous.state.rows.length===1&&ambiguous.state.appendRows.length===1);

  const badRead=makeFake([]),e3=event('RT4_READBACK_FAIL',1);
  badRead.state.failDirectRead=true;
  const readUnknown=mantulAuditRT4AppendWithDeps_(badRead.deps,e3,null);
  check('direct_readback_failure_unknown',readUnknown.status==='OUTCOME_UNKNOWN'&&readUnknown.appendAttempted);

  const result={ok:failures.length===0,testOnly:true,phase:'CANDIDATE_A_FAKE_CONTRACTS',
    tests:tests,failures:failures,
    realSpreadsheetAccess:false,realLockAccess:false,scriptPropertiesAccess:false,
    sinkCreated:false,productionAccess:false,backupAccess:false,gateAccess:false,factAccess:false,
    restoreWriterAccess:false,triggerAccess:false,deployment:false,productionMutation:false,
    exactlyOnceClaimed:false,
    note:'Fake dependency contracts only. This does not test real Apps Script ScriptLock or Spreadsheet latency.'};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A CONTRACTS: '+JSON.stringify(result));
  return result;
}
