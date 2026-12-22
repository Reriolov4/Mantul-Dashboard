/**
 * PAGE 4 — EPM VALID PRICE REFERENCE IMPORT
 *
 * Upload PAGE4_VALID_EPM_2026.csv to the configured Drive source folder,
 * set its file ID once with configurePage4EpmPriceFileId(), then run
 * importPage4ValidEpmPriceReference(). REVIEW_PRICE_QUEUE is never imported.
 */
var PAGE4_EPM_PRICE_FILE_ID_PROPERTY_ = 'PAGE4_EPM_VALID_PRICE_FILE_ID';
var PAGE4_EPM_PRICE_SHEET_ = 'PAGE4_EPM_VALID_PRICE';
var PAGE4_EPM_SOURCE_SHEET_ = 'PAGE4_VALID_EPM_2026';

function configurePage4EpmPriceFileId(fileId) {
  var id=String(fileId||'').trim();
  if(!id)throw new Error('EPM_VALID_PRICE_FILE_ID_REQUIRED');
  var file=DriveApp.getFileById(id);
  if(file.isTrashed())throw new Error('EPM_VALID_PRICE_FILE_IS_TRASHED');
  PropertiesService.getScriptProperties().setProperty(PAGE4_EPM_PRICE_FILE_ID_PROPERTY_,id);
  return {ok:true,fileName:file.getName(),fileIdConfigured:true};
}

function importPage4ValidEpmPriceReference() {
  var id=PropertiesService.getScriptProperties().getProperty(PAGE4_EPM_PRICE_FILE_ID_PROPERTY_);
  if(!id)throw new Error('PAGE4_EPM_VALID_PRICE_FILE_ID_NOT_CONFIGURED');
  var file=DriveApp.getFileById(id);
  var rows=Utilities.parseCsv(file.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/,''));
  if(!rows||rows.length<2)throw new Error('EPM_VALID_PRICE_CSV_EMPTY');
  var headers=rows[0].map(function(v){return String(v||'').trim().toUpperCase();});
  function col(name){var i=headers.indexOf(name);if(i<0)throw new Error('EPM_VALID_PRICE_COLUMN_MISSING: '+name);return i;}
  var ix={subdist:col('SUBDIST'),sku:col('KODE_SKU'),month:col('BULAN'),
    price:col('HARGA_SATUAN_EPM_VALID'),cartonPrice:col('HARGA_KARTON_EPM_VALID'),
    uom:col('UOM_KARTON_VALID'),status:col('STATUS_HARGA'),cartonStatus:col('STATUS_KARTON'),
    crosswalk:col('STATUS_CROSSWALK_UOM')};
  var valid=[],review=0,invalid=0;
  rows.slice(1).forEach(function(r){
    var status=String(r[ix.status]||'').trim().toUpperCase();
    if(status.indexOf('VALID_')!==0){review++;return;}
    var sub=String(r[ix.subdist]||'').trim().toUpperCase();
    var sku=String(r[ix.sku]||'').trim().toUpperCase();
    var month=String(r[ix.month]||'').trim();
    var price=Number(r[ix.price]),cartonPrice=Number(r[ix.cartonPrice]),uom=Number(r[ix.uom]);
    if(!sub||!sku||!month||!Number.isFinite(price)||price<=0||
       !Number.isFinite(cartonPrice)||cartonPrice<=0||!Number.isFinite(uom)||uom<=0){invalid++;return;}
    valid.push([sub,sku,month,price,cartonPrice,uom,status,
      String(r[ix.cartonStatus]||''),String(r[ix.crosswalk]||'')]);
  });
  if(!valid.length)throw new Error('EPM_VALID_PRICE_NO_USABLE_ROWS');
  var ss=getDatabase_(),sheet=ss.getSheetByName(PAGE4_EPM_PRICE_SHEET_)||ss.insertSheet(PAGE4_EPM_PRICE_SHEET_);
  var output=[['SUBDIST','KODE_SKU','BULAN','HARGA_SATUAN_EPM_VALID','HARGA_KARTON_EPM_VALID',
    'UOM_KARTON_VALID','STATUS_HARGA','STATUS_KARTON','STATUS_CROSSWALK_UOM']].concat(valid);
  sheet.clearContents();
  sheet.getRange(1,1,output.length,output[0].length).setValues(output);
  sheet.setFrozenRows(1);
  sheet.getRange(2,4,valid.length,3).setNumberFormat('#,##0.00');
  return {ok:true,sheet:PAGE4_EPM_PRICE_SHEET_,sourceFile:file.getName(),
    importedValidRows:valid.length,excludedReviewRows:review,excludedInvalidRows:invalid,
    note:'Only VALID EPM rows imported. Review queue and ambiguous/non-positive prices excluded.'};
}

