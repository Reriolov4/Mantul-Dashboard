function mantulDriveParseStock_(sourceKey,sheets) {
  var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[sourceKey];
  if(!cfg||cfg.kind!=='stock')throw new Error('Source stock tidak dikenal: '+sourceKey);
  var matrix=(sheets||[]).reduce(function(best,s){return s.rows.length>(best?best.rows.length:0)?s:best;},null);
  if(!matrix)throw new Error('Sheet stock kosong.');
  var rows=matrix.rows,parser=cfg.parser,result=[],headerInfo,h;
  if(parser==='STOCK_EPM'){
    headerInfo=mantulDriveFindHeader_(rows,[['TANGGAL'],['ORGCODE'],['KODEPROD'],['UNITBAIK_GOOD'],['UNITBDP']],5);
    h=headerInfo.headers;
    var cDate=mantulDriveCol_(h,['TANGGAL'],true),cEntity=mantulDriveCol_(h,['ORGCODE'],true),
      cSupplier=mantulDriveCol_(h,['SUP_NAME'],false),cCode=mantulDriveCol_(h,['KODEPROD'],true),
      cName=mantulDriveCol_(h,['PRODNAME'],false),cGood=mantulDriveCol_(h,['UNITBAIK_GOOD'],true),
      cBdp=mantulDriveCol_(h,['UNITBDP'],true);
    rows.slice(headerInfo.row+1).forEach(function(r){
      if(!r||!r[cCode])return;
      result.push({reportDate:mantulDriveDateParts_(r[cDate]),entity:'EPM '+mantulDriveCode_(r[cEntity]),
        supplier:cSupplier>=0?r[cSupplier]:'',itemCode:mantulDriveCode_(r[cCode]),itemName:cName>=0?r[cName]:'',
        goodStock:mantulDriveNum_(r[cGood]),bdp:mantulDriveNum_(r[cBdp]),closingStock:null,
        uomStd:'',uomTrans:'',sourceKey:sourceKey});
    });
  }else{
    var aliases=parser==='STOCK_DB'?[['Kode Barang'],['Nama Barang'],['S. Akhir']]:
      [['Kode Brg'],['Nama Brg'],['Saldo Akhir']];
    headerInfo=mantulDriveFindHeader_(rows,aliases,12);h=headerInfo.headers;
    var cCode2=mantulDriveCol_(h,parser==='STOCK_DB'?['Kode Barang']:['Kode Brg'],true),
      cName2=mantulDriveCol_(h,parser==='STOCK_DB'?['Nama Barang']:['Nama Brg'],true),
      cClose=mantulDriveCol_(h,['S. Akhir','S.Akhir','Saldo Akhir'],true),
      cStd=mantulDriveCol_(h,['Sat Std'],false),cTrans=mantulDriveCol_(h,['Sat Trans'],false);
    var periodText='';
    for(var q=0;q<Math.min(headerInfo.row,5);q++)periodText+=' '+(rows[q]||[]).join(' ');
    var dateMatches=periodText.match(/(\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{1,2}[-\s][A-Za-z]{3,}[-\s]\d{2,4})/g);
    var periodEnd=dateMatches&&dateMatches.length?mantulDriveDateParts_(dateMatches[dateMatches.length-1]):null;
    rows.slice(headerInfo.row+1).forEach(function(r){
      var code=mantulDriveCode_(r[cCode2]);
      if(!code||code==='OTC'||!r[cName2])return;
      result.push({reportDate:periodEnd,entity:cfg.entity,supplier:'',itemCode:code.replace(/^KBO/,''),itemName:r[cName2],
        goodStock:null,bdp:null,closingStock:mantulDriveNum_(r[cClose]),
        uomStd:cStd>=0?r[cStd]:'',uomTrans:cTrans>=0?r[cTrans]:'',sourceKey:sourceKey});
    });
  }
  return {sourceKey:sourceKey,rows:result,totals:{rows:result.length},
    assumptions:['Stock adalah snapshot terpisah; jangan dicampur ke RAW_DATA_SALES.',
      'DOI/Saran PO belum dihitung sebelum UOM, tanggal snapshot, dan semantik BDP tervalidasi.']};
}


