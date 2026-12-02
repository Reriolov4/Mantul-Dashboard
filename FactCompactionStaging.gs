/**
 * MANTUL FACT COMPACTION — FULL-ROW STAGING GATE (TEST COPY ONLY)
 *
 * Phase 1: copy every FACT column to a dedicated staging sheet in the test
 * workbook, sort complete rows by the exact FACT grain, and verify that equal
 * grain keys are adjacent. This file does NOT merge, publish, or touch live FACT.
 *
 * State is stored inside the test workbook (not Script Properties), so this
 * test does not mutate the production Apps Script project's properties.
 */
const MANTUL_COMPACT_TEST_SPREADSHEET_ID_ = '1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA';
const MANTUL_COMPACT_PRODUCTION_SPREADSHEET_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_COMPACT_TEST_EXPECTED_NAME_ = 'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK';
const MANTUL_COMPACT_COPY_BATCH_ = 1000;
const MANTUL_COMPACT_VERIFY_BATCH_ = 3000;
const MANTUL_COMPACT_SLICE_MS_ = 150000;

const MANTUL_COMPACT_SPECS_ = {
  P2: {
    source: 'P2_OUTLET_FACT',
    stage: '__MANTUL_P2_FULL_STAGE',
    state: '__MANTUL_P2_FULL_STATE',
    headers: ['YEAR','MONTH','DD','SUB BRAND','BRAND','CUSTOMER NAME','PIC','SALES TYPE',
      'SUBDIST','TEAM','SALESMAN','CATEGORY','SBU','CUSTOMER CODE','VAL','SOURCE ROWS'],
    keyColumns: [1,2,3,4,5,6,7,8,9,10,11,12,13,14]
  },
  P34: {
    source: 'P34_EVENT_FACT',
    stage: '__MANTUL_P34_FULL_STAGE',
    state: '__MANTUL_P34_FULL_STATE',
    headers: ['YEAR','MONTH','DD','CUSTOMER CODE','CUSTOMER NAME','SUBDIST','PIC','BRAND',
      'SUBBRAND','CATEGORY','SBU','SALES TYPE','SALESMAN','TEAM','VAL','CARTON',
      'SKU','SUB_DIST','SOURCE ROWS'],
    keyColumns: [1,2,3,4,5,6,7,8,9,10,11,12,13,14,17,18]
  }
};

function startMantulP2FullRowStageOnCopy() {
  return mantulStartFullRowStageOnCopy_('P2');
}

function startMantulP34FullRowStageOnCopy() {
  return mantulStartFullRowStageOnCopy_('P34');
}

function continueMantulP2FullRowStageOnCopy() {
  return mantulContinueFullRowStageOnCopy_('P2');
}

function continueMantulP34FullRowStageOnCopy() {
  return mantulContinueFullRowStageOnCopy_('P34');
}

function inspectMantulFullRowStageOnCopy(kind) {
  const spec = mantulCompactSpec_(kind);
  const ss = mantulCompactOpenTestCopy_();
  const stateSheet = ss.getSheetByName(spec.state);
  const stage = ss.getSheetByName(spec.stage);
  let state = null;
  if (stateSheet && stateSheet.getLastRow() >= 2) {
    const raw = stateSheet.getRange(2,1).getValue();
    if (raw) state = JSON.parse(String(raw));
  }
  return {
    ok: true,
    testSpreadsheet: ss.getName(),
    spreadsheetId: ss.getId(),
    kind: kind,
    stageExists: !!stage,
    stageRows: stage ? Math.max(0,stage.getLastRow()-1) : 0,
    stageColumns: stage ? stage.getLastColumn() : 0,
    state: state
  };
}

function mantulCompactSpec_(kind) {
  const key = String(kind || '').toUpperCase();
  const spec = MANTUL_COMPACT_SPECS_[key];
  if (!spec) throw new Error('Jenis FACT tidak dikenal. Gunakan P2 atau P34.');
  return spec;
}

function mantulCompactOpenTestCopy_() {
  const id = MANTUL_COMPACT_TEST_SPREADSHEET_ID_;
  if (!id || id === MANTUL_COMPACT_PRODUCTION_SPREADSHEET_ID_) {
    throw new Error('STOP: target compaction kosong atau sama dengan spreadsheet produksi.');
  }
  const ss = SpreadsheetApp.openById(id);
  if (ss.getName() !== MANTUL_COMPACT_TEST_EXPECTED_NAME_) {
    throw new Error('STOP: nama workbook uji tidak cocok. Tidak ada perubahan dilakukan.');
  }
  return ss;
}

