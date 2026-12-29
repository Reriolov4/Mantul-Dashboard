/**
 * MANTUL ROLLING TWO-MONTH REBUILD
 * RAW_DATA_SALES is authoritative. Replaces the latest two contiguous RAW
 * month partitions in P2_EVENT_INDEX, P2_OUTLET_FACT and P34_EVENT_FACT.
 * No comparison is made with prior-period totals; only source-to-output
 * reconciliation is enforced. P1_FACT is not touched.
 */

function mantulRollingPeriod_(year, month) {
  const y = String(Number(year) || year || '').trim();
  const m = page2Month_(month);
  return y && m ? y + '-' + String(PAGE2_MONTHS_.indexOf(m) + 1).padStart(2, '0') : '';
}

function mantulRollingNextPeriod_(period) {
  const m = String(period || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) throw new Error('ROLLING_PERIOD_INVALID:' + period);
  let y = Number(m[1]), mo = Number(m[2]) + 1;
  if (mo > 12) { y++; mo = 1; }
  return y + '-' + String(mo).padStart(2, '0');
}

function mantulRollingClose_(a, b) {
  return Math.abs(Number(a) - Number(b)) <= Math.max(0.01, Math.abs(Number(a)) * 1e-10);
}

function mantulRollingSourceTail_(raw) {
  const last = mantulRawLastDataRow_(raw);
  if (last < 2) throw new Error('ROLLING_RAW_TOO_SHORT');
  const pairs = raw.getRange(2, 1, last - 1, 2).getValues();
  const periodAt = i => mantulRollingPeriod_(pairs[i][0], pairs[i][1]);
  const latest = periodAt(pairs.length - 1);
  if (!latest) throw new Error('ROLLING_RAW_LAST_PERIOD_INVALID');
  const previous = (function(p){const m=p.match(/^(\d{4})-(\d{2})$/);let y=Number(m[1]),mo=Number(m[2])-1;if(mo<1){y--;mo=12;}return y+'-'+String(mo).padStart(2,'0');})(latest);
  let latestStart=pairs.length-1;
  while(latestStart>0&&periodAt(latestStart-1)===latest)latestStart--;
  let start=latestStart;
  if(latestStart>0&&periodAt(latestStart-1)===previous){
    start=latestStart-1;
    while(start>0&&periodAt(start-1)===previous)start--;
  }
  for(let j=0;j<start;j++){
    const p=periodAt(j);
    if(p===previous||p===latest)throw new Error('ROLLING_RAW_TARGET_PERIOD_NOT_CONTIGUOUS:'+p);
  }
  const rows=raw.getRange(start+2,1,last-start-1,RAW_SALES_COLUMN_COUNT).getValues();
  const metrics={};metrics[previous]={rows:0,value:0,carton:0};metrics[latest]={rows:0,value:0,carton:0};
  rows.forEach(r=>{
    const p=mantulRollingPeriod_(r[0],r[1]),x=metrics[p];
    if(!x)throw new Error('ROLLING_RAW_UNEXPECTED_PERIOD:'+p);
    x.rows++;x.value+=Number(r[RAW_SALES_COL.VALUE])||0;x.carton+=Number(r[RAW_SALES_COL.CARTON])||0;
  });
  const hash=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(rows)));
  return {startRow:start+2,lastRow:last,rows:rows.length,periods:[previous,latest],
    previousPeriod:previous,latestPeriod:latest,values:rows,metrics:metrics,hash:hash};
}
function mantulRollingFindTail_(sheet, periods, label) {
  const last=sheet.getLastRow();
  if(last<2)return {startRow:2,lastRow:1,rows:0,append:true};
  const target=new Set(periods),blockSize=4000;
  let firstRow=last+1,scanEnd=last,found=false,stop=false;
  // The source and derived sheets are period-ordered. Walk backward from the
  // final row and read only the replaceable tail, not every historical month.
  while(scanEnd>=2&&!stop){
    const from=Math.max(2,scanEnd-blockSize+1);
    const pairs=sheet.getRange(from,1,scanEnd-from+1,2).getValues();
    for(let i=pairs.length-1;i>=0;i--){
      const period=mantulRollingPeriod_(pairs[i][0],pairs[i][1]);
      if(target.has(period)){
        firstRow=from+i;
        found=true;
      }else if(found){
        stop=true;
        break;
      }else{
        // The last published period is not one of the two being replaced.
        return {startRow:last+1,lastRow:last,rows:0,append:true};
      }
    }
    if(!stop&&from===2)break;
    if(!stop)scanEnd=from-1;
  }
  if(!found)return {startRow:last+1,lastRow:last,rows:0,append:true};
  const tailPairs=sheet.getRange(firstRow,1,last-firstRow+1,2).getValues();
  const foundPeriods=new Set();let prior='';
  tailPairs.forEach(pair=>{
    const period=mantulRollingPeriod_(pair[0],pair[1]);
    if(!target.has(period))throw new Error('ROLLING_TARGET_TAIL_INVALID:'+label+':'+period);
    if(prior&&prior!==period&&mantulRollingNextPeriod_(prior)!==period)
      throw new Error('ROLLING_TARGET_PERIOD_ORDER_INVALID:'+label);
    foundPeriods.add(period);prior=period;
  });
  return {startRow:firstRow,lastRow:last,rows:last-firstRow+1,append:false,foundPeriods:Array.from(foundPeriods)};
}
function mantulRollingP34Rows_(rawRows) {
  return rawRows.map(r => [r[0],r[1],r[2],r[9],r[10],r[8],r[16],r[6],r[5],r[19],
    r[21],r[14],r[18],r[17],Number(r[12])||0,Number(r[7])||0,r[24],r[15],1]);
}

