/**
 * MANTUL AUDIT EVENT_ID INDEX — RUNTIME ADAPTER V1
 *
 * SOURCE IMPLEMENTATION ONLY. This file is not invoked by existing workflows.
 * No sink ID, spreadsheet ID, sheet ID, capacity, or property key is embedded.
 * A caller must supply an explicit reviewed config. Runtime execution requires
 * a separate approval and a newly provisioned disposable target.
 *
 * Cooperative same-project ScriptLock only. No global uniqueness or
 * exactly-once guarantee. Never automatically retries an uncertain dispatch.
 */

const MANTUL_AUDIT_IDX_RT1_HASH_VERSION_ = 'MRA1_SHA256_PREFIX32_V1';
const MANTUL_AUDIT_IDX_RT1_MAX_PROBE_ = 64;
const MANTUL_AUDIT_IDX_RT1_LEDGER_EVENT_ = 'MANTUL_RESTORE_AUDIT';
const MANTUL_AUDIT_IDX_RT1_OUTCOME_ = 'RECORDED';

function mantulAuditIdxRT1Fail_(code) {
  throw new Error('MANTUL_AUDIT_IDX_RT1_' + code);
}

/** Reject a validator that returns malformed data without throwing. */
function mantulAuditIdxRT1ValidateExpected_(event) {
  const envelope=mantulAuditIdxDesignEnvelope_(event);
  mantulAuditIdxDesignEventId_(event);
  if(!envelope||typeof envelope.actor!=='string'||!envelope.actor.trim()||
     typeof envelope.eventType!=='string'||!envelope.eventType.trim()||
     typeof envelope.occurredAt!=='number'||!Number.isFinite(envelope.occurredAt))
    mantulAuditIdxRT1Fail_('VALIDATED_EVENT_SHAPE_INVALID');
  return event;
}

/** Validate and copy caller-supplied immutable deployment parameters. */
function mantulAuditIdxRT1Config_(input) {
  const c=input||{};
  const requiredStrings=['spreadsheetId','ledgerTitle','indexTitle'];
  requiredStrings.forEach(k=>{if(typeof c[k]!=='string'||!c[k].trim())mantulAuditIdxRT1Fail_('CONFIG_'+k.toUpperCase()+'_INVALID');});
  ['ledgerSheetId','indexSheetId','ledgerCapacity','indexCapacity','maxProbe','reserveCells','workbookCellLimit']
    .forEach(k=>{if(!Number.isSafeInteger(c[k])||c[k]<0)mantulAuditIdxRT1Fail_('CONFIG_'+k.toUpperCase()+'_INVALID');});
  if(c.ledgerSheetId===c.indexSheetId||c.ledgerSheetId<0||c.indexSheetId<0||
     c.ledgerCapacity<1||c.indexCapacity<16||!Number.isInteger(Math.log2(c.indexCapacity))||
     c.maxProbe<1||c.maxProbe>Math.min(MANTUL_AUDIT_IDX_RT1_MAX_PROBE_,c.indexCapacity)||
     c.workbookCellLimit<1||c.hashVersion!==MANTUL_AUDIT_IDX_RT1_HASH_VERSION_||
     c.ledgerTitle===c.indexTitle) mantulAuditIdxRT1Fail_('CONFIG_INCONSISTENT');
  return {
    spreadsheetId:c.spreadsheetId,ledgerTitle:c.ledgerTitle,indexTitle:c.indexTitle,
    ledgerSheetId:c.ledgerSheetId,indexSheetId:c.indexSheetId,
    ledgerCapacity:c.ledgerCapacity,indexCapacity:c.indexCapacity,maxProbe:c.maxProbe,
    reserveCells:c.reserveCells,workbookCellLimit:c.workbookCellLimit,hashVersion:c.hashVersion
  };
}

