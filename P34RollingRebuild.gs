/**
 * P34 rolling two-month repair.
 * Rebuilds only the latest two contiguous month partitions in P34_EVENT_FACT
 * from the already-validated P2_EVENT_INDEX. RAW_DATA_SALES, P2_EVENT_INDEX,
 * P2_OUTLET_FACT and P1_FACT are never written by this module.
 */

function p34RollingPeriodNext_(period) {
  const m = String(period || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) throw new Error('P34_ROLLING_PERIOD_INVALID:' + period);
  let year = Number(m[1]), month = Number(m[2]) + 1;
  if (month > 12) { month = 1; year++; }
  return String(year) + '-' + String(month).padStart(2, '0');
}

function p34RollingClose_(a, b) {
  return Math.abs(Number(a) - Number(b)) <= Math.max(0.01, Math.abs(Number(a)) * 1e-10);
}

function p34RollingReadSourceTail_(sheet) {
  const last = sheet.getLastRow();
  if (last < 3) throw new Error('P34_ROLLING_SOURCE_TOO_SHORT');
  const pairs = sheet.getRange(2, 1, last - 1, 2).getValues();
  const periodAt = i => mantulFactPeriod_(pairs[i][0], pairs[i][1]);
  const latest = periodAt(pairs.length - 1);
  if (!latest) throw new Error('P34_ROLLING_SOURCE_LAST_PERIOD_INVALID');
  let i = pairs.length - 1;
  while (i >= 0 && periodAt(i) === latest) i--;
  if (i < 0) throw new Error('P34_ROLLING_SOURCE_PREVIOUS_MONTH_MISSING');
  const previous = periodAt(i);
  if (!previous || p34RollingPeriodNext_(previous) !== latest)
    throw new Error('P34_ROLLING_SOURCE_MONTHS_NOT_CONSECUTIVE:' + previous + '>' + latest);
  while (i >= 0 && periodAt(i) === previous) i--;
  const startIndex = i + 1;
  for (let j = 0; j < startIndex; j++) {
    const p = periodAt(j);
    if (p === previous || p === latest)
      throw new Error('P34_ROLLING_SOURCE_TARGET_MONTH_NOT_CONTIGUOUS:' + p);
  }
  return {
    startRow: startIndex + 2,
    lastRow: last,
    rows: pairs.length - startIndex,
    previousPeriod: previous,
    latestPeriod: latest,
    periods: [previous, latest]
  };
}

function p34RollingReadFactTail_(sheet, expected) {
  const last = sheet.getLastRow();
  if (last < 2) return { startRow: 2, lastRow: 1, rows: 0, periods: expected };
  const pairs = sheet.getRange(2, 1, last - 1, 2).getValues();
  const periodAt = i => mantulFactPeriod_(pairs[i][0], pairs[i][1]);
  const target = new Set(expected);
  const lastPeriod = periodAt(pairs.length - 1);
  if (!target.has(lastPeriod)) {
    for (let i = 0; i < pairs.length; i++) {
      if (target.has(periodAt(i)))
        throw new Error('P34_ROLLING_FACT_TARGET_MONTH_IS_NOT_TAIL:' + periodAt(i));
    }
    return { startRow: last + 1, lastRow: last, rows: 0, periods: expected };
  }
  let i = pairs.length - 1;
  while (i >= 0 && target.has(periodAt(i))) i--;
  const startIndex = i + 1;
  for (let j = 0; j < startIndex; j++) {
    const p = periodAt(j);
    if (target.has(p)) throw new Error('P34_ROLLING_FACT_TARGET_MONTH_NOT_CONTIGUOUS:' + p);
  }
  const found = new Set();
  let prior = '';
  for (let j = startIndex; j < pairs.length; j++) {
    const p = periodAt(j);
    if (!target.has(p)) throw new Error('P34_ROLLING_FACT_TAIL_CONTAINS_OTHER_PERIOD:' + p);
    if (prior && prior !== p && p34RollingPeriodNext_(prior) !== p)
      throw new Error('P34_ROLLING_FACT_PERIOD_ORDER_INVALID:' + prior + '>' + p);
    found.add(p);
    prior = p;
  }
  if (lastPeriod === expected[1] && (!found.has(expected[1]) || !found.has(expected[0])))
    throw new Error('P34_ROLLING_FACT_PREVIOUS_MONTH_MISSING; refusing partial latest-tail replacement');
  if (lastPeriod === expected[0] && !found.has(expected[0]))
    throw new Error('P34_ROLLING_FACT_PREVIOUS_MONTH_MISSING');
  if (lastPeriod !== expected[0] && lastPeriod !== expected[1])
    throw new Error('P34_ROLLING_FACT_TAIL_PERIOD_INVALID:' + lastPeriod);
  return { startRow: startIndex + 2, lastRow: last, rows: pairs.length - startIndex, periods: expected };
}

