/**
 * MANTUL DRIVE IMPORT — Drive JSON shard staging, batch approval, and publish.
 */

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

/** Resolve the period that the registered EPM source policy represents. */
function mantulImportTargetPeriodForSources_(sourceKeys,year,month) {
  var keys=Array.isArray(sourceKeys)?sourceKeys:[];
  if(year!==undefined&&year!==null&&month!==undefined&&month!==null){
    var y=Number(year),m=mantulDriveMonthCode_(month);
    var monthly=keys.indexOf('EPM_MONTHLY')>=0,daily=keys.indexOf('EPM_DAILY')>=0;
    if(monthly===daily)throw new Error('SOURCE_PERIOD_POLICY_MISMATCH: wajib pilih tepat satu EPM source.');
    var expected=mantulImportSourceKeysForPeriod_(y,m,monthly?'MONTHLY':'DAILY');
    var actual=keys.filter(function(k){return MANTUL_DRIVE_SOURCE_REGISTRY_[k]&&MANTUL_DRIVE_SOURCE_REGISTRY_[k].kind==='sales';}).slice().sort();
    if(JSON.stringify(actual)!==JSON.stringify(expected.slice().sort()))
      throw new Error('SOURCE_PERIOD_POLICY_MISMATCH: sumber sales tidak sesuai mode untuk '+y+'-'+m+'.');
    return {year:y,month:m};
  }
  if(keys.indexOf('EPM_MONTHLY')>=0)return {year:2026,month:'NOV'};
  if(keys.indexOf('EPM_DAILY')>=0)return {year:2026,month:'DEC'};
  return null;
}

/** Read durable row records from a prior batch without changing them. */
function mantulImportReadBatchLineRecords_(batch) {
  var b=mantulImportStoreReadBatch_(batch.batchId),records=[];
  (b.shards||[]).forEach(function(sh){
    var part=mantulImportStoreReadJson_(sh.name);
    if(part.length!==sh.rows)throw new Error('STAGING_SHARD_ROW_COUNT_MISMATCH: '+sh.name);
    part.forEach(function(record){
      if(b.sourceKeys.indexOf(record.sourceKey)<0)throw new Error('STAGING_SOURCE_KEY_NOT_IN_BATCH: '+record.sourceKey);
      records.push(record);
    });
  });
  if(records.length!==b.stagedSalesRows)throw new Error('STAGING_ROW_COUNT_MISMATCH: expected '+b.stagedSalesRows+', found '+records.length+'.');
  return records;
}

/** Compare stable document/entity/item identities with the last published snapshot. */
function mantulImportBuildLineReconciliation_(currentRecords,previousRecords,baselineFound) {
  var previous={},current={},newRows=0,changedRows=0,unchangedRows=0,missingRows=0;
  var unreliableIdentityRows=0,previousUnreliableIdentityRows=0;
  (previousRecords||[]).forEach(function(r){
    if(!r.stableKey){previousUnreliableIdentityRows++;return;}
    previous[r.stableKey]=r.signature;
  });
  (currentRecords||[]).forEach(function(r){
    if(!r.stableKey){unreliableIdentityRows++;return;}
    current[r.stableKey]=true;
    if(!baselineFound)return;
    if(!Object.prototype.hasOwnProperty.call(previous,r.stableKey))newRows++;
    else if(previous[r.stableKey]===r.signature)unchangedRows++;
    else changedRows++;
  });
  if(baselineFound)Object.keys(previous).forEach(function(key){if(!current[key])missingRows++;});
  var baselineComparable=!!baselineFound&&previousUnreliableIdentityRows===0&&unreliableIdentityRows===0;
  return {baselineFound:!!baselineFound,baselineComparable:baselineComparable,
    newRows:baselineFound?newRows:null,changedRows:baselineFound?changedRows:null,
    unchangedRows:baselineFound?unchangedRows:null,
    missingRows:baselineComparable?missingRows:null,
    unreliableIdentityRows:unreliableIdentityRows,previousUnreliableIdentityRows:previousUnreliableIdentityRows,
    comparedCurrentRows:newRows+changedRows+unchangedRows};
}

/** Find the newest successful published batch containing this source and period. */
function mantulImportFindPublishedSourceBaseline_(year,month,sourceKey) {
  var ids=mantulImportStoreListBatchIds_(),best=null;
  ids.forEach(function(id){
    var b=mantulImportStoreReadBatch_(id);
    if(b.status!=='PUBLISHED'&&b.status!=='PUBLISHED_REFRESH_PENDING')return;
    if(!b.targetPeriod||Number(b.targetPeriod.year)!==Number(year)||mantulDriveMonthCode_(b.targetPeriod.month)!==mantulDriveMonthCode_(month))return;
    if(!(b.sourceKeys||[]).includes(sourceKey))return;
    if(!best||String(b.createdAt)>String(best.createdAt))best=b;
  });
  return best;
}

/** Count target-period rows per source before any full-period replacement is allowed. */
function mantulImportSummarizePeriodRows_(rows,year,month) {
  var y=Number(year),m=mantulDriveMonthCode_(month),count=0,value=0,qty=0,latestDay=0,entities={};
  (rows||[]).forEach(function(row,index) {
    if(!Array.isArray(row)||row.length!==25)
      throw new Error('TARGET_PERIOD_ROW_WIDTH_INVALID pada baris '+(index+1)+'.');
    if(Number(row[0])!==y||mantulDriveMonthCode_(row[1])!==m)return;
    count++;
    value+=Number(row[12])||0;
    qty+=Number(row[13])||0;
    latestDay=Math.max(latestDay,Number(row[2])||0);
    var entity=mantulDriveCode_(row[8]);
    if(entity)entities[entity]=(entities[entity]||0)+1;
  });
  return {year:y,month:m,rows:count,value:value,qty:qty,latestDay:latestDay,entities:entities};
}

function mantulImportStableSignature_(value) {
  var s=typeof value==='string'?value:JSON.stringify(value);
  var h=2166136261;
  for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
  return ('00000000'+(h>>>0).toString(16)).slice(-8);
}