function mantulRollingGroupP2_(rows) {
  const map=new Map(); let sourceRows=0,value=0;
  rows.forEach(r=>{
    const key=JSON.stringify(r.slice(0,14));
    let x=map.get(key);
    if(!x){x=r.slice(0,14).concat([0,0]);map.set(key,x);}
    x[14]+=Number(r[14])||0;x[15]+=Number(r[15])||1;
    sourceRows+=Number(r[15])||1;value+=Number(r[14])||0;
  });
  return {rows:Array.from(map.values()),metrics:{sourceRows:sourceRows,value:value}};
}

function mantulRollingGroupP34_(rows) {
  const map=new Map();let sourceRows=0,value=0,carton=0;
  rows.forEach(r=>{
    const key=JSON.stringify(r.slice(0,14).concat(r.slice(16,18)));
    let x=map.get(key);
    if(!x){x=r.slice();x[14]=0;x[15]=0;x[18]=0;map.set(key,x);}
    x[14]+=Number(r[14])||0;x[15]+=Number(r[15])||0;x[18]+=Number(r[18])||1;
    sourceRows+=Number(r[18])||1;value+=Number(r[14])||0;carton+=Number(r[15])||0;
  });
  return {rows:Array.from(map.values()),metrics:{sourceRows:sourceRows,value:value,carton:carton}};
}

function mantulRollingPeriodMetrics_(rows, valueCol, countCol, cartonCol) {
  const out={};
  rows.forEach(r=>{
    const p=mantulRollingPeriod_(r[0],r[1]);
    if(!out[p])out[p]={rows:0,sourceRows:0,value:0,carton:0};
    const x=out[p];x.rows++;x.sourceRows+=Number(r[countCol])||1;
    x.value+=Number(r[valueCol])||0;if(cartonCol!=null)x.carton+=Number(r[cartonCol])||0;
  });
  return out;
}

function mantulRollingAssertFact_(expected, actual, label, withCarton) {
  Object.keys(expected).forEach(p=>{
    const a=expected[p],b=actual[p];
    if(!b||a.sourceRows!==b.sourceRows||!mantulRollingClose_(a.value,b.value)||
      (withCarton&&!mantulRollingClose_(a.carton,b.carton)))
      throw new Error('ROLLING_RECONCILIATION_FAILED:'+label+':'+p+':'+JSON.stringify({expected:a,actual:b||null}));
  });
}

function mantulRollingWrite_(sheet, startRow, rows, width) {
  const batch=1500;
  for(let i=0;i<rows.length;i+=batch){
    const part=rows.slice(i,i+batch);
    sheet.getRange(startRow+i,1,part.length,width).setValues(part);
  }
}

