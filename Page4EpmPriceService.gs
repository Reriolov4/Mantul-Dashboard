/**
 * PAGE 4 — EPM VALID PRICE REFERENCE IMPORT
 *
 * Upload PAGE4_VALID_EPM_2026.csv to the configured Drive source folder,
 * set its file ID once with configurePage4EpmPriceFileId(), then run
 * importPage4ValidEpmPriceReference(). REVIEW_PRICE_QUEUE is never imported.
 */
var PAGE4_EPM_PRICE_FILE_ID_PROPERTY_ = 'PAGE4_EPM_VALID_PRICE_FILE_ID';
var PAGE4_EPM_PRICE_SHEET_ = 'PAGE4_EPM_VALID_PRICE';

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