function mantulImportBuildGate_(previewResult) {
  var blockers=[],warnings=[];
  if(!previewResult||!previewResult.ok)blockers.push({code:'SOURCE_PREVIEW_NOT_COMPLETE'});
  (previewResult&&previewResult.previews||[]).forEach(function(p){
    if(p.accessible===false||p.parseOk===false){
      var unreadable={code:'SOURCE_NOT_READABLE',sourceKey:p.sourceKey,error:p.error||''};
      (p.kind==='stock'?warnings:blockers).push(p.kind==='stock'?{code:'STOCK_SOURCE_SKIPPED',sourceKey:p.sourceKey,error:p.error||''}:unreadable);
    }
    Object.keys(p.issueCounts||{}).forEach(function(code){
      var count=p.issueCounts[code]||0;
      if(!count)return;
      // The monthly source snapshot is authoritative for the month being replaced.
      // These conditions remain visible in the batch report but do not prevent
      // importing valid source rows or replacing obsolete RAW rows.
      var soft=(code==='UNMAPPED_CUSTOMER'||code==='SOURCE_LINE_ID_FALLBACK'||
        code==='EXACT_DUPLICATE_SOURCE_ROW'||code==='NON_TENDER_EXACT_DUPLICATE_SOURCE_ROW'||
        code==='NORMALIZED_STAGING_COLLISION'||(p.kind==='stock'&&code==='UNKNOWN_STOCK_SKU'));
      var item={code:soft?'SOURCE_REVIEW_'+code:'SOURCE_ISSUE_'+code,sourceKey:p.sourceKey,count:count};
      (soft?warnings:blockers).push(item);
    });
    (p.assumptions||[]).forEach(function(note){warnings.push({code:'SOURCE_ASSUMPTION',sourceKey:p.sourceKey,note:note});});
    (p.reconciliation||[]).forEach(function(x){
      var m=x.metrics||{};
      if(m.rawOnly>0)warnings.push({code:'SNAPSHOT_REMOVES_OLD_RAW_ROWS',sourceKey:p.sourceKey,partition:x.partition,count:m.rawOnly});
      if(m.customerKeyMismatchCandidates>0)warnings.push({code:'SOURCE_CUSTOMER_CODE_REPLACES_OLD_CODE',sourceKey:p.sourceKey,partition:x.partition,count:m.customerKeyMismatchCandidates});
      if(m.cartonMismatchRows>0)warnings.push({code:'CARTON_RECALCULATED_FROM_CURRENT_SKU_UOM',sourceKey:p.sourceKey,partition:x.partition,count:m.cartonMismatchRows});
    });
  });
  if((previewResult&&previewResult.sourcePrecedenceWarnings||[]).length)
    blockers.push({code:'SOURCE_PRECEDENCE_REQUIRES_EXPLICIT_RESOLUTION',warnings:previewResult.sourcePrecedenceWarnings});
  return {publishGatePassed:blockers.length===0,blockers:blockers,warnings:warnings};
}

/**
 * Reads the sources, rechecks metadata, then stores a durable batch snapshot.
 * Only JSON manifest/shard files are written to the configured Drive folder.
 * It does not create control sheets or publish sales.
 */
/**
 * Compare a staged Drive source revision with the current file.
 * Binary Drive files expose md5Checksum: when present on both snapshots it is
 * the content identity, so metadata-only modifiedTime changes must not block.
 * Native Google files may omit MD5; for those, modifiedTime is the fallback.
 * If only one side has an MD5, fail closed rather than silently downgrade.
 */
function mantulImportSourceRevisionMatches_(staged,current) {
  if(!staged||!current)return false;
  var stagedMd5=String(staged.md5Checksum||'').trim();
  var currentMd5=String(current.md5Checksum||'').trim();
  if(stagedMd5||currentMd5)return !!stagedMd5&&!!currentMd5&&stagedMd5===currentMd5;
  return String(staged.modifiedTime||'')===String(current.modifiedTime||'');
}


/** External durable batch storage. No import-control sheets are created. */
var MANTUL_IMPORT_STORE_PREFIX_='MANTUL_DRIVE_IMPORT_V2_';
function mantulImportStoreFolder_(){
 var id=mantulDriveSourceFolderId_();
 if(!id)throw new Error('MANTUL_SOURCE_FOLDER_ID belum dikonfigurasi; folder penyimpanan batch wajib ditetapkan.');
 return DriveApp.getFolderById(id);
}
function mantulImportStoreWriteJson_(name,obj){
 var folder=mantulImportStoreFolder_(),it=folder.getFilesByName(name),file;
 var body=JSON.stringify(obj);
 if(it.hasNext()){
  file=it.next();
  file.setContent(body);
  while(it.hasNext())it.next().setTrashed(true);
 }else{
  file=folder.createFile(name,body,MimeType.PLAIN_TEXT);
 }
 return {id:file.getId(),name:name,size:body.length};
}
function mantulImportStoreReadJson_(name){
 var it=mantulImportStoreFolder_().getFilesByName(name);
 if(!it.hasNext())throw new Error('IMPORT_STORE_FILE_NOT_FOUND: '+name);
 var file=it.next();return JSON.parse(file.getBlob().getDataAsString('UTF-8'));
}
function mantulImportStoreBatchName_(id){return MANTUL_IMPORT_STORE_PREFIX_+'BATCH_'+id+'.json';}
function mantulImportStoreShardName_(id,n){return MANTUL_IMPORT_STORE_PREFIX_+'ROWS_'+id+'_'+('00000'+n).slice(-5)+'.json';}
function mantulImportStoreSaveBatch_(batch){
 mantulImportStoreWriteJson_(mantulImportStoreBatchName_(batch.batchId),batch);
}
function mantulImportStoreReadBatch_(id){return mantulImportStoreReadJson_(mantulImportStoreBatchName_(id));}
function mantulImportStoreListBatchIds_(){
 var it=mantulImportStoreFolder_().getFiles(),ids=[];
 while(it.hasNext()){var n=it.next().getName(),m=n.match(/^MANTUL_DRIVE_IMPORT_V2_BATCH_(MNT-[^.]*)\.json$/);if(m)ids.push(m[1]);}
 return ids;
}

