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