function p34RollingMetrics_(rows) {
  const out = {};
  rows.forEach(r => {
    const period = mantulFactPeriod_(r[0], r[1]);
    if (!period) throw new Error('P34_ROLLING_ROW_PERIOD_INVALID');
    if (!out[period]) out[period] = { rows: 0, sourceRows: 0, value: 0, carton: 0, blankSku: 0, blankSubdist: 0 };
    const x = out[period];
    x.rows++;
    x.sourceRows += Number(r[18]) || 0;
    x.value += Number(r[14]) || 0;
    x.carton += Number(r[15]) || 0;
    if (!String(r[16] == null ? '' : r[16]).trim()) x.blankSku++;
    if (!String(r[17] == null ? '' : r[17]).trim()) x.blankSubdist++;
  });
  return out;
}

function p34RollingBuildRows_(sourceRows) {
  const grouped = new Map();
  sourceRows.forEach(r => {
    const key = JSON.stringify(r.slice(0, 14).concat(r.slice(16, 18)));
    let item = grouped.get(key);
    if (!item) {
      item = r.slice();
      item[14] = 0;
      item[15] = 0;
      item[18] = 0;
      grouped.set(key, item);
    }
    item[18] += Number(r[18]) || 1;
    item[14] += Number(r[14]) || 0;
    item[15] += Number(r[15]) || 0;
  });
  return Array.from(grouped.values());
}

function p34RollingAssertMetrics_(expected, actual, label) {
  Object.keys(expected).forEach(period => {
    const a = expected[period], b = actual[period];
    if (!b || a.sourceRows !== b.sourceRows ||
        !p34RollingClose_(a.value, b.value) || !p34RollingClose_(a.carton, b.carton))
      throw new Error('P34_ROLLING_PARTITION_RECONCILIATION_FAILED:' + label + ':' + period +
        ':' + JSON.stringify({expected: a, actual: b || null}));
  });
}

function p34RollingWriteRows_(sheet, startRow, rows) {
  const width = PAGE34_FACT_HEADERS_.length, batch = 1500;
  for (let i = 0; i < rows.length; i += batch) {
    const part = rows.slice(i, i + batch);
    sheet.getRange(startRow + i, 1, part.length, width).setValues(part);
  }
}

