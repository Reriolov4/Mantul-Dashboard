/**
 * MANTUL FACT SORT BENCHMARK — COPY ONLY.
 *
 * Runs each FACT in a separate execution to stay within Apps Script runtime.
 * Reads the copied FACT, writes only its grain columns to a temporary scratch
 * sheet, sorts with Range.sort(), and checks JSON.stringify-key adjacency.
 *
 * Source FACT sheets are read-only. Successful scratch sheets are deleted;
 * failed scratch sheets are retained for diagnosis. Production ID is blocked.
 */
const MANTUL_SORT_BENCHMARK_SPREADSHEET_ID_ = '1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA';
const MANTUL_SORT_BENCHMARK_PRODUCTION_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_SORT_BENCHMARK_EXPECTED_NAME_ = 'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK';
const MANTUL_SORT_BENCHMARK_BATCH_SIZE_ = 2500;

function runMantulP2SortBenchmarkOnCopy() {
  return mantulRunFactSortBenchmarkEntry_(
    'P2_OUTLET_FACT',
    'P2_SORT_KEYS',
    ['YEAR','MONTH','DD','SUB BRAND','BRAND','CUSTOMER NAME','PIC','SALES TYPE',
      'SUBDIST','TEAM','SALESMAN','CATEGORY','SBU','CUSTOMER CODE'],
    [{startColumn:1, width:14}],
    14
  );
}

function runMantulP34SortBenchmarkOnCopy() {
  return mantulRunFactSortBenchmarkEntry_(
    'P34_EVENT_FACT',
    'P34_SORT_KEYS',
    ['YEAR','MONTH','DD','CUSTOMER CODE','CUSTOMER NAME','SUBDIST','PIC','BRAND',
      'SUBBRAND','CATEGORY','SBU','SALES TYPE','SALESMAN','TEAM','SKU','SUB_DIST'],
    [{startColumn:1, width:14},{startColumn:17, width:2}],
    16
  );
}

function mantulRunFactSortBenchmarkEntry_(sourceName, scratchPrefix, expectedHeaders, sourceBlocks, keyWidth) {
  const targetId = MANTUL_SORT_BENCHMARK_SPREADSHEET_ID_;
  if (!targetId || targetId === MANTUL_SORT_BENCHMARK_PRODUCTION_ID_) {
    throw new Error('STOP: target spreadsheet ID kosong atau sama dengan ID produksi.');
  }
  const ss = SpreadsheetApp.openById(targetId);
  const actualName = ss.getName();
  if (actualName !== MANTUL_SORT_BENCHMARK_EXPECTED_NAME_) {
    throw new Error('STOP: nama workbook tidak cocok. Diharapkan "' +
      MANTUL_SORT_BENCHMARK_EXPECTED_NAME_ + '", terbaca "' + actualName +
      '". Tidak ada sheet yang dibuat atau diubah.');
  }

  const result = mantulRunOneFactSortBenchmark_(
    ss, sourceName, scratchPrefix, expectedHeaders, sourceBlocks, keyWidth
  );
  result.spreadsheetName = actualName;
  result.spreadsheetId = targetId;
  Logger.log('MANTUL FACT RANGE.SORT BENCHMARK: ' + JSON.stringify(result));
  return result;
}