function stageMantulDriveSourceImport(sourceKeys,targetPeriodInput) {
 var keys=Array.isArray(sourceKeys)&&sourceKeys.length?sourceKeys:
   (targetPeriodInput?mantulImportSourceKeysForPeriod_(targetPeriodInput.year,targetPeriodInput.month,targetPeriodInput.mode):mantulImportDefaultSourceKeys_());
 mantulImportAssertSourceSelection_(keys);
 var targetPeriod=targetPeriodInput?
   mantulImportTargetPeriodForSources_(keys,targetPeriodInput.year,targetPeriodInput.month):
   mantulImportTargetPeriodForSources_(keys);
 var preview=previewMantulDriveSourceImport(keys,true);
 if(!preview.ok)throw new Error('Staging dibatalkan: '+JSON.stringify(preview.sourceErrors||[]));
 var batchId='MNT-'+Utilities.getUuid(),createdAt=new Date().toISOString(),rows=[],summaries=[];
 keys.forEach(function(key){
  var cfg=MANTUL_DRIVE_SOURCE_REGISTRY_[key],p=(preview.previews||[]).filter(function(x){return x.sourceKey===key;})[0];
  if(!p||p.accessible===false||p.parseOk===false){if(cfg.kind==='sales')throw new Error('SOURCE_NOT_READABLE: '+key+' '+(p&&p.error||''));return;}
  var fileId=mantulDriveSourceFileId_(key),meta=Drive.Files.get(fileId,{fields:'id,md5Checksum,modifiedTime',supportsAllDrives:true});
  if(String(p.fileId||'')!==String(fileId)||!mantulImportSourceRevisionMatches_({md5Checksum:p.md5Checksum,modifiedTime:p.modifiedTime},{md5Checksum:meta.md5Checksum,modifiedTime:meta.modifiedTime}))
   throw new Error('Sumber berubah setelah preview: '+key+'. Preview ulang.');
  if(!Array.isArray(p._parsedRows))throw new Error('Parsed rows tidak tersedia: '+key);
  var periodSummary=cfg.kind==='sales'&&targetPeriod?
    mantulImportSummarizePeriodRows_(p._parsedRows,targetPeriod.year,targetPeriod.month):null;
  if(cfg.kind==='sales'){
   var ids=p._lineIdentities||[],stableOccurrences={};
   if(ids.length!==p._parsedRows.length)throw new Error('LINE_IDENTITY_COUNT_MISMATCH: '+key);
   p._parsedRows.forEach(function(row,i){
    var identity=ids[i],stableKey='';
    if(identity.identityQuality==='DOCUMENT_COMPOSITE'&&identity.documentNo){
      var stableBase=[key,mantulDriveCode_(identity.sourceEntityRef),mantulDriveCode_(identity.documentNo),
        mantulDriveCode_(identity.sourceItemRef)].join('|');
      stableOccurrences[stableBase]=(stableOccurrences[stableBase]||0)+1;
      stableKey=stableBase+'|'+stableOccurrences[stableBase];
    }
    rows.push({sourceKey:key,fileId:fileId,md5:meta.md5Checksum||'',modifiedTime:meta.modifiedTime||'',
      lineKey:identity.sourceLineKey,stableKey:stableKey,identityQuality:identity.identityQuality,
      sourceRow:identity.sourceRowNumber,signature:mantulImportStableSignature_(row),data:row});
   });
  }
  summaries.push({sourceKey:key,kind:cfg.kind,rows:p._parsedRows.length,fileId:fileId,md5Checksum:meta.md5Checksum||'',
    modifiedTime:meta.modifiedTime||'',issueCounts:p.issueCounts||{},
    targetPeriodRows:periodSummary?periodSummary.rows:null,
    targetPeriodValue:periodSummary?periodSummary.value:null,
    targetPeriodQty:periodSummary?periodSummary.qty:null,
    targetPeriodLatestDay:periodSummary?periodSummary.latestDay:null,
    targetPeriodEntities:periodSummary?periodSummary.entities:{},
    assumptions:p.assumptions||[]});
 });
 if(!rows.length)throw new Error('EMPTY_SALES_SNAPSHOT');
 if(targetPeriod){
  summaries.forEach(function(summary){
   if(summary.kind!=='sales')return;
   var current=rows.filter(function(r){return r.sourceKey===summary.sourceKey;});
   var prior=mantulImportFindPublishedSourceBaseline_(targetPeriod.year,targetPeriod.month,summary.sourceKey);
   var previous=prior?mantulImportReadBatchLineRecords_(prior).filter(function(r){return r.sourceKey===summary.sourceKey;}):[];
   summary.reconciliation=mantulImportBuildLineReconciliation_(current,previous,!!prior);
   summary.reconciliation.duplicateRows=Number(summary.issueCounts.EXACT_DUPLICATE_SOURCE_ROW)||0;
  });
 }
 var gate=mantulImportBuildGate_(preview);
 summaries.forEach(function(summary){
  var rec=summary.reconciliation;
  if(!rec||!rec.baselineFound)return;
  if(rec.missingRows>0)gate.warnings.push({code:'SOURCE_LINES_MISSING_FROM_CURRENT_SNAPSHOT',sourceKey:summary.sourceKey,count:rec.missingRows});
  if(rec.changedRows>0)gate.warnings.push({code:'SOURCE_LINES_CHANGED_SINCE_LAST_PUBLISH',sourceKey:summary.sourceKey,count:rec.changedRows});
  if(rec.newRows>0)gate.warnings.push({code:'SOURCE_LINES_NEW_SINCE_LAST_PUBLISH',sourceKey:summary.sourceKey,count:rec.newRows});
  if(rec.unreliableIdentityRows>0||rec.previousUnreliableIdentityRows>0)
   gate.warnings.push({code:'SOURCE_LINE_RECONCILIATION_INCOMPLETE_IDENTITY',sourceKey:summary.sourceKey,
    currentRows:rec.unreliableIdentityRows,previousRows:rec.previousUnreliableIdentityRows});
 });
 if(targetPeriod){
  summaries.forEach(function(source){
   if(source.kind!=='sales')return;
   if(!(Number(source.targetPeriodRows)>0))gate.blockers.push({
    code:'SOURCE_MISSING_TARGET_PERIOD_ROWS',sourceKey:source.sourceKey,
    period:targetPeriod.year+'-'+targetPeriod.month,sourceRows:source.rows
   });
  });
  gate.publishGatePassed=gate.blockers.length===0;
 }
 var shardSize=400,shards=[];
 for(var i=0;i<rows.length;i+=shardSize){
  var part=rows.slice(i,i+shardSize),name=mantulImportStoreShardName_(batchId,shards.length);
  mantulImportStoreWriteJson_(name,part);shards.push({name:name,rows:part.length});
 }
 var batch={batchId:batchId,createdAt:createdAt,status:gate.publishGatePassed?'STAGED_AWAITING_OWNER_APPROVAL':'STAGED_BLOCKED',
  sourceKeys:keys,targetPeriod:targetPeriod,sourceSummary:summaries,blockers:gate.blockers,warnings:gate.warnings,
  stagedSalesRows:rows.length,stagedStockRows:0,shards:shards,storage:'GOOGLE_DRIVE_JSON_SHARDS',
  note:'Drive staging complete. Production sheets untouched.'};
 mantulImportStoreSaveBatch_(batch);
 return {ok:true,batchId:batchId,status:batch.status,targetPeriod:targetPeriod,sourceSummaries:summaries,stagedSalesRows:rows.length,
  stagedStockRows:0,gate:gate,storage:batch.storage,shards:shards.length,productionSheetsWritten:[],
  controlSheetsWritten:[],note:'Batch tersimpan sebagai JSON shards di folder Drive sumber; tidak membuat sheet kontrol.'};
}

