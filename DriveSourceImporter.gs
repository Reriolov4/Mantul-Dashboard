/**
 * MANTUL DRIVE SOURCE IMPORTER — read/parse/preview layer.
 *
 * Fixed Drive File IDs are intentionally stable: the owner replaces file
 * contents in place. This module NEVER writes RAW_DATA_SALES, P1_FACT,
 * INDEX/FACT, Stock, registry, or source files. Publish is a separate,
 * not-yet-enabled phase.
 *
 * Requires Apps Script Advanced Drive Service v3 (Drive) for Excel conversion.
 */

var MANTUL_DRIVE_SOURCE_FOLDER_ID_ = '1QGkja3fEuTvFVn5C1Yw09JlfmqsuCCjU';
var MANTUL_DRIVE_GOOGLE_SHEET_MIME_ = 'application/vnd.google-apps.spreadsheet';

var MANTUL_DRIVE_SOURCE_REGISTRY_ = Object.freeze({
  EPM_DAILY: {
    fileId: '1VnpauoLLtjUR7CfL9yuggTYvII1aqU6C',
    expectedName: 'DAILY SALES EPM.xlsx',
    kind: 'sales',
    parser: 'EPM_DAILY',
    precedence: 'PROVISIONAL'
  },
  EPM_MONTHLY: {
    fileId: '1zL46TR_jlahn_KyBCNxbShV0U9aU6wZA',
    expectedName: 'EPM MONTHLY.xls',
    kind: 'sales',
    parser: 'EPM_MONTHLY',
    precedence: 'FINAL_REPLACES_EPM_DAILY'
  },
  DB_DAILY: {
    fileId: '1H0q9o9fU6q8euOnJGc-jvmA9eE5kViLH',
    expectedName: '!SALES DB.xls',
    kind: 'sales',
    parser: 'DB_DAILY',
    precedence: 'ENTITY_PERIOD_SOURCE'
  },
  GMP_DAILY: {
    fileId: '1m_QeLK5JWgJBXGNBZ2r19eOV2SsnE-XQ',
    expectedName: '!SALES GMP.xls',
    kind: 'sales',
    parser: 'GMP_DAILY',
    precedence: 'ENTITY_PERIOD_SOURCE'
  },
  STOCK_EPM: {
    fileId: '1V7PMIKUvmRYhNzmJIOUIsByB6TZTnGQc',
    expectedName: '!STOCK EPM.xlsx',
    kind: 'stock',
    parser: 'STOCK_EPM'
  },
  STOCK_GMP_BAC: {
    fileId: '11NqPia-K2cdmNW1zJwZ6q7RgxrBuuNoU',
    expectedName: '!STOCK GMP BAC.xls',
    kind: 'stock',
    parser: 'STOCK_GMP_COMPACT',
    entity: 'GMP BAC'
  },
  STOCK_GMP_LGS: {
    fileId: '10zXtQQNg62RSvCH7BGKWbUVOEaW5tWEp',
    expectedName: '!STOCK GMP LGS.xls',
    kind: 'stock',
    parser: 'STOCK_GMP_FULL',
    entity: 'GMP LGS'
  },
  STOCK_GMP_LSE: {
    fileId: '175A_QMSSvZ1IBiTCLhnaoNCr3x31d2lj',
    expectedName: '!STOCK GMP LSE.xls',
    kind: 'stock',
    parser: 'STOCK_GMP_FULL',
    entity: 'GMP LSE'
  },
  STOCK_DB_MBO: {
    fileId: '1IzTzEVoBAnzCG5JyG_pz8djTX7vWlPgH',
    expectedName: '!STOCK DB MBO.xlsx',
    kind: 'stock',
    parser: 'STOCK_DB',
    entity: 'DB MBO'
  },
  STOCK_DB_BAC: {
    fileId: '1u82ESakbNt0kzGVtM6nlTmSE7QPU6LMr',
    expectedName: '!STOCK DB BAC.xls',
    kind: 'stock',
    parser: 'STOCK_DB',
    entity: 'DB BAC'
  }
});

var MANTUL_DRIVE_MONTHS_ = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var MANTUL_DRIVE_RAW_HEADERS_ = [
  'YEAR','MONTH','DD','KODE ITEM','NAMA ITEM','SUB BRAND','BRAND','CARTON',
  'SUBDIST','CUSTOMER_CODE','CUSTOMER_NAME','KODE SALUR','VAL','QTY',
  'SALES_TYPE','SUB_DIST','PIC','TEAM','SALESMAN','CATEGORY','DOT','SBU',
  'PF Bulanan','PF Triwulan','SKU'
];

function mantulDriveNorm_(v) {
  return String(v == null ? '' : v).replace(/^\uFEFF/, '').trim()
    .toUpperCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function mantulDriveCode_(v) {
  var s = String(v == null ? '' : v).trim();
  if (/^\d+\.0$/.test(s)) s = s.slice(0, -2);
  return s.toUpperCase();
}

function mantulDriveNum_(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v).trim();
  if (!s || s === '-' || s.toUpperCase() === 'NA') return null;
  s = s.replace(/[^\d,.\-()]/g, '');
  if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g,'').replace(',','.');
    else s = s.replace(/,/g,'');
  } else if (s.indexOf(',') >= 0) {
    var parts = s.split(',');
    s = parts.length > 1 && parts[parts.length - 1].length <= 2
      ? parts.slice(0,-1).join('') + '.' + parts[parts.length - 1]
      : parts.join('');
  }
  var n = Number(s);
  return isFinite(n) ? n : null;
}