function mantulRollingReplaceTail_(sheet,tail,newRows,width,saved) {
  const oldRows=tail.rows?sheet.getRange(tail.startRow,1,tail.rows,width).getValues():[];
  const oldLast=tail.lastRow;
  const snapshot={oldRows:oldRows,oldStart:tail.startRow,oldLast:oldLast,newLast:tail.startRow+newRows.length-1};
  // Register rollback data before the first mutation, including partial batch writes.
  saved.push({sheet:sheet,data:snapshot,width:width});
  const requiredLast=snapshot.newLast;
  if(requiredLast>sheet.getMaxRows()){
    const extra=requiredLast-sheet.getMaxRows();
    const allocated=sheet.getParent().getSheets().reduce((n,sh)=>n+sh.getMaxRows()*sh.getMaxColumns(),0);
    if(allocated+extra*sheet.getMaxColumns()>20000000)
      throw new Error('ROLLING_CELL_LIMIT_BLOCKED:'+sheet.getName());
    sheet.insertRowsAfter(sheet.getMaxRows(),extra);
  }
  if(newRows.length)mantulRollingWrite_(sheet,tail.startRow,newRows,width);
  if(oldRows.length>newRows.length)
    sheet.getRange(tail.startRow+newRows.length,1,oldRows.length-newRows.length,width).clearContent();
  return snapshot;
}
function mantulRollingRestoreTail_(sheet, saved, width) {
  if(saved.oldRows.length)mantulRollingWrite_(sheet,saved.oldStart,saved.oldRows,width);
  const excess=saved.newLast-saved.oldLast;
  if(excess>0)sheet.getRange(saved.oldLast+1,1,excess,width).clearContent();
}

