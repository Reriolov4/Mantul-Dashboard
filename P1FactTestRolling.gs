/**
 * P1_FACT_TEST — RAW-authoritative test fact, attached to the rolling two-month refresh.
 * P1_FACT and RAW_DATA_SALES are read-only in this module.
 * TARGET and BE are user-maintained fields and are preserved by the dimension key.
 */
const P1_FACT_TEST_SHEET_NAME_ = 'P1_FACT_TEST';
const P1_FACT_TEST_HEADERS_ = [
  'YEAR','MONTH','SUBDIST','SUBBRAND','BRAND','CATEGORY','SBU','PIC',
  'PF_MONTHLY','PF_QUARTERLY','VAL','SALES_TYPE','TARGET','BE'
];

function mantulP1FactTestKey_(row) {
  return JSON.stringify(row.slice(0,10).concat([row[11]]));
}

function mantulP1FactTestMapRawRow_(r) {
  return [
    Number(r[0]), page2Month_(r[1]), String(r[15] == null ? '' : r[15]).trim(),
    String(r[5] == null ? '' : r[5]).trim(),
    String(r[6] == null ? '' : r[6]).trim(),
    String(r[19] == null ? '' : r[19]).trim(),
    String(r[21] == null ? '' : r[21]).trim(),
    String(r[16] == null ? '' : r[16]).trim(),
    String(r[22] == null ? '' : r[22]).trim(),
    String(r[23] == null ? '' : r[23]).trim(),
    Number(r[12]) || 0,
    String(r[14] == null ? '' : r[14]).trim().toUpperCase(),
    '', ''
  ];
}

function mantulP1FactTestGroup_(rawRows) {
  const grouped = new Map();
  let sourceRows = 0, value = 0;
  rawRows.forEach(rawRow => {
    const row = mantulP1FactTestMapRawRow_(rawRow);
    if (!Number.isFinite(row[0]) || !row[1] || !row[11]) return;
    const key = mantulP1FactTestKey_(row);
    let current = grouped.get(key);
    if (!current) {
      current = row.slice();
      current[10] = 0;
      grouped.set(key, current);
    }
    current[10] += row[10];
    sourceRows++;
    value += row[10];
  });
  return { rows:Array.from(grouped.values()), metrics:{sourceRows:sourceRows,value:value} };
}

function mantulP1FactTestReadManual_(sheet, startRow, rowCount) {
  const manual = new Map();
  if (!rowCount) return manual;
  sheet.getRange(startRow,1,rowCount,14).getValues().forEach(row => {
    const target = row[12], be = row[13];
    if ((target !== '' && target !== null) || (be !== '' && be !== null)) {
      manual.set(mantulP1FactTestKey_(row), {target:target,be:be});
    }
  });
  return manual;
}

function mantulP1FactTestApplyManual_(rows, manual) {
  const seen = new Set();
  rows.forEach(row => {
    const key = mantulP1FactTestKey_(row), saved = manual.get(key);
    if (saved) {
      row[12] = saved.target;
      row[13] = saved.be;
      seen.add(key);
    }
  });
  // Keep manually maintained planning rows even if a refreshed RAW period no
  // longer contains that exact dimension. Their actual VAL becomes zero.
  manual.forEach((saved,key) => {
    if (seen.has(key)) return;
    const old = key;
    // The original dimension tuple is retained in the map key's companion row.
    if (saved.row) {
      const carried = saved.row.slice();
      carried[10] = 0;
      carried[12] = saved.target;
      carried[13] = saved.be;
      rows.push(carried);
    }
  });
  return rows;
}

