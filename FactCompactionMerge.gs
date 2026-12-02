/**
 * MANTUL FACT COMPACTION — RESUMABLE MERGE (TEST COPY ONLY)
 *
 * Requires a verified full-row sorted stage created by FactCompactionStaging.gs.
 * Produces a separate merged candidate. Never renames/publishes live FACT.
 * Checkpoints are stored in the existing hidden test-workbook state sheet.
 */
const MANTUL_MERGE_BATCH_ = 1000;
const MANTUL_MERGE_SLICE_MS_ = 120000;
const MANTUL_MERGE_TOLERANCE_ = 1e-10;

function startMantulP2MergeOnCopy() { return mantulStartMergeOnCopy_('P2'); }
function startMantulP34MergeOnCopy() { return mantulStartMergeOnCopy_('P34'); }
function continueMantulP2MergeOnCopy() { return mantulContinueMergeOnCopy_('P2'); }
function continueMantulP34MergeOnCopy() { return mantulContinueMergeOnCopy_('P34'); }

function inspectMantulFactMergeOnCopy(kind) {
  const spec = mantulCompactSpec_(kind);
  const ss = mantulCompactOpenTestCopy_();
  const stateSheet = ss.getSheetByName(spec.state);
  const outputName = mantulMergeOutputName_(String(kind || '').toUpperCase());
  const state = stateSheet ? mantulMergeRead_(stateSheet) : null;
  const outputSs = state && state.mergeOutputSpreadsheetId
    ? SpreadsheetApp.openById(state.mergeOutputSpreadsheetId) : ss;
  const output = outputSs.getSheetByName(outputName);
  return {
    ok: true,
    testSpreadsheet: ss.getName(),
    spreadsheetId: ss.getId(),
    outputSpreadsheet: outputSs.getName(),
    outputSpreadsheetId: outputSs.getId(),
    kind: String(kind || '').toUpperCase(),
    phase: state ? state.mergePhase || state.phase : null,
    outputExists: !!output,
    outputSheet: outputName,
    outputRows: output ? Math.max(0, output.getLastRow() - 1) : 0,
    outputColumns: output ? output.getLastColumn() : 0,
    verification: state ? state.mergeVerification || null : null
  };
}

function mantulMergeOutputName_(kind) {
  return kind === 'P2' ? '__MANTUL_P2_MERGED' : '__MANTUL_P34_MERGED';
}
function mantulMergeKey_(row, keyColumns) {
  return JSON.stringify(keyColumns.map(c => row[c - 1]));
}
function mantulMergeClose_(a, b) {
  return Math.abs(Number(a) - Number(b)) <= Math.max(0.01, Math.abs(Number(a)) * MANTUL_MERGE_TOLERANCE_);
}
function mantulMergeMonthKey_(row) {
  return JSON.stringify([row[0], row[1]]);
}
function mantulMergeAddMonth_(map, row, kind) {
  const key = mantulMergeMonthKey_(row);
  let item = map[key];
  if (!item) item = map[key] = { rows: 0, value: 0, carton: 0 };
  item.rows += Number(row[kind === 'P2' ? 15 : 18]) || 1;
  item.value += Number(row[14]) || 0;
  if (kind === 'P34') item.carton += Number(row[15]) || 0;
}
function mantulMergeCompareMonths_(input, output, kind) {
  const keys = Object.keys(input).sort();
  if (keys.length !== Object.keys(output).length) return { ok: false, reason: 'MONTH_KEY_COUNT' };
  for (const key of keys) {
    const a = input[key], b = output[key];
    if (!b || a.rows !== b.rows || !mantulMergeClose_(a.value, b.value) ||
        (kind === 'P34' && !mantulMergeClose_(a.carton, b.carton))) {
      return { ok: false, reason: 'MONTH_MISMATCH', monthKey: key, input: a, output: b || null };
    }
  }
  return { ok: true, months: keys.length };
}
function mantulMergeEnsureRows_(sheet, requiredLastRow) {
  if (sheet.getMaxRows() < requiredLastRow) {
    sheet.insertRowsAfter(sheet.getMaxRows(), requiredLastRow - sheet.getMaxRows());
  }
}

