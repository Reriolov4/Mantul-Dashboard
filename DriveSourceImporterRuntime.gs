function mantulDriveMonthCode_(v) {
  var s=mantulDriveNorm_(v);
  var aliases={JANUARI:'JAN',JANUARY:'JAN',FEBRUARI:'FEB',FEBRUARY:'FEB',MARET:'MAR',MARCH:'MAR',
    APRIL:'APR',MEI:'MAY',MAY:'MAY',JUNI:'JUN',JUNE:'JUN',JULI:'JUL',JULY:'JUL',
    AGUSTUS:'AUG',AUGUST:'AUG',SEPTEMBER:'SEP',OKTOBER:'OCT',OCTOBER:'OCT',
    NOVEMBER:'NOV',DESEMBER:'DEC',DECEMBER:'DEC'};
  if(aliases[s])return aliases[s];
  if(/^\d{1,2}$/.test(s))return MANTUL_DRIVE_MONTHS_[Number(s)-1]||'';
  return s.slice(0,3);
}
function mantulDriveSalesTargetKey_(row) {
  return String(Number(row[0]))+'|'+mantulDriveMonthCode_(row[1])+'|'+
    mantulDriveCode_(row[8])+'|'+mantulDriveCode_(row[14])+'|'+mantulDriveCode_(row[15]);
}
function mantulDriveSalesRowKey_(row,includeCustomer) {
  var parts=[String(Number(row[0])),mantulDriveMonthCode_(row[1]),String(Number(row[2])),mantulDriveCode_(row[3])];
  if(includeCustomer)parts.push(mantulDriveCode_(row[9]));
  parts.push(String(Math.round((mantulDriveNum_(row[13])||0)*10000)/10000));
  parts.push(String(Math.round((mantulDriveNum_(row[12])||0)*100)/100));
  parts.push(mantulDriveCode_(row[8]),mantulDriveCode_(row[14]),mantulDriveCode_(row[15]));
  return parts.join('|');
}
function mantulDriveReadRawTargets_(sourceRows) {
  var targets={},out={};
  (sourceRows||[]).forEach(function(r){
    if(!r||!r[0]||!r[1]||!r[8])return;
    var k=mantulDriveSalesTargetKey_(r);targets[k]=true;out[k]=[];
  });
  if(!Object.keys(targets).length)return out;
  var ss=getDatabase_(),sheet=ss.getSheetByName('RAW_DATA_SALES');
  if(!sheet)throw new Error('RAW_DATA_SALES tidak ditemukan untuk rekonsiliasi preview.');
  var last=sheet.getRange(sheet.getMaxRows(),1).getNextDataCell(SpreadsheetApp.Direction.UP).getRow(),chunk=5000;
  for(var start=2;start<=last;start+=chunk){
    var count=Math.min(chunk,last-start+1),block=sheet.getRange(start,1,count,15).getValues();
    block.forEach(function(r){
      if(!r[0]||!r[1]||!r[8])return;
      var key=mantulDriveSalesTargetKey_(r);if(targets[key])out[key].push(r);
    });
  }
  return out;
}
function mantulDriveReconcileSalesRows_(sourceRows,rawRows) {
  var rawFullQueues={},rawCoreQueues={},rawUsed=[],matched=0,sourceOnly=0,sourceOnlyValue=0,sourceOnlyQty=0,
    rawOnly=0,rawOnlyValue=0,rawOnlyQty=0,coreMatched=0,coreSourceOnly=0,coreRawOnly=0,
    coreSourceOnlyValue=0,coreRawOnlyValue=0,coreSourceOnlyQty=0,coreRawOnlyQty=0,
    cartonMismatchRows=0,cartonMismatchExamples=[],cartonMismatchBySku={},
    customerKeyMismatchExamples=[],customerKeyMismatchByCode={};
  function push(map,key,item){if(!map[key])map[key]=[];map[key].push(item);}
  (rawRows||[]).forEach(function(r,i){
    var item={row:r,index:i};push(rawFullQueues,mantulDriveSalesRowKey_(r,true),item);
    push(rawCoreQueues,mantulDriveSalesRowKey_(r,false),item);rawUsed[i]=false;
  });
  (sourceRows||[]).forEach(function(r){
    var fullQueue=rawFullQueues[mantulDriveSalesRowKey_(r,true)],exactMatched=false;
    if(fullQueue&&fullQueue.length){
      var exact=fullQueue.shift();rawUsed[exact.index]=true;matched++;exactMatched=true;
    }else{sourceOnly++;sourceOnlyValue+=Number(r[12])||0;sourceOnlyQty+=Number(r[13])||0;}
    var coreQueue=rawCoreQueues[mantulDriveSalesRowKey_(r,false)];
    if(coreQueue&&coreQueue.length){
      var core=coreQueue.shift(),rawCarton=mantulDriveNum_(core.row[7]),sourceCarton=mantulDriveNum_(r[7]);
      coreMatched++;
      if(!exactMatched&&mantulDriveCode_(core.row[9])!==mantulDriveCode_(r[9])){
        var sourceCust=mantulDriveCode_(r[9]),rawCust=mantulDriveCode_(core.row[9]),pair=sourceCust+'|'+rawCust;
        if(!customerKeyMismatchByCode[pair])customerKeyMismatchByCode[pair]={rows:0,sourceCustomerName:r[10],rawCustomerName:core.row[10],examples:[]};
        customerKeyMismatchByCode[pair].rows++;
        if(customerKeyMismatchByCode[pair].examples.length<3)customerKeyMismatchByCode[pair].examples.push({
          subdist:r[8],salesType:r[14],subDist:r[15],itemCode:r[3],qty:r[13],value:r[12]});
        if(customerKeyMismatchExamples.length<8)customerKeyMismatchExamples.push({subdist:r[8],salesType:r[14],
          subDist:r[15],itemCode:r[3],sourceCustomerCode:r[9],rawCustomerCode:core.row[9],
          sourceCustomerName:r[10],rawCustomerName:core.row[10]});
      }
      if(rawCarton!==null&&sourceCarton!==null&&Math.abs(rawCarton-sourceCarton)>0.0005){
        cartonMismatchRows++;var sku=mantulDriveCode_(r[3]);
        if(!cartonMismatchBySku[sku])cartonMismatchBySku[sku]={rows:0,examples:[]};
        cartonMismatchBySku[sku].rows++;
        if(cartonMismatchBySku[sku].examples.length<3)cartonMismatchBySku[sku].examples.push({
          subdist:r[8],qty:r[13],rawCarton:rawCarton,sourceCarton:sourceCarton});
        if(cartonMismatchExamples.length<8)cartonMismatchExamples.push({
          subdist:r[8],itemCode:r[3],qty:r[13],rawCarton:rawCarton,sourceCarton:sourceCarton});
      }
    }else{
      coreSourceOnly++;coreSourceOnlyValue+=Number(r[12])||0;coreSourceOnlyQty+=Number(r[13])||0;
    }
  });
  Object.keys(rawCoreQueues).forEach(function(k){(rawCoreQueues[k]||[]).forEach(function(x){
    coreRawOnly++;coreRawOnlyValue+=Number(x.row[12])||0;coreRawOnlyQty+=Number(x.row[13])||0;
  });});
  (rawRows||[]).forEach(function(r,i){if(!rawUsed[i]){rawOnly++;rawOnlyValue+=Number(r[12])||0;rawOnlyQty+=Number(r[13])||0;}});
  return {sourceRows:(sourceRows||[]).length,rawRows:(rawRows||[]).length,exactMatches:matched,
    sourceOnly:sourceOnly,rawOnly:rawOnly,sourceOnlyValue:sourceOnlyValue,rawOnlyValue:rawOnlyValue,
    sourceOnlyQty:sourceOnlyQty,rawOnlyQty:rawOnlyQty,coreMatchesIgnoringCustomer:coreMatched,
    coreSourceOnly:coreSourceOnly,coreRawOnly:coreRawOnly,coreSourceOnlyValue:coreSourceOnlyValue,
    coreRawOnlyValue:coreRawOnlyValue,coreSourceOnlyQty:coreSourceOnlyQty,coreRawOnlyQty:coreRawOnlyQty,
    customerKeyMismatchCandidates:Math.max(0,coreMatched-matched),customerKeyMismatchExamples:customerKeyMismatchExamples,
    customerKeyMismatchByCode:customerKeyMismatchByCode,cartonMismatchRows:cartonMismatchRows,
    cartonMismatchBySku:cartonMismatchBySku,cartonMismatchExamples:cartonMismatchExamples};
}

