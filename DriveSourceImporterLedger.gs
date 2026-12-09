/**
 * MANTUL DRIVE IMPORT — durable staging and append-only line ledger.
 *
 * This layer never writes RAW_DATA_SALES, P1_FACT, INDEX, FACT, or source files.
 * It appends reviewed source snapshots to dedicated import-control sheets only.
 */
var MANTUL_IMPORT_BATCH_SHEET_='DRIVE_IMPORT_BATCHES';
var MANTUL_IMPORT_STAGING_SHEET_='DRIVE_IMPORT_STAGING';
var MANTUL_IMPORT_STOCK_STAGING_SHEET_='DRIVE_IMPORT_STOCK_STAGING';
var MANTUL_IMPORT_LEDGER_SHEET_='DRIVE_IMPORT_LINE_LEDGER';

var MANTUL_IMPORT_BATCH_HEADERS_=[
  'BATCH_ID','CREATED_AT','STATUS','SOURCE_KEYS_JSON','SOURCE_SUMMARY_JSON',
  'BLOCKERS_JSON','STAGED_SALES_ROWS','STAGED_STOCK_ROWS','NOTE'
];
var MANTUL_IMPORT_STAGING_HEADERS_=[
  'BATCH_ID','SOURCE_KEY','SOURCE_FILE_ID','SOURCE_MD5','SOURCE_MODIFIED_TIME',
  'SOURCE_LINE_KEY','IDENTITY_QUALITY','SOURCE_ROW_NUMBER','ROW_SIGNATURE'
].concat(MANTUL_DRIVE_RAW_HEADERS_);
var MANTUL_IMPORT_STOCK_HEADERS_=[
  'BATCH_ID','SOURCE_KEY','SOURCE_FILE_ID','SOURCE_MD5','SOURCE_MODIFIED_TIME',
  'SOURCE_ROW_NUMBER','ROW_SIGNATURE','STOCK_ROW_JSON'
];
var MANTUL_IMPORT_LEDGER_HEADERS_=[
  'EVENT_AT','BATCH_ID','SOURCE_KEY','SOURCE_LINE_KEY','ROW_SIGNATURE',
  'EVENT_TYPE','IDENTITY_QUALITY','SOURCE_FILE_ID','SOURCE_MD5',
  'SOURCE_ROW_NUMBER','RAW_TARGET_KEY','DETAIL_JSON'
];

/**
 * EPM Daily and EPM Monthly are alternative snapshots for overlapping
 * entity-period scope. A staging batch must choose one source explicitly;
 * it must never stage both and rely on a later warning to prevent double-add.
 */
function mantulImportAssertSourceSelection_(sourceKeys) {
  var keys=Array.isArray(sourceKeys)?sourceKeys:[];
  if(keys.indexOf('EPM_DAILY')>=0&&keys.indexOf('EPM_MONTHLY')>=0)
    throw new Error('SOURCE SELECTION BLOCKED: pilih EPM_MONTHLY atau EPM_DAILY. Keduanya tidak boleh berada dalam satu batch karena EPM_MONTHLY menggantikan EPM_DAILY pada periode/subdist yang sama.');
  return {ok:true,sourceKeys:keys.slice()};
}

function mantulImportStableSignature_(value) {
  var s=typeof value==='string'?value:JSON.stringify(value);
  var h=2166136261;
  for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
  return ('00000000'+(h>>>0).toString(16)).slice(-8);
}

function mantulImportEnsureSheet_(ss,name,headers) {
  var sh=ss.getSheetByName(name);
  if(!sh)sh=ss.insertSheet(name);
  if(sh.getMaxColumns()<headers.length)sh.insertColumnsAfter(sh.getMaxColumns(),headers.length-sh.getMaxColumns());
  if(sh.getLastRow()===0)sh.getRange(1,1,1,headers.length).setValues([headers]);
  else{
    var actual=sh.getRange(1,1,1,headers.length).getValues()[0];
    if(headers.some(function(h,i){return actual[i]!==h;}))
      throw new Error('Header sheet '+name+' tidak sesuai kontrak. Tidak ada data yang ditulis.');
  }
  return sh;
}

function mantulImportAppend_(sheet,rows) {
  if(!rows||!rows.length)return;
  var start=sheet.getLastRow()+1,requiredLast=start+rows.length-1;
  if(sheet.getMaxRows()<requiredLast)sheet.insertRowsAfter(sheet.getMaxRows(),requiredLast-sheet.getMaxRows());
  sheet.getRange(start,1,rows.length,rows[0].length).setValues(rows);
}

