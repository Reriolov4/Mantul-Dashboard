/**
 * PAGE 3 — OUTLETS. Reads validated P34_EVENT_FACT (fallback P2_EVENT_INDEX); SOO uses SUBDIST, SO uses SUB_DIST.
 */
const PAGE3_MONTHS_=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const PAGE34_ENTITIES_=['EPM BAC','EPM LSE','GMP BAC','GMP LSE','GMP LGS','DB MBO','DB BAC'];
function page34ReadRawIndex_(startRow, requestedRows) {
  const ss = getDatabase_();
  const sh = mantulGetReadyReadIndex_(null,ss);
  if (!sh || sh.getLastRow() < 2) {
    throw new Error('P2_EVENT_INDEX belum siap atau kedaluwarsa. Jalankan refreshMantulDashboard() terlebih dahulu.');
  }
  const actual = sh.getRange(1, 1, 1, RAW_SALES_COLUMN_COUNT)
    .getDisplayValues()[0].map(page2HeaderKey_);
  const expected = RAW_SALES_HEADERS.map(page2HeaderKey_);
  if (!expected.every((value, index) => actual[index] === value)) {
    throw new Error('Header RAW_DATA_SALES tidak sesuai. Terbaca: ' + actual.join(' | '));
  }

  const firstRow = Math.max(2, Number(startRow) || 2);
  if (sh.getLastRow() < firstRow) return {sheet:sh,rows:[],source:'P2_EVENT_INDEX'};
  const rowCount = Math.min(sh.getLastRow() - firstRow + 1, Number(requestedRows) > 0 ? Number(requestedRows) : sh.getLastRow() - firstRow + 1);
  // Baca hanya 20 kolom yang dipakai Page 3, bukan seluruh 25 kolom mentah.
  const blocks = [
    {start:0,end:2,values:sh.getRange(firstRow,1,rowCount,3).getValues()},
    {start:5,end:10,values:sh.getRange(firstRow,6,rowCount,6).getValues()},
    {start:12,end:21,values:sh.getRange(firstRow,13,rowCount,10).getValues()},
    {start:24,end:24,values:sh.getRange(firstRow,25,rowCount,1).getValues()}
  ];
  const readers = {};
  blocks.forEach(block => {
    for (let col=block.start; col<=block.end; col++) {
      readers[col] = {values:block.values,offset:col-block.start};
    }
  });
  const read = (i,col) => {
    const source=readers[col];
    return source ? source.values[i][source.offset] : '';
  };
  const rows = new Array(rowCount);
  for (let i=0; i<rowCount; i++) {
    rows[i] = [
      read(i,0),read(i,1),read(i,2),read(i,9),read(i,10),read(i,8),
      read(i,16),read(i,6),read(i,5),read(i,19),read(i,21),read(i,14),
      read(i,18),read(i,17),read(i,12),read(i,7),read(i,24),read(i,15),1
    ];
  }
  return {sheet:sh, rows:rows, source:'P2_EVENT_INDEX'};
}

/**
 * PAGE 3/4 SHARED FACT — grain transaksi dengan dimensi filter lengkap.
 * Kolom berurutan sesuai row adapter Page 3/4; SOURCE ROWS menjaga hitungan asal.
 */