/** Read-only view of a staged batch and its publish blockers. */
function inspectMantulDriveImportBatch(batchId) {
 var b=mantulImportStoreReadBatch_(batchId);
 return {batchId:b.batchId,createdAt:b.createdAt,status:b.status,sourceKeys:b.sourceKeys,targetPeriod:b.targetPeriod||null,
  sourceSummary:b.sourceSummary,blockers:b.blockers||[],warnings:b.warnings||[],
  stagedSalesRows:b.stagedSalesRows,stagedStockRows:0,note:b.note,storage:b.storage,publishImplemented:true};
}

/**
 * Records the explicit owner approval for a staged snapshot with no hard blockers.
 * The approved batch can then be published through the rollback-capable monthly
 * import pipeline; review warnings remain attached to the batch.
 */
function approveMantulDriveImportBatch(batchId,approvalNote) {
  var batch=inspectMantulDriveImportBatch(batchId);
  if(!approvalNote||!String(approvalNote).trim())throw new Error('Catatan persetujuan owner wajib diisi.');
  if(batch.status!=='STAGED_AWAITING_OWNER_APPROVAL')throw new Error('Batch tidak berada pada status STAGED_AWAITING_OWNER_APPROVAL.');
  if(batch.blockers.length)throw new Error('Batch masih memiliki '+batch.blockers.length+' blocker. Tidak dapat disetujui.');
  var note='OWNER APPROVED: '+String(approvalNote).trim()+' | Review warnings: '+batch.warnings.length;
  mantulImportTransitionBatchStatus_(batchId,'STAGED_AWAITING_OWNER_APPROVAL','APPROVED',note);
  return {ok:true,batchId:batchId,status:'APPROVED',warnings:batch.warnings,
    note:'Persetujuan tercatat. Publish akan mengganti snapshot bulan penuh dari sumber terpilih.'};
}

/** Stable P1 aggregate key: the eleven business dimensions, excluding VAL/TARGET/BE. */
function mantulImportP1Key_(row) {
  var values=(row||[]).slice(0,10).concat([(row||[])[11]]);
  return JSON.stringify(values.map(function(v){
    return typeof v==='string'?mantulDriveNorm_(v):String(v==null?'':v);
  }));
}

/**
 * Build one month of P1_FACT from authoritative staged RAW rows.
 * TARGET and BE are carried forward only on an exact 11-dimension match;
 * new aggregate keys start blank rather than inheriting another customer's target.
 */
function mantulImportBuildP1MonthRows_(rawRows,existingP1Rows,year,month) {
  var y=Number(year),m=mantulDriveMonthCode_(month),monthLabel=m,groups={},prior={};
  for(var mi=0;mi<MANTUL_DRIVE_MONTHS_.length;mi++)if(mantulDriveMonthCode_(MANTUL_DRIVE_MONTHS_[mi])===m){monthLabel=MANTUL_DRIVE_MONTHS_[mi];break;}
  (existingP1Rows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==14)throw new Error('P1_EXISTING_ROW_WIDTH_INVALID pada baris '+(index+1)+'.');
    if(Number(row[0])!==y||mantulDriveMonthCode_(row[1])!==m)return;
    var key=mantulImportP1Key_(row),target=row[12],be=row[13];
    if(prior[key]&&(String(prior[key].target)!==String(target)||String(prior[key].be)!==String(be)))
      throw new Error('P1_TARGET_BE_AMBIGUOUS: key agregat memiliki lebih dari satu pasangan TARGET/BE.');
    prior[key]={target:target,be:be};
  });
  (rawRows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==25)throw new Error('P1_RAW_ROW_WIDTH_INVALID pada baris '+(index+1)+'. Wajib 25 kolom A:Y.');
    if(Number(row[0])!==y||mantulDriveMonthCode_(row[1])!==m)
      throw new Error('P1_RAW_PERIOD_MISMATCH pada baris '+(index+1)+'.');
    var p1=[row[0],monthLabel,row[8],row[5],row[6],row[19],row[21],row[16],row[22],row[23],Number(row[12])||0,row[14]];
    var key=mantulImportP1Key_(p1);
    if(!groups[key])groups[key]=p1;
    else groups[key][10]+=Number(row[12])||0;
  });
  return Object.keys(groups).sort().map(function(key){
    var row=groups[key],old=prior[key]||{};
    return row.concat([old.target===undefined?'':old.target,old.be===undefined?'':old.be]);
  });
}

