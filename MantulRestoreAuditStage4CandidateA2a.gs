/**
 * MANTUL RESTORE — STAGE 4 CANDIDATE A2a
 * Isolated project only. Single-request append-response prototype.
 *
 * This file does not enable Advanced Sheets Service and does not provision a sink.
 * Runtime wrapper is pinned to a distinct A2a Script Property and deny-lists all
 * existing production/backup/legacy/Stage 2/Stage 3/Candidate A sink IDs.
 *
 * Correctness boundary: same-project ScriptLock covers authoritative precheck,
 * values.append request, and exact validation of updates.updatedData.
 * An exception after dispatch is OUTCOME_UNKNOWN; never blind retry.
 */
const MANTUL_AUDIT_RT4A2A_SCRIPT_ID_ = '1LUz0g6rrtRZYE5ILCuaJU1urwSTZ8w8GMNNpU-S7kmxa0Bs15VLIdAFC';
const MANTUL_AUDIT_RT4A2A_PROP_ = 'MANTUL_RESTORE_STAGE4_CANDIDATE_A2A_SINK_ID';
const MANTUL_AUDIT_RT4A2A_SHEET_ = 'AUDIT_EVENTS';
const MANTUL_AUDIT_RT4A2A_RANGE_ = 'AUDIT_EVENTS!A:G';
const MANTUL_AUDIT_RT4A2A_HEADERS_ = ['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];
const MANTUL_AUDIT_RT4A2A_DENY_IDS_ = [
  '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI',
  '1BApcfvhtXTbnkzi_FYvx-bO5GUz4c_EDoHBrx4DQiKc',
  '1gMcbmBN69U7LgDugOU5h8qNtYC1t6gmk54YV3rrAA',
  '1XJCOcDlpaQIYP8OWldGhRK86wR3PqZ6w09Lm_bD82Mw',
  '1DWTnK9_PI5DRewWdYOHNJpLEGDAsrW61yq1O7FubH5w',
  '1ywlljeW8knLnAK0bd-SAJZ0WZjDdBDufun6VeMKyB2k'
];

function mantulAuditRT4A2aFail_(code) {
  throw new Error('MANTUL_AUDIT_RT4A2A_' + code);
}

function mantulAuditRT4A2aGuard_() {
  if (ScriptApp.getScriptId() !== MANTUL_AUDIT_RT4A2A_SCRIPT_ID_)
    mantulAuditRT4A2aFail_('WRONG_SCRIPT_PROJECT');
}

function mantulAuditRT4A2aParseRange_(range) {
  const m = String(range || '').match(/^(?:'AUDIT_EVENTS'|AUDIT_EVENTS)!\$?A\$?(\d+):\$?G\$?(\d+)$/);
  if (!m) return null;
  return {startRow:Number(m[1]),endRow:Number(m[2])};
}

/**
 * AppendValuesResponse includes spreadsheetId. The validator compares it
 * with the wrapper-pinned context ID, then verifies tableRange, updatedRange,
 * dimensions, and the exact returned seven-field envelope.
 */
function mantulAuditRT4A2aValidateResponse_(response, expected, priorLastRow, expectedSpreadsheetId) {
  if (!response || typeof response !== 'object') return {ok:false,reason:'RESPONSE_MISSING'};
  if (typeof response.spreadsheetId !== 'string' || !expectedSpreadsheetId ||
      response.spreadsheetId !== String(expectedSpreadsheetId))
    return {ok:false,reason:'SPREADSHEET_ID_MISMATCH'};
  const table = mantulAuditRT4A2aParseRange_(response.tableRange);
  const updates = response.updates;
  if (!table || table.startRow !== 1 || table.endRow !== priorLastRow)
    return {ok:false,reason:'TABLE_RANGE_MISMATCH'};
  if (!updates || typeof updates !== 'object') return {ok:false,reason:'UPDATES_MISSING'};
  const updated = mantulAuditRT4A2aParseRange_(updates.updatedRange);
  if (!updated || updated.startRow !== priorLastRow + 1 || updated.endRow !== priorLastRow + 1)
    return {ok:false,reason:'UPDATED_RANGE_MISMATCH'};
  if (typeof updates.updatedRows !== 'number' || !Number.isSafeInteger(updates.updatedRows) ||
      updates.updatedRows !== 1 || typeof updates.updatedColumns !== 'number' ||
      !Number.isSafeInteger(updates.updatedColumns) || updates.updatedColumns !== 7 ||
      typeof updates.updatedCells !== 'number' || !Number.isSafeInteger(updates.updatedCells) ||
      updates.updatedCells !== 7)
    return {ok:false,reason:'UPDATED_DIMENSIONS_MISMATCH'};
  const data = updates.updatedData;
  if (!data || data.range !== updates.updatedRange || data.majorDimension !== 'ROWS' ||
      !Array.isArray(data.values) || data.values.length !== 1 ||
      !Array.isArray(data.values[0]) || data.values[0].length !== 7)
    return {ok:false,reason:'UPDATED_DATA_SHAPE_MISMATCH'};
  const returnedRow = data.values[0];
  // UNFORMATTED_VALUE returns the event's text columns as strings and epoch as a number.
  // Reject coercible-but-wrong JSON types instead of normalizing them into a match.
  for (let i=0;i<returnedRow.length;i++) {
    if (i===5) {
      if (typeof returnedRow[i] !== 'number' || !Number.isFinite(returnedRow[i]))
        return {ok:false,reason:'UPDATED_DATA_ENVELOPE_MISMATCH'};
    } else if (typeof returnedRow[i] !== 'string') {
      return {ok:false,reason:'UPDATED_DATA_ENVELOPE_MISMATCH'};
    }
  }
  if (!mantulAuditRT4ExactValues_(returnedRow, expected))
    return {ok:false,reason:'UPDATED_DATA_ENVELOPE_MISMATCH'};
  return {ok:true,row:updated.startRow,updatedRange:updates.updatedRange,tableRange:response.tableRange};
}

/**
 * Dependency-injected transaction. Context/schema resolution happens before
 * lock. Precheck, append request, and response validation remain under lock.
 */
function mantulAuditRT4A2aAppendWithDeps_(deps, event) {
  if (!deps || typeof deps.getContext !== 'function' ||
      typeof deps.lockFactory !== 'function' || typeof deps.appendValues !== 'function')
    mantulAuditRT4A2aFail_('DEPENDENCIES_INVALID');

  const expected = mantulAuditRT2Validate_(event);
  let context;
  try { context = deps.getContext(); }
  catch (err) {
    return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,appendAttempted:false,
      error:String(err && err.message || err),spreadsheetIo:true,lockHoldMs:0,
      protectedBodyMs:0,lockReleaseMs:0,lockReleaseSucceeded:null};
  }
  if (!context || !context.sheet || typeof context.spreadsheetId !== 'string' ||
      !context.spreadsheetId || typeof context.sheet.getLastRow !== 'function' ||
      typeof context.sheet.getRange !== 'function')
    return {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,appendAttempted:false,
      error:'CONTEXT_INVALID',spreadsheetIo:true,lockHoldMs:0,
      protectedBodyMs:0,lockReleaseMs:0,lockReleaseSucceeded:null};

  const lockStarted = Date.now();
  let lock;
  try { lock = deps.lockFactory(); }
  catch (err) {
    return {status:'LOCK_UNAVAILABLE',acknowledged:false,appendAttempted:false,
      error:'LOCK_FACTORY_FAILED:'+String(err && err.message || err),spreadsheetIo:false,
      lockWaitMs:0,lockHoldMs:0,protectedBodyMs:0,lockReleaseMs:0,lockReleaseSucceeded:null};
  }
  if (!lock || typeof lock.tryLock !== 'function' || typeof lock.releaseLock !== 'function')
    return {status:'LOCK_UNAVAILABLE',acknowledged:false,appendAttempted:false,spreadsheetIo:false,
      lockHoldMs:0,protectedBodyMs:0,lockReleaseMs:0,lockReleaseSucceeded:null};
  let acquiredLock = false;
  try { acquiredLock = lock.tryLock(15000); }
  catch (err) {
    // A thrown tryLock has an ambiguous acquisition outcome. Best-effort
    // release before returning; never proceed to precheck or append.
    const waitMs = Date.now()-lockStarted;
    const releaseStarted = Date.now();
    let releaseError = null;
    try { lock.releaseLock(); }
    catch (releaseErr) { releaseError = String(releaseErr && releaseErr.message || releaseErr); }
    const releaseEnded = Date.now();
    const releaseMs = releaseEnded-releaseStarted;
    return {status:'LOCK_ACQUIRE_UNKNOWN',acknowledged:false,appendAttempted:false,
      error:'LOCK_ACQUIRE_EXCEPTION:'+String(err && err.message || err),
      lockWaitMs:waitMs,protectedBodyMs:0,lockReleaseMs:releaseMs,lockHoldMs:releaseMs,
      lockReleaseSucceeded:!releaseError,lockReleaseError:releaseError,spreadsheetIo:false};
  }
  if (!acquiredLock)
    return {status:'LOCK_UNAVAILABLE',acknowledged:false,appendAttempted:false,
      lockWaitMs:Date.now()-lockStarted,lockHoldMs:0,protectedBodyMs:0,
      lockReleaseMs:0,lockReleaseSucceeded:null,spreadsheetIo:false};

  const acquired = Date.now();
  let attempted = false, lookupMs = 0, rowsScanned = 0;
  let result = null, releaseStarted = 0, releaseEnded = 0, releaseError = null;
  try {
    const lookupStart = Date.now();
    const pre = mantulAuditRT4Find_(context.sheet, expected.envelope.eventId);
    lookupMs = Date.now() - lookupStart;
    rowsScanned = pre.rowsScanned;
    const classified = mantulAuditRT4Classify_(pre.matches, expected);
    if (classified) {
      result = Object.assign(classified,{
        lookupMs:lookupMs,rowsScanned:rowsScanned,appendAttempted:false,spreadsheetIo:true
      });
    } else {
      // Mark attempted before dispatch: any thrown API error is conservatively ambiguous.
      attempted = true;
      const request = {
        spreadsheetId:context.spreadsheetId,
        range:MANTUL_AUDIT_RT4A2A_RANGE_,
        requestBody:{majorDimension:'ROWS',values:mantulAuditRT2Row_(expected)},
        query:{
          valueInputOption:'RAW',
          insertDataOption:'INSERT_ROWS',
          includeValuesInResponse:true,
          responseValueRenderOption:'UNFORMATTED_VALUE',
          responseDateTimeRenderOption:'SERIAL_NUMBER'
        }
      };
      const response = deps.appendValues(request);
      const verified = mantulAuditRT4A2aValidateResponse_(response,expected,pre.lastRow,context.spreadsheetId);
      if (!verified.ok) {
        result = {
          status:'OUTCOME_UNKNOWN',acknowledged:false,appendAttempted:true,
          reason:verified.reason,lookupMs:lookupMs,rowsScanned:rowsScanned,
          spreadsheetIo:true,apiResponseVerified:false
        };
      } else {
        result = {
          status:'ACKNOWLEDGED',acknowledged:true,appendAttempted:true,matchCount:1,
          row:verified.row,updatedRange:verified.updatedRange,tableRange:verified.tableRange,
          lookupMs:lookupMs,rowsScanned:rowsScanned,spreadsheetIo:true,apiResponseVerified:true
        };
      }
    }
  } catch (err) {
    result = {status:attempted?'OUTCOME_UNKNOWN':'RECONCILIATION_UNAVAILABLE',acknowledged:false,
      appendAttempted:attempted,error:String(err && err.message || err),
      lookupMs:lookupMs,rowsScanned:rowsScanned,spreadsheetIo:true,apiResponseVerified:false};
  } finally {
    // Measure the full lock interval, including the releaseLock() call itself.
    releaseStarted = Date.now();
    try { lock.releaseLock(); }
    catch (err) { releaseError = String(err && err.message || err); }
    releaseEnded = Date.now();
  }

  result = result || {status:'RECONCILIATION_UNAVAILABLE',acknowledged:false,
    appendAttempted:attempted,spreadsheetIo:true};
  result.lockWaitMs = acquired-lockStarted;
  result.protectedBodyMs = releaseStarted-acquired;
  result.lockReleaseMs = releaseEnded-releaseStarted;
  result.lockHoldMs = releaseEnded-acquired;
  result.lockReleaseSucceeded = !releaseError;
  if (releaseError) result.lockReleaseError = releaseError;
  return result;
}