/**
 * Prepare the candidate grid without exceeding the Google Sheets workbook
 * cell limit. The output width is reduced BEFORE row expansion.
 * Existing candidate is reusable only when completely empty.
 */
function mantulMergePrepareOutputGrid_(ss, output, spec, requiredRows) {
  const width = spec.headers.length;
  const currentRows = output.getMaxRows();
  const currentColumns = output.getMaxColumns();
  if (output.getLastRow() > 0 || output.getLastColumn() > 0) {
    throw new Error('STOP: candidate tidak kosong; grid tidak boleh diubah otomatis.');
  }
  const allocated = ss.getSheets().reduce((sum, sheet) =>
    sum + sheet.getMaxRows() * sheet.getMaxColumns(), 0);
  const currentCells = currentRows * currentColumns;
  const targetCells = requiredRows * width;
  const projected = allocated - currentCells + targetCells;
  const limit = 20000000;
  if (projected > limit) {
    throw new Error('STOP: kapasitas workbook tidak cukup untuk candidate ' +
      width + ' kolom x ' + requiredRows + ' baris. Projected=' + projected +
      ', limit=' + limit + '. Tidak ada ekspansi dilakukan.');
  }

  // Important: remove unused default columns first, then expand rows.
  if (currentColumns > width) {
    output.deleteColumns(width + 1, currentColumns - width);
  } else if (currentColumns < width) {
    output.insertColumnsAfter(currentColumns, width - currentColumns);
  }
  mantulMergeEnsureRows_(output, requiredRows);
  if (output.getMaxColumns() !== width || output.getMaxRows() < requiredRows) {
    throw new Error('STOP: ukuran grid candidate setelah persiapan tidak sesuai.');
  }
}
function mantulMergeEncodeDates_(value) {
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value)) {
    return { __MANTUL_DATE_ISO__: value.toISOString() };
  }
  if (Array.isArray(value)) return value.map(mantulMergeEncodeDates_);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).forEach(key => { out[key] = mantulMergeEncodeDates_(value[key]); });
    return out;
  }
  return value;
}
function mantulMergeDecodeDates_(value) {
  if (Array.isArray(value)) return value.map(mantulMergeDecodeDates_);
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === '__MANTUL_DATE_ISO__') {
      const date = new Date(value.__MANTUL_DATE_ISO__);
      if (isNaN(date)) throw new Error('Checkpoint MERGE berisi Date tidak valid.');
      return date;
    }
    const out = {};
    keys.forEach(key => { out[key] = mantulMergeDecodeDates_(value[key]); });
    return out;
  }
  return value;
}
function mantulMergeSave_(stateSheet, state) {
  state.updatedAt = new Date().toISOString();
  stateSheet.getRange(2, 2).setValue(JSON.stringify(mantulMergeEncodeDates_(state)));
  SpreadsheetApp.flush();
}
function mantulMergeRead_(stateSheet) {
  const raw = stateSheet.getRange(2, 2).getValue();
  if (!raw) throw new Error('State compaction kosong.');
  return mantulMergeDecodeDates_(JSON.parse(String(raw)));
}
function mantulMergeCheckStage_(ss, spec, state) {
  const stage = ss.getSheetByName(spec.stage);
  if (!stage || stage.getSheetId() !== state.stageSheetId ||
      stage.getLastRow() !== state.sourceRows + 1 ||
      stage.getLastColumn() !== spec.headers.length) {
    throw new Error('STOP: full-row stage berubah atau tidak cocok dengan checkpoint MERGE.');
  }
  const headers = stage.getRange(1, 1, 1, spec.headers.length).getDisplayValues()[0].map(String);
  if (headers.some((v, i) => v !== spec.headers[i])) throw new Error('STOP: header full-row stage berubah.');
  return stage;
}