/**
 * One-time owner setup: discover the ten registered source files by exact name
 * inside the supplied Drive folder, then store only their IDs in Script Properties.
 * No source file or spreadsheet content is read or changed.
 */
function configureMantulDriveSourceRegistryFromFolder() {
  var ui=SpreadsheetApp.getUi();
  var response=ui.prompt('Konfigurasi folder sumber Mantul',
    'Tempel ID folder Google Drive yang berisi 10 file Daily/Monthly/Stock.',ui.ButtonSet.OK_CANCEL);
  if(response.getSelectedButton()!==ui.Button.OK)return {ok:false,cancelled:true};
  var folderId=String(response.getResponseText()||'').trim();
  if(!folderId)throw new Error('Folder ID wajib diisi.');
  var q="'" + folderId.replace(/'/g,"\\\\'") + "' in parents and trashed = false";
  var listed=Drive.Files.list({q:q,pageSize:100,orderBy:'name',supportsAllDrives:true,
    includeItemsFromAllDrives:true,fields:'files(id,name,mimeType,parents),nextPageToken'});
  var files=listed.files||[],props={};props[MANTUL_DRIVE_SOURCE_FOLDER_PROPERTY_]=folderId;
  var missing=[],ambiguous=[];
  Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).forEach(function(key){
    var expected=mantulDriveNorm_(MANTUL_DRIVE_SOURCE_REGISTRY_[key].expectedName);
    var matches=files.filter(function(f){return mantulDriveNorm_(f.name)===expected;});
    if(matches.length===1)props[MANTUL_DRIVE_SOURCE_REGISTRY_[key].propertyKey]=String(matches[0].id);
    else if(matches.length===0)missing.push(key);
    else ambiguous.push({sourceKey:key,count:matches.length});
  });
  if(missing.length||ambiguous.length) {
    return {ok:false,folderConfigured:false,matchedSources:Object.keys(props).length-1,
      missingSources:missing,ambiguousSources:ambiguous,
      note:'Tidak ada Script Properties yang ditulis karena pencocokan nama belum lengkap dan unik.'};
  }
  PropertiesService.getScriptProperties().setProperties(props,false);
  var result={ok:true,folderConfigured:true,configuredSourceCount:Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).length,
    propertiesWritten:Object.keys(props).length,
    note:'Hanya Script Properties yang ditulis. File Drive dan spreadsheet tidak diubah.'};
  Logger.log('MANTUL DRIVE SOURCE CONFIGURATION\\n'+JSON.stringify(result,null,2));
  return result;
}