function mantulRunOneFactSortBenchmark_(ss, sourceName, scratchPrefix, expectedHeaders, sourceBlocks, keyWidth) {
  const source = ss.getSheetByName(sourceName);
  if (!source) throw new Error('Sheet sumber tidak ditemukan: ' + sourceName);
  const sourceRows = Math.max(0, source.getLastRow() - 1);
  if (sourceRows < 1) throw new Error(sourceName + ' tidak memiliki data untuk benchmark.');

  const actualHeaders = [];
  sourceBlocks.forEach(block => {
    source.getRange(1, block.startColumn, 1, block.width)
      .getDisplayValues()[0].forEach(value => actualHeaders.push(String(value)));
  });
  if (actualHeaders.length !== expectedHeaders.length ||
      actualHeaders.some((value, i) => value !== expectedHeaders[i])) {
    throw new Error('Header ' + sourceName + ' tidak cocok. Terbaca: ' + actualHeaders.join(' | '));
  }

  const runId = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
  const scratchName = '__' + scratchPrefix + '_' + runId;
  if (ss.getSheetByName(scratchName)) throw new Error('Scratch sheet sudah ada: ' + scratchName);

  // insertSheet(name, rows, columns) is not a valid Apps Script overload.
  // Create with the default grid, then extend the row capacity explicitly.
  const scratch = ss.insertSheet(scratchName);
  const requiredRows = sourceRows + 1;
  const currentMaxRows = scratch.getMaxRows();
  if (currentMaxRows < requiredRows) {
    scratch.insertRowsAfter(currentMaxRows, requiredRows - currentMaxRows);
  }
  if (scratch.getMaxColumns() < keyWidth) {
    scratch.insertColumnsAfter(
      scratch.getMaxColumns(),
      keyWidth - scratch.getMaxColumns()
    );
  }
  scratch.getRange(1, 1, 1, keyWidth).setValues([expectedHeaders]);

  const copyStarted = Date.now();
  for (let offset = 0; offset < sourceRows; offset += MANTUL_SORT_BENCHMARK_BATCH_SIZE_) {
    const count = Math.min(MANTUL_SORT_BENCHMARK_BATCH_SIZE_, sourceRows - offset);
    const firstSourceRow = offset + 2;
    const firstBlock = source.getRange(firstSourceRow, sourceBlocks[0].startColumn,
      count, sourceBlocks[0].width).getValues();
    const secondBlock = sourceBlocks.length > 1
      ? source.getRange(firstSourceRow, sourceBlocks[1].startColumn, count, sourceBlocks[1].width).getValues()
      : null;
    const keyRows = new Array(count);
    for (let r = 0; r < count; r++) {
      keyRows[r] = secondBlock ? firstBlock[r].concat(secondBlock[r]) : firstBlock[r];
    }
    scratch.getRange(firstSourceRow, 1, count, keyWidth).setValues(keyRows);
  }
  SpreadsheetApp.flush();
  const copyMs = Date.now() - copyStarted;

  const sortStarted = Date.now();
  const sortSpecs = [];
  for (let col = 1; col <= keyWidth; col++) sortSpecs.push({column: col, ascending: true});
  scratch.getRange(2, 1, sourceRows, keyWidth).sort(sortSpecs);
  SpreadsheetApp.flush();
  const sortMs = Date.now() - sortStarted;

  const verifyStarted = Date.now();
  const seen = new Set();
  const duplicateKeys = new Set();
  const nonContiguousDuplicateKeys = new Set();
  let previousKey = null;
  let adjacentDuplicateRows = 0;
  let checkedRows = 0;

  for (let offset = 0; offset < sourceRows; offset += MANTUL_SORT_BENCHMARK_BATCH_SIZE_) {
    const count = Math.min(MANTUL_SORT_BENCHMARK_BATCH_SIZE_, sourceRows - offset);
    const rows = scratch.getRange(offset + 2, 1, count, keyWidth).getValues();
    for (let r = 0; r < rows.length; r++) {
      const key = JSON.stringify(rows[r]);
      if (seen.has(key)) {
        duplicateKeys.add(key);
        if (key === previousKey) adjacentDuplicateRows++;
        else nonContiguousDuplicateKeys.add(key);
      } else {
        seen.add(key);
      }
      previousKey = key;
      checkedRows++;
    }
  }
  const verifyMs = Date.now() - verifyStarted;
  const result = {
    ok: checkedRows === sourceRows && nonContiguousDuplicateKeys.size === 0,
    sourceSheet: sourceName,
    scratchSheet: scratchName,
    sourceRows: sourceRows,
    sortedRowsChecked: checkedRows,
    keyColumns: keyWidth,
    uniqueKeys: seen.size,
    duplicateGroups: duplicateKeys.size,
    duplicateExtraRows: checkedRows - seen.size,
    adjacentDuplicateExtraRows: adjacentDuplicateRows,
    nonContiguousDuplicateGroups: nonContiguousDuplicateKeys.size,
    copyMs: copyMs,
    sortMs: sortMs,
    verifyMs: verifyMs,
    scratchRetained: !(checkedRows === sourceRows && nonContiguousDuplicateKeys.size === 0)
  };
  Logger.log('MANTUL FACT SORT ' + sourceName + ': ' + JSON.stringify(result));
  if (result.ok) ss.deleteSheet(scratch);
  return result;
}