function mantulImportLatestLedger_(ledgerSheet) {
  var latest={},last=ledgerSheet.getLastRow();
  if(last<2)return latest;
  var values=ledgerSheet.getRange(2,1,last-1,MANTUL_IMPORT_LEDGER_HEADERS_.length).getValues();
  values.forEach(function(r){
    var sourceKey=String(r[2]||''),lineKey=String(r[3]||'');
    if(sourceKey&&lineKey)latest[sourceKey+'|'+lineKey]={signature:String(r[4]||''),eventType:String(r[5]||''),targetKey:String(r[10]||'')};
  });
  return latest;
}

function mantulImportBuildGate_(previewResult) {
  var blockers=[];
  if(!previewResult||!previewResult.ok)blockers.push({code:'SOURCE_PREVIEW_NOT_COMPLETE'});
  (previewResult&&previewResult.previews||[]).forEach(function(p){
    if(p.accessible===false||p.parseOk===false)blockers.push({code:'SOURCE_NOT_READABLE',sourceKey:p.sourceKey});
    Object.keys(p.issueCounts||{}).forEach(function(code){
      if((p.issueCounts[code]||0)>0)blockers.push({code:'SOURCE_ISSUE_'+code,sourceKey:p.sourceKey,count:p.issueCounts[code]});
    });
    (p.reconciliation||[]).forEach(function(x){
      var m=x.metrics||{};
      if(m.rawOnly>0)blockers.push({code:'RAW_ROWS_MISSING_FROM_SOURCE',sourceKey:p.sourceKey,partition:x.partition,count:m.rawOnly});
      if(m.customerKeyMismatchCandidates>0)blockers.push({code:'CUSTOMER_KEY_MISMATCH',sourceKey:p.sourceKey,partition:x.partition,count:m.customerKeyMismatchCandidates});
      if(m.cartonMismatchRows>0)blockers.push({code:'CARTON_MISMATCH',sourceKey:p.sourceKey,partition:x.partition,count:m.cartonMismatchRows});
    });
  });
  if((previewResult&&previewResult.sourcePrecedenceWarnings||[]).length)
    blockers.push({code:'SOURCE_PRECEDENCE_REQUIRES_EXPLICIT_RESOLUTION',warnings:previewResult.sourcePrecedenceWarnings});
  return {publishGatePassed:blockers.length===0,blockers:blockers};
}

/**
 * Reads the sources, rechecks metadata, then appends a durable batch snapshot.
 * Only IMPORT_* control/staging sheets are written. It does not publish sales.
 */