function mantulRollingRefreshCore_(admittedLease) {
  const started=Date.now(),lock=LockService.getScriptLock();
  lock.waitLock(30000);
  const props=PropertiesService.getScriptProperties();
  const ss=getDatabase_(),raw=ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const index=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const p2=ss.getSheetByName(PAGE2_FACT_SHEET_);
  const p34=ss.getSheetByName(PAGE34_FACT_SHEET_);
  if(!raw||!index||!p2||!p34){lock.releaseLock();throw new Error('ROLLING_REQUIRED_SHEET_MISSING');}
  const propKeys=[
    'MANTUL_READ_INDEX_STATUS','MANTUL_READ_INDEX_SOURCE_ID','MANTUL_READ_INDEX_SOURCE_ROWS',
    'MANTUL_READ_INDEX_SOURCE_LASTROW','MANTUL_READ_INDEX_SOURCE_REVISION','MANTUL_READ_INDEX_VAL',
    'MANTUL_READ_INDEX_BUILT_AT','MANTUL_READ_INDEX_TAIL_START','MANTUL_READ_INDEX_TAIL_PERIOD',
    'MANTUL_READ_INDEX_TAIL_HASH','MANTUL_READ_INDEX_TAIL_VAL',
    'PAGE2_FACT_STATUS','PAGE2_FACT_SOURCE_ID','PAGE2_FACT_SOURCE_ROWS','PAGE2_FACT_WRITTEN',
    'PAGE2_FACT_SOURCE_COUNT','PAGE2_FACT_VAL','PAGE2_FACT_BUILT_AT','PAGE2_FACT_TAIL_START',
    'PAGE2_FACT_TAIL_PERIOD','PAGE2_FACT_TAIL_SOURCE_COUNT','PAGE2_FACT_TAIL_VAL',
    'PAGE34_FACT_STATUS','PAGE34_FACT_SOURCE_ID','PAGE34_FACT_SOURCE_ROWS','PAGE34_FACT_WRITTEN',
    'PAGE34_FACT_SOURCE_COUNT','PAGE34_FACT_VAL','PAGE34_FACT_CARTON','PAGE34_FACT_BUILT_AT',
    'PAGE34_FACT_TAIL_START','PAGE34_FACT_TAIL_PERIOD','PAGE34_FACT_TAIL_SOURCE_COUNT',
    'PAGE34_FACT_TAIL_VAL','PAGE34_FACT_TAIL_CARTON'
  ];
  const oldProps={};propKeys.forEach(k=>oldProps[k]=props.getProperty(k));
  let saved=[];
  try {
    validateRawDatabaseHeaders_(raw.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0]);
    const source=mantulRollingSourceTail_(raw),periods=source.periods;
    const indexHeader=index.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0].map(page2HeaderKey_);
    if(!RAW_SALES_HEADERS.every((h,i)=>indexHeader[i]===page2HeaderKey_(h)))
      throw new Error('ROLLING_INDEX_HEADER_MISMATCH');
    const p2Header=p2.getRange(1,1,1,PAGE2_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_);
    if(!PAGE2_FACT_HEADERS_.every((h,i)=>p2Header[i]===page2HeaderKey_(h)))
      throw new Error('ROLLING_P2_HEADER_MISMATCH');
    const p34Header=p34.getRange(1,1,1,PAGE34_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_);
    if(!PAGE34_FACT_HEADERS_.every((h,i)=>p34Header[i]===page2HeaderKey_(h)))
      throw new Error('ROLLING_P34_HEADER_MISMATCH');

    const indexTail=mantulRollingFindTail_(index,periods,'P2_EVENT_INDEX');
    const p2Tail=mantulRollingFindTail_(p2,periods,'P2_OUTLET_FACT');
    const p34Tail=mantulRollingFindTail_(p34,periods,'P34_EVENT_FACT');

    const rawRows=source.values;
    const p2Input=page2Read_(raw,source.startRow,source.rows);
    if(p2Input.length!==source.rows)throw new Error('ROLLING_P2_SOURCE_ROW_COUNT_MISMATCH');
    const p2Build=mantulRollingGroupP2_(p2Input);
    const p34Input=mantulRollingP34Rows_(rawRows);
    const p34Build=mantulRollingGroupP34_(p34Input);
    const sourceP34=mantulRollingPeriodMetrics_(p34Input,14,18,15);
    const groupedP34=mantulRollingPeriodMetrics_(p34Build.rows,14,18,15);
    mantulRollingAssertFact_(sourceP34,groupedP34,'P34_SOURCE_TO_GROUPED',true);
    const p2Expected={};
    rawRows.forEach((r,i)=>{
      const p=mantulRollingPeriod_(r[0],r[1]);
      if(!p2Expected[p])p2Expected[p]={sourceRows:0,value:0};
      p2Expected[p].sourceRows++;p2Expected[p].value+=Number(r[12])||0;
    });
    const p2Actual=mantulRollingPeriodMetrics_(p2Build.rows,14,15,null);
    mantulRollingAssertFact_(p2Expected,p2Actual,'P2_SOURCE_TO_GROUPED',false);

    const p2Rows=p2Build.rows,p34Rows=p34Build.rows;
    const indexMetrics=source.metrics;
    const p2Old=p2Tail.rows?p2.getRange(p2Tail.startRow,1,p2Tail.rows,PAGE2_FACT_HEADERS_.length).getValues():[];
    const p34Old=p34Tail.rows?p34.getRange(p34Tail.startRow,1,p34Tail.rows,PAGE34_FACT_HEADERS_.length).getValues():[];
    const indexOld=indexTail.rows?index.getRange(indexTail.startRow,1,indexTail.rows,RAW_SALES_COLUMN_COUNT).getValues():[];
    const p2OldMetrics=p2Old.reduce((a,r)=>{a.count+=Number(r[15])||0;a.value+=Number(r[14])||0;return a;},{count:0,value:0});
    const p34OldMetrics=p34Old.reduce((a,r)=>{a.count+=Number(r[18])||0;a.value+=Number(r[14])||0;a.carton+=Number(r[15])||0;return a;},{count:0,value:0});
    const indexOldValue=indexOld.reduce((s,r)=>s+(Number(r[12])||0),0);
    const oldIndexTotal=Number(props.getProperty('MANTUL_READ_INDEX_VAL')||0);
    const oldP2Total=Number(props.getProperty('PAGE2_FACT_VAL')||0);
    const oldP2Count=Number(props.getProperty('PAGE2_FACT_SOURCE_COUNT')||0);
    const oldP34Total=Number(props.getProperty('PAGE34_FACT_VAL')||0);
    const oldP34Count=Number(props.getProperty('PAGE34_FACT_SOURCE_COUNT')||0);
    const oldP34Carton=Number(props.getProperty('PAGE34_FACT_CARTON')||0);
    const nextIndexTotal=oldIndexTotal-indexOldValue+rawRows.reduce((s,r)=>s+(Number(r[12])||0),0);
    const nextP2Total=oldP2Total-p2OldMetrics.value+p2Build.metrics.value;
    const nextP2Count=oldP2Count-p2OldMetrics.count+p2Build.metrics.sourceRows;
    const nextP34Total=oldP34Total-p34OldMetrics.value+p34Build.metrics.value;
    const nextP34Count=oldP34Count-p34OldMetrics.count+p34Build.metrics.sourceRows;
    const nextP34Carton=oldP34Carton-p34OldMetrics.carton+p34Build.metrics.carton;
    if(!Number.isFinite(nextIndexTotal)||!Number.isFinite(nextP2Total)||!Number.isFinite(nextP34Total))
      throw new Error('ROLLING_TOTAL_METADATA_INVALID');

    props.setProperties({MANTUL_READ_INDEX_STATUS:'BUILDING',PAGE2_FACT_STATUS:'BUILDING',PAGE34_FACT_STATUS:'BUILDING'});
    mantulRollingReplaceTail_(index,indexTail,rawRows,RAW_SALES_COLUMN_COUNT,saved);
    mantulRollingReplaceTail_(p2,p2Tail,p2Rows,PAGE2_FACT_HEADERS_.length,saved);
    mantulRollingReplaceTail_(p34,p34Tail,p34Rows,PAGE34_FACT_HEADERS_.length,saved);
    SpreadsheetApp.flush();

    const indexRead=index.getRange(indexTail.startRow,1,rawRows.length,RAW_SALES_COLUMN_COUNT).getValues();
    const indexHash=Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(indexRead)));
    if(indexHash!==source.hash)throw new Error('ROLLING_INDEX_READBACK_HASH_MISMATCH');
    const p2Readback=p2.getRange(p2Tail.startRow,1,p2Rows.length,PAGE2_FACT_HEADERS_.length).getValues();
    const p2ReadMetrics=mantulRollingPeriodMetrics_(p2Readback,14,15,null);
    mantulRollingAssertFact_(p2Expected,p2ReadMetrics,'P2_WRITE_READBACK',false);
    const p34Readback=p34.getRange(p34Tail.startRow,1,p34Rows.length,PAGE34_FACT_HEADERS_.length).getValues();
    const p34ReadMetrics=mantulRollingPeriodMetrics_(p34Readback,14,18,15);
    mantulRollingAssertFact_(sourceP34,p34ReadMetrics,'P34_WRITE_READBACK',true);

    const latest=source.latestPeriod,latestIndexStart=source.startRow+
      rawRows.findIndex(r=>mantulRollingPeriod_(r[0],r[1])===latest);
    const latestP2Start=p2Tail.startRow+p2Rows.findIndex(r=>mantulRollingPeriod_(r[0],r[1])===latest);
    const latestP34Start=p34Tail.startRow+p34Rows.findIndex(r=>mantulRollingPeriod_(r[0],r[1])===latest);
    const latestP2=p2Expected[latest],latestP34=sourceP34[latest];
    const revision=mantulGetRawRevision_()||'1';
    const now=new Date().toISOString();
    props.setProperties({
      MANTUL_READ_INDEX_STATUS:'COMPLETE',MANTUL_READ_INDEX_SOURCE_ID:ss.getId(),
      MANTUL_READ_INDEX_SOURCE_ROWS:String(source.lastRow-1),
      MANTUL_READ_INDEX_SOURCE_LASTROW:String(source.lastRow),
      MANTUL_READ_INDEX_SOURCE_REVISION:revision,MANTUL_RAW_REVISION:revision,
      MANTUL_READ_INDEX_VAL:String(nextIndexTotal),MANTUL_READ_INDEX_BUILT_AT:now,
      MANTUL_READ_INDEX_TAIL_START:String(latestIndexStart),MANTUL_READ_INDEX_TAIL_PERIOD:latest,
      MANTUL_READ_INDEX_TAIL_HASH:Utilities.base64Encode(Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,JSON.stringify(index.getRange(latestIndexStart,1,
          index.getLastRow()-latestIndexStart+1,RAW_SALES_COLUMN_COUNT).getValues()))),
      MANTUL_READ_INDEX_TAIL_VAL:String(indexMetrics[latest].value),
      PAGE2_FACT_STATUS:'COMPLETE',PAGE2_FACT_SOURCE_ID:ss.getId(),
      PAGE2_FACT_SOURCE_ROWS:String(source.lastRow-1),PAGE2_FACT_WRITTEN:String(p2.getLastRow()-1),
      PAGE2_FACT_SOURCE_COUNT:String(nextP2Count),PAGE2_FACT_VAL:String(nextP2Total),
      PAGE2_FACT_BUILT_AT:now,PAGE2_FACT_TAIL_START:String(latestP2Start),
      PAGE2_FACT_TAIL_PERIOD:latest,PAGE2_FACT_TAIL_SOURCE_COUNT:String(latestP2.sourceRows),
      PAGE2_FACT_TAIL_VAL:String(latestP2.value),
      PAGE34_FACT_STATUS:'COMPLETE',PAGE34_FACT_SOURCE_ID:ss.getId(),
      PAGE34_FACT_SOURCE_ROWS:String(source.lastRow-1),PAGE34_FACT_WRITTEN:String(p34.getLastRow()-1),
      PAGE34_FACT_SOURCE_COUNT:String(nextP34Count),PAGE34_FACT_VAL:String(nextP34Total),
      PAGE34_FACT_CARTON:String(nextP34Carton),PAGE34_FACT_BUILT_AT:now,
      PAGE34_FACT_TAIL_START:String(latestP34Start),PAGE34_FACT_TAIL_PERIOD:latest,
      PAGE34_FACT_TAIL_SOURCE_COUNT:String(latestP34.sourceRows),
      PAGE34_FACT_TAIL_VAL:String(latestP34.value),PAGE34_FACT_TAIL_CARTON:String(latestP34.carton)
    });
    cacheDashboardData_();
    const result={ok:true,status:'COMPLETE',strategy:'ROLLING_TWO_MONTH_RAW_AUTHORITATIVE',
      rebuiltPeriods:periods,rawRows:rawRows.length,indexRows:rawRows.length,
      p2FactRows:p2Rows.length,p34FactRows:p34Rows.length,
      sourceMetrics:source.metrics,p2Metrics:p2Build.metrics,p34Metrics:p34Build.metrics,
      elapsedMs:Date.now()-started};
    Logger.log('MANTUL ROLLING TWO-MONTH REFRESH: '+JSON.stringify(result));
    return result;
  } catch(err) {
    let rollback='NOT_NEEDED';
    if(saved.length){
      try{
        for(let i=saved.length-1;i>=0;i--)
          mantulRollingRestoreTail_(saved[i].sheet,saved[i].data,saved[i].width);
        SpreadsheetApp.flush();rollback='RESTORED';
      }catch(restoreErr){rollback='FAILED:'+String(restoreErr&&restoreErr.message||restoreErr);}
    }
    propKeys.forEach(k=>{
      if(oldProps[k]===null||oldProps[k]===undefined)props.deleteProperty(k);
      else props.setProperty(k,oldProps[k]);
    });
    if(rollback.indexOf('FAILED:')===0)props.setProperties({MANTUL_READ_INDEX_STATUS:'STALE',PAGE2_FACT_STATUS:'STALE',PAGE34_FACT_STATUS:'STALE'});
    throw new Error('MANTUL_ROLLING_TWO_MONTH_FAILED:'+String(err&&err.message||err)+'; rollback='+rollback);
  } finally {
    lock.releaseLock();
  }
}