function mantulP1FactTestRefresh_() {
  const started = Date.now();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let sheet = null, saved = null;
  try {
    const ss = getDatabase_();
    const raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
    if (!raw) throw new Error('P1_TEST_RAW_MISSING');
    validateRawDatabaseHeaders_(raw.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0]);

    sheet = ss.getSheetByName(P1_FACT_TEST_SHEET_NAME_);
    const isNew = !sheet;
    if (!sheet) sheet = ss.insertSheet(P1_FACT_TEST_SHEET_NAME_);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1,1,1,P1_FACT_TEST_HEADERS_.length).setValues([P1_FACT_TEST_HEADERS_]);
    } else {
      const actual = sheet.getRange(1,1,1,P1_FACT_TEST_HEADERS_.length)
        .getDisplayValues()[0].map(page2HeaderKey_);
      if (!P1_FACT_TEST_HEADERS_.every((h,i) => actual[i] === page2HeaderKey_(h)))
        throw new Error('P1_TEST_HEADER_MISMATCH');
    }

    const last = mantulRawLastDataRow_(raw);
    if (last < 2) throw new Error('P1_TEST_RAW_EMPTY');
    const isInitial = sheet.getLastRow() < 2;
    if (isInitial) {
      const rawRows = raw.getRange(2,1,last-1,RAW_SALES_COLUMN_COUNT).getValues();
      const built = mantulP1FactTestGroup_(rawRows);
      const readValue = rawRows.reduce((sum,r) => sum + (Number(r[12]) || 0),0);
      if (!mantulRollingClose_(readValue,built.metrics.value))
        throw new Error('P1_TEST_INITIAL_VALUE_RECONCILIATION_FAILED');
      if (built.rows.length) mantulRollingWrite_(sheet,2,built.rows,14);
      SpreadsheetApp.flush();
      const result = {ok:true,status:'INITIAL_BUILD_COMPLETE',sheet:P1_FACT_TEST_SHEET_NAME_,
        sourceRows:built.metrics.sourceRows,groupedRows:built.rows.length,value:built.metrics.value,
        targetBe:'BLANK_FOR_MANUAL_ENTRY',elapsedMs:Date.now()-started};
      Logger.log('P1_FACT_TEST INITIAL BUILD: '+JSON.stringify(result));
      return result;
    }

    const source = mantulRollingSourceTail_(raw);
    const periods = source.periods;
    const tail = mantulRollingFindTail_(sheet,periods,'P1_FACT_TEST');
    if (tail.append && tail.lastRow >= 2) {
      const lastPair = sheet.getRange(tail.lastRow,1,1,2).getValues()[0];
      const lastPeriod = mantulRollingPeriod_(lastPair[0],lastPair[1]);
      if (mantulRollingNextPeriod_(lastPeriod) !== source.previousPeriod)
        throw new Error('P1_TEST_ROLLING_BASE_GAP:'+lastPeriod+'->'+source.previousPeriod);
    }
    const manual = new Map();
    if (tail.rows) {
      sheet.getRange(tail.startRow,1,tail.rows,14).getValues().forEach(row => {
        const target=row[12],be=row[13];
        if ((target!==''&&target!==null)||(be!==''&&be!==null))
          manual.set(mantulP1FactTestKey_(row),{target:target,be:be,row:row});
      });
    }
    const built = mantulP1FactTestGroup_(source.values);
    const output = built.rows;
    const seen = new Set();
    output.forEach(row => {
      const key=mantulP1FactTestKey_(row),savedValue=manual.get(key);
      if(savedValue){row[12]=savedValue.target;row[13]=savedValue.be;seen.add(key);}
    });
    manual.forEach((savedValue,key) => {
      if(!seen.has(key)){
        const carried=savedValue.row.slice();
        carried[10]=0;carried[12]=savedValue.target;carried[13]=savedValue.be;
        output.push(carried);
      }
    });
    const actualValue=output.reduce((sum,row)=>sum+(Number(row[10])||0),0);
    if(!mantulRollingClose_(built.metrics.value,actualValue))
      throw new Error('P1_TEST_ROLLING_VALUE_RECONCILIATION_FAILED');

    const oldRows=tail.rows?sheet.getRange(tail.startRow,1,tail.rows,14).getValues():[];
    saved={oldRows:oldRows,oldStart:tail.startRow,oldLast:tail.lastRow,newLast:tail.startRow+output.length-1};
    const requiredLast=saved.newLast;
    if(requiredLast>sheet.getMaxRows())sheet.insertRowsAfter(sheet.getMaxRows(),requiredLast-sheet.getMaxRows());
    if(output.length)mantulRollingWrite_(sheet,tail.startRow,output,14);
    if(oldRows.length>output.length)sheet.getRange(tail.startRow+output.length,1,oldRows.length-output.length,14).clearContent();
    SpreadsheetApp.flush();

    const readback=output.length?sheet.getRange(tail.startRow,1,output.length,14).getValues():[];
    const readValue=readback.reduce((sum,row)=>sum+(Number(row[10])||0),0);
    if(!mantulRollingClose_(built.metrics.value,readValue))
      throw new Error('P1_TEST_ROLLING_READBACK_FAILED');

    const result={ok:true,status:'ROLLING_TWO_MONTH_COMPLETE',sheet:P1_FACT_TEST_SHEET_NAME_,
      rebuiltPeriods:periods,sourceRows:built.metrics.sourceRows,groupedRows:built.rows.length,
      writtenRows:output.length,value:built.metrics.value,
      manualTargetBePreserved:seen.size,manualOnlyRowsCarried:output.length-built.rows.length,
      elapsedMs:Date.now()-started};
    Logger.log('P1_FACT_TEST ROLLING REFRESH: '+JSON.stringify(result));
    return result;
  } catch (err) {
    if (sheet && saved) {
      try {
        if(saved.oldRows.length)mantulRollingWrite_(sheet,saved.oldStart,saved.oldRows,14);
        const extra=saved.newLast-saved.oldLast;
        if(extra>0)sheet.getRange(saved.oldLast+1,1,extra,14).clearContent();
        SpreadsheetApp.flush();
      } catch (restoreErr) {
        throw new Error('P1_TEST_REFRESH_FAILED:'+String(err&&err.message||err)+';ROLLBACK_FAILED:'+String(restoreErr&&restoreErr.message||restoreErr));
      }
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}