/**
 * Runtime wrapper. Requires a separately approved A2a sink property and an
 * already-enabled Advanced Sheets service. This code does not enable the service.
 */
function appendMantulRestoreAuditCandidateA2aStage4(event) {
  mantulAuditRT4A2aGuard_();
  const id = PropertiesService.getScriptProperties().getProperty(MANTUL_AUDIT_RT4A2A_PROP_);
  if (!id || !/^[-A-Za-z0-9_]{20,}$/.test(id) || MANTUL_AUDIT_RT4A2A_DENY_IDS_.indexOf(id) >= 0)
    return {status:'A2A_SINK_NOT_CONFIGURED_OR_DENIED',acknowledged:false,testOnly:true,
      appendAttempted:false,productionAccess:false,backupAccess:false,stage2SinkAccess:false,
      stage3SinkAccess:false,candidateASinkAccess:false,gateAccess:false,factAccess:false,
      restoreWriterAccess:false,triggerAccess:false,deployment:false,productionMutation:false};
  if (typeof Sheets === 'undefined' || !Sheets.Spreadsheets || !Sheets.Spreadsheets.Values ||
      typeof Sheets.Spreadsheets.Values.append !== 'function')
    return {status:'ADVANCED_SHEETS_SERVICE_UNAVAILABLE',acknowledged:false,testOnly:true,
      appendAttempted:false,spreadsheetIo:false,productionAccess:false,backupAccess:false,
      gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,
      deployment:false,productionMutation:false};

  const deps = {
    getContext:function() {
      const ss = SpreadsheetApp.openById(id);
      if (String(ss.getId()) !== String(id)) mantulAuditRT4A2aFail_('SPREADSHEET_ID_MISMATCH');
      const tabs = ss.getSheets();
      if (tabs.length !== 1 || tabs[0].getName() !== MANTUL_AUDIT_RT4A2A_SHEET_)
        mantulAuditRT4A2aFail_('SHEET_LAYOUT_MISMATCH');
      const sh = tabs[0];
      const headers = sh.getRange(1,1,1,7).getDisplayValues()[0];
      if (JSON.stringify(headers) !== JSON.stringify(MANTUL_AUDIT_RT4A2A_HEADERS_))
        mantulAuditRT4A2aFail_('HEADER_MISMATCH');
      return {spreadsheetId:id,sheet:sh};
    },
    lockFactory:function() { return LockService.getScriptLock(); },
    appendValues:function(req) {
      return Sheets.Spreadsheets.Values.append(req.requestBody,req.spreadsheetId,req.range,req.query);
    }
  };
  return mantulAuditRT4A2aAppendWithDeps_(deps,event);
}