function mantulImportTransitionBatchStatus_(batchId,expectedStatus,nextStatus,note) {
 var lock=LockService.getScriptLock();lock.waitLock(30000);
 try{var b=mantulImportStoreReadBatch_(batchId);
  if(b.status!==expectedStatus)throw new Error('BATCH_STATE_CONFLICT: expected '+expectedStatus+', found '+b.status+'.');
  b.status=nextStatus;if(note!==undefined)b.note=String(note);mantulImportStoreSaveBatch_(b);
  return {batchId:batchId,previousStatus:expectedStatus,status:nextStatus};
 }finally{lock.releaseLock();}
}

function mantulImportSetBatchStatus_(batchId,status,note) {
 var b=mantulImportStoreReadBatch_(batchId);b.status=status;if(note!==undefined)b.note=String(note);mantulImportStoreSaveBatch_(b);return status;
}

function mantulImportReadBatchSalesRows_(batch) {
 var b=mantulImportStoreReadBatch_(batch.batchId),rows=[];
 (b.shards||[]).forEach(function(sh){var part=mantulImportStoreReadJson_(sh.name);
  if(part.length!==sh.rows)throw new Error('STAGING_SHARD_ROW_COUNT_MISMATCH: '+sh.name);
  part.forEach(function(x){if(b.sourceKeys.indexOf(x.sourceKey)<0)throw new Error('STAGING_SOURCE_KEY_NOT_IN_BATCH: '+x.sourceKey);rows.push(x.data);});
 });
 if(rows.length!==b.stagedSalesRows)throw new Error('STAGING_ROW_COUNT_MISMATCH: expected '+b.stagedSalesRows+', found '+rows.length+'.');
 return rows;
}

/**
 * Publish one complete month through the existing rollback-capable monthly
 * importer. It replaces P1_FACT + RAW_DATA_SALES month blocks, then invokes the
 * existing dashboard refresh pipeline. No direct ad-hoc sheet mutation here.
 */