/**
 * Read-only audit of the six configured Stock sources and the existing
 * DRIVE_IMPORT_STOCK_STAGING ledger. Does not stage, publish, or modify data.
 * Snapshot report dates are informational only; import timestamp is captured
 * from the current execution and source Drive metadata.
 */
function auditMantulStockSourcesReadOnly() {
  var started=Date.now(),now=new Date(),masters=mantulDriveBuildMasters_();
  var sourceKeys=Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).filter(function(key){
    return MANTUL_DRIVE_SOURCE_REGISTRY_[key].kind==='stock';
  });
  var sources=[],errors=[],stageSummary={sheetFound:false,rows:0,batches:0,bySource:{},latestBatchId:''};
  sourceKeys.forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key];
    try{
      var fileId=mantulDriveSourceFileId_(key);
      var loaded=mantulDriveReadMatrix_(fileId);
      var parsed=mantulDriveParseStock_(key,loaded.sheets);
      var byEntity={},byDate={},unknown=[],unknownCount=0,uomPairs={},blankCode=0,negative=0,duplicateKeys={};
      var totals={rows:0,goodStock:0,bdp:0,closingStock:0,goodStockRows:0,bdpRows:0,closingStockRows:0};
      (parsed.rows||[]).forEach(function(row){
        totals.rows++;
        var entity=String(row.entity||cfg.entity||'UNKNOWN');
        if(!byEntity[entity])byEntity[entity]={rows:0,goodStock:0,bdp:0,closingStock:0};
        byEntity[entity].rows++;
        var date=row.reportDate, dateKey=date&&date.year?String(date.year)+'-'+('0'+date.month).slice(-2)+'-'+('0'+date.day).slice(-2):'DATE_NOT_PARSED';
        byDate[dateKey]=(byDate[dateKey]||0)+1;
        var code=mantulDriveCode_(row.itemCode);
        if(!code){blankCode++;return;}
        var skuKey=entity+'|'+code;
        duplicateKeys[skuKey]=(duplicateKeys[skuKey]||0)+1;
        if(!masters.sku[code]){unknownCount++;if(unknown.length<8)unknown.push({itemCode:code,itemName:row.itemName,entity:entity});}
        var uom=String(row.uomStd||'')+'|'+String(row.uomTrans||'');uomPairs[uom]=(uomPairs[uom]||0)+1;
        if(row.goodStock!==null&&row.goodStock!==undefined){
          totals.goodStock+=Number(row.goodStock)||0;totals.goodStockRows++;
          byEntity[entity].goodStock+=Number(row.goodStock)||0;
          if(Number(row.goodStock)<0)negative++;
        }
        if(row.bdp!==null&&row.bdp!==undefined){
          totals.bdp+=Number(row.bdp)||0;totals.bdpRows++;
          byEntity[entity].bdp+=Number(row.bdp)||0;
          if(Number(row.bdp)<0)negative++;
        }
        if(row.closingStock!==null&&row.closingStock!==undefined){
          totals.closingStock+=Number(row.closingStock)||0;totals.closingStockRows++;
          byEntity[entity].closingStock+=Number(row.closingStock)||0;
          if(Number(row.closingStock)<0)negative++;
        }
      });
      var duplicateSkuRows=Object.keys(duplicateKeys).reduce(function(n,k){return n+Math.max(0,duplicateKeys[k]-1);},0);
      sources.push({sourceKey:key,entity:cfg.entity||'',parser:cfg.parser,fileId:fileId,
        sourceName:loaded.meta.name,sourceModifiedTime:loaded.meta.modifiedTime||'',
        sourceMd5:loaded.meta.md5Checksum||'',parsedRows:totals.rows,totals:totals,
        byEntity:byEntity,reportDateDistribution:byDate,uomDistribution:uomPairs,unknownSkuCount:unknownCount,
        unknownSkuSamples:unknown,blankCodeRows:blankCode,duplicateSkuRows:duplicateSkuRows,
        negativeQuantityRows:negative});
    }catch(err){
      errors.push({sourceKey:key,error:String(err&&err.message||err)});
    }
  });
  try{
    var ss=getDatabase_(),stage=ss.getSheetByName('DRIVE_IMPORT_STOCK_STAGING');
    if(stage){
      stageSummary.sheetFound=true;
      var last=stage.getLastRow();
      if(last>=2){
        var values=stage.getRange(2,1,last-1,8).getValues(),batches={};
        values.forEach(function(r){
          if(!r[0])return;
          stageSummary.rows++;
          var batchId=String(r[0]),sourceKey=String(r[1]||'UNKNOWN');
          batches[batchId]=true;
          stageSummary.bySource[sourceKey]=(stageSummary.bySource[sourceKey]||0)+1;
          if(!stageSummary.latestBatchId||String(r[4]||'')>stageSummary.latestSourceModifiedTime||batchId>stageSummary.latestBatchId){
            stageSummary.latestBatchId=batchId;
            stageSummary.latestSourceModifiedTime=String(r[4]||'');
          }
        });
        stageSummary.batches=Object.keys(batches).length;
      }
    }
  }catch(stageErr){stageSummary.error=String(stageErr&&stageErr.message||stageErr);}
  var auditResult={ok:errors.length===0,readOnly:true,audit:'STOCK_SOURCE_AND_STAGING',
    importedAt:now.toISOString(),elapsedMs:Date.now()-started,
    sourceCount:sourceKeys.length,sources:sources,sourceErrors:errors,
    staging:stageSummary,
    notes:[
      'Tanggal laporan di file Stock bersifat informasional dan tidak menjadi syarat audit/import.',
      'importedAt dan SOURCE_MODIFIED_TIME menjadi metadata waktu; tidak mengubah tanggal atau isi file sumber.',
      'EPM menyediakan goodStock dan bdp; GMP/DB menyediakan closingStock dan UOM.',
      'Angka lintas sumber belum boleh dijumlahkan atau dipakai menghitung DOI sebelum UOM dan aturan konversi SKU diverifikasi.',
      'Audit ini hanya membaca Drive dan spreadsheet; tidak menulis staging, RAW, FACT, atau dashboard.'
    ]};
  var compact={ok:auditResult.ok,readOnly:true,audit:auditResult.audit,importedAt:auditResult.importedAt,elapsedMs:auditResult.elapsedMs,sourceCount:auditResult.sourceCount,
    sources:sources.map(function(s){return {sourceKey:s.sourceKey,sourceName:s.sourceName,sourceModifiedTime:s.sourceModifiedTime,parsedRows:s.parsedRows,totals:s.totals,byEntity:s.byEntity,reportDateDistribution:s.reportDateDistribution,uomDistribution:s.uomDistribution,unknownSkuCount:s.unknownSkuCount,unknownSkuSamples:s.unknownSkuSamples,blankCodeRows:s.blankCodeRows,duplicateSkuRows:s.duplicateSkuRows,negativeQuantityRows:s.negativeQuantityRows};}),sourceErrors:errors,staging:stageSummary,notes:auditResult.notes};
  Logger.log('MANTUL STOCK SOURCE AUDIT READ-ONLY: '+JSON.stringify(compact));
  return auditResult;
}