function mantulStartFullRowStageOnCopy_(kind) {
  const spec = mantulCompactSpec_(kind);
  const ss = mantulCompactOpenTestCopy_();
  const source = ss.getSheetByName(spec.source);
  if (!source || source.getLastRow() < 2) throw new Error('FACT sumber kosong/tidak ditemukan: ' + spec.source);
  if (ss.getSheetByName(spec.stage) || ss.getSheetByName(spec.state)) {
    throw new Error('STOP: staging/state ' + kind + ' sudah ada. Periksa dengan inspectMantulFullRowStageOnCopy("' + kind + '"); jangan ditimpa otomatis.');
  }

  const width = spec.headers.length;
  if (source.getLastColumn() !== width) {
    throw new Error('Lebar ' + spec.source + ' tidak sesuai. Expected ' + width + ', actual ' + source.getLastColumn());
  }
  const actualHeaders = source.getRange(1,1,1,width).getDisplayValues()[0].map(String);
  if (actualHeaders.some((v,i) => v !== spec.headers[i])) {
    throw new Error('Header ' + spec.source + ' tidak cocok: ' + actualHeaders.join(' | '));
  }

  const sourceRows = source.getLastRow() - 1;
  const stage = ss.insertSheet(spec.stage);
  const requiredRows = sourceRows + 1;
  if (stage.getMaxRows() < requiredRows) stage.insertRowsAfter(stage.getMaxRows(), requiredRows-stage.getMaxRows());
  if (stage.getMaxColumns() < width) stage.insertColumnsAfter(stage.getMaxColumns(), width-stage.getMaxColumns());
  stage.getRange(1,1,1,width).setValues([spec.headers]);
  stage.setFrozenRows(1);

  const stateSheet = ss.insertSheet(spec.state);
  stateSheet.getRange(1,1,2,2).setValues([
    ['MANTUL FULL ROW STAGING STATE','VALUE'],
    ['STATE', JSON.stringify({
      version: 1,
      kind: kind,
      phase: 'COPY',
      sourceSheetId: source.getSheetId(),
      sourceLastRow: source.getLastRow(),
      sourceRows: sourceRows,
      width: width,
      keyColumns: spec.keyColumns,
      copiedRows: 0,
      verifyOffset: 0,
      previousKey: null,
      uniqueKeys: 0,
      duplicateGroups: 0,
      duplicateExtraRows: 0,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    })]
  ]);
  stateSheet.hideSheet();

  const result = {
    ok: true, kind: kind, phase: 'COPY',
    sourceSheet: spec.source, stageSheet: spec.stage,
    sourceRows: sourceRows, fullRowColumns: width,
    keyColumns: spec.keyColumns.length,
    testSpreadsheetId: ss.getId(),
    message: 'Staging kosong dibuat. Jalankan continueMantul' + kind + 'FullRowStageOnCopy() untuk menyalin batch pertama.'
  };
  Logger.log('MANTUL FULL ROW STAGE START: ' + JSON.stringify(result));
  return result;
}