/** Converts SpreadsheetApp values to the raw typed-cell shape used by the contract. */
function mantulAuditIdxRT1TypedCell_(value) {
  if(value===null||value===''||typeof value==='undefined') return null;
  if(typeof value==='number') {
    if(!Number.isFinite(value)) mantulAuditIdxRT1Fail_('CELL_VALUE_NONFINITE');
    return {numberValue:value};
  }
  if(typeof value==='boolean') return {boolValue:value};
  if(value instanceof Date) mantulAuditIdxRT1Fail_('DATE_CELL_UNSUPPORTED');
  return {stringValue:String(value)};
}
function mantulAuditIdxRT1TypedRow_(values,width) {
  if(!Array.isArray(values)||values.length!==width) mantulAuditIdxRT1Fail_('ROW_READ_SHAPE_INVALID');
  return values.map(mantulAuditIdxRT1TypedCell_);
}
function mantulAuditIdxRT1IsBlankRow_(values) {
  return Array.isArray(values)&&values.length>0&&values.every(v=>v===null||v===''||typeof v==='undefined');
}

/** Strictly validate Spreadsheet Range/getValues service shapes before use. */
function mantulAuditIdxRT1ReadValues_(sheet,row,column,numRows,numColumns,rowError,widthError) {
  if(!sheet||typeof sheet.getRange!=='function') mantulAuditIdxRT1Fail_('RANGE_SERVICE_INVALID');
  const range=sheet.getRange(row,column,numRows,numColumns);
  if(!range||typeof range.getValues!=='function') mantulAuditIdxRT1Fail_('RANGE_READ_METHOD_INVALID');
  const values=range.getValues();
  if(!Array.isArray(values)||values.length!==numRows) mantulAuditIdxRT1Fail_(rowError||'RANGE_READ_SHAPE_INVALID');
  values.forEach(line=>{if(!Array.isArray(line)||line.length!==numColumns)mantulAuditIdxRT1Fail_(widthError||'RANGE_READ_WIDTH_INVALID');});
  return values;
}

/** Read-only identity, headers, dimensions and workbook-wide grid budget check. */
function mantulAuditIdxRT1Preflight_(cfg) {
  const ss=SpreadsheetApp.openById(cfg.spreadsheetId);
  if(ss.getId()!==cfg.spreadsheetId) mantulAuditIdxRT1Fail_('SPREADSHEET_ID_MISMATCH');
  const tabs=ss.getSheets(),meta=[];
  let ledger=null,index=null;
  tabs.forEach(sh=>{
    const name=sh.getName(),id=sh.getSheetId(),rows=sh.getMaxRows(),cols=sh.getMaxColumns();
    if(name===cfg.ledgerTitle) ledger=sh;
    if(name===cfg.indexTitle) index=sh;
    let headers=null;
    if(name===cfg.ledgerTitle) headers=sh.getRange(1,1,1,7).getDisplayValues()[0];
    if(name===cfg.indexTitle) headers=sh.getRange(1,1,1,5).getDisplayValues()[0];
    meta.push({sheetId:id,title:name,gridRows:rows,gridColumns:cols,headers:headers});
  });
  const verdict=mantulAuditIdxDesignValidateWorkbookMetadata_({
    spreadsheetId:ss.getId(),sheets:meta
  },{
    spreadsheetId:cfg.spreadsheetId,ledgerTitle:cfg.ledgerTitle,indexTitle:cfg.indexTitle,
    ledgerSheetId:cfg.ledgerSheetId,indexSheetId:cfg.indexSheetId,
    ledgerCapacity:cfg.ledgerCapacity,indexCapacity:cfg.indexCapacity,
    reserveCells:cfg.reserveCells,workbookCellLimit:cfg.workbookCellLimit
  });
  if(!verdict||typeof verdict!=='object'||typeof verdict.valid!=='boolean'||
     typeof verdict.status!=='string'||!verdict.status)
    mantulAuditIdxRT1Fail_('PREFLIGHT_VERDICT_INVALID');
  if(verdict.valid!==true) mantulAuditIdxRT1Fail_('PREFLIGHT_'+verdict.status);
  if(!ledger||!index) mantulAuditIdxRT1Fail_('PREFLIGHT_REQUIRED_TAB_MISSING_OR_COLLIDED');
  return {spreadsheet:ss,ledger:ledger,index:index,metadata:verdict};
}