function mantulStartMergeOnCopy_(kind) {
  const spec = mantulCompactSpec_(kind);
  const ss = mantulCompactOpenTestCopy_();
  const stage = ss.getSheetByName(spec.stage);
  const stateSheet = ss.getSheetByName(spec.state);
  if (!stage || !stateSheet) throw new Error('Full-row staging/state tidak ditemukan.');
  const state = mantulMergeRead_(stateSheet);
  if (state.kind !== kind || state.version !== 1 || state.phase !== 'STAGE_READY_FOR_MERGE') {
    throw new Error('STOP: MERGE hanya boleh dimulai dari STAGE_READY_FOR_MERGE.');
  }
  // Staging checkpoint stores the verified cursor as verifyOffset; verifiedRows
  // is only the human-readable field returned in the execution log.
  if (state.verifyOffset !== state.sourceRows ||
      state.uniqueKeys + state.duplicateExtraRows !== state.sourceRows ||
      state.duplicateGroups < 0) {
    throw new Error('STOP: hasil verifikasi staging tidak konsisten.');
  }
  if (state.mergePhase && state.mergePhase !== 'NOT_STARTED') {
    throw new Error('STOP: MERGE sudah pernah dimulai. Gunakan continue, jangan START ulang.');
  }
  const outputName = mantulMergeOutputName_(kind);
  let outputSs = ss;
  let output;
  if (kind === 'P34') {
    // P34's full-size candidate cannot fit beside the source, stage, and P2
    // candidate in the 20M-cell test workbook. Keep its candidate in a
    // dedicated, isolated spreadsheet; source stage/state remain in test copy.
    if (state.mergeOutputSpreadsheetId) {
      outputSs = SpreadsheetApp.openById(state.mergeOutputSpreadsheetId);
    } else {
      outputSs = SpreadsheetApp.create('SALES PERFORMANCE DATABASE 2026 - P34 MERGE CANDIDATE');
      state.mergeOutputSpreadsheetId = outputSs.getId();
      state.mergeOutputSpreadsheetName = outputSs.getName();
      mantulMergeSave_(stateSheet, state);
    }
    output = outputSs.getSheetByName(outputName) || outputSs.getSheets()[0];
    if (output.getName() !== outputName) output.setName(outputName);
  } else {
    output = ss.getSheetByName(outputName);
    if (!output) output = ss.insertSheet(outputName);
  }
  if (output.getLastRow() > 0 || output.getLastColumn() > 0) {
    // A candidate with only a blank grid is reusable; any populated cell is not.
    if (output.getLastRow() > 0 || output.getLastColumn() > 0) {
      throw new Error('STOP: output candidate sudah berisi data; tidak akan ditimpa.');
    }
  }
  mantulMergeCheckStage_(ss, spec, {
    stageSheetId: stage.getSheetId(),
    sourceRows: state.sourceRows
  });
  mantulMergePrepareOutputGrid_(outputSs, output, spec, state.uniqueKeys + 1);
  output.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
  output.setFrozenRows(1);

  state.mergePhase = 'MERGE';
  state.stageSheetId = stage.getSheetId();
  state.outputSheetId = output.getSheetId();
  state.outputSheet = outputName;
  state.mergeOutputSpreadsheetId = outputSs.getId();
  state.mergeOutputSpreadsheetName = outputSs.getName();
  state.mergeOffset = 0;
  state.mergeOutputRows = 0;
  state.mergeCarry = null;
  state.mergeInput = { sourceRows: 0, value: 0, carton: 0, months: {} };
  state.mergeVerifyOffset = 0;
  state.mergeVerifyRows = 0;
  state.mergeVerifyUniqueKeys = 0;
  state.mergeVerifyPreviousKey = null;
  state.mergeOutput = { sourceRows: 0, value: 0, carton: 0, months: {} };
  state.mergeStartedAt = new Date().toISOString();
  mantulMergeSave_(stateSheet, state);

  const result = {
    ok: true, kind: kind, phase: 'MERGE',
    inputRows: state.sourceRows, expectedUniqueKeys: state.uniqueKeys,
    outputSheet: outputName, testSpreadsheetId: ss.getId(),
    message: 'Output candidate kosong dibuat. Jalankan continueMantul' + kind + 'MergeOnCopy().'
  };
  Logger.log('MANTUL FACT MERGE START: ' + JSON.stringify(result));
  return result;
}