function mantulContinueFullRowStageOnCopy_(kind) {
  const spec = mantulCompactSpec_(kind);
  const ss = mantulCompactOpenTestCopy_();
  const source = ss.getSheetByName(spec.source);
  const stage = ss.getSheetByName(spec.stage);
  const stateSheet = ss.getSheetByName(spec.state);
  if (!source || !stage || !stateSheet) throw new Error('Staging/state tidak lengkap. Jalankan fungsi start terlebih dahulu.');
  const state = mantulCompactReadState_(stateSheet);
  if (state.kind !== kind || state.version !== 1) throw new Error('State staging tidak cocok.');
  if (source.getSheetId() !== state.sourceSheetId ||
      source.getLastRow() !== state.sourceLastRow ||
      source.getLastColumn() !== state.width) {
    throw new Error('STOP: FACT sumber berubah sejak staging dimulai. Candidate tidak boleh dilanjutkan.');
  }

  const started = Date.now();
  if (state.phase === 'COPY') {
    while (state.copiedRows < state.sourceRows && Date.now()-started < MANTUL_COMPACT_SLICE_MS_) {
      const offset = state.copiedRows;
      const count = Math.min(MANTUL_COMPACT_COPY_BATCH_, state.sourceRows-offset);
      const rows = source.getRange(offset+2,1,count,state.width).getValues();
      stage.getRange(offset+2,1,count,state.width).setValues(rows);
      SpreadsheetApp.flush();
      // Deterministic overwrite: if execution stops before this checkpoint,
      // the same source range is safely written again on the next invocation.
      state.copiedRows = offset + count;
      state.updatedAt = new Date().toISOString();
      mantulCompactSaveState_(stateSheet,state);
    }
    if (state.copiedRows === state.sourceRows) {
      state.phase = 'SORT_PENDING';
      state.updatedAt = new Date().toISOString();
      mantulCompactSaveState_(stateSheet,state);
    }
    const copyResult = {
      ok: true, kind: kind, phase: state.phase,
      copiedRows: state.copiedRows, sourceRows: state.sourceRows,
      elapsedMs: Date.now()-started
    };
    Logger.log('MANTUL FULL ROW STAGE COPY: ' + JSON.stringify(copyResult));
    if (state.phase === 'COPY') return copyResult;
  }

  if (state.phase === 'SORT_PENDING') {
    const sortStarted = Date.now();
    const sortSpecs = state.keyColumns.map(column => ({column: column, ascending: true}));
    stage.getRange(2,1,state.sourceRows,state.width).sort(sortSpecs);
    SpreadsheetApp.flush();
    state.phase = 'VERIFY';
    state.verifyOffset = 0;
    state.previousKey = null;
    state.uniqueKeys = 0;
    state.duplicateGroups = 0;
    state.duplicateExtraRows = 0;
    state.sortMs = Date.now()-sortStarted;
    state.updatedAt = new Date().toISOString();
    mantulCompactSaveState_(stateSheet,state);
    const sortResult = {
      ok: true, kind: kind, phase: 'VERIFY',
      sourceRows: state.sourceRows, fullRowColumns: state.width,
      sortKeyColumns: state.keyColumns.length, sortMs: state.sortMs,
      message: 'Sort seluruh kolom selesai. Jalankan fungsi continue sekali lagi untuk verifikasi bertahap.'
    };
    Logger.log('MANTUL FULL ROW STAGE SORT: ' + JSON.stringify(sortResult));
    return sortResult;
  }

  if (state.phase === 'VERIFY') {
    while (state.verifyOffset < state.sourceRows && Date.now()-started < MANTUL_COMPACT_SLICE_MS_) {
      const offset = state.verifyOffset;
      const count = Math.min(MANTUL_COMPACT_VERIFY_BATCH_,state.sourceRows-offset);
      const rows = stage.getRange(offset+2,1,count,state.width).getValues();
      for (let i=0;i<rows.length;i++) {
        const row = rows[i];
        const keyValues = state.keyColumns.map(column => row[column-1]);
        const key = JSON.stringify(keyValues);
        if (state.previousKey === null || key !== state.previousKey) {
          state.uniqueKeys++;
        } else {
          if (state.previousKey !== state.lastDuplicateKey) {
            state.duplicateGroups++;
            state.lastDuplicateKey = state.previousKey;
          }
          state.duplicateExtraRows++;
        }
        state.previousKey = key;
      }
      state.verifyOffset = offset + count;
      state.updatedAt = new Date().toISOString();
      mantulCompactSaveState_(stateSheet,state);
    }
    if (state.verifyOffset === state.sourceRows) {
      state.phase = 'STAGE_READY_FOR_MERGE';
      state.updatedAt = new Date().toISOString();
      mantulCompactSaveState_(stateSheet,state);
    }
    const verifyResult = {
      ok: state.phase === 'STAGE_READY_FOR_MERGE',
      kind: kind, phase: state.phase,
      verifiedRows: state.verifyOffset, sourceRows: state.sourceRows,
      uniqueKeys: state.uniqueKeys,
      duplicateGroups: state.duplicateGroups,
      duplicateExtraRows: state.duplicateExtraRows,
      sortMs: state.sortMs || 0,
      elapsedMs: Date.now()-started,
      message: state.phase === 'STAGE_READY_FOR_MERGE'
        ? 'Full-row staging dan sort terverifikasi. Belum ada merge/publish.'
        : 'Verifikasi berlanjut pada pemanggilan berikutnya.'
    };
    Logger.log('MANTUL FULL ROW STAGE VERIFY: ' + JSON.stringify(verifyResult));
    return verifyResult;
  }

  return {
    ok: state.phase === 'STAGE_READY_FOR_MERGE',
    kind: kind, phase: state.phase,
    copiedRows: state.copiedRows, sourceRows: state.sourceRows,
    verifiedRows: state.verifyOffset,
    message: 'Tidak ada pekerjaan lanjutan pada phase ini. Periksa state staging.'
  };
}

function mantulCompactReadState_(stateSheet) {
  const raw = stateSheet.getRange(2,2).getValue();
  if (!raw) throw new Error('State staging kosong.');
  return JSON.parse(String(raw));
}

function mantulCompactSaveState_(stateSheet,state) {
  stateSheet.getRange(2,2).setValue(JSON.stringify(state));
  SpreadsheetApp.flush();
}