/** Return at most maxProbe slots, using one range or two on wraparound. */
function mantulAuditIdxRT1ReadProbe_(indexSheet,event,cfg) {
  const eventId=mantulAuditIdxDesignEventId_(event);
  const home=mantulAuditIdxDesignHome_(eventId,cfg.indexCapacity);
  const ranges=mantulAuditIdxDesignReadProbeRanges_(home,cfg.indexCapacity,cfg.maxProbe);
  const responses=ranges.map(r=>{
    const rows=mantulAuditIdxRT1ReadValues_(indexSheet,r.startIndex+2,1,r.endIndex-r.startIndex,5,
      'INDEX_RANGE_READ_INCOMPLETE','INDEX_RANGE_ROW_WIDTH_INVALID');
    return rows.map(row=>{
      if(!Array.isArray(row)||row.length!==5) mantulAuditIdxRT1Fail_('INDEX_RANGE_ROW_WIDTH_INVALID');
      if(mantulAuditIdxRT1IsBlankRow_(row)) return [null];
      return [{
        state:row[0],eventId:row[1],payloadDigest:row[2],
        ledgerRow:row[3],schemaVersion:row[4]
      }];
    });
  });
  return mantulAuditIdxDesignSnapshotFromRanges_(responses,home,cfg.indexCapacity,cfg.maxProbe);
}

function mantulAuditIdxRT1ReadLedger_(ledgerSheet,rowNumber) {
  if(!Number.isSafeInteger(rowNumber)||rowNumber<2) mantulAuditIdxRT1Fail_('LEDGER_POINTER_INVALID');
  const values=mantulAuditIdxRT1ReadValues_(ledgerSheet,rowNumber,1,1,7,
    'LEDGER_READ_INCOMPLETE','LEDGER_READ_WIDTH_INVALID')[0];
  if(mantulAuditIdxRT1IsBlankRow_(values)) return null;
  // Preserve the exact Spreadsheet value types. Coercing a numeric cell
  // to text here could make a malformed ledger row look like a valid pair.
  const envelopeCanonical=values[4];
  let payloadDigest='';
  if(typeof envelopeCanonical==='string') {
    try { payloadDigest=JSON.parse(envelopeCanonical).payloadDigest||''; } catch(e) {}
  }
  return {
    eventId:values[0],event:values[1],actor:values[2],
    action:values[3],envelopeCanonical:envelopeCanonical,
    occurredAt:values[5],outcome:values[6],row:rowNumber,
    payloadDigest:payloadDigest
  };
}
function mantulAuditIdxRT1VerifyExisting_(slot,ledgerSheet,event) {
  const checked=mantulAuditIdxDesignValidateSlot_(slot);
  if(checked.empty) return {status:'INDEX_LEDGER_PAIR_INCOMPLETE',acknowledged:false};
  const row=mantulAuditIdxRT1ReadLedger_(ledgerSheet,checked.slot.ledgerRow);
  if(!row) return {status:'INDEX_LEDGER_INTEGRITY_FAILURE',acknowledged:false};
  const pair=mantulAuditIdxDesignVerifyPair_(slot,row,event);
  if(pair.status!=='ALREADY_RECORDED_EXACT') return {status:pair.status,acknowledged:false};
  const e=event.envelope;
  if(row.event!==MANTUL_AUDIT_IDX_RT1_LEDGER_EVENT_||row.actor!==e.actor||
     row.action!==e.eventType||row.occurredAt!==e.occurredAt||
     row.outcome!==MANTUL_AUDIT_IDX_RT1_OUTCOME_)
    return {status:'INDEX_LEDGER_INTEGRITY_FAILURE',acknowledged:false};
  return pair;
}
function mantulAuditIdxRT1ReadIndexSlot_(indexSheet,slotIndex) {
  const row=mantulAuditIdxRT1ReadValues_(indexSheet,slotIndex+2,1,1,5,
    'INDEX_SLOT_READ_INCOMPLETE','INDEX_SLOT_READ_WIDTH_INVALID')[0];
  if(mantulAuditIdxRT1IsBlankRow_(row)) return null;
  return {state:row[0],eventId:row[1],payloadDigest:row[2],
    ledgerRow:row[3],schemaVersion:row[4]};
}
function mantulAuditIdxRT1LedgerRaw_(ledgerSheet,rowNumber) {
  const values=mantulAuditIdxRT1ReadValues_(ledgerSheet,rowNumber,1,1,7,
    'LEDGER_READBACK_INCOMPLETE','LEDGER_READBACK_WIDTH_INVALID')[0];
  return mantulAuditIdxRT1TypedRow_(values,7);
}
function mantulAuditIdxRT1IndexRaw_(indexSheet,slotIndex) {
  const values=mantulAuditIdxRT1ReadValues_(indexSheet,slotIndex+2,1,1,5,
    'INDEX_READBACK_INCOMPLETE','INDEX_READBACK_WIDTH_INVALID')[0];
  return mantulAuditIdxRT1TypedRow_(values,5);
}