const PAGE34_FACT_SHEET_='P34_EVENT_FACT';
const PAGE34_FACT_HEADERS_=[
 'YEAR','MONTH','DD','CUSTOMER CODE','CUSTOMER NAME','SUBDIST','PIC','BRAND',
 'SUBBRAND','CATEGORY','SBU','SALES TYPE','SALESMAN','TEAM','VAL','CARTON',
 'SKU','SUB_DIST','SOURCE ROWS'
];
function page34FactReady_(ss,index){
 const props=PropertiesService.getScriptProperties(),fact=ss.getSheetByName(PAGE34_FACT_SHEET_);
 const indexRows=Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW')||0)-1;
 const factWritten=Number(props.getProperty('PAGE34_FACT_WRITTEN')||0);
 if(!fact||factWritten<1||props.getProperty('PAGE34_FACT_STATUS')!=='COMPLETE'||
  props.getProperty('PAGE34_FACT_SOURCE_ID')!==ss.getId()||
  Number(props.getProperty('PAGE34_FACT_SOURCE_ROWS'))!==indexRows)return null;
 const actual=fact.getRange(1,1,1,PAGE34_FACT_HEADERS_.length).getDisplayValues()[0].map(page2HeaderKey_);
 if(!PAGE34_FACT_HEADERS_.every((v,i)=>actual[i]===page2HeaderKey_(v)))return null;
 return fact;
}
function page34ResolveReadSource_(){
 const ss=getDatabase_(),index=mantulGetReadyReadIndex_(null,ss);
 if(!index||index.getLastRow()<2)throw new Error('P2_EVENT_INDEX belum siap atau kedaluwarsa. Jalankan refreshMantulDashboard() terlebih dahulu.');
 const fact=page34FactReady_(ss,index);
 return {ss:ss,index:index,fact:fact};
}
function page34ReadEventIndex_(resolved){
 const context=resolved||page34ResolveReadSource_();
 const ss=context.ss,index=context.index,fact=context.fact;
 if(fact){
  const sig=ss.getId()+':'+fact.getLastRow()+':'+(PropertiesService.getScriptProperties().getProperty('PAGE34_FACT_BUILT_AT')||'');
  const rows=typeof mantulFastReadJson_==='function'
    ?mantulFastReadJson_('P34_EVENT_FACT_V2',sig,function(){
      const n=fact.getLastRow()-1,blocks=[
       {start:0,end:3,values:fact.getRange(2,1,n,4).getValues()},
       {start:4,end:12,values:fact.getRange(2,5,n,9).getValues()},
       {start:13,end:16,values:fact.getRange(2,14,n,4).getValues()},
       {start:18,end:18,values:fact.getRange(2,19,n,1).getValues()}
      ];
      const out=new Array(n);
      for(let i=0;i<n;i++){
       const r=new Array(19);
       blocks.forEach(b=>{for(let c=b.start;c<=b.end;c++)r[c]=b.values[i][c-b.start];});
       r[18]=Number(r[18])||1;
       out[i]=r;
      }
      return out;
     },'PAGE3_EVENT_INDEX')
    :(function(){
      const n=fact.getLastRow()-1,blocks=[
       {start:0,end:3,values:fact.getRange(2,1,n,4).getValues()},
       {start:4,end:12,values:fact.getRange(2,5,n,9).getValues()},
       {start:13,end:16,values:fact.getRange(2,14,n,4).getValues()},
       {start:18,end:18,values:fact.getRange(2,19,n,1).getValues()}
      ];
      const out=new Array(n);
      for(let i=0;i<n;i++){
       const r=new Array(19);
       blocks.forEach(b=>{for(let c=b.start;c<=b.end;c++)r[c]=b.values[i][c-b.start];});
       r[18]=Number(r[18])||1;
       out[i]=r;
      }
      return out;
     })();
  return {sheet:fact,rows:rows,source:PAGE34_FACT_SHEET_};
 }
 return page34ReadRawIndex_();
}