/**
 * Read-only stock snapshot preflight for the six configured Drive sources.
 * Reads each source once, verifies its Drive revision immediately afterwards,
 * and validates row identity/quantities without writing any spreadsheet or file.
 * Report dates are informational; import time and Drive metadata are authoritative.
 */
function previewMantulStockSnapshotReadOnly() {
  var started=Date.now(),importedAt=new Date().toISOString();
  var sourceKeys=Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).filter(function(key){
    return MANTUL_DRIVE_SOURCE_REGISTRY_[key].kind==='stock';
  });
  var sources=[],errors=[],totalRows=0,allRevisionStable=true;
  sourceKeys.forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key];
    try{
      var fileId=mantulDriveSourceFileId_(key);
      var before=Drive.Files.get(fileId,{fields:'id,name,mimeType,modifiedTime,md5Checksum,size,parents',supportsAllDrives:true});
      var loaded=mantulDriveReadMatrix_(fileId);
      var parsed=mantulDriveParseStock_(key,loaded.sheets);
      var after=Drive.Files.get(fileId,{fields:'id,name,mimeType,modifiedTime,md5Checksum,size,parents',supportsAllDrives:true});
      var md5Before=String(before.md5Checksum||''),md5After=String(after.md5Checksum||'');
      var revisionStable=(md5Before||md5After)?!!md5Before&&md5Before===md5After:
        String(before.modifiedTime||'')===String(after.modifiedTime||'');
      var keys={},duplicates=0,blankCodes=0,negative=0,unknown=0;
      var skuMasters=mantulDriveBuildMasters_();
      var totals={rows:0,goodStock:0,bdp:0,closingStock:0};
      var uom={};
      (parsed.rows||[]).forEach(function(row){
        totals.rows++;
        var code=mantulDriveCode_(row.itemCode),entity=String(row.entity||cfg.entity||'UNKNOWN');
        if(!code){blankCodes++;return;}
        var identity=entity+'|'+code;
        if(keys[identity])duplicates++;else keys[identity]=true;
        if(row.goodStock!==null&&row.goodStock!==undefined){
          totals.goodStock+=Number(row.goodStock)||0;
          if(Number(row.goodStock)<0)negative++;
        }
        if(row.bdp!==null&&row.bdp!==undefined){
          totals.bdp+=Number(row.bdp)||0;
          if(Number(row.bdp)<0)negative++;
        }
        if(row.closingStock!==null&&row.closingStock!==undefined){
          totals.closingStock+=Number(row.closingStock)||0;
          if(Number(row.closingStock)<0)negative++;
        }
        if(!(skuMasters&&skuMasters.sku&&skuMasters.sku[code]))unknown++;
        var uomKey=String(row.uomStd||'')+'|'+String(row.uomTrans||'');
        uom[uomKey]=(uom[uomKey]||0)+1;
      });
      totalRows+=totals.rows;
      if(!revisionStable)allRevisionStable=false;
      sources.push({sourceKey:key,sourceName:after.name||before.name,fileId:fileId,
        sourceModifiedTime:after.modifiedTime||before.modifiedTime||'',
        sourceMd5:md5After||md5Before,revisionStable:revisionStable,
        parsedRows:totals.rows,totals:totals,blankCodeRows:blankCodes,
        duplicateEntitySkuRows:duplicates,negativeQuantityRows:negative,
        unknownSkuRows:unknown,uomDistribution:uom});
    }catch(err){
      errors.push({sourceKey:key,error:String(err&&err.message||err)});
    }
  });
  var result={ok:errors.length===0&&allRevisionStable&&sources.length===sourceKeys.length,
    readOnly:true,audit:'STOCK_SNAPSHOT_PREVIEW',importedAt:importedAt,
    elapsedMs:Date.now()-started,sourceCount:sourceKeys.length,
    parsedSourceCount:sources.length,totalParsedRows:totalRows,
    sourceRevisionsStable:allRevisionStable,sources:sources,sourceErrors:errors,
    writesPerformed:false,publishAllowed:false,
    notes:[
      'Preview tidak menulis atau menghapus staging maupun sheet lain.',
      'Tanggal laporan tidak menjadi syarat; importedAt dan Drive modifiedTime direkam otomatis.',
      'Good Stock, BDP, dan Closing Stock tetap terpisah; tidak ada penjumlahan lintas UOM.',
      'Unknown SKU tetap dilaporkan dan tidak otomatis dimasukkan ke metrik KCH.',
      'Publish belum diaktifkan; perlu verifikasi UOM/semantik stok dan persetujuan preview.'
    ]};
  Logger.log('MANTUL STOCK SNAPSHOT PREVIEW READ-ONLY: '+JSON.stringify(result));
  return result;
}