function auditMantulRollingTwoMonthReadOnly() {
  const ss=getDatabase_(),raw=ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const gate=mantulGateStatus_();
  const report={ok:false,readOnly:true,safeToRun:false,gate:gate};
  if(!raw){report.reason='RAW_DATA_SALES_MISSING';Logger.log(JSON.stringify(report));return report;}
  validateRawDatabaseHeaders_(raw.getRange(1,1,1,RAW_SALES_COLUMN_COUNT).getDisplayValues()[0]);
  const tail=mantulRollingSourceTail_(raw);
  const sheets=[MANTUL_READ_INDEX_SHEET_,PAGE2_FACT_SHEET_,PAGE34_FACT_SHEET_];
  const headers=[
    RAW_SALES_HEADERS,PAGE2_FACT_HEADERS_,PAGE34_FACT_HEADERS_
  ];
  const tailPeriods=tail.periods;
  const targets={};
  sheets.forEach((name,i)=>{
    const sh=ss.getSheetByName(name);
    const actual=sh&&sh.getLastColumn()>=headers[i].length?
      sh.getRange(1,1,1,headers[i].length).getDisplayValues()[0].map(page2HeaderKey_):[];
    let tailOk=false,tail=null,tailError='';
    if(sh&&headers[i].every((h,j)=>actual[j]===page2HeaderKey_(h))){
      try{tail=mantulRollingFindTail_(sh,tailPeriods,name);tailOk=true;}
      catch(e){tailError=String(e&&e.message||e);}
    }
    targets[name]={exists:!!sh,headerOk:headers[i].every((h,j)=>actual[j]===page2HeaderKey_(h)),
      lastRow:sh?sh.getLastRow():0,tailOk:tailOk,tail:tail,tailError:tailError};
  });
  const allocated=ss.getSheets().reduce((n,sh)=>n+sh.getMaxRows()*sh.getMaxColumns(),0);
  report.ok=Object.keys(targets).every(k=>targets[k].exists&&targets[k].headerOk);
  report.source={sheet:RAW_DATA_SHEET_NAME,rows:tail.rows,periods:tail.periods,metrics:tail.metrics,hash:tail.hash};
  report.targets=targets;report.allocatedCells=allocated;report.cellLimit=20000000;
  const gateReady=!!gate&&(
    gate.phase==='OPEN'||
    (gate.phase==='MAINTENANCE_READY'&&gate.activeLeases===0&&
      gate.activeImportSessions===0&&!gate.beginFailure)
  );
  report.safeToRun=report.ok&&Object.keys(targets).every(k=>targets[k].tailOk)&&gateReady&&allocated<=20000000;
  report.reason=report.safeToRun?'READY':(!report.ok?'TARGET_SCHEMA_NOT_READY':(!Object.keys(targets).every(k=>targets[k].tailOk)?'TARGET_TAIL_NOT_READY':(!gateReady?'GATE_NOT_READY_OR_BLOCKED':'CELL_LIMIT')));
  Logger.log('MANTUL ROLLING TWO-MONTH PREFLIGHT READ-ONLY: '+JSON.stringify(report));
  return report;
}

