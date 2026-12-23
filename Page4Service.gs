/**
 * PAGE 4 — Sales by Brand/SKU with active Stock snapshot joined by ITEM_CODE.
 * SO and SOO use separate sales bases; the same stock balance is shared by SKU.
 */
const PAGE4_MONTHS_=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const PAGE4_SUMMARY_SHEET_='P4_SKU_SUMMARY';
const PAGE4_SUMMARY_HEADERS_=['YEAR','MONTH','SUBDIST','SBU','SALES_TYPE','SKU','BRAND','SUBBRAND','CATEGORY','VALUE','SOURCE_ROWS'];
function page4HeaderIndex_(headers,aliases,label){
 const normalized=headers.map(page2HeaderKey_);for(let i=0;i<aliases.length;i++){const at=normalized.indexOf(page2HeaderKey_(aliases[i]));if(at>=0)return at;}
 throw new Error('Kolom '+label+' tidak ditemukan. Header: '+headers.join(' | '));
}
function page4ReadSelectedColumns_(sheet,headerMap){
 const n=sheet.getLastRow()-1,keys=Object.keys(headerMap),indices=keys.map(k=>headerMap[k]),groups=[];
 indices.slice().sort((a,b)=>a-b).forEach(col=>{const last=groups[groups.length-1];if(last&&col<=last.end+1)last.end=col;else groups.push({start:col,end:col,values:null});});
 groups.forEach(g=>{g.values=sheet.getRange(2,g.start+1,n,g.end-g.start+1).getValues();});
 const result={};keys.forEach(key=>{const col=headerMap[key],g=groups.find(x=>col>=x.start&&col<=x.end);result[key]=g.values.map(row=>row[col-g.start]);});return {rows:n,columns:result};
}
function page4AssertReadModelFresh_(database) {
  const ss=database||getDatabase_(),raw=ss.getSheetByName(RAW_DATA_SHEET_NAME),index=ss.getSheetByName(MANTUL_READ_INDEX_SHEET_);
  const props=PropertiesService.getScriptProperties(),rawLast=raw?mantulRawLastDataRow_(raw):1;
  const indexedLast=index?index.getLastRow():0;
  const ready=raw&&index&&props.getProperty('MANTUL_READ_INDEX_STATUS')==='COMPLETE'&&
    props.getProperty('MANTUL_READ_INDEX_SOURCE_ID')===ss.getId()&&
    Number(props.getProperty('MANTUL_READ_INDEX_SOURCE_LASTROW')||0)===rawLast&&
    indexedLast===rawLast&&index.getLastColumn()===RAW_SALES_COLUMN_COUNT;
  if(!ready)throw new Error('RAW_DATA_SALES belum tersinkron ke P2_EVENT_INDEX. Jalankan refreshMantulDashboard() dan tunggu sinkronisasi INDEX/FACT selesai sebelum membuka Page 4.');
  return {rawLastRow:rawLast,indexLastRow:indexedLast,indexStatus:props.getProperty('MANTUL_READ_INDEX_STATUS')};
}
function page4ReadSource_() {
  const ss=getDatabase_();page4AssertReadModelFresh_(ss);
  const sku=ss.getSheetByName(SKU_SHEET_NAME);
  if(!sku||sku.getLastRow()<2)throw new Error('Sheet SKU belum tersedia atau belum berisi master produk.');

  // Page 4 needs only 14 of the 19 P34 fact columns. Read those columns
  // directly instead of materializing every 19-cell transaction row first.
  // Keep the validated P2_EVENT_INDEX adapter as a compatibility fallback.
  const index=mantulGetReadyReadIndex_(null,ss),fact=page34FactReady_(ss,index);
  let columns,n,sourceName;
  const summary=ss.getSheetByName(PAGE4_SUMMARY_SHEET_);
  if(summary&&summary.getLastRow()>=2){
    const sVals=summary.getRange(2,1,summary.getLastRow()-1,PAGE4_SUMMARY_HEADERS_.length).getValues();
    n=sVals.length;sourceName=PAGE4_SUMMARY_SHEET_;
    columns={
      year:sVals.map(r=>r[0]),month:sVals.map(r=>r[1]),dd:sVals.map(()=>''),customer:sVals.map(()=>''),pic:sVals.map(()=>''),
      subdist:sVals.map(r=>r[2]),brand:sVals.map(r=>r[6]),subbrand:sVals.map(r=>r[7]),
      category:sVals.map(r=>r[8]),sbu:sVals.map(r=>r[3]),salesType:sVals.map(r=>r[4]),
      value:sVals.map(r=>r[9]),sku:sVals.map(r=>r[5]),
      sourceRows:sVals.map(r=>Number(r[10])||1)
    };
  }else if(fact){
    const selected=page4ReadSelectedColumns_(fact,{
      year:0,month:1,dd:2,customer:4,subdist:5,pic:6,brand:7,subbrand:8,
      category:9,sbu:10,salesType:11,value:14,sku:16,sourceRows:18
    });
    columns=selected.columns;n=selected.rows;sourceName=PAGE34_FACT_SHEET_;
  }else{
    const event=page34ReadEventIndex_(),rows=event.rows;
    n=rows.length;sourceName=event.source;
    columns={
      year:rows.map(r=>r[0]),month:rows.map(r=>r[1]),dd:rows.map(r=>r[2]),customer:rows.map(r=>r[4]),pic:rows.map(r=>r[6]),
      subdist:rows.map(r=>r[5]),brand:rows.map(r=>r[7]),subbrand:rows.map(r=>r[8]),
      category:rows.map(r=>r[9]),sbu:rows.map(r=>r[10]),salesType:rows.map(r=>r[11]),
      value:rows.map(r=>r[14]),sku:rows.map(r=>r[16]),
      sourceRows:rows.map(r=>Number(r[18])||1)
    };
  }
  const mh=sku.getRange(1,1,1,sku.getLastColumn()).getDisplayValues()[0].map(v=>String(v||'').trim());
  const mm={
    sku:page4HeaderIndex_(mh,['ITEM_CODE'],'SKU master ITEM_CODE'),
    subbrand:page4HeaderIndex_(mh,['SUB_BRAND','SUB BRAND','SUBBRAND'],'SKU master SUB_BRAND'),
    brand:page4HeaderIndex_(mh,['BRAND'],'SKU master BRAND'),
    category:page4HeaderIndex_(mh,['CATEGORY'],'SKU master CATEGORY'),
  };
  const masterData=page4ReadSelectedColumns_(sku,mm);
  // Join only the active snapshot by ITEM_CODE. Quantities are already normalized
  // to cartons by the SKU master UOM in getPage4StockMonitoringUngated_().
  const stockPayload=getPage4StockMonitoringUngated_(ss),stockBySku=new Map();
  (stockPayload.rows||[]).forEach(r=>{
    if(!r.skuMapped)return;
    const key=page2Key_(r.skuMapped||r.itemName||r.itemCode);if(!key)return;
    let x=stockBySku.get(key);
    if(!x){x={rows:0,conversionReadyRows:0,goodQty:0,bdpQty:0,stockQty:0,stockCarton:0,goodValue:0,value:0,goodValid:0,bdpValid:0,stockValid:0,cartonValid:0,valueValid:0,priceWeightedValue:0,priceWeightedQty:0,priceSet:new Set(),uomSet:new Set(),price:r.harga,uom:r.skuUom};stockBySku.set(key,x);}
    x.rows++;if(r.conversionReady)x.conversionReadyRows++;
    if(r.goodStock!==null){x.goodQty+=r.goodStock;x.goodValid++;}
    if(r.bdp!==null){x.bdpQty+=r.bdp;x.bdpValid++;}
    if(r.stock!==null){x.stockQty+=r.stock;x.stockValid++;}
    if(r.stockCarton!==null){x.stockCarton+=r.stockCarton;x.cartonValid++;}
    if(r.goodStockValue!==null)x.goodValue+=r.goodStockValue;
    if(r.valueStock!==null){x.value+=r.valueStock;x.valueValid++;}
    if(Number.isFinite(Number(r.harga))&&Number(r.harga)>0)x.priceSet.add(Number(r.harga));
    if(Number.isFinite(Number(r.skuUom))&&Number(r.skuUom)>0)x.uomSet.add(Number(r.skuUom));
    if(r.stock!==null&&Number(r.stock)>0&&Number.isFinite(Number(r.harga))&&Number(r.harga)>0){
      x.priceWeightedValue+=Number(r.stock)*Number(r.harga);x.priceWeightedQty+=Number(r.stock);
    }
  });
  stockBySku.forEach(x=>{
    x.goodStockQty=x.goodValid===x.rows?x.goodQty:null;
    x.bdpQty=x.bdpValid===x.rows?x.bdpQty:null;
    x.stockQty=x.stockValid===x.rows?x.stockQty:null;
    x.stockCarton=x.cartonValid===x.rows?x.stockCarton:null;
    x.goodStockValue=x.goodValid===x.rows?x.goodValue:null;
    x.valueStock=x.valueValid===x.rows?x.value:null;
    x.price=x.priceWeightedQty>0?x.priceWeightedValue/x.priceWeightedQty:
      (x.priceSet.size===1?Array.from(x.priceSet)[0]:null);
    x.uom=x.uomSet.size===1?Array.from(x.uomSet)[0]:null;
    x.stockReady=x.conversionReadyRows===x.rows&&Number(x.price)>0&&Number(x.uom)>0&&x.goodStockQty!==null&&x.bdpQty!==null&&x.stockQty!==null&&x.stockCarton!==null&&x.valueStock!==null;
  });
  return {sourceRows:n,columns:columns,master:masterData.columns,masterRows:masterData.rows,masterKey:mh[mm.sku],sourceName:sourceName,stockBySku:stockBySku,stockSnapshot:stockPayload.snapshot,stockRows:stockPayload.rowCount};
}
function page4BuildMeta_(src){
 const years=new Set(),monthsByYear={},skuAttrs=new Map(),customers=new Set(),pics=new Set(),brands=new Set(),subbrands=new Set(),categories=new Set(),dateKeys=new Set();let sooRows=0,soModeRows=0,sourceRows=0;const c=src.columns;
 const add=(map,key,field,value)=>{if(!key||value==null||String(value).trim()==='')return;let obj=map.get(key);if(!obj){obj={subbrand:new Set(),brand:new Set(),category:new Set()};map.set(key,obj);}obj[field].add(String(value).trim());};
 for(let i=0;i<src.sourceRows;i++){const type=page2Key_(c.salesType[i]),sourceCount=Number(c.sourceRows[i])||1;sourceRows+=sourceCount;soModeRows+=sourceCount;
  const y=String(Number(c.year[i])||c.year[i]||'').trim(),m=page2Month_(c.month[i]),name=page2Text_(c.sku[i]);if(type==='SOO')sooRows+=sourceCount;if(page2Text_(c.customer[i]))customers.add(page2Text_(c.customer[i]));if(page2Text_(c.pic[i]))pics.add(page2Text_(c.pic[i]));if(page2Text_(c.brand[i]))brands.add(page2Text_(c.brand[i]));if(page2Text_(c.subbrand[i]))subbrands.add(page2Text_(c.subbrand[i]));if(page2Text_(c.category[i]))categories.add(page2Text_(c.category[i]));const dateKey=page2Date_(y,m,c.dd[i]);if(dateKey)dateKeys.add(dateKey);if(y)years.add(y);if(y&&m){if(!monthsByYear[y])monthsByYear[y]=new Set();monthsByYear[y].add(m);}
  add(skuAttrs,name,'subbrand',c.subbrand[i]);add(skuAttrs,name,'brand',c.brand[i]);add(skuAttrs,name,'category',c.category[i]);
 }
 const masterMap=new Map();for(let i=0;i<src.masterRows;i++){const name=page2Text_(src.master.sku[i]);if(!name)continue;let x=masterMap.get(name);if(!x){x={subbrand:new Set(),brand:new Set(),category:new Set()};masterMap.set(name,x);}['subbrand','brand','category'].forEach(k=>{const v=src.master[k][i];if(v!=null&&String(v).trim())x[k].add(String(v).trim());});}
 const choose=(set,fallback)=>set&&set.size===1?Array.from(set)[0]:set&&set.size>1?'MULTI':fallback||'',names=new Set([...masterMap.keys(),...skuAttrs.keys()]);
 const skuMaster=Array.from(names).map(name=>{const raw=skuAttrs.get(name)||{},master=masterMap.get(name)||{};return {sku:name,subbrand:choose(raw.subbrand,choose(master.subbrand,'')),brand:choose(raw.brand,choose(master.brand,'')),category:choose(raw.category,choose(master.category,''))};}).sort((a,b)=>a.sku.localeCompare(b.sku,'id'));
 return {years:Array.from(years).sort((a,b)=>Number(a)-Number(b)),monthsByYear:Object.fromEntries(Object.keys(monthsByYear).map(y=>[y,PAGE4_MONTHS_.filter(m=>monthsByYear[y].has(m))])),subdists:PAGE34_ENTITIES_.slice(),customers:Array.from(customers).sort((a,b)=>a.localeCompare(b,'id')),pics:Array.from(pics).sort((a,b)=>a.localeCompare(b,'id')),brands:Array.from(brands).sort((a,b)=>a.localeCompare(b,'id')),subbrands:Array.from(subbrands).sort((a,b)=>a.localeCompare(b,'id')),categories:Array.from(categories).sort((a,b)=>a.localeCompare(b,'id')),dateKeys:Array.from(dateKeys).sort(),skuMaster:skuMaster,skuMasterCount:skuMaster.length,sourceRows:sourceRows,sooRows:sooRows,soModeRows:soModeRows};
}
function page4SuggestedPoCarton_(avg6Value,hargaKarton,availableStockCarton,targetDays){
 const avg=Number(avg6Value),price=Number(hargaKarton),stock=Number(availableStockCarton),days=Number(targetDays);
 if(avg6Value===null||avg6Value===undefined||hargaKarton===null||hargaKarton===undefined||availableStockCarton===null||availableStockCarton===undefined||!Number.isFinite(avg)||avg<0||!Number.isFinite(price)||price<=0||!Number.isFinite(stock)||!Number.isFinite(days)||days<=0)return null;
 return Math.max(0,Math.ceil((avg/30*days)/price-stock));
}
function page4BuildData_(src,meta,filters){
 filters=filters||{};
 const mode=String(filters.mode||'SOO').toUpperCase()==='SO'?'SO':'SOO';
 const years=(meta.years||[]).map(Number).filter(Number.isFinite);
 const year=Number(filters.year)||(years.includes(2026)?2026:(years[years.length-1]||new Date().getFullYear()));
 const now=new Date(),currentYear=now.getFullYear(),currentMonth=now.getMonth()+1;
 const visibleMonthCount=year<currentYear?12:(year===currentYear?currentMonth:0);
 const monthsUsed=PAGE4_MONTHS_.slice(0,visibleMonthCount);
 const monthSet=new Set(monthsUsed),selected=new Set(page2FilterList_(filters.subdists).map(page2Key_)),dates=new Set(page2FilterList_(filters.dates).map(v=>String(v).padStart(2,'0'))),customers=new Set(page2FilterList_(filters.customers).map(page2Key_)),pics=new Set(page2FilterList_(filters.pics).map(page2Key_)),brands=new Set(page2FilterList_(filters.brands).map(page2Key_)),subbrands=new Set(page2FilterList_(filters.subbrands).map(page2Key_)),categories=new Set(page2FilterList_(filters.categories).map(page2Key_));
 const available=(meta.monthsByYear||{})[String(year)]||[];
 const availableIndexes=available.map(m=>PAGE4_MONTHS_.indexOf(m)).filter(i=>i>=0&&i<visibleMonthCount);
 const lastMonthIndex=availableIndexes.length?Math.max.apply(null,availableIndexes):Math.max(-1,monthsUsed.length-1);
 const lastPeriod=year*12+lastMonthIndex;
 const master=new Map((meta.skuMaster||[]).map(x=>[page2Key_(x.sku),x]));
 const map=new Map();let matchedSourceRows=0,totalValue=0;const c=src.columns;
 for(let i=0;i<src.sourceRows;i++){
  const type=page2Key_(c.salesType[i]);
  if(mode==='SOO'&&type!=='SOO')continue;
  const rowYear=Number(c.year[i]);
  if(rowYear!==year&&rowYear!==year-1)continue;
  const m=page2Month_(c.month[i]),monthIndex=PAGE4_MONTHS_.indexOf(m);
  if(monthIndex<0||monthIndex>lastMonthIndex)continue;
  if(dates.size&&c.dd[i]!==''&&!dates.has(String(Number(c.dd[i])||c.dd[i]||'').padStart(2,'0')))continue;
  // SO uses the TOP pivot entity (SUBDIST) and only EPM entities.
  const entity=mode==='SO'?page2Key_(page2Text_(c.subdist[i])):page34Entity_([null,null,null,null,null,c.subdist[i]],mode);
  const customer=page2Text_(c.customer[i]),name=page2Text_(c.sku[i]);
  if(mode==='SO'&&!['EPM BAC','EPM LSE'].includes(entity))continue;
  if(!entity||!name||(selected.size&&!selected.has(page2Key_(entity)))||(customers.size&&!customers.has(page2Key_(customer)))||(pics.size&&!pics.has(page2Key_(c.pic[i])))||(brands.size&&!brands.has(page2Key_(c.brand[i])))||(subbrands.size&&!subbrands.has(page2Key_(c.subbrand[i])))||(categories.size&&!categories.has(page2Key_(c.category[i]))))continue;
  const sourceCount=Number(c.sourceRows[i])||1;
  if(rowYear===year&&monthSet.has(m))matchedSourceRows+=sourceCount;
  const key=page2Key_(name),sbu=page2Text_(c.sbu[i])||'LAINNYA',mapKey=sbu+'|'+key,value=Number(c.value[i])||0;
  let x=map.get(mapKey);
  if(!x){const masterSku=master.get(key)||{};x={sbu:sbu,sku:name,brand:masterSku.brand||page2Text_(c.brand[i]),subbrand:masterSku.subbrand||page2Text_(c.subbrand[i]),category:masterSku.category||page2Text_(c.category[i]),entities:new Set(),monthly:{},periodValues:{},totalValue:0,hasCurrentRows:false};PAGE4_MONTHS_.forEach(mm=>x.monthly[mm]=0);map.set(mapKey,x);}
  x.entities.add(entity);
  const periodKey=rowYear*12+monthIndex;
  x.periodValues[periodKey]=(x.periodValues[periodKey]||0)+value;
  if(rowYear===year){
   x.hasCurrentRows=true;x.monthly[m]+=value;x.totalValue+=value;totalValue+=value;
  }
 }
 const rows=Array.from(map.values()).filter(x=>x.hasCurrentRows).map(x=>{
  const tail3=lastMonthIndex<0?[]:PAGE4_MONTHS_.slice(Math.max(0,lastMonthIndex-2),lastMonthIndex+1);
  const tail6=lastMonthIndex<0?[]:PAGE4_MONTHS_.slice(Math.max(0,lastMonthIndex-5),lastMonthIndex+1);
  x.avg3=tail3.length?tail3.reduce((a,m)=>a+x.monthly[m],0)/3:0;
  x.avg6=tail6.length?tail6.reduce((a,m)=>a+x.monthly[m],0)/6:0;
  const stock=src.stockBySku&&src.stockBySku.get(page2Key_(x.sku));
  x.goodStockQty=stock?stock.goodStockQty:null;
  x.bdpQty=stock?stock.bdpQty:null;
  x.stockQty=stock?stock.stockQty:null;
  x.stockCarton=stock?stock.stockCarton:null;
  x.goodStockValue=stock?stock.goodStockValue:null;
  x.valueStock=stock?stock.valueStock:null;
  x.stockReady=!!(stock&&stock.stockReady);
  x.doi=x.stockReady&&x.avg6>0?x.goodStockValue/x.avg6*30:null;
  const availableValue=x.stockReady&&stock.price>0?x.valueStock:null;
  x.availableValue=availableValue;
  x.doiAkhir=availableValue!==null&&x.avg6>0?availableValue/x.avg6*30:null;
  // Estimate carton averages from the existing monetary averages and the SKU's
  // current unit price × UOM. This is an analytical planning estimate, not an
  // exact historical carton count when prices vary across months.
  const cartonPrice=stock&&Number(stock.price)>0&&Number(stock.uom)>0?Number(stock.price)*Number(stock.uom):null;
  x.hargaKarton=cartonPrice;
  x.avg3Carton=cartonPrice!==null?x.avg3/cartonPrice:null;
  x.avg6Carton=cartonPrice!==null?x.avg6/cartonPrice:null;
  x.saranPO=stock&&cartonPrice!==null&&stock.stockCarton!==null
    ?page4SuggestedPoCarton_(x.avg6,cartonPrice,stock.stockCarton,45):null;
  const sumPeriod=(start,end)=>{let total=0;for(let p=start;p<=end;p++)total+=Number(x.periodValues[p])||0;return total;};
  x.growth={ytd:sumPeriod(year*12,lastPeriod),lyYtd:sumPeriod((year-1)*12,(year-1)*12+lastMonthIndex),
   currentMonth:lastMonthIndex<0?0:(Number(x.periodValues[lastPeriod])||0),
   previousMonth:lastMonthIndex<0?0:(Number(x.periodValues[lastPeriod-1])||0),
   previous3Avg:lastMonthIndex<0?0:([1,2,3].reduce((a,offset)=>a+(Number(x.periodValues[lastPeriod-offset])||0),0)/3)};
  x.months=PAGE4_MONTHS_.map(m=>x.monthly[m]||0);
  x.entity=Array.from(x.entities).sort((a,b)=>a.localeCompare(b,'id')).join(' + ');
  delete x.entities;delete x.periodValues;delete x.hasCurrentRows;
  return x;
 }).sort((a,b)=>b.totalValue-a.totalValue||a.sku.localeCompare(b.sku,'id'));
 return {mode:mode,modeSalesType:mode==='SOO'?'SOO':'ALL',label:'SUBDIST',year:year,monthsUsed:monthsUsed,monthsVisible:monthsUsed,
  growthPeriod:lastMonthIndex<0?'':PAGE4_MONTHS_[lastMonthIndex],subdist:selected.size?Array.from(selected).join(', '):'Semua Entitas',
  rows:rows,skuCount:rows.length,totals:{value:totalValue},matchedSourceRows:matchedSourceRows,sourceRows:meta.sourceRows};
}
/**
 * Builds pre-aggregated P4_SKU_SUMMARY sheet from P34_EVENT_FACT so Page 4 reads ~2k-5k rows (<1s) instead of 135k+ rows (85s).
 */
