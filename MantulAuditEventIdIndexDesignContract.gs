/**
 * MANTUL AUDIT EVENT_ID INDEX — DESIGN CONTRACT (FAKE ONLY)
 *
 * This file specifies and tests the proposed bounded index protocol in memory.
 * It is NOT a runtime adapter and is NOT called by production code.
 * No Apps Script services, Spreadsheet, Drive, Properties, LockService,
 * Maintenance Gate, restore writer, triggers, or deployment are accessed.
 *
 * Passing these tests proves only the pure contract model. It does not prove
 * Google Sheets API behavior, real ScriptLock concurrency, latency, or
 * exactly-once delivery.
 */

const MANTUL_AUDIT_IDX_DESIGN_SCHEMA_V1_ = 1;
const MANTUL_AUDIT_IDX_DESIGN_OCCUPIED_V1_ = 'OCCUPIED';
const MANTUL_AUDIT_IDX_DESIGN_MAX_PROBE_V1_ = 64;

function mantulAuditIdxDesignFail_(code) {
  throw new Error('MANTUL_AUDIT_IDX_DESIGN_' + code);
}

function mantulAuditIdxDesignConfig_(capacity, maxProbe) {
  if (!Number.isSafeInteger(capacity) || capacity < 16 ||
      !Number.isInteger(Math.log2(capacity))) {
    mantulAuditIdxDesignFail_('CAPACITY_MUST_BE_POWER_OF_TWO');
  }
  if (!Number.isSafeInteger(maxProbe) || maxProbe < 1 ||
      maxProbe > capacity || maxProbe > MANTUL_AUDIT_IDX_DESIGN_MAX_PROBE_V1_) {
    mantulAuditIdxDesignFail_('MAX_PROBE_INVALID');
  }
  return {capacity:capacity,maxProbe:maxProbe,schemaVersion:MANTUL_AUDIT_IDX_DESIGN_SCHEMA_V1_};
}

function mantulAuditIdxDesignEnvelope_(event) {
  return event && event.envelope && typeof event.envelope === 'object' ? event.envelope : event;
}
function mantulAuditIdxDesignPayloadDigest_(event) {
  const e=mantulAuditIdxDesignEnvelope_(event);
  return e && e.payloadDigest;
}
function mantulAuditIdxDesignCanonical_(event) {
  return event && (event.envelopeCanonical || event.canonicalEnvelope);
}
function mantulAuditIdxDesignEventId_(event) {
  const e=mantulAuditIdxDesignEnvelope_(event);
  if (!e || typeof e.eventId !== 'string' ||
      !/^MRA1_[A-Fa-f0-9]{64}$/.test(e.eventId)) {
    mantulAuditIdxDesignFail_('EVENT_ID_INVALID');
  }
  if (typeof mantulAuditIdxDesignPayloadDigest_(event) !== 'string' ||
      !/^[A-Fa-f0-9]{64}$/.test(mantulAuditIdxDesignPayloadDigest_(event)) ||
      typeof mantulAuditIdxDesignCanonical_(event) !== 'string' ||
      !mantulAuditIdxDesignCanonical_(event)) {
    mantulAuditIdxDesignFail_('EVENT_ENVELOPE_INVALID');
  }
  return e.eventId;
}

/** MRA1 event IDs already contain a SHA-256 identity digest. */
function mantulAuditIdxDesignHome_(eventId, capacity) {
  if (!Number.isSafeInteger(capacity) || capacity < 16 ||
      !Number.isInteger(Math.log2(capacity))) {
    mantulAuditIdxDesignFail_('CAPACITY_MUST_BE_POWER_OF_TWO');
  }
  const m = /^MRA1_([A-Fa-f0-9]{64})$/.exec(String(eventId));
  if (!m) mantulAuditIdxDesignFail_('EVENT_ID_INVALID');
  const first32 = parseInt(m[1].substring(0,8),16);
  return first32 % capacity;
}

function mantulAuditIdxDesignValidateSlot_(slot) {
  if (slot === null) return {empty:true};
  if (!slot || slot.state !== MANTUL_AUDIT_IDX_DESIGN_OCCUPIED_V1_ ||
      typeof slot.eventId !== 'string' || !/^MRA1_[A-Fa-f0-9]{64}$/.test(slot.eventId) ||
      typeof slot.payloadDigest !== 'string' || !/^[A-Fa-f0-9]{64}$/.test(slot.payloadDigest) ||
      !Number.isSafeInteger(slot.ledgerRow) || slot.ledgerRow < 2 ||
      slot.schemaVersion !== MANTUL_AUDIT_IDX_DESIGN_SCHEMA_V1_) {
    mantulAuditIdxDesignFail_('INDEX_SLOT_CORRUPT');
  }
  return {empty:false,slot:slot};
}

/**
 * Inspect a fixed-size probe window. It always examines the whole bounded
 * window so a duplicate ID hidden after an empty slot is not silently missed.
 * Unrelated occupied slots after the first empty slot are allowed.
 */
/**
 * Construct an explicit bounded snapshot in logical probe order.
 * A null slot means a cell was read and is blank; undefined is never blank.
 */
function mantulAuditIdxDesignSnapshot_(slots, event, capacity, maxProbe) {
  const config=mantulAuditIdxDesignConfig_(capacity,maxProbe);
  if (!Array.isArray(slots) || slots.length!==capacity) {
    mantulAuditIdxDesignFail_('INDEX_SOURCE_SHAPE_INVALID');
  }
  const home=mantulAuditIdxDesignHome_(mantulAuditIdxDesignEventId_(event),capacity);
  const probes=[];
  for(let i=0;i<config.maxProbe;i++) {
    const index=(home+i)%capacity;
    if (!Object.prototype.hasOwnProperty.call(slots,index) || slots[index]===undefined) {
      mantulAuditIdxDesignFail_('INDEX_SOURCE_SLOT_NOT_READ');
    }
    probes.push({index:index,slot:slots[index]});
  }
  return {capacity:capacity,homeIndex:home,maxProbe:maxProbe,probes:probes};
}

/**
 * Inspect only an explicit, complete bounded snapshot. Every probe must be
 * present exactly once and in logical order; null is the only empty marker.
 */
