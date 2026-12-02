/**
 * MANTUL FACT BACKUP REHEARSAL — TEST COPY ONLY
 *
 * Copies P2/P34 FACT from the isolated benchmark workbook into a separate
 * spreadsheet. Verification is resumable and compares every cell.
 * This is NOT a production backup and has no publish/restore operation.
 */
const MANTUL_BACKUP_TEST_SOURCE_ID_ = '1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA';
const MANTUL_BACKUP_TEST_SOURCE_NAME_ = 'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK';
const MANTUL_BACKUP_TEST_PRODUCTION_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_BACKUP_TEST_STATE_ = '__MANTUL_BACKUP_REHEARSAL_STATE';
const MANTUL_BACKUP_VERIFY_BATCH_ = 1000;
const MANTUL_BACKUP_VERIFY_SLICE_MS_ = 150000;

// Local, explicit schema: do not depend on globals owned by another file.
const MANTUL_BACKUP_FACT_SPECS_ = [
  {kind:'P2', name:'P2_OUTLET_FACT', headers:[
    'YEAR','MONTH','DD','SUB BRAND','BRAND','CUSTOMER NAME','PIC','SALES TYPE',
    'SUBDIST','TEAM','SALESMAN','CATEGORY','SBU','CUSTOMER CODE','VAL','SOURCE ROWS'
  ]},
  {kind:'P34', name:'P34_EVENT_FACT', headers:[
    'YEAR','MONTH','DD','CUSTOMER CODE','CUSTOMER NAME','SUBDIST','PIC','BRAND',
    'SUBBRAND','CATEGORY','SBU','SALES TYPE','SALESMAN','TEAM','VAL','CARTON',
    'SKU','SUB_DIST','SOURCE ROWS'
  ]}
];

function mantulBackupOpenTestSource_() {
  const ss = SpreadsheetApp.openById(MANTUL_BACKUP_TEST_SOURCE_ID_);
  if (ss.getId() === MANTUL_BACKUP_TEST_PRODUCTION_ID_ ||
      ss.getName() !== MANTUL_BACKUP_TEST_SOURCE_NAME_) {
    throw new Error('STOP: sumber bukan benchmark copy yang dikunci.');
  }
  return ss;
}

function mantulBackupReadManifest_(stateSheet) {
  if (!stateSheet || stateSheet.getLastRow() < 2) {
    throw new Error('State backup rehearsal tidak ditemukan.');
  }
  return JSON.parse(String(stateSheet.getRange(2,2).getValue()));
}

function mantulBackupSaveManifest_(stateSheet, manifest) {
  manifest.updatedAt = new Date().toISOString();
  stateSheet.getRange(2,2).setValue(JSON.stringify(manifest));
  SpreadsheetApp.flush();
}

function startMantulFactBackupRehearsalOnCopy() {
  const source = mantulBackupOpenTestSource_();
  if (source.getSheetByName(MANTUL_BACKUP_TEST_STATE_)) {
    throw new Error('STOP: state rehearsal sudah ada. Jalankan inspectMantulFactBackupRehearsalOnCopy(); jangan membuat backup duplikat.');
  }

  const manifest = {
    version:2, createdAt:new Date().toISOString(), updatedAt:new Date().toISOString(),
    sourceId:source.getId(), sourceName:source.getName(),
    phase:'PREFLIGHT', sheets:[], verifySheetIndex:0, verifyNextRow:2
  };

  MANTUL_BACKUP_FACT_SPECS_.forEach(spec => {
    const sh = source.getSheetByName(spec.name);
    if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() !== spec.headers.length) {
      throw new Error('STOP: sheet sumber tidak ditemukan/dimensinya salah: '+spec.name);
    }
    const actual = sh.getRange(1,1,1,spec.headers.length).getDisplayValues()[0].map(String);
    if (actual.some((v,i) => v !== spec.headers[i])) {
      throw new Error('STOP: header sumber tidak cocok: '+spec.name+'; actual='+actual.join('|'));
    }
    manifest.sheets.push({
      kind:spec.kind, name:spec.name, sourceSheetId:sh.getSheetId(),
      lastRow:sh.getLastRow(), lastColumn:sh.getLastColumn(),
      dataRows:sh.getLastRow()-1, headers:spec.headers
    });
  });

  const backup = SpreadsheetApp.create(
    'MANTUL FACT BACKUP REHEARSAL - TEST ONLY - '+
    Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')
  );
  manifest.backupId = backup.getId();
  manifest.backupName = backup.getName();

  try {
    MANTUL_BACKUP_FACT_SPECS_.forEach(spec => {
      const copied = source.getSheetByName(spec.name).copyTo(backup);
      copied.setName(spec.name);
    });
    backup.getSheets()
      .filter(sh => !MANTUL_BACKUP_FACT_SPECS_.some(s => s.name === sh.getName()))
      .forEach(sh => backup.deleteSheet(sh));

    manifest.phase = 'COPIED_AWAITING_CELL_VERIFY';
    const state = source.insertSheet(MANTUL_BACKUP_TEST_STATE_);
    state.hideSheet();
    state.getRange(1,1,2,2).setValues([
      ['MANTUL_BACKUP_REHEARSAL_STATE','JSON'],
      ['MANIFEST',JSON.stringify(manifest)]
    ]);
    SpreadsheetApp.flush();
  } catch (err) {
    throw new Error('Backup rehearsal copy gagal. Backup spreadsheet (jika terbentuk): '+
      backup.getId()+'. Detail: '+err.message);
  }
  return inspectMantulFactBackupRehearsalOnCopy();
}