function stageMantulDriveSourceImport(sourceKeys) {
  var keys=Array.isArray(sourceKeys)&&sourceKeys.length?sourceKeys:Object.keys(MANTUL_DRIVE_SOURCE_REGISTRY_);
  mantulImportAssertSourceSelection_(keys);
  var preview=previewMantulDriveSourceImport(keys);
  if(!preview.ok)throw new Error('Staging dibatalkan: ada sumber yang gagal dibaca atau diparse. Periksa preview terlebih dahulu.');
  var masters=mantulDriveBuildMasters_(),salesStage=[],stockStage=[],ledgerEvents=[],sourceSummaries=[];
  var ss=getDatabase_(),batchId='MNT-'+Utilities.getUuid(),createdAt=new Date();
  var controlSs=ss;
  var batchSheet=mantulImportEnsureSheet_(controlSs,MANTUL_IMPORT_BATCH_SHEET_,MANTUL_IMPORT_BATCH_HEADERS_);
  var stagingSheet=mantulImportEnsureSheet_(controlSs,MANTUL_IMPORT_STAGING_SHEET_,MANTUL_IMPORT_STAGING_HEADERS_);
  var stockSheet=mantulImportEnsureSheet_(controlSs,MANTUL_IMPORT_STOCK_STAGING_SHEET_,MANTUL_IMPORT_STOCK_HEADERS_);
  var ledgerSheet=mantulImportEnsureSheet_(controlSs,MANTUL_IMPORT_LEDGER_SHEET_,MANTUL_IMPORT_LEDGER_HEADERS_);
  var latest=mantulImportLatestLedger_(ledgerSheet),seenThisBatch={},currentBySource={},currentPartitions={};
  keys.forEach(function(key){
    var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key],fileId=mantulDriveSourceFileId_(key);
    var loaded=mantulDriveReadMatrix_(fileId),p=preview.previews.filter(function(x){return x.sourceKey===key;})[0];
    if(!p||p.md5Checksum!==String(loaded.meta.md5Checksum||'')||p.modifiedTime!==loaded.meta.modifiedTime)
      throw new Error('Sumber berubah setelah preview: '+key+'. Jalankan preview ulang; tidak ada staging yang ditulis.');
    var parsed=cfg.kind==='sales'?mantulDriveParseSales_(key,loaded.sheets[0].rows,masters):
      mantulDriveParseStock_(key,loaded.sheets);
    if(cfg.kind==='sales'){
      if(parsed.rows.length!==parsed.lineIdentities.length)
        throw new Error('Jumlah baris dan identitas tidak sejajar pada '+key+'. Staging dibatalkan.');
      currentBySource[key]={};currentPartitions[key]={};
      parsed.rows.forEach(function(row,i){
        var ident=parsed.lineIdentities[i],sig=mantulImportStableSignature_(row),ledgerKey=key+'|'+ident.sourceLineKey;
        if(seenThisBatch[ledgerKey])throw new Error('Identitas baris duplikat dalam batch: '+ledgerKey);
        seenThisBatch[ledgerKey]=true;currentBySource[key][ident.sourceLineKey]=true;
        currentPartitions[key][mantulDriveSalesTargetKey_(row)]=true;
        var previous=latest[ledgerKey],eventType=!previous?'NEW':(previous.signature===sig?'UNCHANGED':'CHANGED');
        salesStage.push([batchId,key,fileId,loaded.meta.md5Checksum||'',loaded.meta.modifiedTime||'',
          ident.sourceLineKey,ident.identityQuality,ident.sourceRowNumber,sig].concat(row));
        ledgerEvents.push([createdAt,batchId,key,ident.sourceLineKey,sig,eventType,ident.identityQuality,
          fileId,loaded.meta.md5Checksum||'',ident.sourceRowNumber,mantulDriveSalesTargetKey_(row),
          JSON.stringify({previousSignature:previous?previous.signature:'',period:String(row[0])+'-'+String(row[1]),
            subdist:row[8],itemCode:row[3],customerCode:row[9]})]);
      });
      sourceSummaries.push({sourceKey:key,kind:'sales',rows:parsed.rows.length,md5Checksum:loaded.meta.md5Checksum||''});
    }else{
      parsed.rows.forEach(function(row,i){
        var sig=mantulImportStableSignature_(row);
        stockStage.push([batchId,key,fileId,loaded.meta.md5Checksum||'',loaded.meta.modifiedTime||'',i+1,sig,JSON.stringify(row)]);
      });
      sourceSummaries.push({sourceKey:key,kind:'stock',rows:parsed.rows.length,md5Checksum:loaded.meta.md5Checksum||''});
    }
  });
  Object.keys(currentBySource).forEach(function(key){
    Object.keys(latest).forEach(function(ledgerKey){
      if(ledgerKey.indexOf(key+'|')!==0)return;
      var lineKey=ledgerKey.slice(key.length+1);
      var priorTarget=latest[ledgerKey].targetKey;
      if(priorTarget&&currentPartitions[key][priorTarget]&&!currentBySource[key][lineKey]&&latest[ledgerKey].eventType!=='MISSING_FROM_SOURCE'){
        ledgerEvents.push([createdAt,batchId,key,lineKey,latest[ledgerKey].signature,'MISSING_FROM_SOURCE',
          'PREVIOUSLY_SEEN','','', '', priorTarget,JSON.stringify({note:'Previously staged line is absent from the current source snapshot for the same entity-period partition; review only, never auto-delete.'})]);
      }
    });
  });
  var gate=mantulImportBuildGate_(preview);
  // Persist the batch envelope first so interrupted multi-sheet writes remain detectable.
  var batchRow=batchSheet.getLastRow()+1;
  mantulImportAppend_(batchSheet,[[batchId,createdAt,'STAGING',JSON.stringify(keys),
    JSON.stringify(sourceSummaries),JSON.stringify(gate.blockers),salesStage.length,stockStage.length,
    'Staging in progress. Production tables are not touched.']]);
  try{
    mantulImportAppend_(stagingSheet,salesStage);
    mantulImportAppend_(stockSheet,stockStage);
    mantulImportAppend_(ledgerSheet,ledgerEvents);
    var batchStatus=gate.publishGatePassed?'STAGED_AWAITING_OWNER_APPROVAL':'STAGED_BLOCKED';
    batchSheet.getRange(batchRow,3).setValue(batchStatus);
    batchSheet.getRange(batchRow,9).setValue('Staging completed. RAW/P1/INDEX/FACT unchanged. Owner approval and a separate publisher are required.');
  }catch(stageError){
    batchSheet.getRange(batchRow,3).setValue('STAGING_FAILED');
    batchSheet.getRange(batchRow,9).setValue(String(stageError.message||stageError));
    throw stageError;
  }
  return {ok:true,batchId:batchId,status:batchStatus,sourceSummaries:sourceSummaries,
    stagedSalesRows:salesStage.length,stagedStockRows:stockStage.length,ledgerEvents:ledgerEvents.length,
    gate:gate,productionSheetsWritten:[],controlSheetsWritten:[MANTUL_IMPORT_BATCH_SHEET_,
      MANTUL_IMPORT_STAGING_SHEET_,MANTUL_IMPORT_STOCK_STAGING_SHEET_,MANTUL_IMPORT_LEDGER_SHEET_],
    note:'Durable staging completed. No sales data was published.'};
}

