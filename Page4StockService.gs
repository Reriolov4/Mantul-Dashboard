/**
 * PAGE 4 — Read-only Stock Monitoring.
 * Reads only the sheet named by MANTUL_STOCK_ACTIVE_SNAPSHOT.
 * Never scans historical snapshots and never joins stock quantities to sales.
 */
function getPage4StockMonitoringUngated_() {
  var props=PropertiesService.getScriptProperties();
  var raw=props.getProperty('MANTUL_STOCK_ACTIVE_SNAPSHOT')||'';
  if(!raw)throw new Error('ACTIVE_STOCK_SNAPSHOT_NOT_CONFIGURED');
  var pointer;
  try{pointer=JSON.parse(raw);}catch(e){throw new Error('ACTIVE_STOCK_POINTER_INVALID_JSON');}
  var name=String(pointer.sheetName||'').trim();
  if(!/^STOCK_SNAP_/.test(name))throw new Error('ACTIVE_STOCK_POINTER_INVALID_SHEET');
  var ss=getDatabase_(),sheet=ss.getSheetByName(name);
  if(!sheet)throw new Error('ACTIVE_STOCK_SNAPSHOT_SHEET_MISSING: '+name);
  var lastRow=sheet.getLastRow(),lastCol=sheet.getLastColumn();
  if(lastRow<2)throw new Error('ACTIVE_STOCK_SNAPSHOT_EMPTY: '+name);
  var headers=sheet.getRange(1,1,1,lastCol).getDisplayValues()[0].map(function(v){return String(v||'').trim();});
  var required=['SNAPSHOT_ID','IMPORTED_AT','SOURCE_KEY','SOURCE_NAME','ENTITY','ITEM_CODE','ITEM_NAME','GOOD_STOCK','BDP','CLOSING_STOCK','UOM_STD','UOM_TRANS','REPORT_DATE','SKU_MAPPED'];
  var missing=required.filter(function(k){return headers.indexOf(k)<0;});
  if(missing.length)throw new Error('ACTIVE_STOCK_SNAPSHOT_SCHEMA_INVALID: '+missing.join(','));
  var ix={};required.forEach(function(k){ix[k]=headers.indexOf(k);});
  var values=sheet.getRange(2,1,lastRow-1,lastCol).getValues();
  var rows=[],bySource={},mapped=0,unknown=0,zeroGood=0,zeroBdp=0,zeroClosing=0,blankGood=0,blankBdp=0,blankClosing=0;
  function quantity(v){return v===null||v===undefined||v===''?null:(typeof v==='number'?v:Number(v));}
  values.forEach(function(r){
    var isMapped=r[ix.SKU_MAPPED]===true||String(r[ix.SKU_MAPPED]).toUpperCase()==='TRUE';
    var good=quantity(r[ix.GOOD_STOCK]),bdp=quantity(r[ix.BDP]),closing=quantity(r[ix.CLOSING_STOCK]);
    if(isMapped)mapped++;else unknown++;
    if(good===0)zeroGood++;if(bdp===0)zeroBdp++;if(closing===0)zeroClosing++;
    if(good===null)blankGood++;if(bdp===null)blankBdp++;if(closing===null)blankClosing++;
    var source=String(r[ix.SOURCE_KEY]||'');
    bySource[source]=(bySource[source]||0)+1;
    rows.push({sourceKey:source,sourceName:String(r[ix.SOURCE_NAME]||''),entity:String(r[ix.ENTITY]||''),
      itemCode:String(r[ix.ITEM_CODE]||''),itemName:String(r[ix.ITEM_NAME]||''),
      goodStock:good,bdp:bdp,closingStock:closing,uomStd:String(r[ix.UOM_STD]||''),
      uomTrans:String(r[ix.UOM_TRANS]||''),reportDate:String(r[ix.REPORT_DATE]||''),
      skuMapped:isMapped});
  });
  rows.sort(function(a,b){return a.entity.localeCompare(b.entity,'id')||a.itemCode.localeCompare(b.itemCode,'id');});
  return {ok:true,readOnly:true,snapshot:name,batchId:String(pointer.batchId||''),
    importedAt:String(pointer.importedAt||''),signature:String(pointer.signature||''),
    rowCount:rows.length,sourceCount:Object.keys(bySource).length,bySource:bySource,
    mappedRows:mapped,unknownRows:unknown,zeroCounts:{goodStock:zeroGood,bdp:zeroBdp,closingStock:zeroClosing},
    blankCounts:{goodStock:blankGood,bdp:blankBdp,closingStock:blankClosing},rows:rows,
    note:'Hanya snapshot aktif yang dibaca. Good Stock, BDP, dan Closing Stock tidak dijumlahkan lintas sumber/UOM. DOI dan Saran PO belum dihitung.'};
}
function getPage4StockMonitoring() {
  return mantulGateRunRead_('PAGE4_STOCK_MONITORING',function(){return getPage4StockMonitoringUngated_();});
}