/** Versioned cache for Page 3 read payloads. */
function page34ReadModelCacheVersion_(resolved) {
  const context=resolved||page34ResolveReadSource_();
  const ss=context.ss,index=context.index,fact=context.fact,source=fact||index,props=PropertiesService.getScriptProperties();
  const sourceRows=fact?Number(props.getProperty('PAGE34_FACT_WRITTEN')||0)+1:Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW')||0);
  const sourceCols=fact?PAGE34_FACT_HEADERS_.length:RAW_SALES_COLUMN_COUNT;
  const parts=['p34-read-cache-v1',ss.getId(),source.getName(),source.getSheetId(),sourceRows,sourceCols,
    index.getSheetId(),Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW')||0),RAW_SALES_COLUMN_COUNT,props.getProperty('MANTUL_READ_INDEX_STATUS')||'',
    props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW')||'',props.getProperty('PAGE34_FACT_STATUS')||'',
    props.getProperty('PAGE34_FACT_SOURCE_ROWS')||'',props.getProperty('PAGE34_FACT_WRITTEN')||'',
    props.getProperty('PAGE2_RAW_UPDATED')||'',getDatabaseRevision_(ss)];

  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,parts.join('|'),Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(digest).replace(/=+$/g,'');
}
function page34CachedPayload_(prefix,payload,builder,ttlSeconds) {
  const started=Date.now(),versionStarted=Date.now(),resolved=page34ResolveReadSource_(),version=page34ReadModelCacheVersion_(resolved),versionMs=Date.now()-versionStarted;
  const key=page2CacheKey_('p34_'+prefix,JSON.stringify(payload||{}),version),cache=CacheService.getScriptCache();
  const lookupStarted=Date.now(),direct=cache.get(key),cached=direct||page2CacheGetChunked_(cache,key),cacheLookupMs=Date.now()-lookupStarted;
  if(cached){try{
    const result=JSON.parse(cached),diagnostics=result.diagnostics||{};
    diagnostics.cacheHit=true;diagnostics.cacheLookupMs=cacheLookupMs;diagnostics.cacheVersionMs=versionMs;diagnostics.totalMs=Date.now()-started;
    result.diagnostics=diagnostics;
    ['dataSO','dataSOO'].forEach(k=>{if(result[k]&&result[k].diagnostics){
      result[k].diagnostics=Object.assign({},result[k].diagnostics,{cacheHit:true,cacheLookupMs:cacheLookupMs,cacheVersionMs:versionMs,totalMs:Date.now()-started});
    }});
    Logger.log('MANTUL PAGE3 PAYLOAD CACHE '+JSON.stringify({prefix:prefix,cacheHit:true,cacheLookupMs:cacheLookupMs,cacheVersionMs:versionMs,payloadBytes:cached.length,totalMs:Date.now()-started}));
    return result;
  }catch(err){cache.remove(key);cache.remove(key+'_manifest');}}
  Logger.log('MANTUL PAGE3 PAYLOAD CACHE '+JSON.stringify({prefix:prefix,cacheHit:false,cacheLookupMs:cacheLookupMs,cacheVersionMs:versionMs,totalMsBeforeBuild:Date.now()-started}));
  const result=builder(version,resolved),diagnostics=result.diagnostics||{};
  diagnostics.cacheHit=false;diagnostics.cacheLookupMs=cacheLookupMs;diagnostics.cacheVersionMs=versionMs;result.diagnostics=diagnostics;
  try{page2CachePutChunked_(cache,key,JSON.stringify(result),ttlSeconds||120);}catch(err){Logger.log('MANTUL PAGE3 PAYLOAD CACHE WRITE ERROR '+String(err&&err.message||err).slice(0,160));}
  return result;
}

function page34Mode_(v){return String(v||'SOO').trim().toUpperCase()==='SO'?'SO':'SOO';}
function page34Entity_(row,mode){
 // Page 3 selalu bersumber dari SOO seperti Page 2; entitas SOO mengikuti SUBDIST.
 const sooKey=page2Key_(page2Text_(row[5]));
 return PAGE34_ENTITIES_.includes(sooKey)?sooKey:'';
}
function page3BuildMeta_(rows){
 const years=new Set(),subbrands=new Set(),monthsByYear={},pics=new Set(),brands=new Set(),categories=new Set(),dateKeys=new Set();let soo=0,soModeRows=0,sourceRows=0;
 (rows||[]).forEach(r=>{
  const type=page2Key_(r[11]),sourceCount=Number(r[18])||1;sourceRows+=sourceCount;
  if(type!=='SOO')return;
  soo+=sourceCount;
  const team=page2Key_(r[13]);if(/MOTORIS|CANVASER/.test(team))soModeRows+=sourceCount;
  const y=String(Number(r[0])||r[0]||'').trim(),m=page2Month_(r[1]),sb=page2Text_(r[8]);
  if(y)years.add(y);if(sb)subbrands.add(sb);if(page2Text_(r[6]))pics.add(page2Text_(r[6]));if(page2Text_(r[7]))brands.add(page2Text_(r[7]));if(page2Text_(r[9]))categories.add(page2Text_(r[9]));
  const dateKey=page2Date_(y,m,r[2]);if(dateKey)dateKeys.add(dateKey);if(y&&m){if(!monthsByYear[y])monthsByYear[y]=new Set();monthsByYear[y].add(m);}
 });
 const sort=a=>Array.from(a).sort((x,y)=>x.localeCompare(y,'id'));
 return {years:Array.from(years).sort((a,b)=>Number(a)-Number(b)),monthsByYear:Object.fromEntries(Object.keys(monthsByYear).map(y=>[y,PAGE3_MONTHS_.filter(m=>monthsByYear[y].has(m))])),
  subdists:PAGE34_ENTITIES_.slice(),subbrands:sort(subbrands),pics:sort(pics),brands:sort(brands),categories:sort(categories),dateKeys:Array.from(dateKeys).sort(),sourceRows:sourceRows,sooRows:soo,soModeRows:soModeRows};
}
/**
 * Cache Page 3 shared filter metadata by the validated P34 source version.
 * A new filter combination should not rebuild identical option lists/date keys.
 */
