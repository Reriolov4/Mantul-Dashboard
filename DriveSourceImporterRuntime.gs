function mantulDriveMonthCode_(v) {
  var s=mantulDriveNorm_(v);
  var aliases={JANUARI:'JAN',JANUARY:'JAN',FEBRUARI:'FEB',FEBRUARY:'FEB',MARET:'MAR',MARCH:'MAR',
    APRIL:'APR',MEI:'MAY',MAY:'MAY',JUNI:'JUN',JUNE:'JUN',JULI:'JUL',JULY:'JUL',
    AGUSTUS:'AUG',AUGUST:'AUG',SEPTEMBER:'SEP',OKTOBER:'OCT',OCTOBER:'OCT',
    NOVEMBER:'NOV',DESEMBER:'DEC',DECEMBER:'DEC'};
  if (aliases[s]) return aliases[s];
  if (/^\d{1,2}$/.test(s)) return MANTUL_DRIVE_MONTHS_[Number(s)-1] || '';
  return s.slice(0,3);
}

function mantulDriveSalesTargetKey_(row) {
  return String(Number(row[0]))+'|'+mantulDriveMonthCode_(row[1])+'|'+
    mantulDriveCode_(row[8])+'|'+mantulDriveCode_(row[14])+'|'+mantulDriveCode_(row[15]);
}

function mantulDriveSalesRowKey_(row, includeCustomer) {
  var parts=[String(Number(row[0])),mantulDriveMonthCode_(row[1]),String(Number(row[2])),
    mantulDriveCode_(row[3])];
  if (includeCustomer) parts.push(mantulDriveCode_(row[9]));
  parts.push(String(Math.round((mantulDriveNum_(row[13])||0)*10000)/10000));
  parts.push(String(Math.round((mantulDriveNum_(row[12])||0)*100)/100));
  parts.push(mantulDriveCode_(row[8]),mantulDriveCode_(row[14]),mantulDriveCode_(row[15]));
  return parts.join('|');
}

function mantulDriveReadRawTargets_(sourceRows) {
  var targets={},out={};
  (sourceRows||[]).forEach(function(r){
    if (!r || !r[0] || !r[1] || !r[8]) return;
    var k=mantulDriveSalesTargetKey_(r);
    targets[k]=true;out[k]=[];
  });
  var keys=Object.keys(targets);
  if (!keys.length) return out;
  var ss=getDatabase_(),sheet=ss.getSheetByName('RAW_DATA_SALES');
  if (!sheet) throw new Error('RAW_DATA_SALES tidak ditemukan untuk rekonsiliasi preview.');
  var last=sheet.getRange(sheet.getMaxRows(),1).getNextDataCell(SpreadsheetApp.Direction.UP).getRow();
  var chunk=5000;
  for(var start=2;start<=last;start+=chunk){
    var count=Math.min(chunk,last-start+1);
    var block=sheet.getRange(start,1,count,15).getValues();
    block.forEach(function(r){
      if (!r[0] || !r[1] || !r[8]) return;
      var key=mantulDriveSalesTargetKey_(r);
      if (targets[key]) out[key].push(r);
    });
  }
  return out;
}

