/**
 * MANTUL FACT COMPACTION — READ-ONLY CANDIDATE REVIEW
 *
 * Compares the verified P2/P34 merge candidates with the currently active
 * production FACT read models by running the real Page 2/3/4 aggregators.
 * Reads production and test candidates only. Never writes sheets/properties,
 * never changes selectors, and never publishes.
 */
const MANTUL_REVIEW_P2_SPREADSHEET_ID_ = '1gMcbmBN69U7LgDugVaOU5h8qNtYC1t6gmk54YV3rrAA';
const MANTUL_REVIEW_P34_SPREADSHEET_ID_ = '1eNX4t-NNWRzDdTEE2IwBo39H1S86nSqjxriw_7QStII';
const MANTUL_REVIEW_P2_SHEET_ = '__MANTUL_P2_MERGED';
const MANTUL_REVIEW_P34_SHEET_ = '__MANTUL_P34_MERGED';

function mantulReviewStable_(value) {
  if (Array.isArray(value)) return value.map(mantulReviewStable_);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).sort().forEach(k => { out[k] = mantulReviewStable_(value[k]); });
    return out;
  }
  return value;
}
function mantulReviewEqual_(a, b) {
  let mismatch = null;
  const walk = (left, right, path) => {
    if (mismatch) return;
    if (typeof left === 'number' && typeof right === 'number') {
      const tolerance = Math.max(1e-7, Math.abs(left) * 1e-14);
      if (Math.abs(left - right) > tolerance) mismatch = {path:path,left:left,right:right,tolerance:tolerance};
      return;
    }
    if (left === right) return;
    if (left == null || right == null || typeof left !== typeof right) {
      mismatch = {path:path,left:left,right:right}; return;
    }
    if (Array.isArray(left) || Array.isArray(right)) {
      if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
        mismatch = {path:path,leftLength:left && left.length,rightLength:right && right.length}; return;
      }
      for (let i=0; i<left.length && !mismatch; i++) walk(left[i],right[i],path+'['+i+']');
      return;
    }
    if (typeof left === 'object') {
      const lk = Object.keys(left).sort(), rk = Object.keys(right).sort();
      if (JSON.stringify(lk) !== JSON.stringify(rk)) { mismatch={path:path,leftKeys:lk,rightKeys:rk}; return; }
      for (let i=0; i<lk.length && !mismatch; i++) walk(left[lk[i]],right[rk[i]],path+'.'+lk[i]);
      return;
    }
    mismatch = {path:path,left:left,right:right};
  };
  walk(a,b,'$');
  const leftJson = JSON.stringify(mantulReviewStable_(a));
  const rightJson = JSON.stringify(mantulReviewStable_(b));
  return {ok:!mismatch,leftBytes:leftJson.length,rightBytes:rightJson.length,mismatch:mismatch,
    numericTolerance:'max(1e-7, abs(reference)*1e-14)'};
}
function mantulReviewReadCandidate_(spreadsheetId, expectedName, sheetName, headers) {
  const ss = SpreadsheetApp.openById(spreadsheetId);
  if (ss.getName() !== expectedName) throw new Error('STOP: nama spreadsheet candidate tidak cocok: ' + ss.getName());
  const sh = ss.getSheetByName(sheetName);
  if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() !== headers.length) {
    throw new Error('STOP: sheet candidate hilang atau dimensinya berubah: ' + sheetName);
  }
  const actual = sh.getRange(1, 1, 1, headers.length).getDisplayValues()[0].map(String);
  if (actual.some((v, i) => v !== headers[i])) throw new Error('STOP: header candidate berubah: ' + sheetName);
  return { spreadsheet: ss, sheet: sh, rows: sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues() };
}
function mantulReviewP2Rows_(rows) {
  return rows.map(r => [
    r[0], page2Month_(r[1]), r[2], r[3], r[4], r[5], r[6], r[7], r[8],
    page2Key_(r[9]) || 'SALESMAN', r[10], r[11], r[12], r[13],
    Number(r[14]) || 0, Number(r[15]) || 1
  ]);
}
function mantulReviewP34Rows_(rows) {
  return rows.map(r => r.slice(0, 18).concat([Number(r[18]) || 1]));
}
function mantulReviewPage4Source_(rows, baseline) {
  return {
    sourceRows: rows.length,
    columns: {
      year: rows.map(r => r[0]), month: rows.map(r => r[1]), dd: rows.map(r => r[2]),
      customer: rows.map(r => r[4]), pic: rows.map(r => r[6]), subdist: rows.map(r => r[5]),
      brand: rows.map(r => r[7]), subbrand: rows.map(r => r[8]), category: rows.map(r => r[9]),
      sbu: rows.map(r => r[10]), salesType: rows.map(r => r[11]), value: rows.map(r => r[14]),
      sku: rows.map(r => r[16]), sourceRows: rows.map(r => Number(r[18]) || 1)
    },
    master: baseline.master,
    masterRows: baseline.masterRows,
    masterKey: baseline.masterKey,
    sourceName: MANTUL_REVIEW_P34_SHEET_
  };
}