function mantulAuditIdxDesignInspect_(snapshot, event, capacity, maxProbe) {
  const config=mantulAuditIdxDesignConfig_(capacity,maxProbe);
  const eventId=mantulAuditIdxDesignEventId_(event);
  const home=mantulAuditIdxDesignHome_(eventId,capacity);
  if (!snapshot || snapshot.capacity!==capacity || snapshot.homeIndex!==home ||
      snapshot.maxProbe!==maxProbe || !Array.isArray(snapshot.probes) ||
      snapshot.probes.length!==config.maxProbe) {
    mantulAuditIdxDesignFail_('INDEX_SNAPSHOT_SHAPE_INVALID');
  }
  const visited=[],matches=[],emptySlots=[],seen={};
  for(let i=0;i<config.maxProbe;i++) {
    const p=snapshot.probes[i], expected=(home+i)%capacity;
    if (!p || !Object.prototype.hasOwnProperty.call(p,'index') ||
        !Object.prototype.hasOwnProperty.call(p,'slot') || p.slot===undefined ||
        p.index!==expected || seen[p.index]) {
      mantulAuditIdxDesignFail_('INDEX_SNAPSHOT_SEQUENCE_INVALID');
    }
    seen[p.index]=true;
    let checked;
    try { checked=mantulAuditIdxDesignValidateSlot_(p.slot); }
    catch(err) {
      if(String(err && err.message || err)==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SLOT_CORRUPT')
        return {status:'INDEX_SLOT_CORRUPT',index:p.index,visited:visited};
      throw err;
    }
    visited.push({probe:i,index:p.index,empty:checked.empty,slot:checked.slot||null});
    if (checked.empty) emptySlots.push({probe:i,index:p.index});
    else if (String(checked.slot.eventId)===eventId) matches.push({probe:i,index:p.index,slot:checked.slot});
  }
  if(matches.length>1) return {status:'INDEX_DUPLICATE_EVENT_ID',matches:matches,visited:visited};
  if(matches.length===1) {
    const match=matches[0];
    if(emptySlots.some(x=>x.probe<match.probe)) return {status:'INDEX_CHAIN_CORRUPT',matches:matches,visited:visited};
    if(String(match.slot.payloadDigest)!==String(mantulAuditIdxDesignPayloadDigest_(event)))
      return {status:'EVENT_ID_PAYLOAD_CONFLICT',matches:matches,visited:visited};
    return {status:'INDEX_MATCH_NEEDS_LEDGER_VERIFY',match:match,visited:visited};
  }
  if(!emptySlots.length) return {status:'INDEX_PROBE_LIMIT',visited:visited};
  return {status:'INDEX_INSERT_SLOT',slotIndex:emptySlots[0].index,probe:emptySlots[0].probe,visited:visited};
}

/** The index is only a locator; the full canonical ledger envelope is authoritative. */
function mantulAuditIdxDesignVerifyPair_(slot, ledgerRow, event) {
  const eventId=mantulAuditIdxDesignEventId_(event);
  const checked=mantulAuditIdxDesignValidateSlot_(slot);
  if (checked.empty || !ledgerRow) return {status:'INDEX_LEDGER_PAIR_INCOMPLETE'};
  const s=checked.slot;
  // Exact typed comparison: do not let String()/Number() coercion
  // collapse distinct Spreadsheet cell types into an apparent match.
  if (typeof s.eventId!=='string' || s.eventId!==eventId ||
      typeof s.payloadDigest!=='string' ||
      typeof s.ledgerRow!=='number' || !Number.isSafeInteger(s.ledgerRow) ||
      typeof ledgerRow.eventId!=='string' || ledgerRow.eventId!==s.eventId ||
      typeof ledgerRow.payloadDigest!=='string' || ledgerRow.payloadDigest!==s.payloadDigest ||
      typeof ledgerRow.row!=='number' || !Number.isSafeInteger(ledgerRow.row) ||
      ledgerRow.row!==s.ledgerRow) {
    return {status:'INDEX_LEDGER_INTEGRITY_FAILURE'};
  }
  if (s.payloadDigest!==mantulAuditIdxDesignPayloadDigest_(event)) {
    return {status:'EVENT_ID_PAYLOAD_CONFLICT'};
  }
  if (typeof ledgerRow.envelopeCanonical!=='string' ||
      ledgerRow.envelopeCanonical!==mantulAuditIdxDesignCanonical_(event)) {
    return {status:'INDEX_LEDGER_INTEGRITY_FAILURE'};
  }
  return {status:'ALREADY_RECORDED_EXACT',acknowledged:true,row:s.ledgerRow};
}

function mantulAuditIdxDesignStringCell_(value) {
  return {userEnteredValue:{stringValue:String(value)}};
}
function mantulAuditIdxDesignNumberCell_(value) {
  if (!Number.isFinite(value)) mantulAuditIdxDesignFail_('CELL_NUMBER_INVALID');
  return {userEnteredValue:{numberValue:Number(value)}};
}

/**
 * Build two UpdateCells requests for one spreadsheets.batchUpdate call.
 * Sheet IDs and row coordinates are supplied by the caller after validation.
 */
function mantulAuditIdxDesignBuildBatch_(args) {
  const a=args||{},event=a.event;
  const eventId=mantulAuditIdxDesignEventId_(event);
  if (!Number.isSafeInteger(a.ledgerSheetId) || a.ledgerSheetId<0 ||
      !Number.isSafeInteger(a.indexSheetId) || a.indexSheetId<0 ||
      a.ledgerSheetId===a.indexSheetId ||
      !Number.isSafeInteger(a.ledgerRow) || a.ledgerRow<2 ||
      !Number.isSafeInteger(a.slotIndex) || a.slotIndex<0 ||
      !Number.isSafeInteger(a.capacity) || a.slotIndex>=a.capacity ||
      !Number.isInteger(Math.log2(a.capacity)) ||
      a.ledgerTargetBlank!==true || a.indexSlotEmpty!==true ||
      typeof a.spreadsheetId!=='string' || !a.spreadsheetId) {
    mantulAuditIdxDesignFail_('BATCH_COORDINATES_INVALID');
  }
  const e=mantulAuditIdxDesignEnvelope_(event)||{};
  const ledgerValues=[
    mantulAuditIdxDesignStringCell_(eventId),
    mantulAuditIdxDesignStringCell_('MANTUL_RESTORE_AUDIT'),
    mantulAuditIdxDesignStringCell_(e.actor||event.actor||''),
    mantulAuditIdxDesignStringCell_(e.eventType||event.eventType||''),
    mantulAuditIdxDesignStringCell_(mantulAuditIdxDesignCanonical_(event)),
    mantulAuditIdxDesignNumberCell_(Number(e.occurredAt||event.occurredAt)),
    mantulAuditIdxDesignStringCell_('RECORDED')
  ];
  const indexValues=[
    mantulAuditIdxDesignStringCell_(MANTUL_AUDIT_IDX_DESIGN_OCCUPIED_V1_),
    mantulAuditIdxDesignStringCell_(eventId),
    mantulAuditIdxDesignStringCell_(mantulAuditIdxDesignPayloadDigest_(event)),
    mantulAuditIdxDesignNumberCell_(a.ledgerRow),
    mantulAuditIdxDesignNumberCell_(MANTUL_AUDIT_IDX_DESIGN_SCHEMA_V1_)
  ];
  return {spreadsheetId:a.spreadsheetId,requests:[
    {updateCells:{
      range:{sheetId:a.ledgerSheetId,startRowIndex:a.ledgerRow-1,endRowIndex:a.ledgerRow,
        startColumnIndex:0,endColumnIndex:7},
      rows:[{values:ledgerValues}],fields:'userEnteredValue'
    }},
    {updateCells:{
      range:{sheetId:a.indexSheetId,startRowIndex:a.slotIndex+1,endRowIndex:a.slotIndex+2,
        startColumnIndex:0,endColumnIndex:5},
      rows:[{values:indexValues}],fields:'userEnteredValue'
    }}
  ]};
}

/** A timeout after dispatch is never retried automatically. */
function mantulAuditIdxDesignReconcileAmbiguous_(slot, ledgerRow, event) {
  // Recovery is deliberately read-only. Malformed persisted values are data
  // integrity outcomes, not uncaught exceptions or permission to retry.
  if (slot===undefined || ledgerRow===undefined)
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false,reason:'READBACK_INCOMPLETE'};
  if (slot===null && ledgerRow===null)
    return {status:'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false};
  if (slot===null || ledgerRow===null)
    return {status:'INDEX_LEDGER_INTEGRITY_FAILURE',acknowledged:false,automaticRetry:false};
  try {
    const pair=mantulAuditIdxDesignVerifyPair_(slot,ledgerRow,event);
    if (pair.status==='ALREADY_RECORDED_EXACT') {
      return {status:'COMMITTED_UNACKNOWLEDGED',acknowledged:false,automaticRetry:false,row:pair.row};
    }
    return {status:pair.status,acknowledged:false,automaticRetry:false};
  } catch (err) {
    return {status:'INDEX_LEDGER_INTEGRITY_FAILURE',acknowledged:false,automaticRetry:false,
      reason:'PERSISTED_PAIR_MALFORMED'};
  }
}

function mantulAuditIdxDesignFakeAtomicApply_(state, plan, fault) {
  if (fault==='REJECT_BEFORE_APPLY') return {kind:'DEFINITE_NO_WRITE'};
  const ledgerRequest=plan.requests[0].updateCells;
  const indexRequest=plan.requests[1].updateCells;
  const ledgerRow=ledgerRequest.range.startRowIndex+1;
  const slotIndex=indexRequest.range.startRowIndex-1;
  const ledgerValues=ledgerRequest.rows[0].values.map(c=>c.userEnteredValue);
  const indexValues=indexRequest.rows[0].values.map(c=>c.userEnteredValue);
  state.ledger[ledgerRow]={
    eventId:ledgerValues[0].stringValue,
    payloadDigest:indexValues[2].stringValue,
    envelopeCanonical:ledgerValues[4].stringValue,
    row:ledgerRow
  };
  state.index[slotIndex]={
    state:indexValues[0].stringValue,eventId:indexValues[1].stringValue,
    payloadDigest:indexValues[2].stringValue,ledgerRow:indexValues[3].numberValue,
    schemaVersion:indexValues[4].numberValue
  };
  if (fault==='THROW_AFTER_APPLY') return {kind:'AMBIGUOUS_AFTER_APPLY'};
  return {kind:'APPLIED'};
}

/**
 * Fake-only exact raw row verifier for the seven-column ledger and five-column index.
 * Input values are Google Sheets userEnteredValue objects from UpdateCells/readback.
 */
function mantulAuditIdxDesignVerifyRawRows_(ledgerCells,indexCells,event,ledgerRow) {
  const eventId=mantulAuditIdxDesignEventId_(event);
  if(!Array.isArray(ledgerCells)||ledgerCells.length!==7||
     !Array.isArray(indexCells)||indexCells.length!==5)
    return {status:'READBACK_SHAPE_INVALID',acknowledged:false};
  const e=mantulAuditIdxDesignEnvelope_(event)||{};
  const expectedLedger=[
    {stringValue:eventId},{stringValue:'MANTUL_RESTORE_AUDIT'},
    {stringValue:String(e.actor||event.actor||'')},
    {stringValue:String(e.eventType||event.eventType||'')},
    {stringValue:String(mantulAuditIdxDesignCanonical_(event))},
    {numberValue:Number(e.occurredAt||event.occurredAt)},
    {stringValue:'RECORDED'}
  ];
  const expectedIndex=[
    {stringValue:MANTUL_AUDIT_IDX_DESIGN_OCCUPIED_V1_},
    {stringValue:eventId},
    {stringValue:String(mantulAuditIdxDesignPayloadDigest_(event))},
    {numberValue:Number(ledgerRow)},
    {numberValue:MANTUL_AUDIT_IDX_DESIGN_SCHEMA_V1_}
  ];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(!ledgerCells.every((v,i)=>same(v,expectedLedger[i]))||
     !indexCells.every((v,i)=>same(v,expectedIndex[i]))
  ) return {status:'READBACK_VALUE_MISMATCH',acknowledged:false};
  return {status:'READBACK_EXACT',acknowledged:true};
}

/** Model Sheets range responses; short rows/ranges are never padded as blanks. */
function mantulAuditIdxDesignReadProbeRanges_(home,capacity,maxProbe) {
  const c=mantulAuditIdxDesignConfig_(capacity,maxProbe);
  if(!Number.isSafeInteger(home)||home<0||home>=capacity)
    mantulAuditIdxDesignFail_('HOME_INDEX_INVALID');
  const end=home+maxProbe;
  if(end<=capacity) return [{startIndex:home,endIndex:end}];
  return [{startIndex:home,endIndex:capacity},{startIndex:0,endIndex:end-capacity}];
}
function mantulAuditIdxDesignSnapshotFromRanges_(responses,home,capacity,maxProbe) {
  const ranges=mantulAuditIdxDesignReadProbeRanges_(home,capacity,maxProbe);
  if(!Array.isArray(responses)||responses.length!==ranges.length)
    mantulAuditIdxDesignFail_('RANGE_RESPONSE_COUNT_INVALID');
  const probes=[];
  for(let r=0;r<ranges.length;r++) {
    const values=responses[r];
    const expected=ranges[r].endIndex-ranges[r].startIndex;
    if(!Array.isArray(values)||values.length!==expected)
      mantulAuditIdxDesignFail_('RANGE_RESPONSE_LENGTH_INVALID');
    for(let j=0;j<values.length;j++) {
      const row=values[j];
      if(!Array.isArray(row)||row.length!==1)
        mantulAuditIdxDesignFail_('RANGE_RESPONSE_WIDTH_INVALID');
      const raw=row[0];
      if(raw===undefined) mantulAuditIdxDesignFail_('RANGE_CELL_NOT_READ');
      probes.push({index:ranges[r].startIndex+j,slot:raw===null?null:raw});
    }
  }
  return {capacity:capacity,homeIndex:home,maxProbe:maxProbe,probes:probes};
}

/** Validate fixed preallocated destinations; no grid growth or implicit row insertion. */
function mantulAuditIdxDesignCheckTargets_(args,state) {
  const a=args||{};
  if(!Number.isSafeInteger(a.ledgerRow)||a.ledgerRow<2||
     !Number.isSafeInteger(a.ledgerCapacity)||a.ledgerRow>a.ledgerCapacity+1)
    return {status:'LEDGER_CAPACITY_EXHAUSTED'};
  if(!state||!state.ledger||!state.index||
     state.ledger[a.ledgerRow]!=null) return {status:'LEDGER_TARGET_OCCUPIED'};
  if(!Number.isSafeInteger(a.slotIndex)||a.slotIndex<0||
     a.slotIndex>=a.indexCapacity) return {status:'INDEX_SLOT_OUT_OF_RANGE'};
  if(state.index[a.slotIndex]!=null) return {status:'INDEX_SLOT_OCCUPIED'};
  return {status:'TARGETS_BLANK'};
}

/** ACK only when dispatch, two-sided readback, and lock release are all confirmed. */
function mantulAuditIdxDesignFinalizeAttempt_(dispatch,readback,lockRelease) {
  if(dispatch!=='APPLIED') return {status:dispatch==='REJECTED'?'WRITE_NOT_CONFIRMED':'OUTCOME_UNKNOWN',acknowledged:false,automaticRetry:false};
  if(readback!=='EXACT') return {status:'COMMITTED_UNVERIFIED',acknowledged:false,automaticRetry:false};
  if(lockRelease!=='RELEASED') return {status:'COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN',acknowledged:false,automaticRetry:false};
  return {status:'ACKNOWLEDGED',acknowledged:true,automaticRetry:false};
}

/**
 * Proposed immutable tab schema for the future adapter. Header labels are
 * explicit contract values, not inferred from column position at runtime.
 */
const MANTUL_AUDIT_IDX_LEDGER_HEADERS_V1_ = [
  'EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'
];
const MANTUL_AUDIT_IDX_INDEX_HEADERS_V1_ = [
  'STATE','EVENT_ID','PAYLOAD_DIGEST','LEDGER_ROW','SCHEMA_VERSION'
];

/**
 * Pure metadata validator. Runtime adapter must supply a complete read-only
 * metadata snapshot from the pinned spreadsheet before acquiring the lock.
 * Grid dimensions are exact: headers + preallocated data/slot capacity.
 */
function mantulAuditIdxDesignValidateWorkbookMetadata_(meta,expected) {
  const m=meta||{},x=expected||{};
  if(typeof x.spreadsheetId!=='string'||!x.spreadsheetId||
     m.spreadsheetId!==x.spreadsheetId)
    return {status:'SPREADSHEET_ID_MISMATCH',valid:false};
  if(!Array.isArray(m.sheets)||m.sheets.length<2)
    return {status:'SHEET_METADATA_INCOMPLETE',valid:false};
  const ids=m.sheets.map(s=>s&&s.sheetId);
  const names=m.sheets.map(s=>s&&s.title);
  if(ids.some(v=>!Number.isSafeInteger(v)||v<0)||new Set(ids).size!==ids.length||
     names.some(v=>typeof v!=='string'||!v)||new Set(names).size!==names.length)
    return {status:'SHEET_METADATA_DUPLICATE_OR_INVALID',valid:false};
  const ledger=m.sheets.find(s=>s.title===x.ledgerTitle);
  const index=m.sheets.find(s=>s.title===x.indexTitle);
  if(!ledger||!index||ledger.sheetId===index.sheetId)
    return {status:'REQUIRED_TAB_MISSING_OR_COLLIDED',valid:false};
  if(ledger.sheetId!==x.ledgerSheetId||index.sheetId!==x.indexSheetId)
    return {status:'SHEET_ID_MISMATCH',valid:false};
  const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
  if(!same(ledger.headers,MANTUL_AUDIT_IDX_LEDGER_HEADERS_V1_)||
     !same(index.headers,MANTUL_AUDIT_IDX_INDEX_HEADERS_V1_))
    return {status:'HEADER_SCHEMA_MISMATCH',valid:false};
  if(!Number.isSafeInteger(x.ledgerCapacity)||x.ledgerCapacity<1||
     !Number.isSafeInteger(x.indexCapacity)||x.indexCapacity<16||
     !Number.isInteger(Math.log2(x.indexCapacity))||
     !Number.isSafeInteger(x.reserveCells)||x.reserveCells<0||
     !Number.isSafeInteger(x.workbookCellLimit)||x.workbookCellLimit<1)
    return {status:'EXPECTED_CAPACITY_INVALID',valid:false};
  if(ledger.gridRows!==x.ledgerCapacity+1||ledger.gridColumns!==7||
     index.gridRows!==x.indexCapacity+1||index.gridColumns!==5)
    return {status:'TARGET_GRID_DIMENSION_MISMATCH',valid:false};
  let allocated=0;
  for(const sh of m.sheets) {
    if(!Number.isSafeInteger(sh.gridRows)||sh.gridRows<1||
       !Number.isSafeInteger(sh.gridColumns)||sh.gridColumns<1)
      return {status:'WORKBOOK_GRID_METADATA_INVALID',valid:false};
    allocated+=sh.gridRows*sh.gridColumns;
    if(!Number.isSafeInteger(allocated))
      return {status:'WORKBOOK_GRID_TOTAL_UNSAFE',valid:false};
  }
  const projected=allocated+x.reserveCells;
  if(projected>x.workbookCellLimit)
    return {status:'WORKBOOK_CELL_BUDGET_EXCEEDED',valid:false,allocatedCells:allocated,
      reserveCells:x.reserveCells,projectedCells:projected};
  return {status:'METADATA_VALID',valid:true,allocatedCells:allocated,
    reserveCells:x.reserveCells,projectedCells:projected,
    ledgerSheetId:ledger.sheetId,indexSheetId:index.sheetId};
}

/** Validate the exact two-range UpdateCells plan before dispatch. */
function mantulAuditIdxDesignValidateBatchPlan_(plan,expected) {
  const x=expected||{};
  if(!plan||plan.spreadsheetId!==x.spreadsheetId||
     !Array.isArray(plan.requests)||plan.requests.length!==2)
    return {status:'BATCH_PLAN_SHAPE_INVALID',valid:false};
  const a=plan.requests[0]&&plan.requests[0].updateCells;
  const b=plan.requests[1]&&plan.requests[1].updateCells;
  if(!a||!b||Object.keys(plan.requests[0]).length!==1||
     Object.keys(plan.requests[1]).length!==1)
    return {status:'BATCH_REQUEST_TYPE_INVALID',valid:false};
  const ar=a.range,br=b.range;
  if(!ar||!br||ar.sheetId!==x.ledgerSheetId||br.sheetId!==x.indexSheetId||
     ar.sheetId===br.sheetId)
    return {status:'BATCH_SHEET_ID_INVALID',valid:false};
  if(ar.startRowIndex<1||ar.endRowIndex!==ar.startRowIndex+1||
     ar.endRowIndex>x.ledgerGridRows||ar.startColumnIndex!==0||
     ar.endColumnIndex!==7||br.startRowIndex<1||
     br.endRowIndex!==br.startRowIndex+1||br.endRowIndex>x.indexGridRows||
     br.startColumnIndex!==0||br.endColumnIndex!==5)
    return {status:'BATCH_RANGE_OUT_OF_BOUNDS',valid:false};
  if(a.fields!=='userEnteredValue'||b.fields!=='userEnteredValue'||
     !Array.isArray(a.rows)||a.rows.length!==1||
     !Array.isArray(a.rows[0].values)||a.rows[0].values.length!==7||
     !Array.isArray(b.rows)||b.rows.length!==1||
     !Array.isArray(b.rows[0].values)||b.rows[0].values.length!==5)
    return {status:'BATCH_CELL_SHAPE_INVALID',valid:false};
  return {status:'BATCH_PLAN_VALID',valid:true};
}

function testMantulAuditEventIdIndexDesignContractStage1() {
  let tests=0;
  const failures=[];
  const check=(name,condition,detail)=>{
    tests++;
    if (!condition) failures.push({name:name,detail:detail||null});
  };
  const id=(prefix,tail)=>'MRA1_'+String(prefix).padStart(8,'0')+String(tail||'').toLowerCase().padEnd(56,'0').slice(0,56);
  const digest=n=>String(n).padStart(64,'0');
  const event=(eventId,n)=>({eventId:eventId,payloadDigest:digest(n),
    envelopeCanonical:'{"eventId":"'+eventId+'","payload":'+n+'}',
    actor:'operator@example.invalid',eventType:'RESTORE_TEST',occurredAt:1700000000000});
  const slot=(e,row)=>({state:MANTUL_AUDIT_IDX_DESIGN_OCCUPIED_V1_,eventId:e.eventId,
    payloadDigest:e.payloadDigest,ledgerRow:row,schemaVersion:1});
  const cap=16,max=8;
  const e1=event(id('00000010','A'),1); // home 0
  const e2=event(id('00000010','B'),2); // same home; full EVENT_ID differs
  const slots=new Array(cap).fill(null);
  slots[0]=slot(e1,2);
  const collision=mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(slots,e2,cap,max),e2,cap,max);
  check('full_event_id_not_hash_prefix_identity',collision.status==='INDEX_INSERT_SLOT'&&collision.slotIndex===1);
  check('deterministic_home_slot',mantulAuditIdxDesignHome_(e1.eventId,cap)===0&&
    mantulAuditIdxDesignHome_(e1.eventId,cap)===mantulAuditIdxDesignHome_(e1.eventId,cap));

  const wrapSlots=new Array(cap).fill(null);
  const wrapA=event(id('0000000F','A'),3),wrapB=event(id('0000000F','B'),4);
  wrapSlots[15]=slot(wrapA,2);
  const wrap=mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(wrapSlots,wrapB,cap,max),wrapB,cap,max);
  check('probe_wraparound',wrap.status==='INDEX_INSERT_SLOT'&&wrap.slotIndex===0);
  const wrapSnapshot=mantulAuditIdxDesignSnapshot_(wrapSlots,wrapB,cap,max);
  check('bounded_snapshot_wraparound_logical_order',
    wrapSnapshot.probes[0].index===15&&wrapSnapshot.probes[1].index===0&&
    wrapSnapshot.probes.length===max);
  check('incomplete_source_read_rejected',(()=>{
    const partial=wrapSlots.slice(); delete partial[0];
    try { mantulAuditIdxDesignSnapshot_(partial,wrapB,cap,max); return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SOURCE_SLOT_NOT_READ'; }
  })());
  check('missing_snapshot_slot_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(wrapSnapshot)); delete bad.probes[0].slot;
    try { mantulAuditIdxDesignInspect_(bad,wrapB,cap,max); return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SNAPSHOT_SEQUENCE_INVALID'; }
  })());
  check('undefined_snapshot_slot_rejected',(()=>{
    const bad={capacity:cap,homeIndex:wrapSnapshot.homeIndex,maxProbe:max,
      probes:wrapSnapshot.probes.map((p,i)=>i===0?{index:p.index,slot:undefined}:p)};
    try { mantulAuditIdxDesignInspect_(bad,wrapB,cap,max); return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SNAPSHOT_SEQUENCE_INVALID'; }
  })());
  check('duplicate_probe_index_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(wrapSnapshot)); bad.probes[1].index=bad.probes[0].index;
    try { mantulAuditIdxDesignInspect_(bad,wrapB,cap,max); return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SNAPSHOT_SEQUENCE_INVALID'; }
  })());
  check('reordered_probe_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(wrapSnapshot)); [bad.probes[0],bad.probes[1]]=[bad.probes[1],bad.probes[0]];
    try { mantulAuditIdxDesignInspect_(bad,wrapB,cap,max); return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SNAPSHOT_SEQUENCE_INVALID'; }
  })());
  check('out_of_window_probe_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(wrapSnapshot)); bad.probes[0].index=7;
    try { mantulAuditIdxDesignInspect_(bad,wrapB,cap,max); return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SNAPSHOT_SEQUENCE_INVALID'; }
  })());
  check('explicit_null_is_a_verified_empty_slot',
    mantulAuditIdxDesignInspect_(wrapSnapshot,wrapB,cap,max).status==='INDEX_INSERT_SLOT');
  check('undefined_slot_is_not_a_verified_empty_slot',(()=>{
    try { mantulAuditIdxDesignValidateSlot_(undefined); return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_INDEX_SLOT_CORRUPT'; }
  })());


  const exactSlots=new Array(cap).fill(null);exactSlots[0]=slot(e1,2);
  const found=mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(exactSlots,e1,cap,max),e1,cap,max);
  check('index_match_requires_ledger_verification',found.status==='INDEX_MATCH_NEEDS_LEDGER_VERIFY'&&found.match.slot.ledgerRow===2);
  const exactPair=mantulAuditIdxDesignVerifyPair_(slot(e1,2),
    {eventId:e1.eventId,payloadDigest:e1.payloadDigest,envelopeCanonical:e1.envelopeCanonical,row:2},e1);
  check('exact_pair_replay',exactPair.status==='ALREADY_RECORDED_EXACT'&&exactPair.acknowledged);

  const changed=event(e1.eventId,9);
  check('same_event_id_changed_payload_conflict',
    mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(exactSlots,changed,cap,max),changed,cap,max).status==='EVENT_ID_PAYLOAD_CONFLICT');
  check('ledger_canonical_is_authoritative',
    mantulAuditIdxDesignVerifyPair_(slot(e1,2),
      {eventId:e1.eventId,payloadDigest:e1.payloadDigest,envelopeCanonical:'{"tampered":true}',row:2},e1)
      .status==='INDEX_LEDGER_INTEGRITY_FAILURE');

  const duplicateSlots=new Array(cap).fill(null);
  duplicateSlots[0]=slot(e1,2);duplicateSlots[1]=slot(e1,3);
  check('duplicate_id_slots_fail_closed',
    mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(duplicateSlots,e1,cap,max),e1,cap,max).status==='INDEX_DUPLICATE_EVENT_ID');
  const gapSlots=new Array(cap).fill(null);
  gapSlots[1]=slot(e1,2);
  check('same_id_after_empty_slot_is_integrity_failure',
    mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(gapSlots,e1,cap,max),e1,cap,max).status==='INDEX_CHAIN_CORRUPT');
  const corruptSlots=new Array(cap).fill(null);
  corruptSlots[0]={state:'OCCUPIED',eventId:'BROKEN'};
  check('corrupt_slot_fails_closed',
    mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(corruptSlots,e1,cap,max),e1,cap,max).status==='INDEX_SLOT_CORRUPT');

  const fullSlots=new Array(cap).fill(null);
  for(let i=0;i<max;i++) fullSlots[i]=slot(event(id('00000010',String(i)),i+10),i+2);
  check('probe_limit_exhaustion_fails_closed',
    mantulAuditIdxDesignInspect_(mantulAuditIdxDesignSnapshot_(fullSlots,e1,cap,max),e1,cap,max).status==='INDEX_PROBE_LIMIT');
  check('invalid_capacity_rejected',(()=>{
    try { mantulAuditIdxDesignConfig_(15,4); return false; } catch(e) {
      return e.message==='MANTUL_AUDIT_IDX_DESIGN_CAPACITY_MUST_BE_POWER_OF_TWO';
    }
  })());
  check('invalid_probe_bound_rejected',(()=>{
    try { mantulAuditIdxDesignConfig_(16,65); return false; } catch(e) {
      return e.message==='MANTUL_AUDIT_IDX_DESIGN_MAX_PROBE_INVALID';
    }
  })());

  const nestedEvent={envelope:{eventId:e1.eventId,payloadDigest:e1.payloadDigest,
    actor:e1.actor,eventType:e1.eventType,occurredAt:e1.occurredAt},envelopeCanonical:e1.envelopeCanonical};
  const plan=mantulAuditIdxDesignBuildBatch_({event:nestedEvent,spreadsheetId:'FAKE_SPREADSHEET',ledgerSheetId:10,indexSheetId:11,
    ledgerRow:7,slotIndex:3,capacity:16,ledgerTargetBlank:true,indexSlotEmpty:true});
  check('one_batch_contains_both_sheet_updates',plan.requests.length===2&&
    plan.requests[0].updateCells.range.sheetId===10&&plan.requests[1].updateCells.range.sheetId===11);
  check('ledger_and_index_coordinates_are_exact',
    plan.requests[0].updateCells.range.startRowIndex===6&&
    plan.requests[1].updateCells.range.startRowIndex===4&&
    plan.requests[0].updateCells.range.endColumnIndex===7&&
    plan.requests[1].updateCells.range.endColumnIndex===5);
  check('actual_stage2_event_shape_supported',plan.requests[0].updateCells.rows[0].values[0].userEnteredValue.stringValue===e1.eventId);
  check('ledger_and_index_values_are_typed',
    plan.requests[0].updateCells.rows[0].values[5].userEnteredValue.numberValue===1700000000000&&
    plan.requests[1].updateCells.rows[0].values[3].userEnteredValue.numberValue===7);


  const rawLedger=plan.requests[0].updateCells.rows[0].values.map(c=>c.userEnteredValue);
  const rawIndex=plan.requests[1].updateCells.rows[0].values.map(c=>c.userEnteredValue);
  check('raw_seven_and_five_cell_readback_exact',
    mantulAuditIdxDesignVerifyRawRows_(rawLedger,rawIndex,nestedEvent,7).status==='READBACK_EXACT');
  check('raw_ledger_readback_rejects_short_row',
    mantulAuditIdxDesignVerifyRawRows_(rawLedger.slice(0,6),rawIndex,nestedEvent,7).status==='READBACK_SHAPE_INVALID');
  check('raw_index_readback_rejects_pointer_mismatch',(()=>{
    const bad=rawIndex.slice();bad[3]={numberValue:8};
    return mantulAuditIdxDesignVerifyRawRows_(rawLedger,bad,nestedEvent,7).status==='READBACK_VALUE_MISMATCH';
  })());
  check('raw_ledger_readback_preserves_numeric_epoch',
    typeof rawLedger[5].numberValue==='number'&&rawLedger[5].numberValue===1700000000000);

  const splitRanges=mantulAuditIdxDesignReadProbeRanges_(14,16,4);
  check('wraparound_uses_two_exact_ranges',
    splitRanges.length===2&&splitRanges[0].startIndex===14&&splitRanges[0].endIndex===16&&
    splitRanges[1].startIndex===0&&splitRanges[1].endIndex===2);
  const splitSnapshot=mantulAuditIdxDesignSnapshotFromRanges_([
    [[null],[null]],[[null],[null]]
  ],14,16,4);
  check('two_range_readback_preserves_logical_order',
    splitSnapshot.probes.map(p=>p.index).join(',')==='14,15,0,1');
  check('short_range_response_rejected',(()=>{
    try { mantulAuditIdxDesignSnapshotFromRanges_([[[null]] ,[[null],[null]]],14,16,4);return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_RANGE_RESPONSE_LENGTH_INVALID'; }
  })());
  check('missing_range_response_rejected',(()=>{
    try { mantulAuditIdxDesignSnapshotFromRanges_([[[null],[null]]],14,16,4);return false; }
    catch(e) { return e.message==='MANTUL_AUDIT_IDX_DESIGN_RANGE_RESPONSE_COUNT_INVALID'; }
  })());

  const targetState={ledger:{},index:new Array(16).fill(null)};
  check('preallocated_ledger_target_and_index_slot_blank',
    mantulAuditIdxDesignCheckTargets_({ledgerRow:7,ledgerCapacity:5000,slotIndex:3,indexCapacity:16},targetState).status==='TARGETS_BLANK');
  targetState.ledger[7]={};
  check('occupied_ledger_target_rejected',
    mantulAuditIdxDesignCheckTargets_({ledgerRow:7,ledgerCapacity:5000,slotIndex:3,indexCapacity:16},targetState).status==='LEDGER_TARGET_OCCUPIED');
  delete targetState.ledger[7];targetState.index[3]=slot(e1,7);
  check('occupied_index_slot_rejected',
    mantulAuditIdxDesignCheckTargets_({ledgerRow:7,ledgerCapacity:5000,slotIndex:3,indexCapacity:16},targetState).status==='INDEX_SLOT_OCCUPIED');
  check('ledger_capacity_exhaustion_rejected',
    mantulAuditIdxDesignCheckTargets_({ledgerRow:5002,ledgerCapacity:5000,slotIndex:3,indexCapacity:16},{ledger:{},index:new Array(16).fill(null)}).status==='LEDGER_CAPACITY_EXHAUSTED');

  check('lock_release_failure_never_acknowledged',
    mantulAuditIdxDesignFinalizeAttempt_('APPLIED','EXACT','RELEASE_FAILED').acknowledged===false&&
    mantulAuditIdxDesignFinalizeAttempt_('APPLIED','EXACT','RELEASE_FAILED').status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN');
  check('ack_requires_confirmed_dispatch_readback_and_release',
    mantulAuditIdxDesignFinalizeAttempt_('APPLIED','EXACT','RELEASED').status==='ACKNOWLEDGED');
  check('ambiguous_dispatch_never_acknowledged_or_retried',
    mantulAuditIdxDesignFinalizeAttempt_('AMBIGUOUS','EXACT','RELEASED').acknowledged===false&&
    mantulAuditIdxDesignFinalizeAttempt_('AMBIGUOUS','EXACT','RELEASED').automaticRetry===false);


  const expectedMeta={spreadsheetId:'FAKE_SPREADSHEET',ledgerTitle:'AUDIT_EVENTS',indexTitle:'EVENT_ID_INDEX',
    ledgerSheetId:10,indexSheetId:11,ledgerCapacity:5000,indexCapacity:16384,
    reserveCells:1000,workbookCellLimit:10000000};
  const validMeta={spreadsheetId:'FAKE_SPREADSHEET',sheets:[
    {sheetId:10,title:'AUDIT_EVENTS',headers:MANTUL_AUDIT_IDX_LEDGER_HEADERS_V1_.slice(),gridRows:5001,gridColumns:7},
    {sheetId:11,title:'EVENT_ID_INDEX',headers:MANTUL_AUDIT_IDX_INDEX_HEADERS_V1_.slice(),gridRows:16385,gridColumns:5},
    {sheetId:12,title:'OTHER',headers:['A'],gridRows:100,gridColumns:10}
  ]};
  check('pinned_spreadsheet_and_tab_metadata_valid',
    mantulAuditIdxDesignValidateWorkbookMetadata_(validMeta,expectedMeta).status==='METADATA_VALID');
  check('spreadsheet_id_mismatch_rejected',(()=>{
    const bad=Object.assign({},validMeta,{spreadsheetId:'OTHER'});
    return mantulAuditIdxDesignValidateWorkbookMetadata_(bad,expectedMeta).status==='SPREADSHEET_ID_MISMATCH';
  })());
  check('sheet_id_mismatch_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(validMeta));bad.sheets[0].sheetId=99;
    return mantulAuditIdxDesignValidateWorkbookMetadata_(bad,expectedMeta).status==='SHEET_ID_MISMATCH';
  })());
  check('header_order_or_name_mismatch_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(validMeta));bad.sheets[1].headers[1]='SHORT_ID';
    return mantulAuditIdxDesignValidateWorkbookMetadata_(bad,expectedMeta).status==='HEADER_SCHEMA_MISMATCH';
  })());
  check('grid_dimension_mismatch_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(validMeta));bad.sheets[0].gridRows++;
    return mantulAuditIdxDesignValidateWorkbookMetadata_(bad,expectedMeta).status==='TARGET_GRID_DIMENSION_MISMATCH';
  })());
  check('duplicate_sheet_id_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(validMeta));bad.sheets[2].sheetId=10;
    return mantulAuditIdxDesignValidateWorkbookMetadata_(bad,expectedMeta).status==='SHEET_METADATA_DUPLICATE_OR_INVALID';
  })());
  check('workbook_cell_budget_includes_all_tabs_and_reserve',
    mantulAuditIdxDesignValidateWorkbookMetadata_(validMeta,expectedMeta).projectedCells===
      5001*7+16385*5+100*10+1000);
  check('workbook_cell_budget_overrun_rejected',(()=>{
    const small=Object.assign({},expectedMeta,{workbookCellLimit:100000});
    return mantulAuditIdxDesignValidateWorkbookMetadata_(validMeta,small).status==='WORKBOOK_CELL_BUDGET_EXCEEDED';
  })());


  const planExpectation={spreadsheetId:'FAKE_SPREADSHEET',ledgerSheetId:10,indexSheetId:11,
    ledgerGridRows:5001,indexGridRows:16385};
  check('batch_plan_exact_shape_validated',
    mantulAuditIdxDesignValidateBatchPlan_(plan,planExpectation).status==='BATCH_PLAN_VALID');
  check('batch_plan_wrong_spreadsheet_rejected',(()=>{
    const bad=Object.assign({},plan,{spreadsheetId:'OTHER'});
    return mantulAuditIdxDesignValidateBatchPlan_(bad,planExpectation).status==='BATCH_PLAN_SHAPE_INVALID';
  })());
  check('batch_plan_wrong_sheet_id_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(plan));bad.requests[1].updateCells.range.sheetId=10;
    return mantulAuditIdxDesignValidateBatchPlan_(bad,planExpectation).status==='BATCH_SHEET_ID_INVALID';
  })());
  check('batch_plan_extra_request_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(plan));bad.requests.push({appendCells:{}});
    return mantulAuditIdxDesignValidateBatchPlan_(bad,planExpectation).status==='BATCH_PLAN_SHAPE_INVALID';
  })());
  check('batch_plan_ledger_out_of_grid_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(plan));bad.requests[0].updateCells.range.endRowIndex=5002;
    return mantulAuditIdxDesignValidateBatchPlan_(bad,planExpectation).status==='BATCH_RANGE_OUT_OF_BOUNDS';
  })());
  check('batch_plan_index_out_of_grid_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(plan));bad.requests[1].updateCells.range.endRowIndex=16386;
    return mantulAuditIdxDesignValidateBatchPlan_(bad,planExpectation).status==='BATCH_RANGE_OUT_OF_BOUNDS';
  })());
  check('batch_plan_wrong_cell_width_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(plan));bad.requests[0].updateCells.rows[0].values.pop();
    return mantulAuditIdxDesignValidateBatchPlan_(bad,planExpectation).status==='BATCH_CELL_SHAPE_INVALID';
  })());
  check('batch_plan_wrong_fields_mask_rejected',(()=>{
    const bad=JSON.parse(JSON.stringify(plan));bad.requests[1].updateCells.fields='*';
    return mantulAuditIdxDesignValidateBatchPlan_(bad,planExpectation).status==='BATCH_CELL_SHAPE_INVALID';
  })());

  const rejectedState={ledger:{},index:new Array(cap).fill(null)};
  const rejected=mantulAuditIdxDesignFakeAtomicApply_(rejectedState,plan,'REJECT_BEFORE_APPLY');
  check('nonblank_target_precondition_rejected',(()=>{
    try { mantulAuditIdxDesignBuildBatch_({event:e1,spreadsheetId:'FAKE_SPREADSHEET',
      ledgerSheetId:10,indexSheetId:11,ledgerRow:7,slotIndex:3,capacity:16,
      ledgerTargetBlank:false,indexSlotEmpty:true}); return false; } catch(e) { return true; }
  })());
  check('fake_atomic_rejection_changes_neither_side',
    rejected.kind==='DEFINITE_NO_WRITE'&&!rejectedState.ledger[7]&&!rejectedState.index[3]);

  const ambiguousState={ledger:{},index:new Array(cap).fill(null)};
  const ambiguous=mantulAuditIdxDesignFakeAtomicApply_(ambiguousState,plan,'THROW_AFTER_APPLY');
  check('ambiguous_after_dispatch_fake_applies_pair_together',
    ambiguous.kind==='AMBIGUOUS_AFTER_APPLY'&&!!ambiguousState.ledger[7]&&!!ambiguousState.index[3]);
  check('ambiguous_pair_reconciles_as_committed_unacknowledged',
    mantulAuditIdxDesignReconcileAmbiguous_(ambiguousState.index[3],ambiguousState.ledger[7],e1)
      .status==='COMMITTED_UNACKNOWLEDGED');
  check('ambiguous_neither_side_remains_unknown',
    mantulAuditIdxDesignReconcileAmbiguous_(null,null,e1).status==='OUTCOME_UNKNOWN');
  check('missing_readback_is_unknown_not_empty',
    mantulAuditIdxDesignReconcileAmbiguous_(undefined,undefined,e1).reason==='READBACK_INCOMPLETE');
  check('one_missing_readback_side_is_unknown_not_integrity_claim',
    mantulAuditIdxDesignReconcileAmbiguous_(undefined,null,e1).status==='OUTCOME_UNKNOWN');
  check('ambiguous_one_side_fails_closed',
    mantulAuditIdxDesignReconcileAmbiguous_(ambiguousState.index[3],null,e1)
      .status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('ambiguous_path_never_auto_retries',
    mantulAuditIdxDesignReconcileAmbiguous_(null,null,e1).automaticRetry===false);

  const goodRecoverySlot=slot(e1,7);
  const goodRecoveryLedger={eventId:e1.eventId,payloadDigest:e1.payloadDigest,
    envelopeCanonical:e1.envelopeCanonical,row:7};
  check('recovery_index_only_fails_closed',
    mantulAuditIdxDesignReconcileAmbiguous_(goodRecoverySlot,null,e1).status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('recovery_ledger_only_fails_closed',
    mantulAuditIdxDesignReconcileAmbiguous_(null,goodRecoveryLedger,e1).status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('recovery_wrong_ledger_pointer_fails_closed',
    mantulAuditIdxDesignReconcileAmbiguous_(goodRecoverySlot,
      Object.assign({},goodRecoveryLedger,{row:8}),e1).status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('recovery_ledger_digest_mismatch_fails_closed',
    mantulAuditIdxDesignReconcileAmbiguous_(goodRecoverySlot,
      Object.assign({},goodRecoveryLedger,{payloadDigest:digest(88)}),e1).status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('recovery_ledger_event_id_mismatch_fails_closed',
    mantulAuditIdxDesignReconcileAmbiguous_(goodRecoverySlot,
      Object.assign({},goodRecoveryLedger,{eventId:id('00000010','OTHER')}),e1).status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('recovery_ledger_envelope_mismatch_fails_closed',
    mantulAuditIdxDesignReconcileAmbiguous_(goodRecoverySlot,
      Object.assign({},goodRecoveryLedger,{envelopeCanonical:'{"tampered":true}'}),e1).status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('recovery_corrupt_index_slot_is_classified_not_thrown',
    mantulAuditIdxDesignReconcileAmbiguous_({state:'OCCUPIED',eventId:'BROKEN'},
      goodRecoveryLedger,e1).status==='INDEX_LEDGER_INTEGRITY_FAILURE');
  check('recovery_same_id_different_payload_is_conflict',
    mantulAuditIdxDesignReconcileAmbiguous_(slot(changed,7),
      {eventId:changed.eventId,payloadDigest:changed.payloadDigest,
       envelopeCanonical:changed.envelopeCanonical,row:7},e1).status==='EVENT_ID_PAYLOAD_CONFLICT');
  check('recovery_exact_pair_is_committed_but_not_acknowledged',
    mantulAuditIdxDesignReconcileAmbiguous_(goodRecoverySlot,goodRecoveryLedger,e1).status==='COMMITTED_UNACKNOWLEDGED'&&
    mantulAuditIdxDesignReconcileAmbiguous_(goodRecoverySlot,goodRecoveryLedger,e1).acknowledged===false);
  check('applied_but_readback_mismatch_is_committed_unverified',
    mantulAuditIdxDesignFinalizeAttempt_('APPLIED','MISMATCH','RELEASED').status==='COMMITTED_UNVERIFIED'&&
    mantulAuditIdxDesignFinalizeAttempt_('APPLIED','MISMATCH','RELEASED').acknowledged===false);
  check('definite_batch_rejection_is_not_confirmed_and_not_retried',
    mantulAuditIdxDesignFinalizeAttempt_('REJECTED','NOT_RUN','RELEASED').status==='WRITE_NOT_CONFIRMED'&&
    mantulAuditIdxDesignFinalizeAttempt_('REJECTED','NOT_RUN','RELEASED').automaticRetry===false);
  check('unrecognized_dispatch_state_is_unknown_not_definite_rejection',
    mantulAuditIdxDesignFinalizeAttempt_('MALFORMED','NOT_RUN','RELEASED').status==='OUTCOME_UNKNOWN'&&
    mantulAuditIdxDesignFinalizeAttempt_('MALFORMED','NOT_RUN','RELEASED').automaticRetry===false);
  check('readback_exact_but_lock_release_unknown_withholds_ack',
    mantulAuditIdxDesignFinalizeAttempt_('APPLIED','EXACT','UNKNOWN').status==='COMMITTED_UNACKNOWLEDGED_LOCK_RELEASE_UNKNOWN'&&
    mantulAuditIdxDesignFinalizeAttempt_('APPLIED','EXACT','UNKNOWN').acknowledged===false);

  const result={ok:failures.length===0,testOnly:true,phase:'EVENT_ID_INDEX_DESIGN_FAKE_CONTRACT',
    tests:tests,failures:failures,
    spreadsheetAccess:false,advancedSheetsAccess:false,scriptPropertiesAccess:false,
    realLockAccess:false,sinkCreated:false,productionAccess:false,backupAccess:false,
    gateAccess:false,factAccess:false,restoreWriterAccess:false,triggerAccess:false,
    deployment:false,productionMutation:false,exactlyOnceClaimed:false,
    note:'Pure in-memory design contract only; not proof of real Sheets batch atomicity, Apps Script locks, or performance.'};
  console.log('MANTUL AUDIT EVENT_ID INDEX DESIGN CONTRACT: '+JSON.stringify(result));
  return result;
}