/** Fake-only A2a contract suite. It does not access Sheets, SpreadsheetApp, or LockService. */
function testMantulRestoreAuditCandidateA2aContractsStage4() {
  mantulAuditRT4A2aGuard_();
  let tests = 0, failures = [];
  function check(name, condition, detail) {
    tests++;
    if (!condition) failures.push({name:name,detail:detail || null});
  }
  function event(id, revision) {
    return mantulAuditRT2Build_({operationId:id,sequence:1,eventType:'STAGE4_CANDIDATE_A2A_TEST',
      actor:'candidate-a2a@invalid.local',occurredAt:1700000000000,
      payload:{synthetic:true,revision:revision}});
  }
  function makeFake(rows, mode) {
    const state = {rows:(rows || []).map(r=>r.slice()),lockHeld:false,scanCalls:0,
      getLastRowCalls:0,appendCalls:[],appendInsideLock:[],directReads:0,flushCalls:0,
      released:false,mode:mode || 'normal'};
    const sheet = {
      getLastRow:function() { state.getLastRowCalls++; return state.rows.length+1; },
      getRange:function(row,col,numRows,numCols) {
        return {getValues:function() {
          if (row===2 && col===1 && numCols===1) {
            state.scanCalls++;
            return state.rows.map(r=>[r[0]]);
          }
          if (numRows===1 && numCols===7) {
            state.directReads++;
            return [state.rows[row-2].slice()];
          }
          throw new Error('UNEXPECTED_FAKE_RANGE_READ');
        }};
      }
    };
    const deps = {
      getContext:function() {
        check('context_resolved_before_lock',!state.lockHeld);
        return {spreadsheetId:'FAKE_A2A_SPREADSHEET_ID_1234567890',sheet:sheet};
      },
      lockFactory:function() { return {
        tryLock:function() { state.lockHeld=true; return true; },
        releaseLock:function() { state.lockHeld=false;state.released=true; }
      };},
      appendValues:function(req) {
        state.appendCalls.push(req);
        state.appendInsideLock.push(state.lockHeld);
        if (!state.lockHeld) throw new Error('APPEND_WITHOUT_LOCK');
        const previousLastRow = state.rows.length+1;
        const row = req.requestBody.values[0].slice();
        if (state.mode !== 'throw_before_write') state.rows.push(row);
        if (state.mode === 'throw_after_write' || state.mode === 'throw_before_write')
          throw new Error('INJECTED_API_TRANSPORT_FAILURE');
        const updatedRow = previousLastRow+1;
        const response = {
          spreadsheetId:'FAKE_A2A_SPREADSHEET_ID_1234567890',
          tableRange:'AUDIT_EVENTS!A1:G'+previousLastRow,
          updates:{updatedRange:'AUDIT_EVENTS!A'+updatedRow+':G'+updatedRow,
            updatedRows:1,updatedColumns:7,updatedCells:7,
            updatedData:{range:'AUDIT_EVENTS!A'+updatedRow+':G'+updatedRow,
              majorDimension:'ROWS',values:[row]}}
        };
        if (state.mode === 'bad_spreadsheet_id') response.spreadsheetId='WRONG_FAKE_SPREADSHEET_ID';
        if (state.mode === 'missing_spreadsheet_id') delete response.spreadsheetId;
        if (state.mode === 'bad_range') response.updates.updatedRange='AUDIT_EVENTS!A99:G99';
        if (state.mode === 'bad_table') response.tableRange='AUDIT_EVENTS!A1:G99';
        if (state.mode === 'bad_dimensions') response.updates.updatedCells=6;
        if (state.mode === 'missing_data') delete response.updates.updatedData;
        if (state.mode === 'bad_payload') response.updates.updatedData.values[0][4]='{}';
        if (state.mode === 'bad_multirow') {
          response.updates.updatedRows=2;
          response.updates.updatedData.values.push(row);
        }
        return response;
      }
    };
    return {state:state,deps:deps};
  }

  const firstFake = makeFake([]);
  const e1 = event('A2A_FIRST_APPEND',1);
  const first = mantulAuditRT4A2aAppendWithDeps_(firstFake.deps,e1);
  check('first_append_acknowledged',first.status==='ACKNOWLEDGED'&&first.appendAttempted&&first.apiResponseVerified);
  check('header_only_table_appends_to_row_2',first.row===2&&first.updatedRange==='AUDIT_EVENTS!A2:G2');
  check('request_uses_raw_insert_rows_and_return_values',firstFake.state.appendCalls.length===1&&
    firstFake.state.appendCalls[0].query.valueInputOption==='RAW'&&
    firstFake.state.appendCalls[0].query.insertDataOption==='INSERT_ROWS'&&
    firstFake.state.appendCalls[0].query.includeValuesInResponse===true&&
    firstFake.state.appendCalls[0].query.responseValueRenderOption==='UNFORMATTED_VALUE');
  check('append_occurs_inside_lock',firstFake.state.appendInsideLock[0]===true);
  check('no_separate_flush_or_direct_readback',firstFake.state.flushCalls===0&&firstFake.state.directReads===0);
  check('lock_released_after_ack',firstFake.state.released&&firstFake.state.lockHeld===false);
  check('lock_metrics_include_release_call',Number.isFinite(first.lockHoldMs)&&Number.isFinite(first.protectedBodyMs)&&
    Number.isFinite(first.lockReleaseMs)&&first.lockHoldMs===first.protectedBodyMs+first.lockReleaseMs);
  check('lock_release_success_is_explicit',first.lockReleaseSucceeded===true);
  check('precheck_once_on_empty_ledger',firstFake.state.getLastRowCalls===1&&firstFake.state.scanCalls===0);

  const seededRows=[mantulAuditRT2Row_(event('A2A_SEED',1))[0]];
  const seededFake=makeFake(seededRows);
  const seeded=mantulAuditRT4A2aAppendWithDeps_(seededFake.deps,event('A2A_SEEDED_APPEND',1));
  check('seeded_table_appends_after_last_row',seeded.status==='ACKNOWLEDGED'&&seeded.row===3&&
    seeded.tableRange==='AUDIT_EVENTS!A1:G2'&&seededFake.state.rows.length===2);
  check('seeded_precheck_scans_once',seededFake.state.scanCalls===1&&seeded.rowsScanned===1);

  const replay=mantulAuditRT4A2aAppendWithDeps_(firstFake.deps,e1);
  check('exact_replay_no_second_append',replay.status==='ALREADY_RECORDED_EXACT'&&
    !replay.appendAttempted&&firstFake.state.appendCalls.length===1);
  const conflict=mantulAuditRT4A2aAppendWithDeps_(firstFake.deps,event('A2A_FIRST_APPEND',2));
  check('same_id_different_payload_conflict',conflict.status==='EVENT_ID_PAYLOAD_CONFLICT'&&
    !conflict.appendAttempted&&firstFake.state.appendCalls.length===1);
  const duplicateFake=makeFake([seededRows[0],seededRows[0]]);
  const duplicate=mantulAuditRT4A2aAppendWithDeps_(duplicateFake.deps,event('A2A_SEED',1));
  check('duplicate_event_id_fails_closed',duplicate.status==='DUPLICATE_EVENT_ID'&&!duplicate.appendAttempted);

  const malformedCases=[
    ['spreadsheet_id_mismatch','bad_spreadsheet_id','SPREADSHEET_ID_MISMATCH'],
    ['missing_spreadsheet_id','missing_spreadsheet_id','SPREADSHEET_ID_MISMATCH'],
    ['table_range_mismatch','bad_table','TABLE_RANGE_MISMATCH'],
    ['updated_range_mismatch','bad_range','UPDATED_RANGE_MISMATCH'],
    ['updated_dimensions_mismatch','bad_dimensions','UPDATED_DIMENSIONS_MISMATCH'],
    ['missing_updated_data','missing_data','UPDATED_DATA_SHAPE_MISMATCH'],
    ['payload_mismatch','bad_payload','UPDATED_DATA_ENVELOPE_MISMATCH'],
    ['multirow_response_rejected','bad_multirow','UPDATED_DIMENSIONS_MISMATCH']
  ];
  malformedCases.forEach(function(item) {
    const fake=makeFake([],item[1]);
    const result=mantulAuditRT4A2aAppendWithDeps_(fake.deps,event('A2A_'+item[0].toUpperCase(),1));
    check(item[0]+'_returns_unknown',result.status==='OUTCOME_UNKNOWN'&&
      result.reason===item[2]&&result.appendAttempted);
    check(item[0]+'_releases_lock',fake.state.released&&!fake.state.lockHeld);
  });

  const ambiguousFake=makeFake([],'throw_after_write');
  const ambiguousEvent=event('A2A_AMBIGUOUS',1);
  const ambiguous=mantulAuditRT4A2aAppendWithDeps_(ambiguousFake.deps,ambiguousEvent);
  const reconciled=mantulAuditRT4A2aAppendWithDeps_(ambiguousFake.deps,ambiguousEvent);
  check('post_dispatch_exception_is_unknown',ambiguous.status==='OUTCOME_UNKNOWN'&&ambiguous.appendAttempted);
  check('ambiguous_request_is_not_blind_retried',ambiguousFake.state.appendCalls.length===1&&
    ambiguousFake.state.rows.length===1);
  check('later_precheck_reconciles_exact_without_append',reconciled.status==='ALREADY_RECORDED_EXACT'&&
    !reconciled.appendAttempted&&ambiguousFake.state.appendCalls.length===1);

  const noWriteFake=makeFake([],'throw_before_write');
  const noWrite=mantulAuditRT4A2aAppendWithDeps_(noWriteFake.deps,event('A2A_THROW_BEFORE_WRITE',1));
  check('transport_exception_is_conservatively_unknown',noWrite.status==='OUTCOME_UNKNOWN'&&noWrite.appendAttempted);
  check('transport_exception_releases_lock',noWriteFake.state.released&&!noWriteFake.state.lockHeld);

  const unavailableFake=makeFake([]);
  unavailableFake.deps.lockFactory=function() { return {
    tryLock:function() { return false; },releaseLock:function() { throw new Error('SHOULD_NOT_RELEASE'); }
  };};
  const unavailable=mantulAuditRT4A2aAppendWithDeps_(unavailableFake.deps,event('A2A_LOCK_BUSY',1));
  check('lock_unavailable_stops_before_append',unavailable.status==='LOCK_UNAVAILABLE'&&
    unavailableFake.state.appendCalls.length===0&&!unavailable.appendAttempted);

  const releaseFailureFake=makeFake([]);
  releaseFailureFake.deps.lockFactory=function() { return {
    tryLock:function() { releaseFailureFake.state.lockHeld=true; return true; },
    releaseLock:function() { throw new Error('INJECTED_RELEASE_FAILURE'); }
  };};
  const releaseFailure=mantulAuditRT4A2aAppendWithDeps_(releaseFailureFake.deps,event('A2A_RELEASE_FAIL',1));
  check('release_failure_is_reported_without_retry',releaseFailure.status==='ACKNOWLEDGED'&&
    releaseFailure.lockReleaseSucceeded===false&&releaseFailure.lockReleaseError==='INJECTED_RELEASE_FAILURE'&&
    releaseFailureFake.state.appendCalls.length===1);

  const ambiguousAcquireFake=makeFake([]);
  ambiguousAcquireFake.deps.lockFactory=function() { return {
    tryLock:function() { ambiguousAcquireFake.state.lockHeld=true;throw new Error('INJECTED_TRYLOCK_AFTER_ACQUIRE'); },
    releaseLock:function() { ambiguousAcquireFake.state.lockHeld=false;ambiguousAcquireFake.state.released=true; }
  };};
  const ambiguousAcquire=mantulAuditRT4A2aAppendWithDeps_(ambiguousAcquireFake.deps,event('A2A_TRYLOCK_THROW_AFTER_ACQUIRE',1));
  check('trylock_exception_after_acquire_attempts_best_effort_release',
    ambiguousAcquire.status==='LOCK_ACQUIRE_UNKNOWN'&&ambiguousAcquire.appendAttempted===false&&
    ambiguousAcquire.lockReleaseSucceeded===true&&ambiguousAcquireFake.state.released===true&&
    ambiguousAcquireFake.state.lockHeld===false&&ambiguousAcquireFake.state.appendCalls.length===0);
  check('ambiguous_trylock_release_metrics_are_finite',
    Number.isFinite(ambiguousAcquire.lockWaitMs)&&Number.isFinite(ambiguousAcquire.lockReleaseMs)&&
    Number.isFinite(ambiguousAcquire.lockHoldMs)&&ambiguousAcquire.lockHoldMs===ambiguousAcquire.lockReleaseMs);

  const ambiguousAcquireReleaseFailFake=makeFake([]);
  ambiguousAcquireReleaseFailFake.deps.lockFactory=function() { return {
    tryLock:function() { ambiguousAcquireReleaseFailFake.state.lockHeld=true;throw new Error('INJECTED_TRYLOCK_AFTER_ACQUIRE'); },
    releaseLock:function() { throw new Error('INJECTED_BEST_EFFORT_RELEASE_FAILURE'); }
  };};
  const ambiguousAcquireReleaseFail=mantulAuditRT4A2aAppendWithDeps_(
    ambiguousAcquireReleaseFailFake.deps,event('A2A_TRYLOCK_AND_RELEASE_THROW',1));
  check('trylock_exception_reports_best_effort_release_failure',
    ambiguousAcquireReleaseFail.status==='LOCK_ACQUIRE_UNKNOWN'&&
    ambiguousAcquireReleaseFail.lockReleaseSucceeded===false&&
    ambiguousAcquireReleaseFail.lockReleaseError==='INJECTED_BEST_EFFORT_RELEASE_FAILURE'&&
    ambiguousAcquireReleaseFail.appendAttempted===false&&
    ambiguousAcquireReleaseFailFake.state.appendCalls.length===0);

  const contextFake=makeFake([]);
  contextFake.deps.getContext=function() { throw new Error('INJECTED_CONTEXT_FAILURE'); };
  const contextFailure=mantulAuditRT4A2aAppendWithDeps_(contextFake.deps,event('A2A_CONTEXT_FAIL',1));
  check('context_failure_stops_before_lock_and_append',contextFailure.status==='RECONCILIATION_UNAVAILABLE'&&
    contextFake.state.appendCalls.length===0&&!contextFailure.appendAttempted);

  const result={ok:failures.length===0,testOnly:true,phase:'CANDIDATE_A2A_FAKE_CONTRACTS',
    tests:tests,failures:failures,realSheetsApiAccess:false,realSpreadsheetAccess:false,
    realLockAccess:false,scriptPropertiesAccess:false,sinkCreated:false,productionAccess:false,
    backupAccess:false,stage2SinkAccess:false,stage3SinkAccess:false,candidateASinkAccess:false,
    gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,
    advancedSheetsServiceEnabled:false,deployment:false,productionMutation:false,
    exactlyOnceClaimed:false,
    note:'Fake dependency contracts only. No Advanced Sheets service, SpreadsheetApp, Script Properties, or real ScriptLock is accessed.'};
  Logger.log('MANTUL RESTORE AUDIT STAGE 4 CANDIDATE A2a CONTRACTS: '+JSON.stringify(result));
  return result;
}