function p34RollingAuditCore_() {
  const ss = getDatabase_(), props = PropertiesService.getScriptProperties();
  const index = ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const fact = ss.getSheetByName(PAGE34_FACT_SHEET_);
  const raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const rawLastRow = raw ? mantulRawLastDataRow_(raw) : 1;
  const expectedIndexLastRow = Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW') || 0);
  const rawRevision = mantulGetRawRevision_() || '';
  const indexRevision = props.getProperty('MANTUL_READ_INDEX_SOURCE_REVISION') || '';
  const readyIndex = !!(raw && index && props.getProperty('MANTUL_READ_INDEX_STATUS') === 'COMPLETE' &&
    props.getProperty('MANTUL_READ_INDEX_SOURCE_ID') === ss.getId() &&
    expectedIndexLastRow === index.getLastRow() && rawLastRow === expectedIndexLastRow &&
    index.getLastColumn() === RAW_SALES_COLUMN_COUNT &&
    !(rawRevision && indexRevision && rawRevision !== indexRevision));
  if (!readyIndex) return {ok: false, readOnly: true, safeToRun: false, reason: 'READ_INDEX_NOT_READY'};
  const header = index.getRange(1, 1, 1, RAW_SALES_COLUMN_COUNT).getDisplayValues()[0].map(page2HeaderKey_);
  const sourceHeadersOk = RAW_SALES_HEADERS.every((v, i) => header[i] === page2HeaderKey_(v));
  const factHeader = fact && fact.getLastColumn() >= PAGE34_FACT_HEADERS_.length
    ? fact.getRange(1, 1, 1, PAGE34_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_) : [];
  const factHeadersOk = !!fact && PAGE34_FACT_HEADERS_.every((v, i) => factHeader[i] === page2HeaderKey_(v));
  const sourceTail = sourceHeadersOk ? p34RollingReadSourceTail_(index) : null;
  const factTail = factHeadersOk && sourceTail ? p34RollingReadFactTail_(fact, sourceTail.periods) : null;
  let gate = null, gateError = '';
  try { gate = mantulGateStatus_(); } catch (e) { gateError = String(e && e.message || e); }
  const sheets = ss.getSheets();
  const allocatedCells = sheets.reduce((sum, sh) => sum + sh.getMaxRows() * sh.getMaxColumns(), 0);
  return {
    ok: sourceHeadersOk && factHeadersOk,
    readOnly: true,
    spreadsheetId: ss.getId(),
    source: {sheet: MANTUL_READ_INDEX_SHEET_, rows: index.getLastRow() - 1, headersOk: sourceHeadersOk, tail: sourceTail},
    target: {sheet: PAGE34_FACT_SHEET_, rows: fact ? Math.max(0, fact.getLastRow() - 1) : 0, headersOk: factHeadersOk, tail: factTail},
    targetPeriods: sourceTail ? sourceTail.periods : [],
    gate: gate,
    allocatedCells: allocatedCells,
    cellLimit: 10000000,
    cellCapacityWithinLimit: allocatedCells <= 10000000,
    indexStatus: props.getProperty('MANTUL_READ_INDEX_STATUS'),
    factStatus: props.getProperty('PAGE34_FACT_STATUS'),
    safeToRun: !!(sourceHeadersOk && factHeadersOk && gate && gate.phase === 'OPEN' &&
      allocatedCells <= 10000000 && sourceTail && factTail),
    note: 'Read-only preflight. Only P34_EVENT_FACT is eligible for replacement.'
  };
}

function auditP34RollingTwoMonthRebuildReadOnly() {
  const report = p34RollingAuditCore_();
  Logger.log('P34 ROLLING TWO-MONTH PREFLIGHT READ-ONLY: ' + JSON.stringify(report));
  return report;
}