/**
 * Detailed, read-only exception report for the latest six-source Stock snapshot.
 * Lists every unknown SKU and every UOM pair (including blank UOM) with source
 * provenance. Does not write staging, sales, facts, or source files.
 */
function previewMantulStockExceptionReportReadOnly() {
  var started=Date.now(),importedAt=new Date().toISOString();
  var sourceKeys=Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).filter(function(key){
    return MANTUL_DRIVE_SOURCE_REGISTRY_[key].kind==='stock';
  });
  var masters=mantulDriveBuildMasters_(),sources=[],errors=[],unknownSkuRows=[],uomExceptions=[];
  var totalRows=0,allRevisionStable=true;
  sourceKeys.forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key];
    try{
      var fileId=mantulDriveSourceFileId_(key);
      var before=Drive.Files.get(fileId,{fields:'id,name,mimeType,modifiedTime,md5Checksum,size',supportsAllDrives:true});
      var loaded=mantulDriveReadMatrix_(fileId);
      var parsed=mantulDriveParseStock_(key,loaded.sheets);
      var after=Drive.Files.get(fileId,{fields:'id,name,mimeType,modifiedTime,md5Checksum,size',supportsAllDrives:true});
      var md5Before=String(before.md5Checksum||''),md5After=String(after.md5Checksum||'');
      var stable=(md5Before||md5After)?!!md5Before&&md5Before===md5After:
        String(before.modifiedTime||'')===String(after.modifiedTime||'');
      if(!stable)allRevisionStable=false;
      var uomCounts={},unknownCount=0,blankUomCount=0,rows=parsed.rows||[];
      rows.forEach(function(row,index){
        var code=mantulDriveCode_(row.itemCode),entity=String(row.entity||cfg.entity||'UNKNOWN');
        var std=String(row.uomStd||'').trim(),trans=String(row.uomTrans||'').trim();
        var uomKey=(std||'(KOSONG)')+' | '+(trans||'(KOSONG)');
        uomCounts[uomKey]=(uomCounts[uomKey]||0)+1;
        if(!std&&!trans){
          blankUomCount++;
          uomExceptions.push({sourceKey:key,sourceName:after.name||before.name||'',entity:entity,
            itemCode:code,itemName:String(row.itemName||''),uomStd:'',uomTrans:'',
            reason:'UOM_TIDAK_TERSEDIA_DARI_PARSER',sourceRowIndex:index+1});
        }
        if(code&&!(masters&&masters.sku&&masters.sku[code])){
          unknownCount++;
          unknownSkuRows.push({sourceKey:key,sourceName:after.name||before.name||'',entity:entity,
            itemCode:code,itemName:String(row.itemName||''),uomStd:std,uomTrans:trans,
            goodStock:row.goodStock===null||row.goodStock===undefined?null:Number(row.goodStock),
            bdp:row.bdp===null||row.bdp===undefined?null:Number(row.bdp),
            closingStock:row.closingStock===null||row.closingStock===undefined?null:Number(row.closingStock),
            reason:'SKU_TIDAK_DITEMUKAN_DI_MASTER_SKU',sourceRowIndex:index+1});
        }
      });
      totalRows+=rows.length;
      sources.push({sourceKey:key,sourceName:after.name||before.name||'',sourceModifiedTime:after.modifiedTime||before.modifiedTime||'',
        sourceMd5:md5After||md5Before,revisionStable:stable,parsedRows:rows.length,
        unknownSkuRows:unknownCount,blankUomRows:blankUomCount,uomDistribution:uomCounts});
    }catch(err){errors.push({sourceKey:key,error:String(err&&err.message||err)});}
  });
  var result={ok:errors.length===0&&allRevisionStable&&sources.length===sourceKeys.length,
    readOnly:true,audit:'STOCK_EXCEPTION_REPORT',importedAt:importedAt,elapsedMs:Date.now()-started,
    sourceCount:sourceKeys.length,parsedSourceCount:sources.length,totalParsedRows:totalRows,
    sourceRevisionsStable:allRevisionStable,sources:sources,sourceErrors:errors,
    unknownSkuCount:unknownSkuRows.length,unknownSkuRows:unknownSkuRows,
    blankUomRowCount:uomExceptions.length,blankUomRows:uomExceptions,
    writesPerformed:false,publishAllowed:false,
    notes:[
      'Laporan ini read-only dan tidak mengubah staging, RAW_DATA_SALES, FACT, atau file sumber.',
      'Unknown SKU ditampilkan lengkap untuk klasifikasi; tidak otomatis dimasukkan ke metrik KCH.',
      'UOM kosong ditampilkan sebagai exception; tidak dibuatkan konversi atau asumsi satuan.',
      'Perbedaan UOM tetap dipisahkan; jangan menjumlahkan kuantitas lintas UOM.',
      'Urutan baris adalah indeks data hasil parser, bukan nomor baris fisik workbook.'
    ]};
  Logger.log('MANTUL STOCK EXCEPTION REPORT READ-ONLY\n'+JSON.stringify(result,null,2));
  return result;
}