function buildPage4SkuSummary_(){
  const ss=getDatabase_(),event=page34ReadEventIndex_(),rows=event.rows||[];
  const agg=new Map();
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    const key=[r[0],r[1],r[5],r[10],r[11],r[16],r[7],r[8],r[9]].map(v=>String(v==null?'':v).trim()).join('|');
    let cur=agg.get(key);
    if(!cur){
      cur=[r[0],r[1],r[5],r[10],r[11],r[16],r[7],r[8],r[9],0,0];
      agg.set(key,cur);
    }
    cur[9]+=Number(r[14])||0;
    cur[10]+=Number(r[18])||1;
  }
  const out=[PAGE4_SUMMARY_HEADERS_].concat(Array.from(agg.values()));
  let sh=ss.getSheetByName(PAGE4_SUMMARY_SHEET_);
  if(!sh)sh=ss.insertSheet(PAGE4_SUMMARY_SHEET_);
  sh.clearContents();
  if(out.length)sh.getRange(1,1,out.length,PAGE4_SUMMARY_HEADERS_.length).setValues(out);
  PropertiesService.getScriptProperties().setProperty('PAGE4_SUMMARY_BUILT_AT',String(Date.now()));
  if(typeof mantulBumpCacheVersion_==='function')mantulBumpCacheVersion_();
  return {ok:true,rows:out.length-1,sheet:PAGE4_SUMMARY_SHEET_};
}