/**
 * READ-ONLY diagnostic for Apps Script Editor.
 * Logs a compact summary because Editor does not display returned objects
 * from manually executed functions in a consistent way.
 */
function diagnosePage4StockMonitoringReadOnly() {
  var result=getPage4StockMonitoring();
  if(!result||result.ok!==true)throw new Error('PAGE4_STOCK_MONITORING_READBACK_INVALID');
  var summary={
    ok:result.ok,
    readOnly:result.readOnly,
    snapshot:result.snapshot,
    batchId:result.batchId,
    importedAt:result.importedAt,
    rowCount:result.rowCount,
    sourceCount:result.sourceCount,
    bySource:result.bySource,
    mappedRows:result.mappedRows,
    unknownRows:result.unknownRows,
    zeroCounts:result.zeroCounts,
    blankCounts:result.blankCounts,
    note:result.note
  };
  Logger.log('PAGE4_STOCK_MONITORING_READBACK\\n'+JSON.stringify(summary,null,2));
  return summary;
}

/**
 * One-time cleanup after the latest-only Stock snapshot has been published.
 * Deletes only failed Stock write remnants and the obsolete legacy staging
 * sheet. Preserves the active snapshot and every successful historical
 * STOCK_SNAP_ archive. Refuses to run unless the active pointer and row count
 * are internally consistent.
 */
function cleanupMantulObsoleteStockSheets() {
  var lock=LockService.getScriptLock(),locked=false;
  try {
    lock.waitLock(30000);locked=true;
    var props=PropertiesService.getScriptProperties();
    var raw=props.getProperty('MANTUL_STOCK_ACTIVE_SNAPSHOT')||'';
    if(!raw)throw new Error('STOCK_CLEANUP_ACTIVE_POINTER_MISSING');
    var pointer;
    try{pointer=JSON.parse(raw);}catch(e){throw new Error('STOCK_CLEANUP_ACTIVE_POINTER_INVALID');}
    var activeName=String(pointer.sheetName||'').trim();
    if(!/^STOCK_SNAP_/.test(activeName))throw new Error('STOCK_CLEANUP_ACTIVE_SNAPSHOT_NAME_INVALID');
    var ss=getDatabase_(),active=ss.getSheetByName(activeName);
    if(!active)throw new Error('STOCK_CLEANUP_ACTIVE_SNAPSHOT_NOT_FOUND: '+activeName);
    var actualRows=Math.max(0,active.getLastRow()-1),expectedRows=Number(pointer.rowCount);
    if(!Number.isSafeInteger(expectedRows)||expectedRows<1||actualRows!==expectedRows)
      throw new Error('STOCK_CLEANUP_ACTIVE_SNAPSHOT_ROWCOUNT_MISMATCH: '+JSON.stringify({
        sheet:activeName,expectedRows:expectedRows,actualRows:actualRows
      }));
    var headers=active.getRange(1,1,1,active.getLastColumn()).getDisplayValues()[0]
      .map(function(v){return String(v||'').trim();});
    ['SNAPSHOT_ID','SOURCE_KEY','ENTITY','ITEM_CODE','GOOD_STOCK','BDP','CLOSING_STOCK']
      .forEach(function(h){if(headers.indexOf(h)<0)throw new Error('STOCK_CLEANUP_ACTIVE_SCHEMA_INVALID: '+h);});
    var candidates=ss.getSheets().filter(function(sheet){
      var name=sheet.getName();
      return name!==activeName && (/^STOCK_FAILED_/.test(name)||name==='DRIVE_IMPORT_STOCK_STAGING');
    });
    var removed=[];
    candidates.forEach(function(sheet){
      var name=sheet.getName();
      ss.deleteSheet(sheet);
      removed.push(name);
    });
    var result={
      ok:true,activeSnapshot:activeName,activeRows:actualRows,
      removedSheets:removed,removedCount:removed.length,
      preservedSuccessfulSnapshots:ss.getSheets().filter(function(sheet){
        return /^STOCK_SNAP_/.test(sheet.getName());
      }).map(function(sheet){return sheet.getName();}),
      note:'Only STOCK_FAILED_* and obsolete DRIVE_IMPORT_STOCK_STAGING were removed. Active and successful archived STOCK_SNAP_* sheets were preserved.'
    };
    Logger.log('MANTUL OBSOLETE STOCK SHEET CLEANUP\\n'+JSON.stringify(result,null,2));
    return result;
  } finally {
    if(locked)lock.releaseLock();
  }
}