function mantulContinueMergeOnCopy_(kind) {
  const spec = mantulCompactSpec_(kind);
  const ss = mantulCompactOpenTestCopy_();
  const stateSheet = ss.getSheetByName(spec.state);
  if (!stateSheet) throw new Error('State staging tidak ditemukan.');
  const state = mantulMergeRead_(stateSheet);
  if (state.kind !== kind || state.version !== 1 || !state.mergePhase) {
    throw new Error('State MERGE tidak cocok atau belum dimulai.');
  }
  const stage = mantulMergeCheckStage_(ss, spec, state);
  const outputSs = state.mergeOutputSpreadsheetId
    ? SpreadsheetApp.openById(state.mergeOutputSpreadsheetId) : ss;
  const output = outputSs.getSheetByName(state.outputSheet);
  if (!output || output.getSheetId() !== state.outputSheetId) {
    throw new Error('STOP: output candidate hilang/berubah; checkpoint tidak boleh dilanjutkan.');
  }
  const started = Date.now();

  if (state.mergePhase === 'MERGE') {
    while (state.mergeOffset < state.sourceRows && Date.now() - started < MANTUL_MERGE_SLICE_MS_) {
      const offset = state.mergeOffset;
      const count = Math.min(MANTUL_MERGE_BATCH_, state.sourceRows - offset);
      const rows = stage.getRange(offset + 2, 1, count, spec.headers.length).getValues();
      const emitted = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        state.mergeInput.sourceRows += Number(row[kind === 'P2' ? 15 : 18]) || 1;
        state.mergeInput.value += Number(row[14]) || 0;
        if (kind === 'P34') state.mergeInput.carton += Number(row[15]) || 0;
        mantulMergeAddMonth_(state.mergeInput.months, row, kind);

        const key = mantulMergeKey_(row, state.keyColumns);
        if (!state.mergeCarry) {
          state.mergeCarry = row.slice();
          state.mergeCarryKey = key;
        } else if (key === state.mergeCarryKey) {
          state.mergeCarry[14] = (Number(state.mergeCarry[14]) || 0) + (Number(row[14]) || 0);
          if (kind === 'P34') state.mergeCarry[15] = (Number(state.mergeCarry[15]) || 0) + (Number(row[15]) || 0);
          const sourceIndex = kind === 'P2' ? 15 : 18;
          state.mergeCarry[sourceIndex] = (Number(state.mergeCarry[sourceIndex]) || 1) +
            (Number(row[sourceIndex]) || 1);
        } else {
          emitted.push(state.mergeCarry);
          state.mergeCarry = row.slice();
          state.mergeCarryKey = key;
        }
      }

      const isFinalInputBatch = offset + count === state.sourceRows;
      if (isFinalInputBatch && state.mergeCarry) {
        emitted.push(state.mergeCarry);
        state.mergeCarry = null;
        state.mergeCarryKey = null;
      }
      if (emitted.length) {
        const writeStart = state.mergeOutputRows + 2;
        mantulMergeEnsureRows_(output, writeStart + emitted.length - 1);
        output.getRange(writeStart, 1, emitted.length, spec.headers.length).setValues(emitted);
        SpreadsheetApp.flush();
      }

      // Commit cursor only after deterministic output range has been written.
      state.mergeOffset = offset + count;
      state.mergeOutputRows += emitted.length;
      if (isFinalInputBatch) state.mergePhase = 'VERIFY';
      mantulMergeSave_(stateSheet, state);
    }

    const result = {
      ok: true, kind: kind, phase: state.mergePhase,
      mergedInputRows: state.mergeOffset, sourceRows: state.sourceRows,
      outputRows: state.mergeOutputRows,
      inputSourceRows: state.mergeInput.sourceRows,
      elapsedMs: Date.now() - started
    };
    Logger.log('MANTUL FACT MERGE PROGRESS: ' + JSON.stringify(result));
    if (state.mergePhase === 'MERGE') return result;
  }

  if (state.mergePhase === 'VERIFY') {
    if (output.getLastRow() !== state.mergeOutputRows + 1 ||
        output.getLastColumn() !== spec.headers.length) {
      throw new Error('STOP: ukuran output candidate tidak cocok dengan checkpoint MERGE.');
    }
    const outputHeaders = output.getRange(1, 1, 1, spec.headers.length).getDisplayValues()[0].map(String);
    if (outputHeaders.some((v, i) => v !== spec.headers[i])) {
      throw new Error('STOP: header output candidate berubah.');
    }
    while (state.mergeVerifyOffset < state.mergeOutputRows && Date.now() - started < MANTUL_MERGE_SLICE_MS_) {
      const offset = state.mergeVerifyOffset;
      const count = Math.min(MANTUL_MERGE_BATCH_, state.mergeOutputRows - offset);
      const rows = output.getRange(offset + 2, 1, count, spec.headers.length).getValues();
      for (const row of rows) {
        const key = mantulMergeKey_(row, state.keyColumns);
        if (state.mergeVerifyPreviousKey !== null && key === state.mergeVerifyPreviousKey) {
          state.mergeVerifyRows++;
          throw new Error('STOP: duplicate key masih ditemukan pada output MERGE.');
        }
        state.mergeVerifyPreviousKey = key;
        state.mergeVerifyRows++;
        state.mergeVerifyUniqueKeys++;
        state.mergeOutput.sourceRows += Number(row[kind === 'P2' ? 15 : 18]) || 1;
        state.mergeOutput.value += Number(row[14]) || 0;
        if (kind === 'P34') state.mergeOutput.carton += Number(row[15]) || 0;
        mantulMergeAddMonth_(state.mergeOutput.months, row, kind);
      }
      state.mergeVerifyOffset = offset + count;
      mantulMergeSave_(stateSheet, state);
    }

    if (state.mergeVerifyOffset === state.mergeOutputRows) {
      const monthCheck = mantulMergeCompareMonths_(state.mergeInput.months, state.mergeOutput.months, kind);
      const sourceCountOk = state.mergeInput.sourceRows === state.mergeOutput.sourceRows;
      const valueOk = mantulMergeClose_(state.mergeInput.value, state.mergeOutput.value);
      const cartonOk = kind !== 'P34' || mantulMergeClose_(state.mergeInput.carton, state.mergeOutput.carton);
      const uniqueOk = state.mergeVerifyUniqueKeys === state.mergeOutputRows &&
        state.mergeOutputRows === state.uniqueKeys;
      const ok = monthCheck.ok && sourceCountOk && valueOk && cartonOk && uniqueOk;
      state.mergePhase = ok ? 'MERGE_READY_FOR_REVIEW' : 'MERGE_VERIFY_FAILED';
      state.mergeVerification = {
        ok: ok,
        outputRows: state.mergeOutputRows,
        uniqueKeys: state.mergeVerifyUniqueKeys,
        duplicateGroups: 0,
        duplicateExtraRows: 0,
        inputSourceRows: state.mergeInput.sourceRows,
        outputSourceRows: state.mergeOutput.sourceRows,
        inputValue: state.mergeInput.value,
        outputValue: state.mergeOutput.value,
        inputCarton: kind === 'P34' ? state.mergeInput.carton : null,
        outputCarton: kind === 'P34' ? state.mergeOutput.carton : null,
        monthly: monthCheck,
        sourceRowsMatch: sourceCountOk,
        valueMatch: valueOk,
        cartonMatch: cartonOk,
        uniqueKeysMatch: uniqueOk
      };
      mantulMergeSave_(stateSheet, state);
    }
    const result = {
      ok: state.mergePhase === 'MERGE_READY_FOR_REVIEW',
      kind: kind, phase: state.mergePhase,
      verifiedRows: state.mergeVerifyOffset,
      outputRows: state.mergeOutputRows,
      verification: state.mergeVerification || null,
      elapsedMs: Date.now() - started,
      message: state.mergePhase === 'MERGE_READY_FOR_REVIEW'
        ? 'Candidate MERGE terverifikasi. Belum ada publish.'
        : state.mergePhase === 'MERGE_VERIFY_FAILED'
          ? 'Verifikasi MERGE gagal. Candidate dipertahankan untuk investigasi; tidak ada publish.'
          : 'Verifikasi berlanjut pada pemanggilan berikutnya.'
    };
    Logger.log('MANTUL FACT MERGE VERIFY: ' + JSON.stringify(result));
    return result;
  }

  return {
    ok: state.mergePhase === 'MERGE_READY_FOR_REVIEW',
    kind: kind, phase: state.mergePhase,
    outputRows: state.mergeOutputRows,
    verification: state.mergeVerification || null,
    message: 'Tidak ada pekerjaan lanjutan pada phase ini. Tidak ada publish.'
  };
}