function buildPage4SkuSummary(){
  return buildPage4SkuSummary_();
}

function getPage4InitialPayloadUngated_(mode){
 return page34CachedPayload_('p4initial',{mode:String(mode||'SOO').toUpperCase()},true,function(){
  const started=Date.now(),readStarted=Date.now(),src=page4ReadSource_(),readMs=Date.now()-readStarted;
  const metaStarted=Date.now(),meta=page4BuildMeta_(src),metaMs=Date.now()-metaStarted;
  const year=meta.years.includes('2026')?2026:Number(meta.years[meta.years.length-1]);
  const aggregateStarted=Date.now(),data=page4BuildData_(src,meta,{mode:'SOO',year:year}),dataSO=page4BuildData_(src,meta,{mode:'SO',year:year}),aggregateMs=Date.now()-aggregateStarted;
  return {meta:meta,data:data,dataSO:dataSO,diagnostics:{source:src.sourceName,sourceRows:src.sourceRows,readMs:readMs,metaMs:metaMs,aggregateMs:aggregateMs,totalMs:Date.now()-started}};
 },90);
}
function getPage4BothSkuDataUngated_(filtersByMode){
 return page34CachedPayload_('p4bothsku',filtersByMode||{},true,function(){
  const started=Date.now(),readStarted=Date.now(),src=page4ReadSource_(),readMs=Date.now()-readStarted;
  const metaStarted=Date.now(),meta=page4BuildMeta_(src),metaMs=Date.now()-metaStarted;
  filtersByMode=filtersByMode||{};
  const aggregateStarted=Date.now();
  const dataSO=page4BuildData_(src,meta,Object.assign({},filtersByMode.so||{},{mode:'SO'}));
  const dataSOO=page4BuildData_(src,meta,Object.assign({},filtersByMode.soo||{},{mode:'SOO'}));
  const aggregateMs=Date.now()-aggregateStarted;
  const diagnostics={source:src.sourceName,sourceRows:src.sourceRows,readMs:readMs,metaMs:metaMs,aggregateMs:aggregateMs,totalMs:Date.now()-started};
  dataSO.diagnostics=Object.assign({},diagnostics);dataSOO.diagnostics=Object.assign({},diagnostics);
  return {dataSO:dataSO,dataSOO:dataSOO,diagnostics:diagnostics};
 },75);
}