function mantulReviewP2TrendSamples_(liveData, candidateData) {
  const pick = data => (data.customerTrend && data.customerTrend.topValue || []).slice(0, 12)
    .map(x => ({name:x.name,subdist:x.subdist,value:x.value,lyValue:x.lyValue,ctr:x.ctr}));
  return {live:pick(liveData),candidate:pick(candidateData)};
}
function mantulReviewP4RowSamples_(liveData, candidateData) {
  const pick = data => (data.rows || []).slice(0, 12).map(x => ({
    sbu:x.sbu,sku:x.sku,entity:x.entity,totalValue:x.totalValue,avg3:x.avg3,avg6:x.avg6
  }));
  return {live:pick(liveData),candidate:pick(candidateData)};
}
function mantulReviewP4EntityConflicts_(rows, mode, year) {
  const groups = new Map(), c = {
    year:rows.map(r=>r[0]), month:rows.map(r=>r[1]), subdist:rows.map(r=>r[5]),
    sbu:rows.map(r=>r[10]), salesType:rows.map(r=>r[11]), sku:rows.map(r=>r[16])
  };
  for (let i=0;i<rows.length;i++) {
    if (Number(c.year[i])!==year) continue;
    if (mode==='SOO' && page2Key_(c.salesType[i])!=='SOO') continue;
    const entity=mode==='SO'?page2Key_(page2Text_(c.subdist[i])):page34Entity_([null,null,null,null,null,c.subdist[i]],mode);
    if (mode==='SO' && !['EPM BAC','EPM LSE'].includes(entity)) continue;
    const sku=page2Text_(c.sku[i]),sbu=page2Text_(c.sbu[i])||'LAINNYA';
    if(!sku||!entity)continue;
    const key=sbu+'|'+page2Key_(sku);
    if(!groups.has(key))groups.set(key,{sbu:sbu,sku:sku,entities:new Set()});
    groups.get(key).entities.add(entity);
  }
  const conflicts=Array.from(groups.values()).filter(x=>x.entities.size>1)
    .map(x=>({sbu:x.sbu,sku:x.sku,entities:Array.from(x.entities).sort()}));
  return {skuGroups:groups.size,conflictGroups:conflicts.length,samples:conflicts.slice(0,20)};
}
function mantulReviewP4EntityMismatches_(liveData,candidateData) {
  const key=x=>String(x.sbu||'')+'|'+page2Key_(x.sku);
  const index=data=>new Map((data.rows||[]).map(x=>[key(x),x]));
  const a=index(liveData),b=index(candidateData),out=[];
  a.forEach((x,k)=>{const y=b.get(k);if(y&&x.entity!==y.entity)out.push({
    sbu:x.sbu,sku:x.sku,liveEntity:x.entity,candidateEntity:y.entity,
    liveValue:x.totalValue,candidateValue:y.totalValue,valueDelta:(Number(y.totalValue)||0)-(Number(x.totalValue)||0)
  });});
  return {mismatchGroups:out.length,samples:out.slice(0,20)};
}