function page3CachedStatic_(name,builder,ttlSeconds,sourceVersion){
 const started=Date.now(),version=sourceVersion||page34ReadModelCacheVersion_(),key=page2CacheKey_('p3static_'+name,'v1',version),cache=CacheService.getScriptCache();
 const lookupStarted=Date.now(),cached=cache.get(key)||page2CacheGetChunked_(cache,key),lookupMs=Date.now()-lookupStarted;
 if(cached){try{
  const value=JSON.parse(cached);
  Logger.log('MANTUL PAGE3 STATIC CACHE '+JSON.stringify({name:name,cacheHit:true,lookupMs:lookupMs,totalMs:Date.now()-started,itemCount:Array.isArray(value)?value.length:null}));
  return value;
 }catch(err){cache.remove(key);cache.remove(key+'_manifest');}}
 const buildStarted=Date.now(),value=builder(),buildMs=Date.now()-buildStarted;
 let writeOk=false,writeError='';
 try{page2CachePutChunked_(cache,key,JSON.stringify(value),ttlSeconds||1800);writeOk=true;}catch(err){writeError=String(err&&err.message||err).slice(0,160);}
 Logger.log('MANTUL PAGE3 STATIC CACHE '+JSON.stringify({name:name,cacheHit:false,lookupMs:lookupMs,buildMs:buildMs,writeOk:writeOk,writeError:writeError,itemCount:Array.isArray(value)?value.length:null,totalMs:Date.now()-started}));
 return value;
}
function page3CachedMeta_(rows,sourceVersion){return page3CachedStatic_('meta',function(){return page3BuildMeta_(rows);},1800,sourceVersion);}
function page3CustomerOptionsUngated_(){
 return page3CachedStatic_('customers',function(){
  const src=page34ReadEventIndex_(),customers=new Set();
  (src.rows||[]).forEach(r=>{if(page2Key_(r[11])==='SOO'){const name=page2Text_(r[4]);if(name)customers.add(name);}});
  return Array.from(customers).sort((a,b)=>a.localeCompare(b,'id'));
 },1800);
}
function getPage3CustomerOptions(){
 return mantulGateRunRead_('PAGE3_INITIAL',function(){return page3CustomerOptionsUngated_();});
}
function page3BuildData_(rows,filters,meta){
 filters=filters||{};const mode=page34Mode_(filters.mode),year=Number(filters.year)||Number((meta.years||[]).slice(-1)[0])||new Date().getFullYear();
 const available=(meta.monthsByYear||{})[String(year)]||[],requested=(Array.isArray(filters.months)?filters.months:[]).map(page2Month_).filter(m=>PAGE3_MONTHS_.includes(m));
 const selectedLast=requested.length?Math.max(...requested.map(m=>PAGE3_MONTHS_.indexOf(m))):-1;const months=requested.length?PAGE3_MONTHS_.slice(0,selectedLast+1):available.slice(),monthSet=new Set(months),metric=String(filters.metric||'value').toLowerCase()==='carton'?'carton':'value';
 const subdistSet=new Set(page2FilterList_(filters.subdists).map(page2Key_)),subbrandSet=new Set(page2FilterList_(filters.subbrands).map(page2Key_)),picSet=new Set(page2FilterList_(filters.pics).map(page2Key_)),brandSet=new Set(page2FilterList_(filters.brands).map(page2Key_)),categorySet=new Set(page2FilterList_(filters.categories).map(page2Key_)),customerSet=new Set(page2FilterList_(filters.customers).map(page2Key_)),dateSet=new Set(page2FilterList_(filters.dates).map(v=>String(v).padStart(2,'0')));
 const map=new Map();let matchedSourceRows=0;
 (rows||[]).forEach(r=>{
  const yy=Number(r[0]),type=page2Key_(r[11]);if(yy!==year&&yy!==year-1)return;if(type!=='SOO')return;
  const team=page2Key_(r[13]);if(mode==='SOO'&&!team.includes('SALESMAN'))return;if(mode==='SO'&&!/(MOTORIS|CANVASER)/.test(team))return;
  const m=page2Month_(r[1]),sd=page34Entity_(r,mode),customer=page2Text_(r[4]);
  if(!PAGE3_MONTHS_.includes(m)||!sd||!customer)return;const dateKey=page2Date_(r[0],r[1],r[2]),day=dateKey?dateKey.slice(8,10):'';
  if(dateSet.size&&!dateSet.has(day))return;if(subdistSet.size&&!subdistSet.has(page2Key_(sd)))return;
  if(subbrandSet.size&&!subbrandSet.has(page2Key_(r[8])))return;if(picSet.size&&!picSet.has(page2Key_(r[6])))return;if(brandSet.size&&!brandSet.has(page2Key_(r[7])))return;if(categorySet.size&&!categorySet.has(page2Key_(r[9])))return;if(customerSet.size&&!customerSet.has(page2Key_(customer)))return;
  if(monthSet.has(m))matchedSourceRows+=Number(r[18])||1;const key=page2ExactCompositeKey_([sd,customer]);let x=map.get(key);
  if(!x){x={customerName:customer,subdist:sd,monthly:{},lyMonthly:{},total:{value:0,carton:0},lyTotal:{value:0,carton:0},activeYtd:false};map.set(key,x);}
  const bucket=yy===year?x.monthly:x.lyMonthly;if(!bucket[m])bucket[m]={value:0,carton:0,active:false};if(yy===year)bucket[m].active=true;bucket[m].value+=Number(r[14])||0;bucket[m].carton+=Number(r[15])||0;
  if(yy===year&&monthSet.has(m)){x.total.value+=Number(r[14])||0;x.total.carton+=Number(r[15])||0;x.activeYtd=true;}else if(yy===year-1&&monthSet.has(m)){x.lyTotal.value+=Number(r[14])||0;x.lyTotal.carton+=Number(r[15])||0;}
 });
 const all=Array.from(map.values()).filter(r=>r.activeYtd),monthTotals={};months.forEach(m=>monthTotals[m]={value:0,carton:0,ao:0});
 const totals={value:0,carton:0,ao:0};all.forEach(r=>{totals.value+=r.total.value;totals.carton+=r.total.carton;if(r.activeYtd)totals.ao++;months.forEach(m=>{const v=r.monthly[m]||{value:0,carton:0};monthTotals[m].value+=v.value;monthTotals[m].carton+=v.carton;if(v.active)monthTotals[m].ao++;});});
 const mv=o=>Number(o?.[metric])||0,mi=m=>PAGE3_MONTHS_.indexOf(m),calendarMonth=PAGE3_MONTHS_[Number(Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'M'))-1],currentMonth=months.length?months[months.length-1]:'',prevMonth=currentMonth?(mi(currentMonth)===0?'DEC':PAGE3_MONTHS_[mi(currentMonth)-1]):'',prevYear=currentMonth&&mi(currentMonth)===0?year-1:year;
 const prior=[];if(currentMonth)for(let j=1;j<=3;j++){let i=mi(currentMonth)-j,yy=year;while(i<0){i+=12;yy--;}prior.push({m:PAGE3_MONTHS_[i],y:yy});}
 const metricOf=o=>Number(o?.[metric])||0;
 const sumMonth=(m,yy)=>all.reduce((a,r)=>a+metricOf(yy===year?r.monthly[m]:r.lyMonthly[m]),0);
 const completedMonths=months.slice(0,-1),completedMonthCount=completedMonths.length;
 const completedYtdTotal=completedMonths.reduce((a,m)=>a+sumMonth(m,year),0);
 const lyTotal=all.reduce((a,r)=>a+metricOf(r.lyTotal),0),curTotal=metricOf(totals),curMonthTotal=sumMonth(currentMonth,year),prevTotal=sumMonth(prevMonth,prevYear),prior3Total=prior.reduce((a,p)=>a+sumMonth(p.m,p.y),0);
 all.forEach(r=>{const current=metricOf(r.total),ly=metricOf(r.lyTotal),cm=metricOf(r.monthly[currentMonth]),pm=metricOf(prevYear===year?r.monthly[prevMonth]:r.lyMonthly[prevMonth]),p3=prior.reduce((a,p)=>a+(p.y===year?metricOf(r.monthly[p.m]):metricOf(r.lyMonthly[p.m])),0)/3,completedYtd=completedMonths.reduce((a,m)=>a+metricOf(r.monthly[m]),0);
  r.actYtd=current;r.avgYtd=completedMonthCount?completedYtd/completedMonthCount:0;r.grwYtd=ly?(current-ly)/Math.abs(ly)*100:null;r.grwLm=pm?(cm-pm)/Math.abs(pm)*100:null;r.grwL3m=p3?(cm-p3)/Math.abs(p3)*100:null;r.ctr=curTotal?current/curTotal*100:0;r.avgL3m=p3;
 });
 const summary={avgYtd:completedMonthCount?completedYtdTotal/completedMonthCount:0,avgL3m:prior3Total/3,grwLm:prevTotal?(curMonthTotal-prevTotal)/Math.abs(prevTotal)*100:null,grwL3m:prior3Total?(curMonthTotal-prior3Total/3)/Math.abs(prior3Total/3)*100:null,grwYtd:lyTotal?(curTotal-lyTotal)/Math.abs(lyTotal)*100:null};
 const displayRows=filters.noTrxOnly?all.filter(r=>!r.monthly[calendarMonth]?.active):all;
 displayRows.sort((a,b)=>(mv(b.total)-mv(a.total))||a.customerName.localeCompare(b.customerName,'id'));
 return {mode:mode,modeSalesType:mode==='SOO'?'SOO':'Semua',label:'SUBDIST',year:year,months:months,metric:metric,rows:displayRows.slice(0,25),totalRows:displayRows.length,page:1,pageSize:25,totals:totals,monthTotals:monthTotals,summary:summary,matchedSourceRows:matchedSourceRows,noTrxOnly:!!filters.noTrxOnly,noTrxMonth:calendarMonth,source:'P34_EVENT_FACT'};
}
function getPage3InitialPayloadUngated_(mode){
 return page34CachedPayload_('p3initial',{mode:page34Mode_(mode)},function(sourceVersion,resolved){
  const started=Date.now(),readStarted=Date.now(),src=page34ReadEventIndex_(resolved),readMs=Date.now()-readStarted;
  const metaStarted=Date.now(),meta=page3CachedMeta_(src.rows,sourceVersion),metaMs=Date.now()-metaStarted;
  const selectedMode=page34Mode_(mode),year=meta.years.includes('2026')?'2026':meta.years[meta.years.length-1],months=meta.monthsByYear[year]||[];
  const aggregateStarted=Date.now(),data=page3BuildData_(src.rows,{mode:selectedMode,year:year,months:months,page:1,pageSize:25,metric:'value'},meta),aggregateMs=Date.now()-aggregateStarted;
  return {meta:meta,data:data,diagnostics:{source:src.sheet.getName(),sourceRows:src.rows.length,readMs:readMs,metaMs:metaMs,aggregateMs:aggregateMs,totalMs:Date.now()-started}};
 },180);
}
/**
 * Read-only proof that Page 3's shared FACT adapter preserves the identity and
 * sales-person columns used by Page 2's carton trend and Page 3 diagnostics.
 */
