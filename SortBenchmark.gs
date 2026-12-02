/**
 * MANTUL FACT SORT BENCHMARK — COPY ONLY.
 *
 * Reads P2_OUTLET_FACT and P34_EVENT_FACT from the explicitly named test copy,
 * copies only their grain columns into fresh scratch sheets, sorts those keys
 * with Range.sort(), and checks that equal JSON.stringify keys are adjacent.
 *
 * It never writes to the source FACT sheets and refuses the production ID.
 * Scratch sheets are intentionally retained for inspection after the run.
 */
const MANTUL_SORT_BENCHMARK_SPREADSHEET_ID_ = '1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA';
const MANTUL_SORT_BENCHMARK_PRODUCTION_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_SORT_BENCHMARK_EXPECTED_NAME_ = 'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK';
const MANTUL_SORT_BENCHMARK_BATCH_SIZE_ = 2500;

function runMantulFactSortBenchmarkOnCopy() {
  const started = Date.now();
  const targetId = MANTUL_SORT_BENCHMARK_SPREADSHEET_ID_;
  if (!targetId || targetId === MANTUL_SORT_BENCHMARK_PRODUCTION_ID_) {
    throw new Error('STOP: target spreadsheet ID kosong atau sama dengan ID produksi.');
  }

  const ss = SpreadsheetApp.openById(targetId);
  const actualName = ss.getName();
  if (actualName !== MANTUL_SORT_BENCHMARK_EXPECTED_NAME_) {
    throw new Error(
      'STOP: nama workbook tidak cocok. Diharapkan "' +
      MANTUL_SORT_BENCHMARK_EXPECTED_NAME_ + '", terbaca "' + actualName +
      '". Tidak ada sheet yang dibuat atau diubah.'
    );
  }

  const p2 = mantulRunOneFactSortBenchmark_(
    ss,
    'P2_OUTLET_FACT',
    'P2_SORT_KEYS',
    ['YEAR','MONTH','DD','SUB BRAND','BRAND','CUSTOMER NAME','PIC','SALES TYPE',
      'SUBDIST','TEAM','SALESMAN','CATEGORY','SBU','CUSTOMER CODE'],
    [{startColumn:1, width:14}],
    14
  );

  const p34 = mantulRunOneFactSortBenchmark_(
    ss,
    'P34_EVENT_FACT',
    'P34_SORT_KEYS',
    ['YEAR','MONTH','DD','CUSTOMER CODE','CUSTOMER NAME','SUBDIST','PIC','BRAND',
      'SUBBRAND','CATEGORY','SBU','SALES TYPE','SALESMAN','TEAM','SKU','SUB_DIST'],
    [{startColumn:1, width:14},{startColumn:17, width:2}],
    16
  );

  const result = {
    ok: p2.ok && p34.ok,
    readOnlySourceFacts: true,
    productionSpreadsheetTouched: false,
    spreadsheetName: actualName,
    spreadsheetId: targetId,
    batchSize: MANTUL_SORT_BENCHMARK_BATCH_SIZE_,
    p2: p2,
    p34: p34,
    totalElapsedMs: Date.now() - started
  };
  Logger.log('MANTUL FACT RANGE.SORT BENCHMARK: ' + JSON.stringify(result));
  return result;
}

function mantulRunOneFactSortBenchmark_(ss, sourceName, scratchPrefix, expectedHeaders, sourceBlocks, keyWidth) {
  const source = ss.getSheetByName(sourceName);
  if (!source) throw new Error('Sheet sumber tidak ditemukan: ' + sourceName);
  const sourceLastRow = source.getLastRow();
  const sourceRows = Math.max(0, sourceLastRow - 1);
  if (sourceRows < 1) throw new Error(sourceName + ' tidak memiliki data untuk benchmark.');

  const actualHeaders = [];
  sourceBlocks.forEach(block => {
    const blockHeaders = source.getRange(1, block.startColumn, 1, block.width).getDisplayValues()[0];
    blockHeaders.forEach(value => actualHeaders.push(String(value)));
  });
  if (actualHeaders.length !== expectedHeaders.length ||
      actualHeaders.some((value, i) => value !== expectedHeaders[i])) {
    throw new Error('Header ' + sourceName + ' tidak cocok dengan kontrak grain benchmark. Terbaca: ' + actualHeaders.join(' | '));
  }

  const runId = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
  const scratchName = '__' + scratchPrefix + '_' + runId;
  if (ss.getSheetByName(scratchName)) throw new Error('Scratch sheet sudah ada: ' + scratchName);

  const scratch = ss.insertSheet(scratchName, sourceRows + 1, keyWidth);
  scratch.getRange(1, 1, 1, keyWidth).setValues([expectedHeaders]);

  const copyStarted = Date.now();
  for (let offset = 0; offset < sourceRows; offset += MANTUL_SORT_BENCHMARK_BATCH_SIZE_) {
    const count = Math.min(MANTUL_SORT_BENCHMARK_BATCH_SIZE_, sourceRows - offset);
    const keyRows = new Array(count);
    const firstSourceRow = offset + 2;
    const firstBlock = source.getRange(firstSourceRow, sourceBlocks[0].startColumn, count, sourceBlocks[0].width).getValues();
    let secondBlock = null;
    if (sourceBlocks.length > 1) {
      secondBlock = source.getRange(firstSourceRow, sourceBlocks[1].startColumn, count, sourceBlocks[1].width).getValues();
    }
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
  const duplicateExtraRows = checkedRows - seen.size;

  const result = {
    ok: checkedRows === sourceRows && nonContiguousDuplicateKeys.size === 0,
    sourceSheet: sourceName,
    scratchSheet: scratchName,
    sourceRows: sourceRows,
    sortedRowsChecked: checkedRows,
    keyColumns: keyWidth,
    uniqueKeys: seen.size,
    duplicateGroups: duplicateKeys.size,
    duplicateExtraRows: duplicateExtraRows,
    nonContiguousDuplicateGroups: nonContiguousDuplicateKeys.size,
    sortMs: sortMs,
    copyMs: copyMs,
    verifyMs: verifyMs,
    scratchRetained: !(checkedRows === sourceRows && nonContiguousDuplicateKeys.size === 0)
  };
  // Free the temporary grid cells after a successful run. If validation fails,
  // keep the scratch sheet so its ordering can be inspected manually.
  if (result.ok) ss.deleteSheet(scratch);
  return result;
}