/** Read-only Page 4 source and aggregation audit. Run after RAW/INDEX parity checks. */
function auditPage4SourceIntegrity(){
 const started=Date.now(),src=page4ReadSource_(),meta=page4BuildMeta_(src);
 const years=(meta.years||[]).map(Number).filter(Number.isFinite);
 const year=years.includes(2026)?2026:(years[years.length-1]||new Date().getFullYear());
 const so=page4BuildData_(src,meta,{mode:'SO',year:year});
 const soo=page4BuildData_(src,meta,{mode:'SOO',year:year});
 const monthValues=data=>Object.fromEntries((data.monthsUsed||[]).map(m=>[m,data.rows.reduce((sum,r)=>sum+(Number(r.months[PAGE4_MONTHS_.indexOf(m)])||0),0)]));
 const props=PropertiesService.getScriptProperties();
 const masterCounts=new Map();
 (src.master.sku||[]).forEach(v=>{const key=page2Key_(v);if(key)masterCounts.set(key,(masterCounts.get(key)||0)+1);});
 const factSkuKeys=new Set((src.columns.sku||[]).map(page2Key_).filter(Boolean));
 const missingMasterKeys=Array.from(factSkuKeys).filter(key=>!masterCounts.has(key));
 const report={ok:true,readOnly:true,source:src.sourceName,physicalFactRows:src.sourceRows,
  sourceRows:meta.sourceRows,sooSourceRows:meta.sooRows,allSalesSourceRows:meta.soModeRows,
  skuMaster:{rows:src.masterRows,distinctKeys:masterCounts.size,keyHeader:src.masterKey,
   duplicateKeys:Array.from(masterCounts.values()).filter(n=>n>1).length,missingFactSkuKeys:missingMasterKeys.length,
   missingFactSkuSample:missingMasterKeys.slice(0,20)},
  year:year,so:{skuCount:so.skuCount,matchedSourceRows:so.matchedSourceRows,totalValue:so.totals.value,monthValues:monthValues(so)},
  soo:{skuCount:soo.skuCount,matchedSourceRows:soo.matchedSourceRows,totalValue:soo.totals.value,monthValues:monthValues(soo)},
  indexStatus:props.getProperty('MANTUL_READ_INDEX_STATUS')||'',page34FactStatus:props.getProperty('PAGE34_FACT_STATUS')||'',
  elapsedMs:Date.now()-started};
 Logger.log('PAGE 4 SOURCE INTEGRITY AUDIT\n'+JSON.stringify(report,null,2));
 return report;
}