function publishMantulDriveImportBatch(batchId) {
  var batch=inspectMantulDriveImportBatch(batchId);
  if(batch.status!=='APPROVED')throw new Error('PUBLISH_BLOCKED: batch harus berstatus APPROVED; status saat ini '+batch.status+'.');
  if(batch.blockers.length)throw new Error('PUBLISH_BLOCKED: masih ada '+batch.blockers.length+' blocker.');
  if(!batch.targetPeriod||!Number(batch.targetPeriod.year)||!batch.targetPeriod.month)
    throw new Error('PUBLISH_BLOCKED: manifest tidak memiliki target period yang valid.');
  var year=Number(batch.targetPeriod.year),month=mantulDriveMonthCode_(batch.targetPeriod.month);
  var required=mantulImportSourceKeysForPeriod_(year,month,
    batch.sourceKeys.indexOf('EPM_MONTHLY')>=0?'MONTHLY':'DAILY');
  var actualSales=batch.sourceKeys.filter(function(key){
    return MANTUL_DRIVE_SOURCE_REGISTRY_[key]&&MANTUL_DRIVE_SOURCE_REGISTRY_[key].kind==='sales';
  }).slice().sort();
  if(JSON.stringify(actualSales)!==JSON.stringify(required.slice().sort()))
    throw new Error('PUBLISH_BLOCKED: sumber sales batch tidak sesuai kebijakan '+year+'-'+month+'.');
  if(batch.sourceKeys.indexOf('EPM_DAILY')>=0&&batch.sourceKeys.indexOf('EPM_MONTHLY')>=0)
    throw new Error('PUBLISH_BLOCKED: EPM_DAILY dan EPM_MONTHLY tidak boleh diterbitkan bersama.');
  (batch.sourceSummary||[]).forEach(function(source){
    if(source.kind==='stock'||source.skipped)return;
    if(!(Number(source.targetPeriodRows)>0))
      throw new Error('PUBLISH_BLOCKED: '+source.sourceKey+' tidak memiliki baris target 2026-NOV. Periksa isi file sumber dan stage ulang; jangan mengganti snapshot November dengan sumber periode lain.');
  });
  (batch.sourceSummary||[]).forEach(function(source){
    if(source.skipped||source.kind==='stock')return;
    if(!source.fileId)throw new Error('PUBLISH_BLOCKED: metadata File ID tidak tersimpan untuk '+source.sourceKey+'. Stage ulang batch.');
    var meta=Drive.Files.get(source.fileId,{fields:'id,md5Checksum,modifiedTime',supportsAllDrives:true});
    if(!mantulImportSourceRevisionMatches_({md5Checksum:source.md5Checksum,modifiedTime:source.modifiedTime},
       {md5Checksum:meta.md5Checksum,modifiedTime:meta.modifiedTime}))
      throw new Error('PUBLISH_BLOCKED: file sumber berubah setelah staging ('+source.sourceKey+'). Preview dan staging ulang sebelum publish.');
  });
  var allStagedRows=mantulImportReadBatchSalesRows_(batch);
  if(!allStagedRows.length)throw new Error('PUBLISH_BLOCKED: tidak ada baris sales staged.');
  var year=2026,month='NOV';
  var selected=mantulImportSelectTargetMonthRows_(allStagedRows,year,month);
  var rows=selected.rows;
  if(!rows.length)throw new Error('PUBLISH_BLOCKED: tidak ada baris November 2026 pada batch.');
  var expectedTargetRows=(batch.sourceSummary||[]).filter(function(s){return s.kind!=='stock'&&!s.skipped;})
    .reduce(function(total,s){return total+(Number(s.targetPeriodRows)||0);},0);
  if(expectedTargetRows!==rows.length)
    throw new Error('PUBLISH_BLOCKED: jumlah baris target period pada manifest ('+expectedTargetRows+') tidak sama dengan shard ('+rows.length+'). Stage ulang sebelum publish.');
  var latestTransactionDay=rows.reduce(function(max,r){return Math.max(max,Number(r[2])||0);},0);
  var ss=getDatabase_(),raw=ss.getSheetByName('RAW_DATA_SALES'),p1=ss.getSheetByName('P1_FACT');
  if(!raw||!p1)throw new Error('PUBLISH_BLOCKED: RAW_DATA_SALES/P1_FACT tidak ditemukan.');
  analyticsAssertHeaders_(p1,P1_FACT_HEADERS_);
  monthlyImportAssertHeaders_(raw,MONTHLY_RAW_HEADERS_);
  var existingP1=monthlyImportReadPeriodRows_(p1,year,month,14).rows;
  var p1Rows=mantulImportBuildP1MonthRows_(rows,existingP1,year,month);
  var existingP1Keys={};existingP1.forEach(function(r){existingP1Keys[mantulImportP1Key_(r)]=true;});
  var preservedTargetBECount=p1Rows.filter(function(r){return !!existingP1Keys[mantulImportP1Key_(r)];}).length;
  if(!p1Rows.length)throw new Error('PUBLISH_BLOCKED: hasil agregasi P1 November kosong.');
  var rawSOO=rows.filter(function(r){return mantulDriveNorm_(r[14])==='SOO';}).reduce(function(s,r){return s+(Number(r[12])||0);},0);
  var p1SOO=p1Rows.filter(function(r){return mantulDriveNorm_(r[11])==='SOO';}).reduce(function(s,r){return s+(Number(r[10])||0);},0);
  var rawSO=rows.filter(function(r){return mantulDriveNorm_(r[14])==='SO';}).reduce(function(s,r){return s+(Number(r[12])||0);},0);
  var p1SO=p1Rows.filter(function(r){return mantulDriveNorm_(r[11])==='SO';}).reduce(function(s,r){return s+(Number(r[10])||0);},0);
  function closeAmount(a,b){return Math.abs(a-b)<=Math.max(0.01,Math.abs(a)*1e-10);}
  if(!closeAmount(rawSOO,p1SOO)||!closeAmount(rawSO,p1SO))
    throw new Error('PUBLISH_BLOCKED: total VAL SO/SOO P1 hasil agregasi tidak sama dengan RAW.');
  var token=null,committed=false;
  mantulImportTransitionBatchStatus_(batchId,'APPROVED','PUBLISHING','Menyiapkan penggantian partisi November 2026 melalui monthly importer.');
  try{
    var begun=beginMonthlyDataImport({year:year,month:month,p1Total:p1Rows.length,rawTotal:rows.length,
      filename:'MANTUL DRIVE IMPORT '+batchId});
    token=begun.token;
    for(var offset=0;offset<rows.length||offset<p1Rows.length;offset+=1000){
      var rawChunk=rows.slice(offset,offset+1000),p1Chunk=p1Rows.slice(offset,offset+1000);
      if(rawChunk.length||p1Chunk.length)appendMonthlyDataImportChunk({token:token,rawChunk:rawChunk,p1Chunk:p1Chunk});
    }
    var result=finishMonthlyDataImport({token:token});
    committed=true;
    mantulImportSetBatchStatus_(batchId,'PUBLISHED_REFRESH_PENDING','RAW_DATA_SALES dan P1_FACT November berhasil diganti. Menjalankan refresh INDEX/FACT.');
    var refresh=null,refreshError='';
    try{refresh=refreshMantulDashboard();}
    catch(refreshErr){refreshError=String(refreshErr&&refreshErr.message||refreshErr);}
    var complete=!!(refresh&&refresh.ok&&refresh.status==='COMPLETE');
    mantulImportSetBatchStatus_(batchId,complete?'PUBLISHED':'PUBLISHED_REFRESH_PENDING',
      complete?'RAW/P1 terbit dan refresh INDEX/FACT COMPLETE.':
        'RAW/P1 sudah committed; refresh INDEX/FACT masih berjalan atau perlu dilanjutkan.'+(refreshError?' Error: '+refreshError:''));
    return {ok:true,batchId:batchId,status:complete?'PUBLISHED':'PUBLISHED_REFRESH_PENDING',
      year:year,month:month,latestTransactionDay:latestTransactionDay,rawRows:rows.length,p1Rows:p1Rows.length,
      p1TargetsPreserved:preservedTargetBECount,p1NewAggregateKeys:p1Rows.length-preservedTargetBECount,
      warnings:(batch.warnings||[]).concat(selected.excludedRows?[
        {code:'OUT_OF_TARGET_PERIOD_ROWS_EXCLUDED',count:selected.excludedRows,periodCounts:selected.periodCounts}
      ]:[]),excludedOutOfPeriodRows:selected.excludedRows,excludedPeriodCounts:selected.periodCounts,
      sourceSummary:batch.sourceSummary,monthlyImport:result,refresh:refresh,
      refreshError:refreshError,stockRowsStaged:batch.stagedStockRows,stockPublishStatus:'STAGED_ONLY_NOT_PUBLISHED'};
  }catch(err){
    if(!committed){
      if(token){try{abortMonthlyDataImport({token:token});}catch(abortErr){try{abortMonthlyDataImportUngated_({token:token});}catch(cleanupErr){console.error('Importer session cleanup failed: '+cleanupErr.message);}}}
      mantulImportSetBatchStatus_(batchId,'PUBLISH_FAILED',String(err.message||err));
    }else{
      mantulImportSetBatchStatus_(batchId,'PUBLISHED_REFRESH_PENDING','RAW/P1 sudah committed; refresh perlu dilanjutkan. Error: '+String(err.message||err));
    }
    throw err;
  }
}