function inspectMantulDriveSourceRegistryReadOnly() {
  var out=[];
  Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key],fileId;
    try{
      fileId=mantulDriveSourceFileId_(key);
      var meta=Drive.Files.get(fileId,{fields:'id,name,mimeType,modifiedTime,md5Checksum,size,parents',supportsAllDrives:true});
      out.push({sourceKey:key,expectedName:cfg.expectedName,fileId:fileId,actualName:meta.name,mimeType:meta.mimeType,
        modifiedTime:meta.modifiedTime,md5Checksum:meta.md5Checksum||'',size:meta.size||'',parentIds:meta.parents||[],
        accessible:true,inExpectedFolder:(meta.parents||[]).indexOf(mantulDriveSourceFolderId_())>=0,
        nameMatches:mantulDriveNorm_(meta.name)===mantulDriveNorm_(cfg.expectedName)});
    }catch(err){out.push({sourceKey:key,expectedName:cfg.expectedName,accessible:false,error:String(err.message||err)});}
  });
  return {ok:out.every(function(x){return x.accessible;}),readOnly:true,sourceFolderId:mantulDriveSourceFolderId_(),
    sources:out,note:'Metadata inspection only; no source file is changed and no spreadsheet is written.'};
}

function previewMantulDriveSourceImport(sourceKeys) {
  var keys=Array.isArray(sourceKeys)&&sourceKeys.length?sourceKeys:Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_);
  var masters=mantulDriveBuildMasters_(),previews=[],allIssues=[],salesRowsByKey={},sourceErrors=[];
  keys.forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key];
    if(!cfg)throw new Error('Source key tidak terdaftar: '+key);
    try{
      var fileId=mantulDriveSourceFileId_(key),loaded=mantulDriveReadMatrix_(fileId),parsed;
      if(cfg.kind==='sales'){
        parsed=mantulDriveParseSales_(key,loaded.sheets[0].rows,masters);
        salesRowsByKey[key]=parsed.rows;
      }else{
        parsed=mantulDriveParseStock_(key,loaded.sheets);parsed.issues=[];
        (parsed.rows||[]).forEach(function(r){
          if(!masters.sku[mantulDriveCode_(r.itemCode)])parsed.issues.push({code:'UNKNOWN_STOCK_SKU',itemCode:r.itemCode,entity:r.entity});
        });
      }
      var groups={};
      (parsed.rows||[]).forEach(function(r){
        var entity=cfg.kind==='sales'?r[8]:r.entity,period=cfg.kind==='sales'?String(r[0])+'-'+String(r[1]):'SNAPSHOT',k=entity+'|'+period;
        if(!groups[k])groups[k]={entity:entity,period:period,rows:0,value:0,qty:0};
        groups[k].rows++;
        if(cfg.kind==='sales'){groups[k].value+=Number(r[12])||0;groups[k].qty+=Number(r[13])||0;}
      });
      var issueCounts={};
      (parsed.issues||[]).forEach(function(it){issueCounts[it.code]=(issueCounts[it.code]||0)+1;});
      allIssues.push({sourceKey:key,counts:issueCounts,samples:(parsed.issues||[]).slice(0,50)});
      previews.push({sourceKey:key,sourceName:loaded.meta.name,fileId:fileId,modifiedTime:loaded.meta.modifiedTime,
        md5Checksum:loaded.meta.md5Checksum||'',kind:cfg.kind,rows:parsed.totals.rows,
        groups:Object.keys(groups).map(function(k){return groups[k];}),nonSalesRows:parsed.nonSalesRows||0,
        negativeRows:parsed.totals.negative||0,exactDuplicateSourceRows:parsed.exactDuplicateSourceRows||0,
        identityFallbackRows:parsed.identityFallbackRows||0,uniqueLineIdentityCount:parsed.uniqueLineIdentityCount||0,
        value:parsed.totals.value||0,qty:parsed.totals.qty||0,issueCounts:issueCounts,
        assumptions:parsed.assumptions||[],sample:(parsed.rows||[]).slice(0,3),
        lineIdentitySamples:(parsed.lineIdentities||[]).slice(0,3)});
    }catch(err){
      var error=String(err.message||err);
      sourceErrors.push({sourceKey:key,error:error});
      previews.push({sourceKey:key,accessible:false,parseOk:false,error:error});
      allIssues.push({sourceKey:key,counts:{SOURCE_READ_OR_PARSE_ERROR:1},samples:[{code:'SOURCE_READ_OR_PARSE_ERROR',message:error}]});
    }
  });
  var allSalesRows=Object.keys(salesRowsByKey).reduce(function(a,k){return a.concat(salesRowsByKey[k]||[]);},[]);
  var sourcePrecedenceWarnings=[];
  if(keys.indexOf('EPM_DAILY')>=0&&keys.indexOf('EPM_MONTHLY')>=0)
    sourcePrecedenceWarnings.push('EPM_MONTHLY adalah sumber final yang menggantikan EPM_DAILY pada periode/subdist yang sama; hasil keduanya tidak boleh dijumlahkan.');
  if(allSalesRows.length){
    var rawTargets=mantulDriveReadRawTargets_(allSalesRows);
    previews.forEach(function(p){
      if(!salesRowsByKey[p.sourceKey])return;
      var source=salesRowsByKey[p.sourceKey],recs={};
      source.forEach(function(r){var k=mantulDriveSalesTargetKey_(r);if(!recs[k])recs[k]=[];recs[k].push(r);});
      p.reconciliation=Object.keys(recs).map(function(k){
        return {partition:k,metrics:mantulDriveReconcileSalesRows_(recs[k],rawTargets[k]||[])};
      });
    });
  }
  return {ok:sourceErrors.length===0,partial:sourceErrors.length>0,sourceErrors:sourceErrors,
    sourceFilesUnchanged:true,databaseWrites:false,temporaryDriveConversions:true,publishAllowed:false,
    sourcePrecedenceWarnings:sourcePrecedenceWarnings,previews:previews,issues:allIssues,
    message:'Preview selesai. Kegagalan satu file tidak menghentikan preview file lain. File sumber tidak diubah dan database tidak ditulis. Excel dikonversi sementara lalu dihapus. Publish belum tersedia sampai ledger, UOM/crosswalk, source precedence, dan P1 TARGET/BE preservation tervalidasi.'};
}

/**
 * Public, read-only editor entry point to confirm importer Script Properties.
 * Does not contact Drive and does not write any data.
 */
function mantulDriveImporterSetupStatus() {
  var configured=[],missing=[];
  Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_).forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key];
    var value=PropertiesService.getScriptProperties().getProperty(cfg.propertyKey);
    (value?configured:missing).push(key);
  });
  var folderConfigured=!!mantulDriveSourceFolderId_();
  var result={
    ok:missing.length===0&&folderConfigured,
    readOnly:true,
    folderConfigured:folderConfigured,
    configuredSources:configured,
    missingSources:missing,
    note:'Read-only status check. No Drive files or spreadsheet data were read or changed.'
  };
  Logger.log('MANTUL DRIVE IMPORTER SETUP STATUS\\n'+JSON.stringify(result,null,2));
  return result;
}