/** Read-only view of a staged batch and its publish blockers. */
function inspectMantulDriveImportBatch(batchId) {
  var ss=getDatabase_(),sh=ss.getSheetByName(MANTUL_IMPORT_BATCH_SHEET_);
  if(!sh||sh.getLastRow()<2)throw new Error('Belum ada batch importer.');
  var rows=sh.getRange(2,1,sh.getLastRow()-1,MANTUL_IMPORT_BATCH_HEADERS_.length).getValues();
  var r=rows.filter(function(x){return String(x[0])===String(batchId);})[0];
  if(!r)throw new Error('Batch tidak ditemukan: '+batchId);
  return {batchId:r[0],createdAt:r[1],status:r[2],sourceKeys:JSON.parse(r[3]||'[]'),
    sourceSummary:JSON.parse(r[4]||'[]'),blockers:JSON.parse(r[5]||'[]'),
    stagedSalesRows:Number(r[6])||0,stagedStockRows:Number(r[7])||0,note:r[8],
    publishImplemented:false};
}

/**
 * Deliberately fail-closed. Approval is not publication; this version refuses
 * to mark a batch publishable while the production publisher is not installed.
 */
function approveMantulDriveImportBatch(batchId,approvalNote) {
  var batch=inspectMantulDriveImportBatch(batchId);
  if(!approvalNote||!String(approvalNote).trim())throw new Error('Catatan persetujuan owner wajib diisi.');
  if(batch.blockers.length)throw new Error('Batch masih memiliki '+batch.blockers.length+' blocker. Tidak dapat disetujui.');
  throw new Error('Publisher produksi belum tersedia: approval tidak disimpan dan RAW/P1/INDEX/FACT tetap tidak berubah.');
}

function publishMantulDriveImportBatch(batchId) {
  inspectMantulDriveImportBatch(batchId);
  throw new Error('PUBLISH BLOCKED: publisher entity-period, P1 TARGET/BE preservation, dan derived INDEX/FACT refresh belum diimplementasikan. Tidak ada data produksi yang diubah.');
}


/**
 * Build a deterministic replacement plan for the exact entity-period partitions
 * represented by a staged sales snapshot. Rows outside those partitions survive
 * byte-for-byte (same cell values and order). This is a pure planner: no sheet
 * writes, no P1_FACT changes, and no derived-fact refresh.
 */
function mantulImportBuildPartitionReplacementPlan_(rawRows,stagedRows) {
  var partitions={},staged=[],preserved=[],removed=0;
  (stagedRows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==MANTUL_DRIVE_RAW_HEADERS_.length)
      throw new Error('STAGED_ROW_WIDTH_INVALID pada baris '+(index+1)+'. Wajib tepat '+MANTUL_DRIVE_RAW_HEADERS_.length+' kolom A:Y.');
    if(!row[0]||!row[1]||!row[8]||!row[14]||!row[15])
      throw new Error('STAGED_ROW_PARTITION_KEY_INCOMPLETE pada baris '+(index+1)+'.');
    var key=mantulDriveSalesTargetKey_(row);
    partitions[key]=true;
    staged.push(row.slice());
  });
  if(!staged.length)throw new Error('EMPTY_STAGED_SALES_SNAPSHOT: tidak ada partisi yang aman untuk diganti.');
  (rawRows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==MANTUL_DRIVE_RAW_HEADERS_.length)
      throw new Error('RAW_ROW_WIDTH_INVALID pada baris '+(index+1)+'. Wajib tepat '+MANTUL_DRIVE_RAW_HEADERS_.length+' kolom A:Y.');
    if(!row[0]&&!row[1]&&!row[8])return;
    if(partitions[mantulDriveSalesTargetKey_(row)])removed++;
    else preserved.push(row.slice());
  });
  var keys=Object.keys(partitions).sort();
  return {
    ok:true,mode:'PARTITION_REPLACEMENT_PLAN',writePerformed:false,
    partitionKeys:keys,partitionCount:keys.length,
    stagedRows:staged.length,rawRowsRemoved:removed,
    rawRowsPreserved:preserved.length,plannedRawRows:preserved.length+staged.length,
    rows:preserved.concat(staged)
  };
}