function getPage4SkuDataUngated_(filters){
 return page34CachedPayload_('p4sku',filters||{},true,function(){
  const started=Date.now(),readStarted=Date.now(),src=page4ReadSource_(),readMs=Date.now()-readStarted;
  const metaStarted=Date.now(),meta=page4BuildMeta_(src),metaMs=Date.now()-metaStarted;
  const aggregateStarted=Date.now(),data=page4BuildData_(src,meta,filters),aggregateMs=Date.now()-aggregateStarted;
  data.diagnostics={source:src.sourceName,sourceRows:src.sourceRows,readMs:readMs,metaMs:metaMs,aggregateMs:aggregateMs,totalMs:Date.now()-started};return data;
 },75);
}


/* Maintenance Gate wrappers: admission is checked before source resolution or cache access. */
function getPage4InitialPayload(mode) {
  return mantulGateRunRead_('PAGE4_INITIAL',function(){ return getPage4InitialPayloadUngated_(mode); });
}

function getPage4BothSkuData(arg) {
  return mantulGateRunRead_('PAGE4_BOTH_SKU',function(){ return getPage4BothSkuDataUngated_(arg); });
}

function getPage4SkuData(arg) {
  return mantulGateRunRead_('PAGE4_SKU',function(){ return getPage4SkuDataUngated_(arg); });
}