function refreshMantulRollingTwoMonth() {
  return mantulGateRunWithLease_('REFRESH_ROLLING_TWO_MONTH',function(lease){
    return mantulRollingRefreshCore_(lease);
  });
}


/**
 * Read-only post-refresh verification for the latest two RAW periods.
 * Does not write sheets, properties, caches, or invoke a rebuild.
 */
function auditMantulRollingTwoMonthPostRefreshReadOnly() {
  const started = Date.now();
  const ss = getDatabase_();
  const raw = ss.getSheetByName(RAW_DATA_SHEET_NAME);
  const index = ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const p2 = ss.getSheetByName(PAGE2_FACT_SHEET_);
  const p34 = ss.getSheetByName(PAGE34_FACT_SHEET_);
  const report = {
    ok: false,
    readOnly: true,
    audit: 'POST_REFRESH_TWO_MONTH',
    historicalComparison: {
      status: 'NOT_VERIFIABLE_RETROSPECTIVELY',
      reason: 'No pre-refresh Jan-Oct hash/snapshot was stored; current history is not evidence of its prior state.'
    }
  };
  if (!raw || !index || !p2 || !p34) {
    report.reason = 'REQUIRED_SHEET_MISSING';
    Logger.log('MANTUL ROLLING POST-REFRESH AUDIT: ' + JSON.stringify(report));
    return report;
  }

  validateRawDatabaseHeaders_(raw.getRange(1, 1, 1, RAW_SALES_COLUMN_COUNT).getDisplayValues()[0]);
  const source = mantulRollingSourceTail_(raw);
  const indexTail = mantulRollingFindTail_(index, source.periods, 'P2_EVENT_INDEX');
  const p2Tail = mantulRollingFindTail_(p2, source.periods, 'P2_OUTLET_FACT');
  const p34Tail = mantulRollingFindTail_(p34, source.periods, 'P34_EVENT_FACT');
  const tails = { P2_EVENT_INDEX: indexTail, P2_OUTLET_FACT: p2Tail, P34_EVENT_FACT: p34Tail };

  const indexRead = indexTail.rows
    ? index.getRange(indexTail.startRow, 1, indexTail.rows, RAW_SALES_COLUMN_COUNT).getValues()
    : [];
  const indexHash = Utilities.base64Encode(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, JSON.stringify(indexRead)));
  const indexHashOk = indexHash === source.hash;

  const p2Input = page2Read_(raw, source.startRow, source.rows);
  if (p2Input.length !== source.rows) throw new Error('POST_AUDIT_P2_SOURCE_ROW_COUNT_MISMATCH');
  const p2Expected = mantulRollingGroupP2_(p2Input);
  const p2Read = p2Tail.rows
    ? p2.getRange(p2Tail.startRow, 1, p2Tail.rows, PAGE2_FACT_HEADERS_.length).getValues()
    : [];
  const p2ExpectedMetrics = mantulRollingPeriodMetrics_(p2Expected.rows, 14, 15, null);
  const p2ActualMetrics = mantulRollingPeriodMetrics_(p2Read, 14, 15, null);

  const p34Input = mantulRollingP34Rows_(source.values);
  const p34Expected = mantulRollingGroupP34_(p34Input);
  const p34Read = p34Tail.rows
    ? p34.getRange(p34Tail.startRow, 1, p34Tail.rows, PAGE34_FACT_HEADERS_.length).getValues()
    : [];
  const p34ExpectedMetrics = mantulRollingPeriodMetrics_(p34Expected.rows, 14, 18, 15);
  const p34ActualMetrics = mantulRollingPeriodMetrics_(p34Read, 14, 18, 15);

  function comparePeriodMetrics(expected, actual, label, withCarton) {
    const checks = {};
    source.periods.forEach(period => {
      const e = expected[period] || { rows: 0, sourceRows: 0, value: 0, carton: 0 };
      const a = actual[period] || { rows: 0, sourceRows: 0, value: 0, carton: 0 };
      checks[period] = {
        ok: e.rows === a.rows && e.sourceRows === a.sourceRows &&
          mantulRollingClose_(e.value, a.value) &&
          (!withCarton || mantulRollingClose_(e.carton, a.carton)),
        expected: e,
        actual: a
      };
    });
    return {
      ok: Object.keys(checks).every(period => checks[period].ok),
      checks: checks
    };
  }

  const p2Check = comparePeriodMetrics(p2ExpectedMetrics, p2ActualMetrics, 'P2', false);
  const p34Check = comparePeriodMetrics(p34ExpectedMetrics, p34ActualMetrics, 'P34', true);
  const targetTailsOk = [indexTail, p2Tail, p34Tail].every(t => t && !t.append &&
    t.rows > 0 && t.foundPeriods && source.periods.every(p => t.foundPeriods.indexOf(p) >= 0));

  report.source = {
    periods: source.periods,
    rows: source.rows,
    metrics: source.metrics,
    hash: source.hash
  };
  report.targets = {
    P2_EVENT_INDEX: {
      tail: indexTail,
      rowsRead: indexRead.length,
      sourceHash: source.hash,
      targetHash: indexHash,
      hashMatch: indexHashOk
    },
    P2_OUTLET_FACT: {
      tail: p2Tail,
      expectedRows: p2Expected.rows.length,
      actualRows: p2Read.length,
      reconciliation: p2Check
    },
    P34_EVENT_FACT: {
      tail: p34Tail,
      expectedRows: p34Expected.rows.length,
      actualRows: p34Read.length,
      reconciliation: p34Check
    }
  };
  report.ok = targetTailsOk && indexHashOk &&
    p2Expected.rows.length === p2Read.length &&
    p34Expected.rows.length === p34Read.length &&
    p2Check.ok && p34Check.ok;
  report.reason = report.ok ? 'POST_REFRESH_VERIFIED' : 'POST_REFRESH_RECONCILIATION_FAILED';
  report.elapsedMs = Date.now() - started;
  Logger.log('MANTUL ROLLING POST-REFRESH AUDIT READ-ONLY: ' + JSON.stringify(report));
  return report;
}