function p34RollingRebuildCore_() {
  const started = Date.now();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = getDatabase_(), props = PropertiesService.getScriptProperties();
    const index = mantulGetReadyReadIndex_();
    if (!index) throw new Error('P34_ROLLING_READ_INDEX_NOT_READY');
    const fact = ss.getSheetByName(PAGE34_FACT_SHEET_);
    if (!fact || fact.getLastRow() < 1) throw new Error('P34_ROLLING_FACT_SHEET_MISSING');
    const preflight = p34RollingAuditCore_();
    if (!preflight.safeToRun) throw new Error('P34_ROLLING_PREFLIGHT_BLOCKED:' + JSON.stringify(preflight));
    const sourceTail = preflight.source.tail;
    const factTail = preflight.target.tail;
    const sourceRows = page34ReadRawIndex_(sourceTail.startRow, sourceTail.rows).rows;
    if (sourceRows.length !== sourceTail.rows) throw new Error('P34_ROLLING_SOURCE_ROW_COUNT_MISMATCH');
    const sourceMetrics = p34RollingMetrics_(sourceRows);
    const newRows = p34RollingBuildRows_(sourceRows);
    const newMetrics = p34RollingMetrics_(newRows);
    p34RollingAssertMetrics_(sourceMetrics, newMetrics, 'SOURCE_TO_FACT');
    const oldRows = factTail.rows
      ? fact.getRange(factTail.startRow, 1, factTail.rows, PAGE34_FACT_HEADERS_.length).getValues()
      : [];
    const oldMetrics = p34RollingMetrics_(oldRows);
    const oldLastRow = fact.getLastRow();
    const oldDataRows = Math.max(0, oldLastRow - 1);
    const newDataRows = oldDataRows - oldRows.length + newRows.length;
    const latestStartOffset = newRows.findIndex(r => mantulFactPeriod_(r[0], r[1]) === sourceTail.latestPeriod);
    if (latestStartOffset < 0) throw new Error('P34_ROLLING_LATEST_PARTITION_EMPTY');
    for (let i = latestStartOffset; i < newRows.length; i++) {
      if (mantulFactPeriod_(newRows[i][0], newRows[i][1]) !== sourceTail.latestPeriod)
        throw new Error('P34_ROLLING_GROUPED_PERIOD_ORDER_INVALID');
    }
    const allMetrics = oldDataRows ? fact.getRange(2, 15, oldDataRows, 5).getValues() : [];
    let totalSourceRows = 0, totalValue = 0, totalCarton = 0;
    allMetrics.forEach(r => {
      totalValue += Number(r[0]) || 0;
      totalCarton += Number(r[1]) || 0;
      totalSourceRows += Number(r[4]) || 0;
    });
    const oldTotals = oldRows.reduce((a, r) => {
      a.sourceRows += Number(r[18]) || 0;
      a.value += Number(r[14]) || 0;
      a.carton += Number(r[15]) || 0;
      return a;
    }, {sourceRows: 0, value: 0, carton: 0});
    const newTotals = newRows.reduce((a, r) => {
      a.sourceRows += Number(r[18]) || 0;
      a.value += Number(r[14]) || 0;
      a.carton += Number(r[15]) || 0;
      return a;
    }, {sourceRows: 0, value: 0, carton: 0});
    const nextTotals = {
      sourceRows: totalSourceRows - oldTotals.sourceRows + newTotals.sourceRows,
      value: totalValue - oldTotals.value + newTotals.value,
      carton: totalCarton - oldTotals.carton + newTotals.carton
    };
    const requiredLastRow = factTail.startRow + newRows.length - 1;
    const extraGridRows = Math.max(0, requiredLastRow - fact.getMaxRows());
    if (extraGridRows) {
      const allocated = ss.getSheets().reduce((sum, sh) => sum + sh.getMaxRows() * sh.getMaxColumns(), 0);
      if (allocated + extraGridRows * fact.getMaxColumns() > 10000000)
        throw new Error('P34_ROLLING_CELL_LIMIT_BLOCKED_BEFORE_WRITE');
    }
    const propKeys = [
      'PAGE34_FACT_STATUS','PAGE34_FACT_SOURCE_ID','PAGE34_FACT_SOURCE_ROWS','PAGE34_FACT_WRITTEN',
      'PAGE34_FACT_SOURCE_COUNT','PAGE34_FACT_VAL','PAGE34_FACT_CARTON','PAGE34_FACT_BUILT_AT',
      'PAGE34_FACT_TAIL_START','PAGE34_FACT_TAIL_PERIOD','PAGE34_FACT_TAIL_SOURCE_COUNT',
      'PAGE34_FACT_TAIL_VAL','PAGE34_FACT_TAIL_CARTON'
    ];
    const oldProps = {};
    propKeys.forEach(k => oldProps[k] = props.getProperty(k));
    let writeStarted = false;
    try {
      props.setProperty('PAGE34_FACT_STATUS', 'BUILDING');
      if (extraGridRows) fact.insertRowsAfter(fact.getMaxRows(), extraGridRows);
      writeStarted = true;
      p34RollingWriteRows_(fact, factTail.startRow, newRows);
      if (oldRows.length > newRows.length) {
        fact.getRange(factTail.startRow + newRows.length, 1,
          oldRows.length - newRows.length, PAGE34_FACT_HEADERS_.length).clearContent();
      }
      SpreadsheetApp.flush();
      const readBack = fact.getRange(factTail.startRow, 1, newRows.length, PAGE34_FACT_HEADERS_.length).getValues();
      const readBackMetrics = p34RollingMetrics_(readBack);
      p34RollingAssertMetrics_(newMetrics, readBackMetrics, 'WRITE_READBACK');
      if (fact.getLastRow() !== requiredLastRow)
        throw new Error('P34_ROLLING_FINAL_ROW_COUNT_MISMATCH:' + fact.getLastRow() + '!=' + requiredLastRow);
      const latestMetrics = newMetrics[sourceTail.latestPeriod];
      const latestStartRow = factTail.startRow + latestStartOffset;
      const indexRows = index.getLastRow() - 1;
      props.setProperties({
        PAGE34_FACT_STATUS: 'COMPLETE',
        PAGE34_FACT_SOURCE_ID: ss.getId(),
        PAGE34_FACT_SOURCE_ROWS: String(indexRows),
        PAGE34_FACT_WRITTEN: String(newDataRows),
        PAGE34_FACT_SOURCE_COUNT: String(nextTotals.sourceRows),
        PAGE34_FACT_VAL: String(nextTotals.value),
        PAGE34_FACT_CARTON: String(nextTotals.carton),
        PAGE34_FACT_BUILT_AT: new Date().toISOString(),
        PAGE34_FACT_TAIL_START: String(latestStartRow),
        PAGE34_FACT_TAIL_PERIOD: sourceTail.latestPeriod,
        PAGE34_FACT_TAIL_SOURCE_COUNT: String(latestMetrics.sourceRows),
        PAGE34_FACT_TAIL_VAL: String(latestMetrics.value),
        PAGE34_FACT_TAIL_CARTON: String(latestMetrics.carton)
      });
      return {
        ok: true, status: 'COMPLETE', sheet: PAGE34_FACT_SHEET_,
        rebuiltPeriods: sourceTail.periods,
        sourceRows: sourceRows.length, oldFactRows: oldRows.length, newFactRows: newRows.length,
        finalFactRows: newDataRows, sourceMetrics: sourceMetrics, rebuiltMetrics: newMetrics,
        blankSkuRows: Object.values(newMetrics).reduce((n, x) => n + x.blankSku, 0),
        blankSubdistRows: Object.values(newMetrics).reduce((n, x) => n + x.blankSubdist, 0),
        elapsedMs: Date.now() - started
      };
    } catch (err) {
      let rollback = 'NOT_NEEDED';
      if (writeStarted) {
        try {
          if (oldRows.length) p34RollingWriteRows_(fact, factTail.startRow, oldRows);
          if (newRows.length > oldRows.length) {
            fact.getRange(factTail.startRow + oldRows.length, 1,
              newRows.length - oldRows.length, PAGE34_FACT_HEADERS_.length).clearContent();
          }
          SpreadsheetApp.flush();
          rollback = 'RESTORED';
        } catch (restoreError) {
          rollback = 'FAILED:' + String(restoreError && restoreError.message || restoreError);
        }
      }
      propKeys.forEach(k => {
        if (oldProps[k] === null || oldProps[k] === undefined) props.deleteProperty(k);
        else props.setProperty(k, oldProps[k]);
      });
      throw new Error('P34_ROLLING_REBUILD_FAILED:' + String(err && err.message || err) +
        '; rollback=' + rollback);
    }
  } finally {
    lock.releaseLock();
  }
}

function rebuildP34EventFactRollingTwoMonths() {
  return mantulGateRunWithLease_('REBUILD_P34_ROLLING_TWO_MONTH', function () {
    return p34RollingRebuildCore_();
  });
}
