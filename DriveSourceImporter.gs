/**
 * MANTUL DRIVE SOURCE IMPORTER — read/parse/preview layer.
 * Private Drive IDs are read from Script Properties; never commit them here.
 * This module does not write RAW, P1_FACT, INDEX, FACT, Stock, or source files.
 * Requires Apps Script Advanced Drive Service v3 (Drive) for Excel conversion.
 */
var MANTUL_DRIVE_SOURCE_FOLDER_PROPERTY_ = 'MANTUL_SOURCE_FOLDER_ID';
var MANTUL_DRIVE_GOOGLE_SHEET_MIME_ = 'application/vnd.google-apps.spreadsheet';

var MANTUL_DRIVE_SOURCE_REGISTRY_ = Object.freeze({
  EPM_DAILY:{propertyKey:'MANTUL_SOURCE_FILE_ID_EPM_DAILY',expectedName:'DAILY SALES EPM.xlsx',kind:'sales',parser:'EPM_DAILY',precedence:'PROVISIONAL'},
  EPM_MONTHLY:{propertyKey:'MANTUL_SOURCE_FILE_ID_EPM_MONTHLY',expectedName:'EPM MONTHLY.xls',kind:'sales',parser:'EPM_MONTHLY',precedence:'FINAL_REPLACES_EPM_DAILY'},
  DB_DAILY:{propertyKey:'MANTUL_SOURCE_FILE_ID_DB_DAILY',expectedName:'!SALES DB.xls',kind:'sales',parser:'DB_DAILY',precedence:'ENTITY_PERIOD_SOURCE'},
  GMP_DAILY:{propertyKey:'MANTUL_SOURCE_FILE_ID_GMP_DAILY',expectedName:'!SALES GMP.xls',kind:'sales',parser:'GMP_DAILY',precedence:'ENTITY_PERIOD_SOURCE'},
  STOCK_EPM:{propertyKey:'MANTUL_SOURCE_FILE_ID_STOCK_EPM',expectedName:'!STOCK EPM.xlsx',kind:'stock',parser:'STOCK_EPM'},
  STOCK_GMP_BAC:{propertyKey:'MANTUL_SOURCE_FILE_ID_STOCK_GMP_BAC',expectedName:'!STOCK GMP BAC.xls',kind:'stock',parser:'STOCK_GMP_COMPACT',entity:'GMP BAC'},
  STOCK_GMP_LGS:{propertyKey:'MANTUL_SOURCE_FILE_ID_STOCK_GMP_LGS',expectedName:'!STOCK GMP LGS.xls',kind:'stock',parser:'STOCK_GMP_FULL',entity:'GMP LGS'},
  STOCK_GMP_LSE:{propertyKey:'MANTUL_SOURCE_FILE_ID_STOCK_GMP_LSE',expectedName:'!STOCK GMP LSE.xls',kind:'stock',parser:'STOCK_GMP_FULL',entity:'GMP LSE'},
  STOCK_DB_MBO:{propertyKey:'MANTUL_SOURCE_FILE_ID_STOCK_DB_MBO',expectedName:'!STOCK DB MBO.xlsx',kind:'stock',parser:'STOCK_DB',entity:'DB MBO'},
  STOCK_DB_BAC:{propertyKey:'MANTUL_SOURCE_FILE_ID_STOCK_DB_BAC',expectedName:'!STOCK DB BAC.xls',kind:'stock',parser:'STOCK_DB',entity:'DB BAC'}
});


/**
 * Default import set: EPM Monthly is the authoritative monthly snapshot.
 * EPM Daily remains available only for explicit historical/backfill requests.
 */
/**
 * Authoritative sales-source selection for a target period.
 * November 2026 is a full monthly EPM snapshot; December onward returns to
 * daily EPM. Stock files are deliberately excluded: Stock is not part of the
 * sales RAW/P1 publish contract and must never be pulled into a sales batch.
 */