/** Canonicalize spreadsheet blanks while preserving all meaningful cell values. */
function mantulStockSnapshotCanonical_(value) {
  if(value===null||value===undefined||value==='')return null;
  if(value instanceof Date)return 'DATE:'+value.toISOString();
  return value;
}

/** Stable signature for Stock snapshot write/read-back verification. */
function mantulStockSnapshotSignature_(value) {
  var normalized=(value||[]).map(function(row){
    return (row||[]).map(mantulStockSnapshotCanonical_);
  });
  var s=JSON.stringify(normalized),h=2166136261;
  for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
  return ('00000000'+(h>>>0).toString(16)).slice(-8);
}

/**
 * Validate a complete six-source Stock snapshot before publication.
 * Unknown SKU and blank UOM are review warnings; incomplete sources, blank
 * item codes, duplicate entity+SKU keys, unstable revisions and negatives block.
 */
function mantulStockSnapshotValidate_(sources) {
  var blockers=[],warnings=[],rows=0,sourceKeys=Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).filter(function(k){
    return MANTUL_DRIVE_SOURCE_REGISTRY_[k].kind==='stock';
  }).sort();
  var actual=(sources||[]).map(function(s){return s.sourceKey;}).sort();
  if(JSON.stringify(actual)!==JSON.stringify(sourceKeys))blockers.push({code:'STOCK_SOURCE_SET_INCOMPLETE'});
  var seen={};
  (sources||[]).forEach(function(s){
    if(!s.revisionStable)blockers.push({code:'STOCK_SOURCE_REVISION_UNSTABLE',sourceKey:s.sourceKey});
    if(!(s.rows||[]).length)blockers.push({code:'STOCK_SOURCE_EMPTY',sourceKey:s.sourceKey});
    (s.rows||[]).forEach(function(r,i){
      rows++;
      var code=mantulDriveCode_(r.itemCode),entity=String(r.entity||'');
      if(!code)blockers.push({code:'STOCK_ITEM_CODE_BLANK',sourceKey:s.sourceKey,row:i+1});
      var key=entity+'|'+code;
      if(code&&seen[key])blockers.push({code:'STOCK_DUPLICATE_ENTITY_SKU',sourceKey:s.sourceKey,key:key});
      if(code)seen[key]=true;
      ['goodStock','bdp','closingStock'].forEach(function(k){
        if(r[k]!==null&&r[k]!==undefined&&Number(r[k])<0)
          blockers.push({code:'STOCK_NEGATIVE_QUANTITY',sourceKey:s.sourceKey,row:i+1,measure:k});
      });
      if(code&&!r.skuMapped)warnings.push({code:'UNKNOWN_STOCK_SKU',sourceKey:s.sourceKey,itemCode:code,itemName:r.itemName||''});
      if(!String(r.uomStd||'').trim()&&!String(r.uomTrans||'').trim())
        warnings.push({code:'STOCK_UOM_MISSING',sourceKey:s.sourceKey,itemCode:code});
    });
  });
  return {ok:blockers.length===0,sourceCount:(sources||[]).length,rowCount:rows,
    blockers:blockers,warnings:warnings,unknownSkuRows:warnings.filter(function(x){return x.code==='UNKNOWN_STOCK_SKU';}).length,
    missingUomRows:warnings.filter(function(x){return x.code==='STOCK_UOM_MISSING';}).length};
}