/**
 * One append attempt. Event validation precedes all service access.
 * Config/preflight are read-only. ScriptLock protects cooperative same-project
 * lookup, row allocation, two-range batchUpdate and exact readback.
 */
function appendMantulRestoreAuditEventIndexedV1(event,config) {
  let expected,cfg;
  try {
    expected=mantulAuditRT2Validate_(event);
    mantulAuditIdxRT1ValidateExpected_(expected);
    cfg=mantulAuditIdxRT1Config_(config);
  } catch(err) {
    return {status:'INPUT_OR_CONFIG_INVALID',acknowledged:false,automaticRetry:false,
      error:String(err&&err.message||err),spreadsheetAccess:false};
  }
  let context;
  try { context=mantulAuditIdxRT1Preflight_(cfg); }
  catch(err) {
    return {status:'PREFLIGHT_FAILED',acknowledged:false,automaticRetry:false,
      error:String(err&&err.message||err),spreadsheetAccess:true,dispatchStarted:false};
  }
  let lock;
  try { lock=LockService.getScriptLock(); }
  catch(err) {
    return {status:'LOCK_ACQUIRE_UNKNOWN',acknowledged:false,automaticRetry:false,
      error:String(err&&err.message||err),dispatchStarted:false};
  }
  let acquired=false,acquisitionVerified=false,dispatch='NOT_STARTED',readback='NOT_RUN',result=null,lockAttempted=false;
  try {
    lockAttempted=true;
    const tryLockResult=lock.tryLock(15000);
    acquired=tryLockResult===true;
    if(tryLockResult!==true) {
      if(tryLockResult===false) {
        result={status:'LOCK_UNAVAILABLE',acknowledged:false,automaticRetry:false,
          spreadsheetIo:true,dispatchStarted:false};
      } else {
        try { acquired=lock.hasLock()===true; } catch(ownershipErr) { acquired=false; }
        result={status:'LOCK_ACQUIRE_UNKNOWN',acknowledged:false,automaticRetry:false,
          dispatchStarted:false,reason:'LOCK_TRY_RESULT_INVALID'};
      }
    } else {
      const held=lock.hasLock();
      if(held!==true) {
        if(held===false) acquired=false;
        result={status:'LOCK_ACQUIRE_UNKNOWN',acknowledged:false,automaticRetry:false,
          dispatchStarted:false,reason:'LOCK_ACQUISITION_NOT_CONFIRMED'};
      } else {
        acquisitionVerified=true;
        result=mantulAuditIdxRT1RunLocked_(context,expected,cfg,state=>{
          dispatch=state.dispatch;
          readback=state.readback;
        });
        dispatch=result._dispatch||dispatch;
        readback=result._readback||readback;
        delete result._dispatch;
        delete result._readback;
      }
    }
  } catch(err) {
    // tryLock() can throw after acquiring the lock. Re-check ownership before
    // deciding whether a release attempt is required; never infer ownership.
    if(lockAttempted&&!acquired&&lock) {
      try { acquired=lock.hasLock()===true; } catch(ownershipErr) { acquired=false; }
    }
    result={status:dispatch==='MAY_HAVE_STARTED'?'OUTCOME_UNKNOWN':
        (!acquisitionVerified&&lockAttempted?'LOCK_ACQUIRE_UNKNOWN':
          (acquired?'RUNTIME_OPERATION_FAILED':'RUNTIME_OPERATION_FAILED')),
      acknowledged:false,automaticRetry:false,appendAttempted:dispatch==='MAY_HAVE_STARTED',
      error:String(err&&err.message||err)};
  }
  let release='NOT_REQUIRED';
  if(acquired) {
    try { lock.releaseLock(); } catch(releaseErr) { /* Verify the postcondition below even after an exception. */ }
    try { release=lock.hasLock()===false?'RELEASED':'UNKNOWN'; }
    catch(verifyErr) { release='UNKNOWN'; }
  }
  if(result&&result.status==='PENDING_LOCK_RELEASE') {
    const final=mantulAuditIdxDesignFinalizeAttempt_('APPLIED',readback,release);
    return Object.assign(final,{appendAttempted:true,dispatchConfirmed:true});
  }
  if(result&&result.status==='ALREADY_RECORDED_EXACT') {
    return Object.assign({},result,{status:release==='RELEASED'?'ALREADY_RECORDED_EXACT':'COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN',
      acknowledged:release==='RELEASED',automaticRetry:false,appendAttempted:false});
  }
  // Public append boundary: only the two explicitly handled terminal-success
  // branches above may expose acknowledged=true. Normalize every other result.
  if(result) return Object.assign(result,{acknowledged:false,automaticRetry:false,lockRelease:release});
  return {status:'RUNTIME_OPERATION_FAILED',acknowledged:false,automaticRetry:false,lockRelease:release};
}