/** Run once from Apps Script editor. Read-only; expected runtime may be several minutes. */
function auditMantulCompactionCandidateParity() {
  const started = Date.now();
  const p2Headers = PAGE2_FACT_HEADERS_;
  const p34Headers = PAGE34_FACT_HEADERS_;
  const p2Candidate = mantulReviewReadCandidate_(
    MANTUL_REVIEW_P2_SPREADSHEET_ID_, 'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK',
    MANTUL_REVIEW_P2_SHEET_, p2Headers);
  const p34Candidate = mantulReviewReadCandidate_(
    MANTUL_REVIEW_P34_SPREADSHEET_ID_, 'SALES PERFORMANCE DATABASE 2026 - P34 MERGE CANDIDATE',
    MANTUL_REVIEW_P34_SHEET_, p34Headers);

  // Require the actual active production FACT sheets; do not silently compare
  // against the raw index fallback.
  const p2LiveSheet = page2Source_();
  if (p2LiveSheet.getName() !== PAGE2_FACT_SHEET_) {
    throw new Error('STOP: Page 2 production selector tidak sedang memakai P2_OUTLET_FACT; parity audit dibatalkan.');
  }
  const p2LiveRows = page2Read_(p2LiveSheet);
  const p2CandidateRows = mantulReviewP2Rows_(p2Candidate.rows);
  const p2MetaLive = page2BuildMeta_(p2LiveRows);
  const p2MetaCandidate = page2BuildMeta_(p2CandidateRows);
  const p2Year = Number(p2MetaLive.years.includes('2026') ? '2026' : p2MetaLive.years[p2MetaLive.years.length - 1]);
  const p2Months = (p2MetaLive.monthsByYear || {})[String(p2Year)] || [];
  const p2DefaultLive = page2BuildDashboardData_({ year: p2Year, months: p2Months }, p2LiveRows);
  const p2DefaultCandidate = page2BuildDashboardData_({ year: p2Year, months: p2Months }, p2CandidateRows);
  const p2Brand = (p2MetaLive.brands || [])[0] || '';
  const p2FilteredLive = page2BuildDashboardData_(
    { year: p2Year, months: p2Months, brands: p2Brand ? [p2Brand] : [] }, p2LiveRows);
  const p2FilteredCandidate = page2BuildDashboardData_(
    { year: p2Year, months: p2Months, brands: p2Brand ? [p2Brand] : [] }, p2CandidateRows);

  const p34Live = page34ReadEventIndex_();
  if (p34Live.source !== PAGE34_FACT_SHEET_) {
    throw new Error('STOP: Page 3/4 production selector tidak sedang memakai P34_EVENT_FACT; parity audit dibatalkan.');
  }
  const p34CandidateRows = mantulReviewP34Rows_(p34Candidate.rows);
  const p3MetaLive = page3BuildMeta_(p34Live.rows);
  const p3MetaCandidate = page3BuildMeta_(p34CandidateRows);
  const p3Year = Number(p3MetaLive.years.includes('2026') ? '2026' : p3MetaLive.years[p3MetaLive.years.length - 1]);
  const p3Months = (p3MetaLive.monthsByYear || {})[String(p3Year)] || [];
  const p3Live = page3BuildData_(p34Live.rows,
    { mode: 'SOO', year: p3Year, months: p3Months, page: 1, pageSize: 25, metric: 'value' }, p3MetaLive);
  const p3Candidate = page3BuildData_(p34CandidateRows,
    { mode: 'SOO', year: p3Year, months: p3Months, page: 1, pageSize: 25, metric: 'value' }, p3MetaCandidate);

  // Page 4 needs the live SKU master; both sides use that exact same master.
  const p4LiveSource = page4ReadSource_();
  const p4CandidateSource = mantulReviewPage4Source_(p34CandidateRows, p4LiveSource);
  const p4MetaLive = page4BuildMeta_(p4LiveSource);
  const p4MetaCandidate = page4BuildMeta_(p4CandidateSource);
  const p4Year = Number(p4MetaLive.years.includes('2026') ? '2026' : p4MetaLive.years[p4MetaLive.years.length - 1]);
  const p4SoLive = page4BuildData_(p4LiveSource, p4MetaLive, { mode: 'SO', year: p4Year });
  const p4SoCandidate = page4BuildData_(p4CandidateSource, p4MetaCandidate, { mode: 'SO', year: p4Year });
  const p4SooLive = page4BuildData_(p4LiveSource, p4MetaLive, { mode: 'SOO', year: p4Year });
  const p4SooCandidate = page4BuildData_(p4CandidateSource, p4MetaCandidate, { mode: 'SOO', year: p4Year });

  const checks = {
    p2Meta: mantulReviewEqual_(p2MetaLive, p2MetaCandidate),
    p2Default: mantulReviewEqual_(p2DefaultLive, p2DefaultCandidate),
    p2Filtered: mantulReviewEqual_(p2FilteredLive, p2FilteredCandidate),
    p3Meta: mantulReviewEqual_(p3MetaLive, p3MetaCandidate),
    p3DefaultSOO: mantulReviewEqual_(p3Live, p3Candidate),
    p4Meta: mantulReviewEqual_(p4MetaLive, p4MetaCandidate),
    p4SO: mantulReviewEqual_(p4SoLive, p4SoCandidate),
    p4SOO: mantulReviewEqual_(p4SooLive, p4SooCandidate)
  };
  // Supplemental diagnostics: identify ordering-only P2 differences and
  // determine whether Page 4 entity labels are ambiguous for SBU+SKU groups.
  const diagnostics = {
    p2DefaultTopValue: mantulReviewP2TrendSamples_(p2DefaultLive, p2DefaultCandidate),
    p2FilteredTopValue: mantulReviewP2TrendSamples_(p2FilteredLive, p2FilteredCandidate),
    p4SO: {
      liveEntityConflicts: mantulReviewP4EntityConflicts_(p34Live.rows, 'SO', p4Year),
      candidateEntityConflicts: mantulReviewP4EntityConflicts_(p34CandidateRows, 'SO', p4Year),
      rowEntityMismatches: mantulReviewP4EntityMismatches_(p4SoLive, p4SoCandidate),
      liveRows: mantulReviewP4RowSamples_(p4SoLive, p4SoCandidate)
    },
    p4SOO: {
      liveEntityConflicts: mantulReviewP4EntityConflicts_(p34Live.rows, 'SOO', p4Year),
      candidateEntityConflicts: mantulReviewP4EntityConflicts_(p34CandidateRows, 'SOO', p4Year),
      rowEntityMismatches: mantulReviewP4EntityMismatches_(p4SooLive, p4SooCandidate),
      liveRows: mantulReviewP4RowSamples_(p4SooLive, p4SooCandidate)
    }
  };
  const allOk = Object.keys(checks).every(k => checks[k].ok);
  const report = {
    ok: allOk, readOnly: true, phase: allOk ? 'CANDIDATE_PARITY_PASS' : 'CANDIDATE_PARITY_MISMATCH',
    productionSources: { page2: p2LiveSheet.getName(), page34: p34Live.source },
    candidates: {
      p2: { spreadsheet: p2Candidate.spreadsheet.getName(), rows: p2Candidate.rows.length },
      p34: { spreadsheet: p34Candidate.spreadsheet.getName(), rows: p34Candidate.rows.length }
    },
    sourceRowTotals: {
      p2Live: p2LiveRows.reduce((s, r) => s + (Number(r[15]) || 1), 0),
      p2Candidate: p2CandidateRows.reduce((s, r) => s + (Number(r[15]) || 1), 0),
      p34Live: p34Live.rows.reduce((s, r) => s + (Number(r[18]) || 1), 0),
      p34Candidate: p34CandidateRows.reduce((s, r) => s + (Number(r[18]) || 1), 0)
    },
    periods: { p2Year: p2Year, p2Months: p2Months, p3Year: p3Year, p3Months: p3Months, p4Year: p4Year },
    p2FilteredBrand: p2Brand,
    checks: checks,
    diagnostics: diagnostics,
    elapsedMs: Date.now() - started,
    message: allOk
      ? 'Seluruh metadata dan agregasi Page 2/3/4 identik antara FACT aktif dan candidate. Tidak ada publish.'
      : 'Ada perbedaan agregasi. Candidate dipertahankan; tidak ada publish.'
  };
  Logger.log('MANTUL COMPACTION CANDIDATE PARITY AUDIT\n' + JSON.stringify(report, null, 2));
  return report;
}