/**
 * Read-only diagnosis of the newest staged batch that is awaiting approval.
 * Reuses its durable staging rows; does not create a new batch or write production data.
 */
function diagnoseLatestMantulDriveImportPartitionKeyFailure() {
 var ids=mantulImportStoreListBatchIds_().reverse(),candidate=null;
 for(var i=0;i<ids.length;i++){var b=mantulImportStoreReadBatch_(ids[i]);if(b.status==='STAGED_AWAITING_OWNER_APPROVAL'||b.status==='STAGED_BLOCKED'){candidate=b;break;}}
 if(!candidate)return {ok:false,status:'NO_STAGED_BATCH',message:'Belum ada batch staged di Drive.'};
 if(candidate.status!=='STAGED_AWAITING_OWNER_APPROVAL')return {ok:false,batchId:candidate.batchId,status:candidate.status,blockers:candidate.blockers||[]};
 try{return {ok:true,batchId:candidate.batchId,status:'PREVIEW_OK',plan:previewMantulDriveImportPublishPlan(candidate.batchId),writePerformed:false};}
 catch(e){return {ok:false,batchId:candidate.batchId,status:'DIAGNOSTIC_FOUND',diagnostic:String(e.message||e),writePerformed:false};}
}


/**
 * Single operator entrypoint for the authorized November 2026 sales refresh.
 * It previews/stages the fixed Drive sources, records the user's prior
 * authorization, publishes P1 + RAW, and invokes the dashboard read-model refresh.
 * It never deploys the web app and never publishes stock rows.
 */
function runMantulDrivePeriodImport(year,month,mode) {
 var y=Number(year),m=mantulDriveMonthCode_(month);
 var keys=mantulImportSourceKeysForPeriod_(y,m,mode);
 var selectedMode=keys.indexOf('EPM_MONTHLY')>=0?'MONTHLY':'DAILY';
 var staged=stageMantulDriveSourceImport(keys,{year:y,month:m,mode:selectedMode});
 if(!staged||!staged.ok)throw new Error('DRIVE_IMPORT_STAGE_FAILED');
 if(staged.status!=='STAGED_AWAITING_OWNER_APPROVAL'){
  var blocked=inspectMantulDriveImportBatch(staged.batchId);
  return {ok:false,status:staged.status,batchId:staged.batchId,targetPeriod:{year:y,month:m,mode:selectedMode},
    blockers:blocked.blockers,warnings:blocked.warnings,sourceCoverage:blocked.sourceSummary,productionSheetsWritten:[]};
 }
 var plan=previewMantulDriveImportPublishPlan(staged.batchId);
 return {ok:true,status:'PREVIEW_READY_AWAITING_EXPLICIT_APPROVAL',batchId:staged.batchId,
  targetPeriod:{year:y,month:m,mode:selectedMode},staged:staged,plan:plan,
  reconciliation:staged.sourceSummaries.map(function(s){return {sourceKey:s.sourceKey,reconciliation:s.reconciliation||null};}),
  productionSheetsWritten:[],writePerformed:false,
  nextStep:'Review source coverage, reconciliation and replacement delta. Then explicitly call approveMantulDriveImportBatch(batchId,note), followed by publishMantulDriveImportBatch(batchId).'};
}

/** Backward-compatible November closing entrypoint. */
function runMantulDriveNovember2026Import() {
 return runMantulDrivePeriodImport(2026,'NOV','MONTHLY');
}


/**
 * Build a deterministic replacement plan for the exact entity-period partitions
 * represented by a staged sales snapshot. Rows outside those partitions survive
 * byte-for-byte (same cell values and order). This is a pure planner: no sheet
 * writes, no P1_FACT changes, and no derived-fact refresh.
 */
function mantulImportIsMissingPartitionValue_(value) {
  // Numeric zero is a valid explicit SUB_DIST sentinel in MAPPING TEAM
  // (for example DB MBO SOO / GMP routes); only blank cells are missing.
  return value===null||value===undefined||(typeof value==='string'&&value.trim()==='');
}

function mantulImportBuildPartitionReplacementPlan_(rawRows,stagedRows) {
  var partitions={},staged=[],preserved=[],removed=0;
  (stagedRows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==MANTUL_DRIVE_RAW_HEADERS_.length)
      throw new Error('STAGED_ROW_WIDTH_INVALID pada baris '+(index+1)+'. Wajib tepat '+MANTUL_DRIVE_RAW_HEADERS_.length+' kolom A:Y.');
    if(!row[0]||!row[1]||mantulImportIsMissingPartitionValue_(row[8])||mantulImportIsMissingPartitionValue_(row[14])||mantulImportIsMissingPartitionValue_(row[15]))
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
 * Select only the explicit target month from a multi-period source staging batch.
 * Rows from other valid periods remain in the durable staging/ledger but are
 * excluded from this month's replacement and reported to the operator.
 */
function mantulImportSelectTargetMonthRows_(rows,year,month) {
  var y=Number(year),m=mantulDriveMonthCode_(month),selected=[],excluded=0,periodCounts={};
  (rows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==25)
      throw new Error('STAGED_ROW_WIDTH_INVALID pada baris '+(index+1)+'. Wajib tepat 25 kolom A:Y.');
    var rowYear=Number(row[0]),rowMonth=mantulDriveMonthCode_(row[1]);
    if(!isFinite(rowYear)||rowYear<2000||!rowMonth||
       MANTUL_DRIVE_MONTHS_.map(mantulDriveMonthCode_).indexOf(rowMonth)<0)
      throw new Error('STAGED_ROW_PERIOD_INVALID pada baris '+(index+1)+'. YEAR/MONTH tidak valid.');
    var key=String(rowYear)+'|'+rowMonth;
    periodCounts[key]=(periodCounts[key]||0)+1;
    if(rowYear===y&&rowMonth===m)selected.push(row.slice());
    else excluded++;
  });
  return {year:y,month:m,rows:selected,excludedRows:excluded,periodCounts:periodCounts};
}