function mantulDriveDateParts_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) {
    return {year:v.getFullYear(), month:v.getMonth()+1, day:v.getDate()};
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    var d = new Date(Date.UTC(1899,11,30) + Math.round(v)*86400000);
    return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate()};
  }
  var s = String(v == null ? '' : v).trim();
  var m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (m) {
    var yy = Number(m[3]); if (yy < 100) yy += yy >= 70 ? 1900 : 2000;
    var first=Number(m[1]), second=Number(m[2]);
    // US-style stock snapshots can be MM/DD/YYYY; operational sales are day-first.
    var month = first <= 12 && second > 12 ? first : second;
    var day = first <= 12 && second > 12 ? second : first;
    return {year:yy,month:month,day:day};
  }
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,})[-\s](\d{2,4})$/);
  if (m) {
    var names = {JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,OCT:10,NOV:11,DEC:12};
    var mon = names[m[2].slice(0,3).toUpperCase()];
    var yr = Number(m[3]); if (yr < 100) yr += yr >= 70 ? 1900 : 2000;
    if (mon) return {year:yr,month:mon,day:Number(m[1])};
  }
  m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (m) return {year:Number(m[1]),month:Number(m[2]),day:Number(m[3])};
  return null;
}

function mantulDriveFindHeader_(matrix, aliases, scanRows) {
  var limit = Math.min(matrix.length, scanRows || 12);
  for (var r=0;r<limit;r++) {
    var h = (matrix[r] || []).map(mantulDriveNorm_);
    var ok = aliases.every(function(group) {
      return group.some(function(alias) { return h.indexOf(mantulDriveNorm_(alias)) >= 0; });
    });
    if (ok) return {row:r, headers:h};
  }
  throw new Error('Header sumber tidak dikenali. Header wajib: ' + aliases.map(function(g){return g.join('/');}).join(', '));
}

function mantulDriveCol_(headers, aliases, required) {
  for (var i=0;i<aliases.length;i++) {
    var p = headers.indexOf(mantulDriveNorm_(aliases[i]));
    if (p >= 0) return p;
  }
  if (required) throw new Error('Kolom wajib tidak ditemukan: ' + aliases.join(' / '));
  return -1;
}

function mantulDriveValue_(row, headers, aliases, required) {
  var i = mantulDriveCol_(headers, aliases, required);
  return i < 0 ? null : row[i];
}

function mantulDriveReadMatrix_(fileId) {
  if (typeof Drive === 'undefined' || !Drive.Files || !Drive.Files.get || !Drive.Files.create) {
    throw new Error('Advanced Drive Service v3 belum aktif. Aktifkan service Drive sebelum membaca file Excel.');
  }
  var meta = Drive.Files.get(fileId, {fields:'id,name,mimeType,modifiedTime,md5Checksum,size,parents',supportsAllDrives:true});
  if (meta.mimeType === MANTUL_DRIVE_GOOGLE_SHEET_MIME_) {
    var nativeBook = SpreadsheetApp.openById(fileId);
    return {meta:meta, sheets:nativeBook.getSheets().map(function(sh){
      return {name:sh.getName(), rows:sh.getDataRange().getValues()};
    })};
  }
  var blob = DriveApp.getFileById(fileId).getBlob();
  var bytes = blob.getBytes();
  var b0 = bytes.length ? (bytes[0] & 255) : 0;
  var b1 = bytes.length > 1 ? (bytes[1] & 255) : 0;
  var b2 = bytes.length > 2 ? (bytes[2] & 255) : 0;
  if (b0 === 255 && b1 === 254) {
    var tsv = blob.getDataAsString('UTF-16LE').replace(/^\uFEFF/, '');
    return {meta:meta, sheets:[{name:'TEXT',rows:Utilities.parseCsv(tsv,'\t')}]};
  }
  if ((b0 === 239 && b1 === 187 && b2 === 191) || meta.mimeType === 'text/plain') {
    var utf8 = blob.getDataAsString('UTF-8').replace(/^\uFEFF/, '');
    if (utf8.indexOf('\t') >= 0) return {meta:meta,sheets:[{name:'TEXT',rows:Utilities.parseCsv(utf8,'\t')}]};
  }
  // Excel .xls/.xlsx is converted only in a temporary Drive file; source file
  // and its fixed ID remain untouched. The temporary copy is always trashed.
  var temp = null;
  try {
    temp = Drive.Files.create({
      name:'MANTUL_IMPORT_TMP_' + new Date().getTime(),
      mimeType:MANTUL_DRIVE_GOOGLE_SHEET_MIME_
    }, blob, {fields:'id,name,mimeType'});
    var book = SpreadsheetApp.openById(temp.id);
    var sheets = book.getSheets().map(function(sh){
      return {name:sh.getName(),rows:sh.getDataRange().getValues()};
    });
    return {meta:meta,sheets:sheets};
  } finally {
    if (temp && temp.id) {
      try { Drive.Files.remove(temp.id); } catch (cleanupError) {
        console.error('Temporary conversion cleanup failed for ' + temp.id + ': ' + cleanupError.message);
      }
    }
  }
}