/**
 * Publish latest Stock balances as a new immutable snapshot sheet. The active
 * pointer changes only after every source is stable and the full sheet read-back
 * matches. Previous snapshots are retained but inactive; no balances are appended.
 * Run manually only after reviewing previewMantulStockSnapshotReadOnly().
 */
function publishMantulLatestStockSnapshot() {
  var lock=LockService.getScriptLock(),locked=false,newSheet=null,props=PropertiesService.getScriptProperties();
  try{
    lock.waitLock(30000);locked=true;
    var started=Date.now(),importedAt=new Date().toISOString(),sourceKeys=Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).filter(function(k){
      return MANTUL_DRIVE_SOURCE_REGISTRY_[k].kind==='stock';
    }).sort();
    var masters=mantulDriveBuildMasters_(),sources=[];
    sourceKeys.forEach(function(key){
      var fileId=mantulDriveSourceFileId_(key),before=Drive.Files.get(fileId,{fields:'id,name,modifiedTime,md5Checksum',supportsAllDrives:true});
      var loaded=mantulDriveReadMatrix_(fileId),parsed=mantulDriveParseStock_(key,loaded.sheets);
      var after=Drive.Files.get(fileId,{fields:'id,name,modifiedTime,md5Checksum',supportsAllDrives:true});
      var stable=mantulImportSourceRevisionMatches_?
        mantulImportSourceRevisionMatches_({md5Checksum:before.md5Checksum,modifiedTime:before.modifiedTime},
          {md5Checksum:after.md5Checksum,modifiedTime:after.modifiedTime}):
        (!!before.md5Checksum&&before.md5Checksum===after.md5Checksum);
      var rows=(parsed.rows||[]).map(function(r,rowIndex){
        var code=mantulDriveCode_(r.itemCode);
        return {sourceKey:key,sourceName:after.name||before.name||'',fileId:fileId,
          modifiedTime:after.modifiedTime||'',md5Checksum:after.md5Checksum||'',
          entity:String(r.entity||''),itemCode:code,itemName:String(r.itemName||''),
          goodStock:r.goodStock===undefined?null:r.goodStock,bdp:r.bdp===undefined?null:r.bdp,
          closingStock:r.closingStock===undefined?null:r.closingStock,
          uomStd:String(r.uomStd||''),uomTrans:String(r.uomTrans||''),
          reportDate:r.reportDate?JSON.stringify(r.reportDate):'',
          skuMapped:!!(masters.sku&&masters.sku[code]),sourceRowIndex:rowIndex+1};
      });
      sources.push({sourceKey:key,sourceName:after.name||before.name||'',fileId:fileId,
        modifiedTime:after.modifiedTime||'',md5Checksum:after.md5Checksum||'',revisionStable:stable,rows:rows});
    });
    var validation=mantulStockSnapshotValidate_(sources);
    if(!validation.ok)throw new Error('STOCK_SNAPSHOT_PUBLISH_BLOCKED: '+JSON.stringify(validation.blockers.slice(0,30)));
    // Recheck all six source revisions immediately before writing the new snapshot.
    sources.forEach(function(s){
      var meta=Drive.Files.get(s.fileId,{fields:'id,modifiedTime,md5Checksum',supportsAllDrives:true});
      var same=(s.md5Checksum&&meta.md5Checksum)?s.md5Checksum===meta.md5Checksum:
        s.modifiedTime===String(meta.modifiedTime||'');
      if(!same)throw new Error('STOCK_SOURCE_CHANGED_BEFORE_PUBLISH: '+s.sourceKey);
    });
    var batchId='STK-'+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyyMMdd-HHmmss')+'-'+Utilities.getUuid().slice(0,8);
    var sheetName=('STOCK_SNAP_'+batchId.replace(/[^A-Za-z0-9_]/g,'_')).slice(0,99);
    var ss=getDatabase_();
    if(ss.getSheetByName(sheetName))throw new Error('STOCK_SNAPSHOT_BATCH_COLLISION: '+sheetName);
    newSheet=ss.insertSheet(sheetName);
    var headers=['SNAPSHOT_ID','IMPORTED_AT','SOURCE_KEY','SOURCE_NAME','SOURCE_FILE_ID','SOURCE_MODIFIED_TIME','SOURCE_MD5',
      'ENTITY','ITEM_CODE','ITEM_NAME','GOOD_STOCK','BDP','CLOSING_STOCK','UOM_STD','UOM_TRANS','REPORT_DATE','SKU_MAPPED','SOURCE_ROW_INDEX'];
    var values=[headers];
    sources.forEach(function(s){s.rows.forEach(function(r){
      values.push([batchId,importedAt,r.sourceKey,r.sourceName,r.fileId,r.modifiedTime,r.md5Checksum,
        r.entity,r.itemCode,r.itemName,r.goodStock,r.bdp,r.closingStock,r.uomStd,r.uomTrans,r.reportDate,r.skuMapped,r.sourceRowIndex]);
    });});
    // Preserve identifier columns as literal text (e.g. ITEM_CODE "001001").
    var textHeaders=['BATCH_ID','SOURCE_KEY','SOURCE_NAME','FILE_ID','MD5_CHECKSUM','ENTITY','ITEM_CODE','ITEM_NAME','UOM_STD','UOM_TRANS','SKU_MAPPED'];
    textHeaders.forEach(function(name){
      var col=headers.indexOf(name);
      if(col>=0)newSheet.getRange(1,col+1,values.length,1).setNumberFormat('@');
    });
    newSheet.getRange(1,1,values.length,headers.length).setValues(values);
    var readBack=newSheet.getRange(1,1,values.length,headers.length).getValues();
    var expectedSig=mantulStockSnapshotSignature_(values),actualSig=mantulStockSnapshotSignature_(readBack);
    if(expectedSig!==actualSig){
      var mismatch=null;
      for(var ri=0;ri<Math.max(values.length,readBack.length)&&!mismatch;ri++){
        var expectedRow=values[ri]||[],actualRow=readBack[ri]||[];
        for(var ci=0;ci<Math.max(expectedRow.length,actualRow.length);ci++){
          var ev=mantulStockSnapshotCanonical_(expectedRow[ci]),av=mantulStockSnapshotCanonical_(actualRow[ci]);
          if(JSON.stringify(ev)!==JSON.stringify(av)){
            mismatch={row:ri+1,column:ci+1,header:headers[ci]||'',expected:ev,actual:av,
              expectedType:expectedRow[ci] instanceof Date?'Date':typeof expectedRow[ci],
              actualType:actualRow[ci] instanceof Date?'Date':typeof actualRow[ci]};
            break;
          }
        }
      }
      throw new Error('STOCK_SNAPSHOT_READBACK_MISMATCH: '+sheetName+' '+JSON.stringify({
        expectedSignature:expectedSig,actualSignature:actualSig,expectedRows:values.length,actualRows:readBack.length,
        firstMismatch:mismatch
      }));
    }
    var pointerKey='MANTUL_STOCK_ACTIVE_SNAPSHOT',previousPointer=props.getProperty(pointerKey)||'';
    props.setProperty(pointerKey,JSON.stringify({batchId:batchId,sheetName:sheetName,importedAt:importedAt,
      rowCount:validation.rowCount,signature:expectedSig}));
    var pointer=props.getProperty(pointerKey)||'';
    var parsedPointer=null;try{parsedPointer=JSON.parse(pointer);}catch(ignore){}
    if(!parsedPointer||parsedPointer.batchId!==batchId){
      if(previousPointer)props.setProperty(pointerKey,previousPointer);else props.deleteProperty(pointerKey);
      throw new Error('STOCK_SNAPSHOT_ACTIVE_POINTER_CONFIRMATION_FAILED');
    }
    return {ok:true,status:'PUBLISHED_ACTIVE_SNAPSHOT',batchId:batchId,sheetName:sheetName,
      importedAt:importedAt,rowCount:validation.rowCount,sourceCount:sources.length,
      signature:expectedSig,previousSnapshotRetained:true,previousSnapshotActive:false,
      warnings:validation.warnings,unknownSkuRows:validation.unknownSkuRows,
      missingUomRows:validation.missingUomRows,elapsedMs:Date.now()-started,
      note:'Snapshot baru menjadi satu-satunya snapshot aktif. Snapshot lama tetap tersimpan sebagai arsip dan tidak boleh dijumlahkan.'};
  }catch(err){
    if(newSheet){
      try{newSheet.setName(('STOCK_FAILED_'+Date.now()).slice(0,99));}catch(ignore){}
    }
    throw err;
  }finally{if(locked)lock.releaseLock();}
}