function mantulImportBuildMonthReplacementPlan_(rawRows,stagedRows,year,month) {
  var y=Number(year),m=mantulDriveMonthCode_(month),staged=[],preserved=[],removed=0,partitions={};
  (stagedRows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==25)throw new Error('STAGED_ROW_WIDTH_INVALID pada baris '+(index+1)+'. Wajib tepat 25 kolom A:Y.');
    if(Number(row[0])!==y||mantulDriveMonthCode_(row[1])!==m)
      throw new Error('STAGED_ROW_PERIOD_MISMATCH pada baris '+(index+1)+'.');
    if(mantulImportIsMissingPartitionValue_(row[8])||mantulImportIsMissingPartitionValue_(row[14])||mantulImportIsMissingPartitionValue_(row[15]))throw new Error('STAGED_ROW_PARTITION_KEY_INCOMPLETE pada baris '+(index+1)+'.');
    partitions[mantulDriveSalesTargetKey_(row)]=true;staged.push(row.slice());
  });
  if(!staged.length)throw new Error('EMPTY_STAGED_SALES_SNAPSHOT: tidak ada baris untuk bulan yang akan diganti.');
  (rawRows||[]).forEach(function(row,index){
    if(!Array.isArray(row)||row.length!==25)throw new Error('RAW_ROW_WIDTH_INVALID pada baris '+(index+1)+'. Wajib tepat 25 kolom A:Y.');
    if(Number(row[0])===y&&mantulDriveMonthCode_(row[1])===m)removed++;
    else preserved.push(row.slice());
  });
  return {ok:true,mode:'FULL_MONTH_SNAPSHOT_REPLACEMENT',year:y,month:m,
    partitionCount:Object.keys(partitions).length,stagedRows:staged.length,
    rawRowsRemoved:removed,rawRowsPreserved:preserved.length,
    plannedRawRows:preserved.length+staged.length,rows:preserved.concat(staged)};
}

/**
 * Read-only operational preview of the exact full-month RAW replacement delta.
 * Every existing row in the snapshot month is replaced, including old partitions
 * that have zero rows in the new source snapshot. All other months are retained.
 */
function previewMantulDriveImportPublishPlan(batchId) {
 var batch=inspectMantulDriveImportBatch(batchId);
 if(batch.status!=='STAGED_AWAITING_OWNER_APPROVAL')throw new Error('PUBLISH PLAN BLOCKED: batch belum siap approval.');
 if(batch.blockers.length)throw new Error('PUBLISH PLAN BLOCKED: '+batch.blockers.length+' blocker.');
 if(!batch.targetPeriod)throw new Error('PUBLISH PLAN BLOCKED: target period manifest tidak tersedia.');
 var staged=mantulImportReadBatchSalesRows_(batch),year=Number(batch.targetPeriod.year),month=mantulDriveMonthCode_(batch.targetPeriod.month);
 var selected=mantulImportSelectTargetMonthRows_(staged,year,month);
 if(!selected.rows.length)throw new Error('EMPTY_TARGET_MONTH_SNAPSHOT: tidak ada baris November 2026.');
 var ss=getDatabase_(),raw=ss.getSheetByName('RAW_DATA_SALES');
 if(!raw)throw new Error('RAW_DATA_SALES tidak ditemukan.');
 var last=mantulRawLastDataRow_(raw),rawValues=last<2?[]:raw.getRange(2,1,last-1,25).getValues();
 var plan=mantulImportBuildMonthReplacementPlan_(rawValues,selected.rows,year,month),parts={};
 selected.rows.forEach(function(r){var k=mantulDriveSalesTargetKey_(r);if(!parts[k])parts[k]={partition:k,stagedRows:0,value:0,qty:0};parts[k].stagedRows++;parts[k].value+=Number(r[12])||0;parts[k].qty+=Number(r[13])||0;});
 return {ok:true,readOnly:true,batchId:batchId,sourceKeys:batch.sourceKeys,year:year,month:month,
  targetPeriod:batch.targetPeriod||{year:year,month:month},
  sourceCoverage:(batch.sourceSummary||[]).filter(function(s){return s.kind==='sales';}).map(function(s){return {
    sourceKey:s.sourceKey,rows:s.rows,targetPeriodRows:s.targetPeriodRows,targetPeriodValue:s.targetPeriodValue,
    targetPeriodQty:s.targetPeriodQty,targetPeriodLatestDay:s.targetPeriodLatestDay,targetPeriodEntities:s.targetPeriodEntities||{}
  };}),
  mode:plan.mode,partitionCount:plan.partitionCount,partitions:Object.keys(parts).sort().map(function(k){return parts[k];}),
  stagedRows:plan.stagedRows,batchStagedRows:batch.stagedSalesRows,excludedOutOfPeriodRows:selected.excludedRows,
  excludedPeriodCounts:selected.periodCounts,rawRowsRemoved:plan.rawRowsRemoved,rawRowsPreserved:plan.rawRowsPreserved,
  plannedRawRows:plan.plannedRawRows,productionSheetsWritten:[],plannedProductionSheets:['RAW_DATA_SALES','P1_FACT'],
  p1TargetBEPreservedOnExactAggregateKey:true,p1FactRebuiltOnPublish:true,derivedFactsRefreshed:false,
  refreshScheduledOnPublish:true,writePerformed:false,
  warning:'Read-only plan. Approval required before publish.'};
}

/**
 * Zero-argument Apps Script menu entrypoint for publishing the already-approved
 * November 2026 batch. This reuses the durable batch; it does not stage, approve,
 * or create a new batch. The publisher itself verifies APPROVED status and the
 * current source content revisions before touching RAW_DATA_SALES/P1_FACT.
 */
/** Legacy helper for a batch created by the retired sheet-backed staging flow. */
function publishExistingNovember2026Batch() {
  throw new Error('LEGACY_BATCH_ENTRYPOINT_DISABLED: batch ID lama berasal dari workflow staging sebelumnya. Buat preview baru melalui runMantulDriveNovember2026Import(); jangan publish batch lama.');
}