function testPage3ReadProjectionDiagnostics() {
 const src=page34ReadEventIndex_(),rows=src.rows||[];
 const counts={rows:rows.length,customerCodePresent:0,salesmanPresent:0,teamPresent:0,cartonNonZero:0};
 rows.forEach(r=>{
  if(page2Text_(r[3]))counts.customerCodePresent++;
  if(page2Text_(r[12]))counts.salesmanPresent++;
  if(page2Text_(r[13]))counts.teamPresent++;
  if(Number(r[15]))counts.cartonNonZero++;
 });
 const result={ok:rows.length>0&&counts.customerCodePresent>0&&counts.teamPresent>0,
  readOnly:true,source:src.source,counts:counts,
  note:'No sheet, property, cache, trigger, or deployment is modified.'};
 Logger.log('PAGE3 READ PROJECTION DIAGNOSTICS '+JSON.stringify(result));
 return result;
}

function getPage3OutletDataUngated_(filters){
 return page34CachedPayload_('p3outlet',filters||{},function(sourceVersion,resolved){
  const started=Date.now(),readStarted=Date.now(),src=page34ReadEventIndex_(resolved),readMs=Date.now()-readStarted;
  const metaStarted=Date.now(),meta=page3CachedMeta_(src.rows,sourceVersion),metaMs=Date.now()-metaStarted;
  const aggregateStarted=Date.now(),data=page3BuildData_(src.rows,filters,meta),aggregateMs=Date.now()-aggregateStarted;
  data.diagnostics={source:src.sheet.getName(),sourceRows:src.rows.length,readMs:readMs,metaMs:metaMs,aggregateMs:aggregateMs,totalMs:Date.now()-started};return data;
 },900);
}