function mantulImportSourceKeysForPeriod_(year,month,mode) {
  var y=Number(year),m=mantulDriveMonthCode_(month);
  if(!isFinite(y)||y<2000||!m||MANTUL_DRIVE_MONTHS_.map(mantulDriveMonthCode_).indexOf(m)<0)
    throw new Error('TARGET_PERIOD_INVALID: '+year+'-'+month+'.');
  var selected=String(mode||((y===2026&&m==='NOV')?'MONTHLY':'DAILY')).trim().toUpperCase();
  if(selected==='MONTHLY')return ['EPM_MONTHLY','DB_DAILY','GMP_DAILY'];
  if(selected==='DAILY')return ['EPM_DAILY','DB_DAILY','GMP_DAILY'];
  throw new Error('IMPORT_MODE_INVALID: gunakan DAILY atau MONTHLY.');
}
function mantulImportDefaultSourceKeys_() {
  return mantulImportSourceKeysForPeriod_(2026,'NOV');
}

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
  var s=String(v==null?'':v).trim();
  if(/^\d+\.0$/.test(s))s=s.slice(0,-2);
  return s.toUpperCase();
}
function mantulDriveNum_(v) {
  if(v===null||v===undefined||v==='')return null;
  if(typeof v==='number')return isFinite(v)?v:null;
  var s=String(v).trim();
  if(!s||s==='-'||s.toUpperCase()==='NA')return null;
  s=s.replace(/[^\d,.\-()]/g,'');
  if(/^\(.*\)$/.test(s))s='-'+s.slice(1,-1);
  if(s.indexOf(',')>=0&&s.indexOf('.')>=0){
    if(s.lastIndexOf(',')>s.lastIndexOf('.'))s=s.replace(/\./g,'').replace(',','.');
    else s=s.replace(/,/g,'');
  }else if(s.indexOf(',')>=0){
    var p=s.split(',');
    s=p.length>1&&p[p.length-1].length<=2?p.slice(0,-1).join('')+'.'+p[p.length-1]:p.join('');
  }
  var n=Number(s);return isFinite(n)?n:null;
}
function mantulDriveDateParts_(v) {
  if(v instanceof Date&&!isNaN(v.getTime()))return {year:v.getFullYear(),month:v.getMonth()+1,day:v.getDate()};
  if(typeof v==='number'&&v>20000&&v<80000){
    var d=new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000);
    return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate()};
  }
  var s=String(v==null?'':v).trim(),m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if(m){
    var y=Number(m[3]);if(y<100)y+=y>=70?1900:2000;
    var a=Number(m[1]),b=Number(m[2]),month=a<=12&&b>12?a:b,day=a<=12&&b>12?b:a;
    return {year:y,month:month,day:day};
  }
  m=s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,})[-\s](\d{2,4})$/);
  if(m){
    var names={JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,OCT:10,NOV:11,DEC:12};
    var mon=names[m[2].slice(0,3).toUpperCase()],yr=Number(m[3]);if(yr<100)yr+=yr>=70?1900:2000;
    if(mon)return {year:yr,month:mon,day:Number(m[1])};
  }
  // EPM Monthly exports English long dates, e.g. October 01, 2026.
  m=s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if(m){
    var fullNames={JANUARY:1,FEBRUARY:2,MARCH:3,APRIL:4,MAY:5,JUNE:6,JULY:7,
      AUGUST:8,SEPTEMBER:9,OCTOBER:10,NOVEMBER:11,DECEMBER:12};
    var fullMonth=fullNames[m[1].toUpperCase()];
    if(fullMonth)return {year:Number(m[3]),month:fullMonth,day:Number(m[2])};
  }
  m=s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if(m)return {year:Number(m[1]),month:Number(m[2]),day:Number(m[3])};
  return null;
}
function mantulDriveFindHeader_(matrix,aliases,scanRows) {
  var limit=Math.min(matrix.length,scanRows||12);
  for(var r=0;r<limit;r++){
    var h=(matrix[r]||[]).map(mantulDriveNorm_);
    if(aliases.every(function(g){return g.some(function(a){return h.indexOf(mantulDriveNorm_(a))>=0;});}))
      return {row:r,headers:h};
  }
  throw new Error('Header sumber tidak dikenali. Header wajib: '+aliases.map(function(g){return g.join('/');}).join(', '));
}
function mantulDriveCol_(headers,aliases,required) {
  for(var i=0;i<aliases.length;i++){var p=headers.indexOf(mantulDriveNorm_(aliases[i]));if(p>=0)return p;}
  if(required)throw new Error('Kolom wajib tidak ditemukan: '+aliases.join(' / '));
  return -1;
}
function mantulDriveValue_(row,headers,aliases,required) {
  var i=mantulDriveCol_(headers,aliases,required);return i<0?null:row[i];
}
function mantulDriveSourceFileId_(sourceKey) {
  var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[sourceKey];
  if(!cfg)throw new Error('Source key tidak terdaftar: '+sourceKey);
  var id=PropertiesService.getScriptProperties().getProperty(cfg.propertyKey);
  if(!id)throw new Error('Script Property '+cfg.propertyKey+' belum dikonfigurasi.');
  return String(id).trim();
}
function mantulDriveSourceFolderId_() {
  return String(PropertiesService.getScriptProperties().getProperty(MANTUL_DRIVE_SOURCE_FOLDER_PROPERTY_)||'').trim();
}
/** One-time owner setup. Private Drive IDs are supplied at runtime and stored only in Script Properties. */
function configureMantulDriveSourceRegistry_(config) {
  if(!config||typeof config!=='object')throw new Error('Config object wajib diisi.');
  var props={},missing=[];
  if(config.folderId)props[MANTUL_DRIVE_SOURCE_FOLDER_PROPERTY_]=String(config.folderId).trim();
  var existingFolder=PropertiesService.getScriptProperties().getProperty(MANTUL_DRIVE_SOURCE_FOLDER_PROPERTY_);
  if(!config.folderId&&!existingFolder)throw new Error('folderId wajib dikonfigurasi satu kali.');
  Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).forEach(function(key){
    var propertyKey=MANTUL_DRIVE_SOURCE_REGISTRY_[key].propertyKey,value=config[key];
    if(value)props[propertyKey]=String(value).trim();
    else if(!PropertiesService.getScriptProperties().getProperty(propertyKey))missing.push(key);
  });
  if(missing.length)throw new Error('File ID belum dikonfigurasi: '+missing.join(', '));
  PropertiesService.getScriptProperties().setProperties(props,false);
  return {ok:true,configuredSourceCount:Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).length,
    folderConfigured:!!mantulDriveSourceFolderId_(),propertiesWritten:Object.keys(props).length,
    note:'Only Script Properties were written; no Drive or spreadsheet data was changed.'};
}
function mantulDriveReadMatrix_(fileId) {
  if(typeof Drive==='undefined'||!Drive.Files||!Drive.Files.get||!Drive.Files.create)
    throw new Error('Advanced Drive Service v3 belum aktif. Aktifkan service Drive sebelum membaca file Excel.');
  var meta=Drive.Files.get(fileId,{fields:'id,name,mimeType,modifiedTime,md5Checksum,size,parents',supportsAllDrives:true});
  if(meta.mimeType===MANTUL_DRIVE_GOOGLE_SHEET_MIME_){
    var nativeBook=SpreadsheetApp.openById(fileId);
    return {meta:meta,sheets:nativeBook.getSheets().map(function(sh){return {name:sh.getName(),rows:sh.getDataRange().getValues()};})};
  }
  var blob=DriveApp.getFileById(fileId).getBlob(),bytes=blob.getBytes();
  var b0=bytes.length?(bytes[0]&255):0,b1=bytes.length>1?(bytes[1]&255):0,b2=bytes.length>2?(bytes[2]&255):0;
  if(b0===255&&b1===254){
    var tsv=blob.getDataAsString('UTF-16LE').replace(/^\uFEFF/,'');
    return {meta:meta,sheets:[{name:'TEXT',rows:Utilities.parseCsv(tsv,'\t')}]};
  }
  if((b0===239&&b1===187&&b2===191)||meta.mimeType==='text/plain'){
    var utf8=blob.getDataAsString('UTF-8').replace(/^\uFEFF/,'');
    if(utf8.indexOf('\t')>=0)return {meta:meta,sheets:[{name:'TEXT',rows:Utilities.parseCsv(utf8,'\t')}]};
  }
  var temp=null;
  try{
    temp=Drive.Files.create({name:'MANTUL_IMPORT_TMP_'+new Date().getTime(),mimeType:MANTUL_DRIVE_GOOGLE_SHEET_MIME_},blob,{fields:'id,name,mimeType'});
    var book=SpreadsheetApp.openById(temp.id);
    var sheets=book.getSheets().map(function(sh){return {name:sh.getName(),rows:sh.getDataRange().getValues()};});
    return {meta:meta,sheets:sheets};
  }finally{
    if(temp&&temp.id){
      try{Drive.Files.remove(temp.id);}catch(cleanupError){console.error('Temporary conversion cleanup failed for '+temp.id+': '+cleanupError.message);}
    }
  }
}