/**
 * Focused read-only P2 identity diagnostic.
 * Shows whether one SUBDIST + CUSTOMER CODE outlet has multiple CUSTOMER NAME
 * labels and whether live/candidate encounter those labels in different order.
 */
function mantulReviewP2IdentityGroups_(rows, year, months, brand) {
  const monthSet=new Set(months.map(page2Month_));
  const groups=new Map();
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    if(page2Key_(r[7])!=='SOO')continue;
    if(brand&&page2Key_(r[4])!==page2Key_(brand))continue;
    const y=Number(r[0]),m=page2Month_(r[1]);
    if((y!==year&&y!==year-1)||!monthSet.has(m))continue;
    const name=page2Text_(r[5]),subdist=page2Text_(r[8]),code=page2Key_(r[13]);
    if(!name||!subdist||!code||['0','OTHERSB','#VALUE!'].includes(code))continue;
    const key=page2ExactCompositeKey_([subdist,code]);
    let g=groups.get(key);
    if(!g){g={subdist:subdist,customerCode:code,names:new Map()};groups.set(key,g);}
    let n=g.names.get(name);
    if(!n){n={name:name,firstRow:i+1,value:0,lyValue:0};g.names.set(name,n);}
    const v=Number(r[14])||0;
    if(y===year)n.value+=v;else n.lyValue+=v;
  }
  return Array.from(groups.values()).filter(g=>g.names.size>1).map(g=>({
    subdist:g.subdist,customerCode:g.customerCode,
    names:Array.from(g.names.values()).sort((a,b)=>a.firstRow-b.firstRow).map(n=>({
      name:n.name,firstRow:n.firstRow,value:n.value,lyValue:n.lyValue
    }))
  }));
}