/** Read-only reconciliation; never writes, retries, repairs, or resizes. */
function reconcileMantulRestoreAuditEventIndexedV1(event,config) {
  let expected,cfg;
  try { expected=mantulAuditRT2Validate_(event);mantulAuditIdxRT1ValidateExpected_(expected);cfg=mantulAuditIdxRT1Config_(config); }
  catch(err) { return {status:'INPUT_OR_CONFIG_INVALID',acknowledged:false,automaticRetry:false,error:String(err&&err.message||err)}; }
  let context;
  try { context=mantulAuditIdxRT1Preflight_(cfg); }
  catch(err) { return {status:'PREFLIGHT_FAILED',acknowledged:false,automaticRetry:false,error:String(err&&err.message||err)}; }
  let lock,acquired=false,acquisitionVerified=false,result=null;
  try {
    lock=LockService.getScriptLock();
    const tryLockResult=lock.tryLock(15000);
    acquired=tryLockResult===true;
    if(tryLockResult!==true) {
      if(tryLockResult===false) {
        result={status:'LOCK_UNAVAILABLE',acknowledged:false,automaticRetry:false};
      } else {
        try { acquired=lock.hasLock()===true; } catch(ownershipErr) { acquired=false; }
        result={status:'LOCK_ACQUIRE_UNKNOWN',acknowledged:false,automaticRetry:false,
          reason:'LOCK_TRY_RESULT_INVALID'};
      }
    } else {
      const held=lock.hasLock();
      if(held!==true) {
        if(held===false) acquired=false;
        result={status:'LOCK_ACQUIRE_UNKNOWN',acknowledged:false,automaticRetry:false,
          reason:'LOCK_ACQUISITION_NOT_CONFIRMED'};
      } else {
        acquisitionVerified=true;
        const snapshot=mantulAuditIdxRT1ReadProbe_(context.index,expected,cfg);
        const inspected=mantulAuditIdxDesignInspect_(snapshot,expected,cfg.indexCapacity,cfg.maxProbe);
        if(inspected.status==='INDEX_MATCH_NEEDS_LEDGER_VERIFY') {
          const pair=mantulAuditIdxRT1VerifyExisting_(inspected.match.slot,context.ledger,expected);
          result=pair.status==='ALREADY_RECORDED_EXACT'?
            {status:'COMMITTED_UNACKNOWLEDGED',acknowledged:false,automaticRetry:false,row:pair.row}:
            Object.assign(pair,{automaticRetry:false});
        } else if(inspected.status==='INDEX_INSERT_SLOT') {
          result={status:'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false,reason:'NO_INDEX_ENTRY_OBSERVED'};
        } else {
          result={status:inspected.status,acknowledged:false,automaticRetry:false};
        }
      }
    }
  } catch(err) {
    // A throwing tryLock() may still have acquired this execution's lock.
    // Confirm ownership so the finally-style release path can run safely.
    if(lock&&!acquired) {
      try { acquired=lock.hasLock()===true; } catch(ownershipErr) { acquired=false; }
    }
    result={status:!acquisitionVerified?'LOCK_ACQUIRE_UNKNOWN':'OUTCOME_UNKNOWN',
      acknowledged:false,automaticRetry:false,
      reason:!acquisitionVerified?'LOCK_ACQUISITION_OR_READ_ONLY_RECONCILIATION_INCOMPLETE':'READ_ONLY_RECONCILIATION_INCOMPLETE',
      error:String(err&&err.message||err)};
  }
  if(acquired) {
    try { lock.releaseLock(); } catch(releaseErr) { /* Verify actual ownership state below. */ }
    try {
      if(lock.hasLock()!==false)
        return {status:'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false,
          reason:'RECONCILIATION_LOCK_RELEASE_UNKNOWN'};
    } catch(verifyErr) {
      return {status:'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false,
        reason:'RECONCILIATION_LOCK_RELEASE_UNKNOWN'};
    }
  }
  // Reconciliation is observational only: it must never emit an append ACK,
  // even if an internal verifier returns a malformed/inconsistent result.
  return Object.assign({},result||{status:'OUTCOME_UNKNOWN'},
    {acknowledged:false,automaticRetry:false});
}
/** Locked operation body. It never releases the caller-owned ScriptLock. */
function mantulAuditIdxRT1RunLocked_(context,event,cfg,onState) {
  const snapshot=mantulAuditIdxRT1ReadProbe_(context.index,event,cfg);
  const inspected=mantulAuditIdxDesignInspect_(snapshot,event,cfg.indexCapacity,cfg.maxProbe);
  if(inspected.status==='INDEX_MATCH_NEEDS_LEDGER_VERIFY') {
    const existing=mantulAuditIdxRT1VerifyExisting_(inspected.match.slot,context.ledger,event);
    return Object.assign(existing,{automaticRetry:false,appendAttempted:false});
  }
  if(inspected.status==='EVENT_ID_PAYLOAD_CONFLICT'||inspected.status==='INDEX_DUPLICATE_EVENT_ID'||
     inspected.status==='INDEX_CHAIN_CORRUPT'||inspected.status==='INDEX_SLOT_CORRUPT'||
     inspected.status==='INDEX_PROBE_LIMIT')
    return {status:inspected.status,acknowledged:false,automaticRetry:false,appendAttempted:false};
  if(inspected.status!=='INDEX_INSERT_SLOT')
    return {status:'INDEX_LOOKUP_FAILED',acknowledged:false,automaticRetry:false,appendAttempted:false};
  const lastLedgerRow=context.ledger.getLastRow();
  if(!Number.isSafeInteger(lastLedgerRow)||lastLedgerRow<1)
    mantulAuditIdxRT1Fail_('LEDGER_LAST_ROW_INVALID');
  const ledgerRow=lastLedgerRow+1;
  if(ledgerRow>cfg.ledgerCapacity+1)
    return {status:'LEDGER_CAPACITY_EXHAUSTED',acknowledged:false,automaticRetry:false,appendAttempted:false};
  const slotIndex=inspected.slotIndex;
  const ledgerTarget=mantulAuditIdxRT1ReadValues_(context.ledger,ledgerRow,1,1,7,
    'LEDGER_TARGET_READ_INCOMPLETE','LEDGER_TARGET_READ_WIDTH_INVALID')[0];
  const indexTarget=mantulAuditIdxRT1ReadValues_(context.index,slotIndex+2,1,1,5,
    'INDEX_TARGET_READ_INCOMPLETE','INDEX_TARGET_READ_WIDTH_INVALID')[0];
  if(!mantulAuditIdxRT1IsBlankRow_(ledgerTarget)||!mantulAuditIdxRT1IsBlankRow_(indexTarget))
    return {status:'TARGET_NOT_BLANK',acknowledged:false,automaticRetry:false,appendAttempted:false};
  const plan=mantulAuditIdxDesignBuildBatch_({
    spreadsheetId:cfg.spreadsheetId,ledgerSheetId:cfg.ledgerSheetId,indexSheetId:cfg.indexSheetId,
    ledgerRow:ledgerRow,slotIndex:slotIndex,capacity:cfg.indexCapacity,
    ledgerTargetBlank:true,indexSlotEmpty:true,event:event
  });
  const validPlan=mantulAuditIdxDesignValidateBatchPlan_(plan,{
    spreadsheetId:cfg.spreadsheetId,ledgerSheetId:cfg.ledgerSheetId,indexSheetId:cfg.indexSheetId,
    ledgerGridRows:cfg.ledgerCapacity+1,indexGridRows:cfg.indexCapacity+1,
    ledgerRow:ledgerRow,slotIndex:slotIndex
  });
  if(!validPlan||validPlan.valid!==true||typeof validPlan.status!=='string'||!validPlan.status)
    return {status:'BATCH_PLAN_REJECTED',acknowledged:false,automaticRetry:false,
      appendAttempted:false,reason:validPlan.status};
  onState({dispatch:'MAY_HAVE_STARTED',readback:'NOT_RUN'});
  let response;
  try {
    response=Sheets.Spreadsheets.batchUpdate({requests:plan.requests},cfg.spreadsheetId);
  } catch(err) {
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false,appendAttempted:true,
      error:String(err&&err.message||err),_dispatch:'MAY_HAVE_STARTED'};
  }
  if(!response||typeof response!=='object'||!Array.isArray(response.replies)||response.replies.length!==2||
     response.replies.some(reply=>!reply||typeof reply!=='object'||Array.isArray(reply)))
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false,appendAttempted:true,
      reason:'BATCH_RESPONSE_MALFORMED',_dispatch:'MAY_HAVE_STARTED'};
  let ledgerRaw,indexRaw,exact;
  try {
    ledgerRaw=mantulAuditIdxRT1LedgerRaw_(context.ledger,ledgerRow);
    indexRaw=mantulAuditIdxRT1IndexRaw_(context.index,slotIndex);
    exact=mantulAuditIdxDesignVerifyRawRows_(ledgerRaw,indexRaw,event,ledgerRow);
  } catch(err) {
    return {status:'COMMITTED_UNVERIFIED',acknowledged:false,automaticRetry:false,appendAttempted:true,
      reason:'READBACK_FAILED',error:String(err&&err.message||err),_dispatch:'MAY_HAVE_STARTED'};
  }
  if(exact.status!=='READBACK_EXACT')
    return {status:'COMMITTED_UNVERIFIED',acknowledged:false,automaticRetry:false,appendAttempted:true,
      reason:exact.status,_dispatch:'MAY_HAVE_STARTED'};
  onState({dispatch:'APPLIED',readback:'EXACT'});
  return {status:'PENDING_LOCK_RELEASE',acknowledged:false,appendAttempted:true,
    _dispatch:'APPLIED',_readback:'EXACT'};
}

