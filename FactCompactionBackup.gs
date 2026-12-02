/**
 * MANTUL FACT BACKUP REHEARSAL — TEST COPY ONLY
 *
 * Copies the existing P2/P34 FACT sheets from the isolated benchmark workbook
 * into a separate backup spreadsheet. Verifies dimensions, headers, and every
 * cell value in original row order. This is NOT a production backup and has
 * no publish/restore operation.
 */
const MANTUL_BACKUP_TEST_SOURCE_ID_ = '1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA';
const MANTUL_BACKUP_TEST_SOURCE_NAME_ = 'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK';
const MANTUL_BACKUP_TEST_PRODUCTION_ID_ = '1I8gESqZUkgpn-9yvQpWOmTFGWkW-3E06SG94a7UiZjI';
const MANTUL_BACKUP_TEST_STATE_ = '__MANTUL_BACKUP_REHEARSAL_STATE';
const MANTUL_BACKUP_VERIFY_BATCH_ = 1000;

function startMantulFactBackupRehearsalOnCopy() {
  const source = SpreadsheetApp.openById(MANTUL_BACKUP_TEST_SOURCE_ID_);
  if (source.getId() === MANTUL_BACKUP_TEST_PRODUCTION_ID_ ||
      source.getName() !== MANTUL_BACKUP_TEST_SOURCE_NAME_) {
    throw new Error('STOP: sumber bukan benchmark copy yang dikunci.');
  }
  if (source.getSheetByName(MANTUL_BACKUP_TEST_STATE_)) {
    throw new Error('STOP: state rehearsal sudah ada. Jangan membuat backup duplikat; jalankan inspectMantulFactBackupRehearsalOnCopy().');
  }

  const specs = [
    {kind:'P2',name:'P2_OUTLET_FACT',headers:PAGE2_FACT_HEADERS_},
    {kind:'P34',name:'P34_EVENT_FACT',headers:PAGE34_FACT_HEADERS_}
  ];
  const manifest = {
    version:1, createdAt:new Date().toISOString(),
    sourceId:source.getId(),sourceName:source.getName(),
    phase:'COPYING',sheets:[]
  };
  specs.forEach(spec => {
    const sh = source.getSheetByName(spec.name);
    if (!sh || sh.getLastRow()<2 || sh.getLastColumn()!==spec.headers.length) {
      throw new Error('STOP: sheet sumber tidak ditemukan/dimensinya salah: '+spec.name);
    }
    const actual=sh.getRange(1,1,1,spec.headers.length).getDisplayValues()[0].map(String);
    if(actual.some((v,i)=>v!==spec.headers[i])) throw new Error('STOP: header sumber tidak cocok: '+spec.name);
    manifest.sheets.push({
      kind:spec.kind,name:spec.name,sourceSheetId:sh.getSheetId(),
      lastRow:sh.getLastRow(),lastColumn:sh.getLastColumn(),
      dataRows:sh.getLastRow()-1,headers:spec.headers
    });
  });

  const backup=SpreadsheetApp.create('MANTUL FACT BACKUP REHEARSAL - TEST ONLY - '+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss'));
  manifest.backupId=backup.getId();
  manifest.backupName=backup.getName();
  try {
    specs.forEach(spec => {
      const original=source.getSheetByName(spec.name);
      const copied=original.copyTo(backup);
      copied.setName(spec.name);
    });
    const defaults=backup.getSheets().filter(sh=>!specs.some(s=>s.name===sh.getName()));
    defaults.forEach(sh=>backup.deleteSheet(sh));
    manifest.phase='COPIED_AWAITING_CELL_VERIFY';
    const state=source.insertSheet(MANTUL_BACKUP_TEST_STATE_);
    state.hideSheet();
    state.getRange(1,1,1,2).setValues([['MANTUL_BACKUP_REHEARSAL_STATE','JSON']]);
    state.getRange(2,1,1,2).setValues([['MANIFEST',JSON.stringify(manifest)]]);
    SpreadsheetApp.flush();
  } catch(err) {
    throw new Error('Backup rehearsal copy gagal. Backup spreadsheet (jika terbentuk): '+backup.getId()+'. Detail: '+err.message);
  }
  return inspectMantulFactBackupRehearsalOnCopy();
}

function inspectMantulFactBackupRehearsalOnCopy() {
  const source=SpreadsheetApp.openById(MANTUL_BACKUP_TEST_SOURCE_ID_);
  if(source.getId()===MANTUL_BACKUP_TEST_PRODUCTION_ID_ || source.getName()!==MANTUL_BACKUP_TEST_SOURCE_NAME_) {
    throw new Error('STOP: sumber bukan benchmark copy.');
  }
  const state=source.getSheetByName(MANTUL_BACKUP_TEST_STATE_);
  if(!state || state.getLastRow()<2) return {ok:false,phase:'NOT_STARTED'};
  const manifest=JSON.parse(String(state.getRange(2,2).getValue()));
  const backup=SpreadsheetApp.openById(manifest.backupId);
  return {
    ok:true,readOnly:true,phase:manifest.phase,
    source:{id:manifest.sourceId,name:manifest.sourceName},
    backup:{id:backup.getId(),name:backup.getName()},
    sheets:manifest.sheets.map(x=>({
      name:x.name,sourceRows:x.dataRows,
      backupRows:Math.max(0,(backup.getSheetByName(x.name)||{getLastRow:()=>0}).getLastRow()-1),
      sourceColumns:x.lastColumn,
      backupColumns:backup.getSheetByName(x.name)?backup.getSheetByName(x.name).getLastColumn():0
    }))
  };
}

function verifyMantulFactBackupRehearsalOnCopy() {
  const started=Date.now();
  const source=SpreadsheetApp.openById(MANTUL_BACKUP_TEST_SOURCE_ID_);
  if(source.getId()===MANTUL_BACKUP_TEST_PRODUCTION_ID_ || source.getName()!==MANTUL_BACKUP_TEST_SOURCE_NAME_) {
    throw new Error('STOP: sumber bukan benchmark copy.');
  }
  const state=source.getSheetByName(MANTUL_BACKUP_TEST_STATE_);
  if(!state || state.getLastRow()<2) throw new Error('STOP: jalankan startMantulFactBackupRehearsalOnCopy() terlebih dahulu.');
  const manifest=JSON.parse(String(state.getRange(2,2).getValue()));
  if(manifest.phase==='BACKUP_CELL_VERIFY_PASS') throw new Error('Backup rehearsal sudah lulus verifikasi; tidak perlu diulang.');
  const backup=SpreadsheetApp.openById(manifest.backupId);
  if(backup.getName()!==manifest.backupName) throw new Error('STOP: nama backup spreadsheet berubah.');
  const results=[];
  manifest.sheets.forEach(meta=>{
    const a=source.getSheetByName(meta.name),b=backup.getSheetByName(meta.name);
    if(!a||!b||a.getLastRow()!==meta.lastRow||b.getLastRow()!==meta.lastRow||
       a.getLastColumn()!==meta.lastColumn||b.getLastColumn()!==meta.lastColumn) {
      throw new Error('STOP: dimensi backup tidak identik untuk '+meta.name);
    }
    const ah=a.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    const bh=b.getRange(1,1,1,meta.lastColumn).getDisplayValues()[0].map(String);
    if(JSON.stringify(ah)!==JSON.stringify(bh)) throw new Error('STOP: header backup berbeda untuk '+meta.name);
    let compared=0;
    for(let offset=2;offset<=meta.lastRow;offset+=MANTUL_BACKUP_VERIFY_BATCH_) {
      const count=Math.min(MANTUL_BACKUP_VERIFY_BATCH_,meta.lastRow-offset+1);
      const av=a.getRange(offset,1,count,meta.lastColumn).getValues();
      const bv=b.getRange(offset,1,count,meta.lastColumn).getValues();
      for(let r=0;r<count;r++) {
        if(JSON.stringify(av[r])!==JSON.stringify(bv[r])) {
          throw new Error('STOP: cell mismatch '+meta.name+' row '+(offset+r));
        }
      }
      compared+=count;
    }
    results.push({sheet:meta.name,rows:meta.dataRows,columns:meta.lastColumn,
      comparedRows:compared,headersMatch:true,allCellsMatch:true});
  });
  manifest.phase='BACKUP_CELL_VERIFY_PASS';
  manifest.verifiedAt=new Date().toISOString();
  manifest.verification=results;
  state.getRange(2,2).setValue(JSON.stringify(manifest));
  SpreadsheetApp.flush();
  const report={ok:true,readOnly:false,phase:manifest.phase,
    testOnly:true,sourceId:source.getId(),backupId:backup.getId(),
    backupName:backup.getName(),sheets:results,elapsedMs:Date.now()-started,
    message:'Backup copy di benchmark test telah dibandingkan per baris/per sel. Bukan backup produksi dan belum ada uji restore/publish.'};
  Logger.log('MANTUL FACT BACKUP REHEARSAL VERIFY\\n'+JSON.stringify(report,null,2));
  return report;
}