function mantulReviewP2NamedIdentityRows_(rows, year, months, brand, targetNames) {
  const monthSet=new Set(months.map(page2Month_)),targets=new Set(targetNames.map(page2Key_)),out=new Map();
  for(let i=0;i<rows.length;i++){
    const r=rows[i],name=page2Text_(r[5]),nameKey=page2Key_(name);
    if(!targets.has(nameKey)||page2Key_(r[7])!=='SOO')continue;
    if(brand&&page2Key_(r[4])!==page2Key_(brand))continue;
    const y=Number(r[0]),m=page2Month_(r[1]);
    if((y!==year&&y!==year-1)||!monthSet.has(m))continue;
    const subdist=page2Text_(r[8]),code=page2Key_(r[13]);
    if(!subdist||!code||['0','OTHERSB','#VALUE!'].includes(code))continue;
    const key=page2ExactCompositeKey_([nameKey,subdist,code]);
    let x=out.get(key);
    if(!x){x={name:name,subdist:subdist,customerCode:code,firstRow:i+1,value:0,lyValue:0};out.set(key,x);}
    const value=Number(r[14])||0;if(y===year)x.value+=value;else x.lyValue+=value;
  }
  return Array.from(out.values());
}

/** Run from Apps Script editor; compact output, read-only, no production writes. */
function auditMantulP2CandidateIdentityDetails() {
  const liveSheet=page2Source_();
  if(liveSheet.getName()!==PAGE2_FACT_SHEET_)throw new Error('STOP: P2 source bukan P2_OUTLET_FACT.');
  const live=page2Read_(liveSheet);
  const candidate=mantulReviewReadCandidate_(
    MANTUL_REVIEW_P2_SPREADSHEET_ID_,'SALES PERFORMANCE DATABASE 2026 - SORT BENCHMARK',
    MANTUL_REVIEW_P2_SHEET_,PAGE2_FACT_HEADERS_).rows.map(r=>[
      r[0],page2Month_(r[1]),r[2],r[3],r[4],r[5],r[6],r[7],r[8],
      page2Key_(r[9])||'SALESMAN',r[10],r[11],r[12],r[13],Number(r[14])||0,Number(r[15])||1
    ]);
  const meta=page2BuildMeta_(live),year=Number(meta.years.includes('2026')?'2026':meta.years[meta.years.length-1]);
  const months=(meta.monthsByYear||{})[String(year)]||[];
  const brand=(meta.brands||[])[0]||'';
  const liveAll=mantulReviewP2IdentityGroups_(live,year,months,'');
  const candAll=mantulReviewP2IdentityGroups_(candidate,year,months,'');
  const liveBrand=mantulReviewP2IdentityGroups_(live,year,months,brand);
  const candBrand=mantulReviewP2IdentityGroups_(candidate,year,months,brand);
  const targets=['YASRIZAL','DONI KURNIAWAN'];
  const report={ok:true,readOnly:true,year:year,months:months,filteredBrand:brand,
    default:{liveMultiNameKeys:liveAll.length,candidateMultiNameKeys:candAll.length,
      liveSamples:liveAll.slice(0,12),candidateSamples:candAll.slice(0,12),
      liveTargetRows:mantulReviewP2NamedIdentityRows_(live,year,months,'',targets),
      candidateTargetRows:mantulReviewP2NamedIdentityRows_(candidate,year,months,'',targets)},
    filtered:{liveMultiNameKeys:liveBrand.length,candidateMultiNameKeys:candBrand.length,
      liveSamples:liveBrand.slice(0,12),candidateSamples:candBrand.slice(0,12),
      liveTargetRows:mantulReviewP2NamedIdentityRows_(live,year,months,brand,targets),
      candidateTargetRows:mantulReviewP2NamedIdentityRows_(candidate,year,months,brand,targets)},
    note:'firstRow adalah urutan baris pada masing-masing FACT; targetRows menelusuri customer code/subdist dan kontribusi VALUE/LY VALUE khusus nama yang mismatch.'};
  Logger.log('MANTUL P2 CANDIDATE IDENTITY DETAILS\\n'+JSON.stringify(report,null,2));
  return report;
}