function mantulDriveReconcileSalesRows_(sourceRows, rawRows) {
  var rawFullQueues={},rawCoreQueues={},rawUsed=[],matched=0,sourceOnly=0,
    sourceOnlyValue=0,sourceOnlyQty=0,rawOnly=0,rawOnlyValue=0,rawOnlyQty=0,
    coreMatched=0,coreSourceOnly=0,coreRawOnly=0,coreSourceOnlyValue=0,coreRawOnlyValue=0,
    coreSourceOnlyQty=0,coreRawOnlyQty=0,cartonMismatchRows=0,cartonMismatchExamples=[],
    cartonMismatchBySku={},customerKeyMismatchExamples=[],customerKeyMismatchByCode={};
  function push(map,key,item){if(!map[key])map[key]=[];map[key].push(item);}
  (rawRows||[]).forEach(function(r,i){
    var item={row:r,index:i};
    push(rawFullQueues,mantulDriveSalesRowKey_(r,true),item);
    push(rawCoreQueues,mantulDriveSalesRowKey_(r,false),item);
    rawUsed[i]=false;
  });
  (sourceRows||[]).forEach(function(r){
    var fullKey=mantulDriveSalesRowKey_(r,true),fullQueue=rawFullQueues[fullKey];
    var exactMatched=false;
    if(fullQueue&&fullQueue.length){
      var exact=fullQueue.shift();
      rawUsed[exact.index]=true;
      matched++;
      exactMatched=true;
    }else{
      sourceOnly++;
      sourceOnlyValue+=Number(r[12])||0;
      sourceOnlyQty+=Number(r[13])||0;
    }
    // Core comparison deliberately ignores customer code. It is diagnostic
    // only and never authorizes a merge/dedupe across customer identities.
    var coreKey=mantulDriveSalesRowKey_(r,false),coreQueue=rawCoreQueues[coreKey];
    if(coreQueue&&coreQueue.length){
      var core=coreQueue.shift(),rawCarton=mantulDriveNum_(core.row[7]),sourceCarton=mantulDriveNum_(r[7]);
      coreMatched++;
      if(!exactMatched&&mantulDriveCode_(core.row[9])!==mantulDriveCode_(r[9])){
        var sourceCust=mantulDriveCode_(r[9]),rawCust=mantulDriveCode_(core.row[9]);
        var custPair=sourceCust+'|'+rawCust;
        if(!customerKeyMismatchByCode[custPair])customerKeyMismatchByCode[custPair]={rows:0,sourceCustomerName:r[10],rawCustomerName:core.row[10],examples:[]};
        customerKeyMismatchByCode[custPair].rows++;
        if(customerKeyMismatchByCode[custPair].examples.length<3)customerKeyMismatchByCode[custPair].examples.push({
          subdist:r[8],salesType:r[14],subDist:r[15],itemCode:r[3],qty:r[13],value:r[12]
        });
        if(customerKeyMismatchExamples.length<8)customerKeyMismatchExamples.push({subdist:r[8],salesType:r[14],subDist:r[15],itemCode:r[3],
          sourceCustomerCode:r[9],rawCustomerCode:core.row[9],sourceCustomerName:r[10],rawCustomerName:core.row[10]});
      }
      if(rawCarton!==null&&sourceCarton!==null&&Math.abs(rawCarton-sourceCarton)>0.0005){
        cartonMismatchRows++;
        var skuKey=mantulDriveCode_(r[3]);
        if(!cartonMismatchBySku[skuKey])cartonMismatchBySku[skuKey]={rows:0,examples:[]};
        cartonMismatchBySku[skuKey].rows++;
        if(cartonMismatchBySku[skuKey].examples.length<3)cartonMismatchBySku[skuKey].examples.push({
          subdist:r[8],qty:r[13],rawCarton:rawCarton,sourceCarton:sourceCarton
        });
        if(cartonMismatchExamples.length<8)cartonMismatchExamples.push({
          subdist:r[8],itemCode:r[3],qty:r[13],rawCarton:rawCarton,sourceCarton:sourceCarton
        });
      }
    } else {
      coreSourceOnly++;
      coreSourceOnlyValue+=Number(r[12])||0;
      coreSourceOnlyQty+=Number(r[13])||0;
    }
  });
  Object.keys(rawCoreQueues).forEach(function(k){
    (rawCoreQueues[k]||[]).forEach(function(item){
      coreRawOnly++;
      coreRawOnlyValue+=Number(item.row[12])||0;
      coreRawOnlyQty+=Number(item.row[13])||0;
    });
  });
  (rawRows||[]).forEach(function(r,i){
    if(!rawUsed[i]){
      rawOnly++;
      rawOnlyValue+=Number(r[12])||0;
      rawOnlyQty+=Number(r[13])||0;
    }
  });
  return {sourceRows:(sourceRows||[]).length,rawRows:(rawRows||[]).length,
    exactMatches:matched,sourceOnly:sourceOnly,rawOnly:rawOnly,
    sourceOnlyValue:sourceOnlyValue,rawOnlyValue:rawOnlyValue,
    sourceOnlyQty:sourceOnlyQty,rawOnlyQty:rawOnlyQty,
    coreMatchesIgnoringCustomer:coreMatched,
    coreSourceOnly:coreSourceOnly,coreRawOnly:coreRawOnly,
    coreSourceOnlyValue:coreSourceOnlyValue,coreRawOnlyValue:coreRawOnlyValue,
    coreSourceOnlyQty:coreSourceOnlyQty,coreRawOnlyQty:coreRawOnlyQty,
    customerKeyMismatchCandidates:Math.max(0,coreMatched-matched),
    customerKeyMismatchExamples:customerKeyMismatchExamples,
    customerKeyMismatchByCode:customerKeyMismatchByCode,
    cartonMismatchRows:cartonMismatchRows,cartonMismatchBySku:cartonMismatchBySku,
    cartonMismatchExamples:cartonMismatchExamples};
}

function inspectMantulDriveSourceRegistryReadOnly() {
  var out=[];
  Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key];
    try {
      var meta=Drive.Files.get(cfg.fileId,{fields:'id,name,mimeType,modifiedTime,md5Checksum,size,parents',supportsAllDrives:true});
      out.push({sourceKey:key,expectedName:cfg.expectedName,fileId:cfg.fileId,
        actualName:meta.name,mimeType:meta.mimeType,modifiedTime:meta.modifiedTime,
        md5Checksum:meta.md5Checksum||'',size:meta.size||'',parentIds:meta.parents||[],accessible:true,
        inExpectedFolder:(meta.parents||[]).indexOf(MANTUL_DRIVE_SOURCE_FOLDER_ID_)>=0,
        nameMatches:mantulDriveNorm_(meta.name)===mantulDriveNorm_(cfg.expectedName)});
    } catch(err) {
      out.push({sourceKey:key,expectedName:cfg.expectedName,fileId:cfg.fileId,
        accessible:false,error:String(err.message||err)});
    }
  });
  return {ok:out.every(function(x){return x.accessible;}),readOnly:true,
    sourceFolderId:MANTUL_DRIVE_SOURCE_FOLDER_ID_,sources:out,
    note:'Metadata inspection only; no source file is changed and no spreadsheet is written.'};
}