/**
 * Build a deterministic latest-period price map. Duplicate source rows are
 * collapsed only when unit price and carton UOM agree. A conflict in the
 * latest month is REVIEW; never average BAC/LSE candidates or fall back to an
 * older EPM month silently.
 */
function page4EpmNormalizeCode_(value) {
  return String(value===null||value===undefined?'':value).trim().toUpperCase().replace(/\.0+$/,'');
}
function page4EpmMonthIndex_(value) {
  var key=String(value||'').trim().toUpperCase().slice(0,3);
  return ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'].indexOf(key);
}
function page4EpmKey_(subdist,sku) {
  return String(subdist||'').trim().toUpperCase()+'|'+page4EpmNormalizeCode_(sku);
}
function page4BuildEpmPriceMap_(headers,values) {
  var ix={subdist:headers.indexOf('SUBDIST'),sku:headers.indexOf('KODE_SKU'),
    month:headers.indexOf('BULAN'),price:headers.indexOf('HARGA_SATUAN_EPM_VALID'),
    cartonPrice:headers.indexOf('HARGA_KARTON_EPM_VALID'),uom:headers.indexOf('UOM_KARTON_VALID'),
    status:headers.indexOf('STATUS_HARGA'),cartonStatus:headers.indexOf('STATUS_KARTON'),
    crosswalk:headers.indexOf('STATUS_CROSSWALK_UOM')};
  Object.keys(ix).forEach(function(k){if(ix[k]<0)throw new Error('EPM_PRICE_SHEET_COLUMN_MISSING: '+k);});
  var groups=new Map();
  (values||[]).forEach(function(row){
    if(String(row[ix.status]||'').trim().toUpperCase().indexOf('VALID_')!==0)return;
    var sub=String(row[ix.subdist]||'').trim().toUpperCase(),sku=page4EpmNormalizeCode_(row[ix.sku]);
    var month=page4EpmMonthIndex_(row[ix.month]),price=Number(row[ix.price]);
    var cartonPrice=Number(row[ix.cartonPrice]),uom=Number(row[ix.uom]);
    if(!sub||!sku||month<0||!Number.isFinite(price)||price<=0||
       !Number.isFinite(cartonPrice)||cartonPrice<=0||!Number.isFinite(uom)||uom<=0)return;
    var key=page4EpmKey_(sub,sku),periodKey=key+'|'+month,group=groups.get(periodKey);
    if(!group){group={key:key,month:month,prices:new Set(),cartonPrices:new Set(),uoms:new Set(),
      crosswalks:new Set(),rows:0};groups.set(periodKey,group);}
    group.prices.add(price);group.cartonPrices.add(cartonPrice);group.uoms.add(uom);
    group.crosswalks.add(String(row[ix.crosswalk]||''));group.rows++;
  });
  var latestByKey=new Map();
  groups.forEach(function(group){var current=latestByKey.get(group.key);
    if(!current||group.month>current.month)latestByKey.set(group.key,group);});
  var result=new Map(),valid=0,review=0;
  latestByKey.forEach(function(group,key){
    var unambiguous=group.prices.size===1&&group.cartonPrices.size===1&&group.uoms.size===1;
    result.set(key,{status:unambiguous?'VALID_EPM_LATEST':'REVIEW_LATEST_PERIOD_CONFLICT',
      month:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][group.month],
      price:unambiguous?Array.from(group.prices)[0]:null,
      cartonPrice:unambiguous?Array.from(group.cartonPrices)[0]:null,
      uom:unambiguous?Array.from(group.uoms)[0]:null,
      sourceRows:group.rows,crosswalkStatus:Array.from(group.crosswalks).join(' | ')});
    if(unambiguous)valid++;else review++;
  });
  return {map:result,validKeys:valid,reviewKeys:review,keyCount:result.size};
}
function page4ReadEpmPriceMap_(database) {
  var ss=database||getDatabase_();
  // Prefer the user's existing full audit sheet in the same database. It is
  // already the canonical source and must never be cleared or overwritten.
  // The compact imported sheet remains a backward-compatible fallback.
  var sheet=ss.getSheetByName(PAGE4_EPM_SOURCE_SHEET_)||ss.getSheetByName(PAGE4_EPM_PRICE_SHEET_);
  if(!sheet||sheet.getLastRow()<2)return {available:false,map:new Map(),validKeys:0,reviewKeys:0,keyCount:0};
  var headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0]
    .map(function(v){return String(v||'').trim().toUpperCase();});
  var values=sheet.getRange(2,1,sheet.getLastRow()-1,sheet.getLastColumn()).getValues();
  var result=page4BuildEpmPriceMap_(headers,values);result.available=true;return result;
}
