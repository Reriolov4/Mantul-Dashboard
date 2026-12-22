/**
 * PAGE 4 — Read-only Stock Monitoring.
 * Reads only the sheet named by MANTUL_STOCK_ACTIVE_SNAPSHOT.
 * Normalizes mapped quantities to cartons and supplies the Page 4 sales matrix join.
 */
function getPage4StockMonitoringUngated_(database) {
  var props=PropertiesService.getScriptProperties();
  var raw=props.getProperty('MANTUL_STOCK_ACTIVE_SNAPSHOT')||'';
  if(!raw)throw new Error('ACTIVE_STOCK_SNAPSHOT_NOT_CONFIGURED');
  var pointer;
  try{pointer=JSON.parse(raw);}catch(e){throw new Error('ACTIVE_STOCK_POINTER_INVALID_JSON');}
  var name=String(pointer.sheetName||'').trim();
  if(!/^STOCK_SNAP_/.test(name))throw new Error('ACTIVE_STOCK_POINTER_INVALID_SHEET');
  var ss=database||getDatabase_(),sheet=ss.getSheetByName(name);
  if(!sheet)throw new Error('ACTIVE_STOCK_SNAPSHOT_SHEET_MISSING: '+name);
  var lastRow=sheet.getLastRow(),lastCol=sheet.getLastColumn();
  if(lastRow<2)throw new Error('ACTIVE_STOCK_SNAPSHOT_EMPTY: '+name);
  var headers=sheet.getRange(1,1,1,lastCol).getDisplayValues()[0].map(function(v){return String(v||'').trim();});
  var required=['SNAPSHOT_ID','IMPORTED_AT','SOURCE_KEY','SOURCE_NAME','ENTITY','ITEM_CODE','ITEM_NAME','GOOD_STOCK','BDP','CLOSING_STOCK','UOM_STD','UOM_TRANS','REPORT_DATE','SKU_MAPPED'];
  var missing=required.filter(function(k){return headers.indexOf(k)<0;});
  if(missing.length)throw new Error('ACTIVE_STOCK_SNAPSHOT_SCHEMA_INVALID: '+missing.join(','));
  var ix={};required.forEach(function(k){ix[k]=headers.indexOf(k);});
  var values=sheet.getRange(2,1,lastRow-1,lastCol).getValues();
  var skuSheet=ss.getSheetByName(SKU_SHEET_NAME);
  if(!skuSheet||skuSheet.getLastRow()<2)throw new Error('SKU_MASTER_NOT_READY');
  var skuHeaders=skuSheet.getRange(1,1,1,skuSheet.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim().toUpperCase().replace(/[ _-]+/g,' ');});
  function skuCol(name){var at=skuHeaders.indexOf(name);if(at<0)throw new Error('SKU_MASTER_COLUMN_MISSING: '+name);return at;}
  var sm={code:skuCol('ITEM CODE'),name:skuCol('PRODUCT DESC'),uom:skuCol('UOM'),price:skuCol('HARGA')};
  var skuValues=skuSheet.getRange(2,1,skuSheet.getLastRow()-1,skuSheet.getLastColumn()).getValues(),skuMap=new Map();
  var epmReference=page4ReadEpmPriceMap_(ss);
  skuValues.forEach(function(r){var code=String(r[sm.code]||'').trim().toUpperCase();if(!code)return;skuMap.set(code,{name:String(r[sm.name]||''),uom:r[sm.uom],price:r[sm.price]});});
  var rows=[],bySource={},mapped=0,unknown=0,zeroGood=0,zeroBdp=0,zeroClosing=0,blankGood=0,blankBdp=0,blankClosing=0,invalidUom=0,inactive=0;
  function quantity(v){if(v===null||v===undefined||v==='')return null;var n=typeof v==='number'?v:Number(v);return Number.isFinite(n)?n:null;}
  function carton(v,uom){if(v===0)return 0;if(v===null||!Number.isFinite(v))return null;var factor=quantity(uom);return factor===null||factor<=0?null:v/factor;}
  values.forEach(function(r){
    var code=String(r[ix.ITEM_CODE]||'').trim(),master=skuMap.get(code.toUpperCase())||null;
    var isMapped=(r[ix.SKU_MAPPED]===true||String(r[ix.SKU_MAPPED]).toUpperCase()==='TRUE')&&!!master;
    // Business definition: Good Stock is the sum of GOOD_STOCK + CLOSING_STOCK.
    // GMP and DB have no BDP balance in this model; force BDP to numeric zero.
    var goodPart=quantity(r[ix.GOOD_STOCK]),closingPart=quantity(r[ix.CLOSING_STOCK]),closing=closingPart;
    // The display label is Good Stock; its balance is the spreadsheet-style SUM
    // of the two independent snapshot lookups. Blank cells contribute zero.
    var good=(goodPart===null?0:goodPart)+(closingPart===null?0:closingPart);
    var sourceKey=String(r[ix.SOURCE_KEY]||'').toUpperCase(),entityKey=String(r[ix.ENTITY]||'').toUpperCase();
    var isGmpDb=/GMP|DB/.test(sourceKey+' '+entityKey);
    var bdp=isGmpDb?0:quantity(r[ix.BDP]);
    var epm=epmReference.map.get(page4EpmKey_(r[ix.ENTITY],code))||null;
    var epmApplied=!!(epm&&epm.status==='VALID_EPM_LATEST');
    var factor=epmApplied?quantity(epm.uom):(master?quantity(master.uom):null);
    var price=epmApplied?quantity(epm.price):(master?quantity(master.price):null);
    var stock=(good===null||bdp===null)?null:good+bdp;
    var goodCarton=isMapped?carton(good,factor):null,bdpCarton=isMapped?carton(bdp,factor):null;
    var stockCarton=isMapped?carton(stock,factor):null;
    if(isMapped)mapped++;else unknown++;
    if(isMapped&&(!Number.isFinite(factor)||factor<=0))invalidUom++;
    if(isMapped&&price===0)inactive++;
    if(good===0)zeroGood++;if(bdp===0)zeroBdp++;if(closing===0)zeroClosing++;
    if(good===null)blankGood++;if(bdp===null)blankBdp++;if(closing===null)blankClosing++;
    var source=String(r[ix.SOURCE_KEY]||'');bySource[source]=(bySource[source]||0)+1;
    rows.push({sourceKey:source,sourceName:String(r[ix.SOURCE_NAME]||''),entity:String(r[ix.ENTITY]||''),
      itemCode:code,itemName:String((master&&master.name)||r[ix.ITEM_NAME]||''),
      goodStock:good,goodStockSourceQty:goodPart,closingStockSourceQty:closingPart,bdp:bdp,stock:stock,
      uomStd:String(r[ix.UOM_STD]||''),uomTrans:String(r[ix.UOM_TRANS]||''),
      skuUom:factor,goodStockCarton:goodCarton,bdpCarton:bdpCarton,stockCarton:stockCarton,
      harga:price,priceSource:epmApplied?'EPM_VALID_LATEST':'SKU_MASTER_FALLBACK',
      epmPriceStatus:epm?epm.status:(epmReference.available?'NO_EPM_MATCH':'EPM_REFERENCE_NOT_IMPORTED'),
      epmPriceMonth:epm?epm.month:'',epmCrosswalkStatus:epm?epm.crosswalkStatus:'',
      valueStock:page4StockValue_(stock,factor,price),
      goodStockValue:page4StockValue_(good,factor,price),inactiveSku:price===0,
      reportDate:String(r[ix.REPORT_DATE]||''),skuMapped:isMapped,conversionReady:isMapped&&Number.isFinite(factor)&&factor>0});
  });
  rows.sort(function(a,b){return a.entity.localeCompare(b.entity,'id')||a.itemCode.localeCompare(b.itemCode,'id');});
  return {ok:true,readOnly:true,snapshot:name,batchId:String(pointer.batchId||''),
    importedAt:String(pointer.importedAt||''),signature:String(pointer.signature||''),
    rowCount:rows.length,sourceCount:Object.keys(bySource).length,bySource:bySource,
    mappedRows:mapped,unknownRows:unknown,invalidUomRows:invalidUom,inactiveSkuRows:inactive,
    zeroCounts:{goodStock:zeroGood,bdp:zeroBdp,closingStock:zeroClosing},
    blankCounts:{goodStock:blankGood,bdp:blankBdp,closingStock:blankClosing},rows:rows,
    epmPriceReference:{available:epmReference.available,keyCount:epmReference.keyCount,
      validKeys:epmReference.validKeys,reviewKeys:epmReference.reviewKeys},
    note:'Good Stock = GOOD_STOCK + CLOSING_STOCK; BDP GMP/DB = 0. Stock = Good Stock + BDP; Stock in Carton = Stock / selected UOM; Value Stock = Stock QTY × selected unit price. EPM latest-period conflicts are not averaged and fall back to SKU Master with a review status.'};
}
function page4StockValue_(qty,uom,harga) {
  // HARGA is per unit; monetary stock value is QTY × unit price.
  // UOM is intentionally not a dependency here; it is only used for carton conversion.
  if(qty===null||qty===undefined||qty===''||harga===null||harga===undefined||harga==='')return null;
  var q=Number(qty),p=Number(harga);
  if(!Number.isFinite(q)||!Number.isFinite(p)||p<=0||p>1e9)return null;
  return q*p;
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


/** Compact read-only audit for why Page 4 stock values are not displayed. */
function diagnosePage4StockDisplayReadOnly(){
  var p=getPage4StockMonitoringUngated_(),counts={rows:p.rowCount,mapped:p.mappedRows,unknown:p.unknownRows,epmApplied:0,skuMasterFallback:0,epmReview:0,validUom:0,positivePrice:0,positiveStock:0,conversionReady:0,valueReady:0,missingPrice:0,missingUom:0};
  var sample=[];
  (p.rows||[]).forEach(function(r){
    if(r.priceSource==='EPM_VALID_LATEST')counts.epmApplied++;else counts.skuMasterFallback++;
    if(String(r.epmPriceStatus||'').indexOf('REVIEW')>=0)counts.epmReview++;
    if(Number(r.skuUom)>0)counts.validUom++;else counts.missingUom++;
    if(Number(r.harga)>0)counts.positivePrice++;else counts.missingPrice++;
    if(Number(r.stock)>0)counts.positiveStock++;
    if(r.conversionReady)counts.conversionReady++;
    if(r.valueStock!==null)counts.valueReady++;
    if(sample.length<25&&(!r.skuMapped||!r.conversionReady||!(Number(r.harga)>0)))sample.push({entity:r.entity,itemCode:r.itemCode,itemName:r.itemName,mapped:r.skuMapped,uom:r.skuUom,price:r.harga,priceSource:r.priceSource,epmStatus:r.epmPriceStatus,stock:r.stock,stockCarton:r.stockCarton,valueStock:r.valueStock});
  });
  var result={ok:true,readOnly:true,snapshot:p.snapshot,epmPriceReference:p.epmPriceReference,counts:counts,sample:sample};
  Logger.log('PAGE4_STOCK_DISPLAY_DIAGNOSTIC\\n'+JSON.stringify(result,null,2));return result;
}