/**
 * Read-only operational preview of the exact RAW_DATA_SALES replacement delta.
 * Only partitions represented by staged rows are replaced; empty partitions
 * cannot be inferred from a sales file with zero rows and are never guessed.
 */
function previewMantulDriveImportPublishPlan(batchId) {
  var batch=inspectMantulDriveImportBatch(batchId);
  if(batch.status!=='STAGED_AWAITING_OWNER_APPROVAL')
    throw new Error('PUBLISH PLAN BLOCKED: status batch harus STAGED_AWAITING_OWNER_APPROVAL; status saat ini '+batch.status+'.');
  if(batch.blockers.length)
    throw new Error('PUBLISH PLAN BLOCKED: batch masih memiliki '+batch.blockers.length+' blocker.');
  var ss=getDatabase_(),stage=ss.getSheetByName(MANTUL_IMPORT_STAGING_SHEET_);
  if(!stage)throw new Error('Sheet staging sales tidak ditemukan.');
  var last=stage.getLastRow(),values=last<2?[]:stage.getRange(2,1,last-1,MANTUL_IMPORT_STAGING_HEADERS_.length).getValues();
  var staged=[],sourceKeys={};
  batch.sourceKeys.forEach(function(k){sourceKeys[k]=true;});
  values.forEach(function(r){
    if(String(r[0])!==String(batchId))return;
    if(!sourceKeys[String(r[1]||'')])throw new Error('STAGING_SOURCE_KEY_NOT_IN_BATCH: '+r[1]);
    staged.push(r.slice(9,9+MANTUL_DRIVE_RAW_HEADERS_.length));
  });
  if(staged.length!==batch.stagedSalesRows)
    throw new Error('STAGING_ROW_COUNT_MISMATCH: expected '+batch.stagedSalesRows+', found '+staged.length+'.');
  var raw=ss.getSheetByName('RAW_DATA_SALES');
  if(!raw)throw new Error('RAW_DATA_SALES tidak ditemukan.');
  var rawValues=raw.getLastRow()<2?[]:raw.getRange(2,1,raw.getLastRow()-1,MANTUL_DRIVE_RAW_HEADERS_.length).getValues();
  var plan=mantulImportBuildPartitionReplacementPlan_(rawValues,staged);
  var perPartition={};
  staged.forEach(function(row){
    var key=mantulDriveSalesTargetKey_(row);
    if(!perPartition[key])perPartition[key]={partition:key,stagedRows:0,value:0,qty:0};
    perPartition[key].stagedRows++;perPartition[key].value+=Number(row[12])||0;
    perPartition[key].qty+=Number(row[13])||0;
  });
  return {
    ok:true,readOnly:true,batchId:batchId,sourceKeys:batch.sourceKeys,
    partitionCount:plan.partitionCount,partitions:Object.keys(perPartition).sort().map(function(k){return perPartition[k];}),
    stagedRows:plan.stagedRows,rawRowsRemoved:plan.rawRowsRemoved,
    rawRowsPreserved:plan.rawRowsPreserved,plannedRawRows:plan.plannedRawRows,
    productionSheetsWritten:[],p1FactPreserved:true,p1FactWritten:false,
    derivedFactsRefreshed:false,writePerformed:false,
    warning:'Ini baru rencana penggantian RAW untuk partisi yang memiliki baris sumber. Partisi kosong tidak ditebak. P1_FACT dan refresh INDEX/FACT belum termasuk; fungsi publish tetap diblokir sampai tahapan tersebut terimplementasi dan divalidasi.'
  };
}