/**
 * No-argument inspection wrappers for the Apps Script editor Run menu.
 * These functions are read-only and always target the locked test copy.
 */
function inspectMantulP2MergeOnCopy() {
  const result = inspectMantulFactMergeOnCopy('P2');
  Logger.log('MANTUL P2 MERGE INSPECTION: ' + JSON.stringify(result));
  return result;
}
function inspectMantulP34MergeOnCopy() {
  const result = inspectMantulFactMergeOnCopy('P34');
  Logger.log('MANTUL P34 MERGE INSPECTION: ' + JSON.stringify(result));
  return result;
}

/**
 * Read-only workbook grid-capacity diagnostic for the isolated test copy.
 * Reports allocated grid cells, not merely populated cells.
 */
function auditMantulCompactionWorkbookCapacityOnCopy() {
  const ss = mantulCompactOpenTestCopy_();
  const sheets = ss.getSheets().map(sheet => {
    const maxRows = sheet.getMaxRows();
    const maxColumns = sheet.getMaxColumns();
    return {
      name: sheet.getName(),
      sheetId: sheet.getSheetId(),
      maxRows: maxRows,
      maxColumns: maxColumns,
      allocatedCells: maxRows * maxColumns,
      lastRow: sheet.getLastRow(),
      lastColumn: sheet.getLastColumn(),
      hidden: sheet.isSheetHidden()
    };
  });
  const totalAllocatedCells = sheets.reduce((sum, sheet) => sum + sheet.allocatedCells, 0);
  const limit = 20000000;
  const result = {
    ok: true,
    readOnly: true,
    spreadsheetName: ss.getName(),
    spreadsheetId: ss.getId(),
    cellLimit: limit,
    totalAllocatedCells: totalAllocatedCells,
    remainingCells: limit - totalAllocatedCells,
    overLimit: totalAllocatedCells > limit,
    candidateSheets: sheets.filter(sheet =>
      sheet.name === '__MANTUL_P2_MERGED' || sheet.name === '__MANTUL_P34_MERGED'),
    sheets: sheets
  };
  Logger.log('MANTUL COMPACTION WORKBOOK CAPACITY: ' + JSON.stringify(result));
  return result;
}