function inspectMantulFactBackupRehearsalOnCopy() {
  const source = mantulBackupOpenTestSource_();
  const state = source.getSheetByName(MANTUL_BACKUP_TEST_STATE_);
  if (!state || state.getLastRow() < 2) return {ok:false,phase:'NOT_STARTED'};
  const manifest = mantulBackupReadManifest_(state);
  const backup = SpreadsheetApp.openById(manifest.backupId);
  return {
    ok:true, readOnly:true, phase:manifest.phase,
    source:{id:manifest.sourceId,name:manifest.sourceName},
    backup:{id:backup.getId(),name:backup.getName()},
    verification:{sheetIndex:manifest.verifySheetIndex,nextRow:manifest.verifyNextRow},
    sheets:manifest.sheets.map(meta => {
      const sh = backup.getSheetByName(meta.name);
      return {
        name:meta.name, sourceRows:meta.dataRows,
        backupRows:sh ? Math.max(0,sh.getLastRow()-1) : 0,
        sourceColumns:meta.lastColumn, backupColumns:sh ? sh.getLastColumn() : 0
      };
    })
  };
}

function verifyMantulFactBackupRehearsalOnCopy() {
  const started = Date.now();
  const source = mantulBackupOpenTestSource_();
  const state = source.getSheetByName(MANTUL_BACKUP_TEST_STATE_);
  const manifest = mantulBackupReadManifest_(state);
  if (manifest.phase === 'BACKUP_CELL_VERIFY_PASS') {
    throw new Error('Backup rehearsal sudah lulus verifikasi; tidak perlu diulang.');
  }
  if (!['COPIED_AWAITING_CELL_VERIFY','VERIFYING_CELLS'].includes(manifest.phase)) {
    throw new Error('Phase tidak valid untuk verifikasi: '+manifest.phase);
  }
  const backup = SpreadsheetApp.openById(manifest.backupId);
  if (backup.getName() !== manifest.backupName) {
    throw new Error('STOP: nama backup spreadsheet berubah.');
  }

  manifest.phase = 'VERIFYING_CELLS';
  let comparedThisRun = 0;
  while (manifest.verifySheetIndex < manifest.sheets.length &&
         Date.now()-started < MANTUL_BACKUP_VERIFY_SLICE_MS_) {
    const meta = manifest.sheets[manifest.verifySheetIndex];
    const a = source.getSheetByName(meta.name);
    const b = backup.getSheetByName(meta.name);
    if (!a || !b || a.getSheetId() !== meta.sourceSheetId ||
        a.getLastRow() !== meta.lastRow || b.getLastRow() !== meta.lastRow ||
        a.getLastColumn() !== meta.lastColumn || b.getLastColumn() !== meta.lastColumn) {
      throw new Error('STOP: dimensi/sumber backup berubah untuk '+meta.name);
    }
    const ah = a.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    const bh = b.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    if (JSON.stringify(ah) !== JSON.stringify(bh) ||
        JSON.stringify(ah) !== JSON.stringify(meta.headers)) {
      throw new Error('STOP: header backup berbeda untuk '+meta.name);
    }

    if (manifest.verifyNextRow > meta.lastRow) {
      manifest.verifySheetIndex++;
      manifest.verifyNextRow = 2;
      mantulBackupSaveManifest_(state,manifest);
      continue;
    }

    const offset = manifest.verifyNextRow;
    const count = Math.min(MANTUL_BACKUP_VERIFY_BATCH_,meta.lastRow-offset+1);
    const av = a.getRange(offset,1,count,meta.lastColumn).getValues();
    const bv = b.getRange(offset,1,count,meta.lastColumn).getValues();
    for (let r=0;r<count;r++) {
      if (JSON.stringify(av[r]) !== JSON.stringify(bv[r])) {
        throw new Error('STOP: cell mismatch '+meta.name+' row '+(offset+r));
      }
    }
    manifest.verifyNextRow = offset+count;
    manifest.sheets[manifest.verifySheetIndex].verifiedRows =
      (manifest.sheets[manifest.verifySheetIndex].verifiedRows || 0)+count;
    comparedThisRun += count;
    // Persist after every batch. If execution is interrupted, only this batch
    // may be repeated; no source or backup cell is modified.
    mantulBackupSaveManifest_(state,manifest);
  }

  if (manifest.verifySheetIndex >= manifest.sheets.length) {
    manifest.phase = 'BACKUP_CELL_VERIFY_PASS';
    manifest.verifiedAt = new Date().toISOString();
    mantulBackupSaveManifest_(state,manifest);
  }

  const report = {
    ok:manifest.phase === 'BACKUP_CELL_VERIFY_PASS',
    readOnly:false, testOnly:true, phase:manifest.phase,
    sourceId:source.getId(), backupId:backup.getId(), backupName:backup.getName(),
    comparedRowsThisRun:comparedThisRun,
    progress:manifest.sheets.map(s => ({
      sheet:s.name, rows:s.dataRows, verifiedRows:s.verifiedRows || 0,
      columns:s.lastColumn
    })),
    elapsedMs:Date.now()-started,
    message:manifest.phase === 'BACKUP_CELL_VERIFY_PASS'
      ? 'Semua header, dimensi, dan cell P2/P34 pada backup test cocok. Belum ada uji restore/publish.'
      : 'Verifikasi belum selesai. Jalankan verifyMantulFactBackupRehearsalOnCopy() lagi untuk melanjutkan dari checkpoint.'
  };
  Logger.log('MANTUL FACT BACKUP REHEARSAL VERIFY\\n'+JSON.stringify(report,null,2));
  return report;
}