function previewMantulDriveSourceImport(sourceKeys) {
  var keys=Array.isArray(sourceKeys)&&sourceKeys.length?sourceKeys:Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_);
  var masters=mantulDriveBuildMasters_(), previews=[], allIssues=[], salesRowsByKey={};
  keys.forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key];
    if (!cfg) throw new Error('Source key tidak terdaftar: '+key);
    var loaded=mantulDriveReadMatrix_(cfg.fileId), parsed;
    if (cfg.kind==='sales') {
      parsed=mantulDriveParseSales_(key,loaded.sheets[0].rows,masters);
      salesRowsByKey[key]=parsed.rows;
    }
    else {
      parsed=mantulDriveParseStock_(key,loaded.sheets);
      parsed.issues=[];
      (parsed.rows||[]).forEach(function(r){
        if (!masters.sku[mantulDriveCode_(r.itemCode)]) parsed.issues.push({code:'UNKNOWN_STOCK_SKU',itemCode:r.itemCode,entity:r.entity});
      });
    }
    var groups={};
    (parsed.rows||[]).forEach(function(r){
      var entity=cfg.kind==='sales'?r[8]:r.entity;
      var period=cfg.kind==='sales'?String(r[0])+'-'+String(r[1]):'SNAPSHOT';
      var k=entity+'|'+period;
      if(!groups[k])groups[k]={entity:entity,period:period,rows:0,value:0,qty:0};
      groups[k].rows++;
      if(cfg.kind==='sales'){groups[k].value+=Number(r[12])||0;groups[k].qty+=Number(r[13])||0;}
    });
    var issueCounts={};
    (parsed.issues||[]).forEach(function(it){issueCounts[it.code]=(issueCounts[it.code]||0)+1;});
    allIssues.push({sourceKey:key,counts:issueCounts,samples:(parsed.issues||[]).slice(0,50)});
    previews.push({sourceKey:key,sourceName:loaded.meta.name,fileId:cfg.fileId,
      modifiedTime:loaded.meta.modifiedTime,md5Checksum:loaded.meta.md5Checksum||'',
      kind:cfg.kind,rows:parsed.totals.rows,groups:Object.keys(groups).map(function(k){return groups[k];}),
      nonSalesRows:parsed.nonSalesRows||0,negativeRows:parsed.totals.negative||0,
      exactDuplicateSourceRows:parsed.exactDuplicateSourceRows||0,
      identityFallbackRows:parsed.identityFallbackRows||0,
      uniqueLineIdentityCount:parsed.uniqueLineIdentityCount||0,
      value:parsed.totals.value||0,qty:parsed.totals.qty||0,issueCounts:issueCounts,
      assumptions:parsed.assumptions||[],sample:(parsed.rows||[]).slice(0,3),
      lineIdentitySamples:(parsed.lineIdentities||[]).slice(0,3)});
  });
  var allSalesRows=Object.keys(salesRowsByKey).reduce(function(a,k){return a.concat(salesRowsByKey[k]||[]);},[]);
  var sourcePrecedenceWarnings=[];
  if(keys.indexOf('EPM_DAILY')>=0&&keys.indexOf('EPM_MONTHLY')>=0){
    sourcePrecedenceWarnings.push('EPM_MONTHLY adalah sumber final yang menggantikan EPM_DAILY pada periode/subdist yang sama; hasil keduanya tidak boleh dijumlahkan.');
  }
  if(allSalesRows.length){
    var rawTargets=mantulDriveReadRawTargets_(allSalesRows);
    previews.forEach(function(p){
      if(!salesRowsByKey[p.sourceKey])return;
      var source=salesRowsByKey[p.sourceKey],recs={};
      source.forEach(function(r){
        var key=mantulDriveSalesTargetKey_(r);
        if(!recs[key])recs[key]=[];
        recs[key].push(r);
      });
      p.reconciliation=Object.keys(recs).map(function(k){
        return {partition:k,metrics:mantulDriveReconcileSalesRows_(recs[k],rawTargets[k]||[])};
      });
    });
  }
  return {ok:true,sourceFilesUnchanged:true,databaseWrites:false,temporaryDriveConversions:true,
    publishAllowed:false,sourcePrecedenceWarnings:sourcePrecedenceWarnings,
    previews:previews,issues:allIssues,
    message:'Preview parser selesai. File sumber tidak diubah dan database tidak ditulis. File Excel dikonversi sementara di Drive milik operator lalu dihapus. Publish belum tersedia sampai transaction ledger, UOM/crosswalk, source precedence, dan P1 TARGET/BE preservation tervalidasi.'};
}