/* Maintenance Gate wrappers: admission is checked before source resolution or cache access. */
function getPage3InitialPayload(mode) {
  return mantulGateRunRead_('PAGE3_INITIAL',function(){ return getPage3InitialPayloadUngated_(mode); });
}

function getPage3OutletData(arg) {
  return mantulGateRunRead_('PAGE3_OUTLET',function(){ return getPage3OutletDataUngated_(arg); });
}


/**
 * One-time post-refresh warm-up for Page 2 and Page 3 read caches.
 * It writes cache files/properties only; no spreadsheet data or formulas.
 */
function warmMantulPage23Caches(){
 const started=Date.now();
 const p2=mantulGateRunRead_('PAGE2_INITIAL',function(){return getPage2InitialPayloadUngated_();});
 const p3=mantulGateRunRead_('PAGE3_INITIAL',function(){return getPage3InitialPayloadUngated_('SOO');});
 const customers=mantulGateRunRead_('PAGE3_INITIAL',function(){return page3CustomerOptionsUngated_();});
 const result={ok:true,readOnlyData:true,cacheWrites:true,page2:{source:p2.diagnostics&&p2.diagnostics.source,sourceRows:p2.diagnostics&&p2.diagnostics.sourceRows,cacheHit:p2.diagnostics&&p2.diagnostics.cacheHit,totalMs:p2.diagnostics&&p2.diagnostics.totalMs},page3:{source:p3.diagnostics&&p3.diagnostics.source,sourceRows:p3.diagnostics&&p3.diagnostics.sourceRows,cacheHit:p3.diagnostics&&p3.diagnostics.cacheHit,totalMs:p3.diagnostics&&p3.diagnostics.totalMs},customerOptions:customers.length,elapsedMs:Date.now()-started};
 Logger.log('MANTUL PAGE 2-3 CACHE WARM-UP '+JSON.stringify(result));
 return result;
}