/**
 * Compact read-only P4 diagnostic: list SBU+SKU groups represented by more
 * than one entity, with per-entity VALUE and source-row totals in live/candidate.
 */
function mantulReviewP4EntityGroups_(rows, mode, year) {
  const groups=new Map();
  for(let i=0;i<rows.length;i++){
    const r=rows[i],y=Number(r[0]),m=page2Month_(r[1]);
    if(y!==year||!PAGE4_MONTHS_.includes(m))continue;
    if(mode==='SOO'&&page2Key_(r[11])!=='SOO')continue;
    const entity=page2Key_(page2Text_(r[5]));
    if(!PAGE34_ENTITIES_.includes(entity))continue;
    if(mode==='SO'&&!['EPM BAC','EPM LSE'].includes(entity))continue;
    const sku=page2Text_(r[16]),sbu=page2Text_(r[10])||'LAINNYA';
    if(!sku)continue;
    const key=page2ExactCompositeKey_([sbu,page2Key_(sku)]);
    let g=groups.get(key);
    if(!g){g={sbu:sbu,sku:sku,entities:new Map()};groups.set(key,g);}
    let e=g.entities.get(entity);
    if(!e){e={entity:entity,value:0,sourceRows:0};g.entities.set(entity,e);}
    e.value+=Number(r[14])||0;e.sourceRows+=Number(r[18])||1;
  }
  return Array.from(groups.values()).filter(g=>g.entities.size>1).map(g=>({
    sbu:g.sbu,sku:g.sku,
    entities:Array.from(g.entities.values()).sort((a,b)=>a.entity.localeCompare(b.entity))
  }));
}

/** Run from Apps Script editor; compact output, read-only, no production writes. */
function auditMantulP4CandidateEntityDetails() {
  const liveRead=page34ReadEventIndex_();
  if(liveRead.source!==PAGE34_FACT_SHEET_)throw new Error('STOP: P34 source bukan P34_EVENT_FACT.');
  const live=liveRead.rows;
  const candidate=mantulReviewReadCandidate_(
    MANTUL_REVIEW_P34_SPREADSHEET_ID_,'SALES PERFORMANCE DATABASE 2026 - P34 MERGE CANDIDATE',
    MANTUL_REVIEW_P34_SHEET_,PAGE34_FACT_HEADERS_).rows.map(r=>r.slice(0,18).concat([Number(r[18])||1]));
  const year=2026;
  const report={ok:true,readOnly:true,year:year,
    SO:{live:mantulReviewP4EntityGroups_(live,'SO',year).slice(0,20),
      candidate:mantulReviewP4EntityGroups_(candidate,'SO',year).slice(0,20)},
    SOO:{live:mantulReviewP4EntityGroups_(live,'SOO',year).slice(0,20),
      candidate:mantulReviewP4EntityGroups_(candidate,'SOO',year).slice(0,20)},
    note:'SO mengikuti filter entity EPM BAC/EPM LSE; SOO hanya baris SALES TYPE=SOO. Grup ditampilkan bila SBU+SKU memiliki lebih dari satu entity.'};
  Logger.log('MANTUL P4 CANDIDATE ENTITY DETAILS\\n'+JSON.stringify(report,null,2));
  return report;
}