/**
 * Read-only audit of the one active Stock snapshot. This intentionally does not
 * join quantities to sales SKU until the SKU master key and unit contract are
 * verified. Never scans historical STOCK_SNAP_* or STOCK_FAILED_* sheets.
 */
function auditPage4ActiveStockSnapshot() {
  const props=PropertiesService.getScriptProperties();
  const rawPointer=props.getProperty('MANTUL_STOCK_ACTIVE_SNAPSHOT')||'';
  if(!rawPointer)throw new Error('ACTIVE_STOCK_SNAPSHOT_NOT_CONFIGURED');
  let pointer;
  try{pointer=JSON.parse(rawPointer);}catch(e){throw new Error('ACTIVE_STOCK_POINTER_INVALID_JSON');}
  const sheetName=String(pointer.sheetName||'').trim();
  if(!sheetName||!/^STOCK_SNAP_/.test(sheetName))throw new Error('ACTIVE_STOCK_POINTER_INVALID_SHEET');
  const ss=getDatabase_(),sheet=ss.getSheetByName(sheetName);
  if(!sheet)throw new Error('ACTIVE_STOCK_SNAPSHOT_SHEET_MISSING: '+sheetName);
  const lastRow=sheet.getLastRow(),lastCol=sheet.getLastColumn();
  if(lastRow<2)throw new Error('ACTIVE_STOCK_SNAPSHOT_EMPTY: '+sheetName);
  const headers=sheet.getRange(1,1,1,lastCol).getDisplayValues()[0].map(v=>String(v||'').trim());
  const required=['SNAPSHOT_ID','SOURCE_KEY','ENTITY','ITEM_CODE','ITEM_NAME','GOOD_STOCK','BDP','CLOSING_STOCK','UOM_STD','UOM_TRANS','SKU_MAPPED'];
  const missing=required.filter(h=>headers.indexOf(h)<0);
  if(missing.length)throw new Error('ACTIVE_STOCK_SNAPSHOT_SCHEMA_INVALID: '+missing.join(','));
  const ix={};required.forEach(h=>ix[h]=headers.indexOf(h));
  const rows=sheet.getRange(2,1,lastRow-1,lastCol).getValues();
  const bySource={},byEntity={},uomCounts={},unknownSku=[],blankUom=[],duplicateKeys=[];
  const seen={};let mappedRows=0,unknownRows=0,blankItemCodes=0;
  rows.forEach((r,i)=>{
    const source=String(r[ix.SOURCE_KEY]||''),entity=String(r[ix.ENTITY]||''),code=String(r[ix.ITEM_CODE]||'').trim();
    if(!code)blankItemCodes++;
    const key=entity+'|'+code;
    if(code&&seen[key])duplicateKeys.push({key:key,rows:[seen[key],i+2]});
    if(code)seen[key]=i+2;
    const mapped=r[ix.SKU_MAPPED]===true||String(r[ix.SKU_MAPPED]).toUpperCase()==='TRUE';
    if(mapped)mappedRows++;else{unknownRows++;if(unknownSku.length<30)unknownSku.push({row:i+2,source:source,entity:entity,itemCode:code,itemName:String(r[ix.ITEM_NAME]||'')});}
    const uom=String(r[ix.UOM_STD]||'').trim()+' / '+String(r[ix.UOM_TRANS]||'').trim();
    uomCounts[uom]=(uomCounts[uom]||0)+1;
    if(!String(r[ix.UOM_STD]||'').trim()&&!String(r[ix.UOM_TRANS]||'').trim()&&blankUom.length<30)
      blankUom.push({row:i+2,source:source,entity:entity,itemCode:code});
    bySource[source]=(bySource[source]||0)+1;
    byEntity[entity]=(byEntity[entity]||0)+1;
  });
  const result={ok:blankItemCodes===0&&duplicateKeys.length===0,readOnly:true,
    activeSnapshot:sheetName,batchId:pointer.batchId||'',importedAt:pointer.importedAt||'',
    pointerRowCount:Number(pointer.rowCount)||null,actualDataRows:rows.length,
    signature:pointer.signature||'',schemaHeaders:headers,bySource:bySource,byEntity:byEntity,
    skuMappedRows:mappedRows,unknownSkuRows:unknownRows,unknownSkuSample:unknownSku,
    blankUomRows:Object.keys(uomCounts).reduce((n,k)=>n+(k===' / '?uomCounts[k]:0),0),
    blankUomSample:blankUom,uomDistribution:uomCounts,blankItemCodes:blankItemCodes,
    duplicateEntityItemKeys:duplicateKeys.slice(0,30),
    note:'Read-only audit only. Stock quantities are not joined to Page 4 sales and no DOI/PO is calculated.'};
  Logger.log('PAGE4 ACTIVE STOCK SNAPSHOT AUDIT\\n'+JSON.stringify(result,null,2));
  return result;
}
