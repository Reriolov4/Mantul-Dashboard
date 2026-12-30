/**
 * Fast-read Drive JSON cache for large fact tables (P34_EVENT_FACT, P2_OUTLET_FACT).
 * L1: compressed ScriptCache chunks for low-latency repeated reads.
 * L2: gzip-compressed Drive blob for durable fallback; legacy plain JSON remains readable.
 * Spreadsheet reads remain the rebuild fallback. Cache is never authoritative.
 */

function mantulFastCacheKey_(cacheKey, expectedSignature) {
  const raw = String(cacheKey) + '|' + String(expectedSignature);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw, Utilities.Charset.UTF_8);
  return 'MFR2_' + Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, '');
}

function mantulFastCacheRead_(cacheKey, expectedSignature) {
  const started = Date.now();
  const result = {hit:false, reason:'L1_MISS_UNKNOWN', manifestMs:0, chunksMs:0, decodeMs:0, chunkCount:0};
  try {
    const cache = CacheService.getScriptCache();
    const base = mantulFastCacheKey_(cacheKey, expectedSignature);
    let t = Date.now();
    const manifest = cache.get(base + '_N');
    result.manifestMs = Date.now() - t;
    if (manifest == null) { result.reason = 'L1_MISS_NO_MANIFEST'; result.elapsedMs = Date.now()-started; return result; }
    const count = Number(manifest);
    result.chunkCount = count;
    if (!Number.isInteger(count) || count < 1 || count > 12) { result.reason = 'L1_MISS_INVALID_COUNT'; result.elapsedMs = Date.now()-started; return result; }
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(base + '_' + i);
    t = Date.now();
    const parts = cache.getAll(keys);
    result.chunksMs = Date.now() - t;
    if (keys.some(k => parts[k] == null)) { result.reason = 'L1_MISS_MISSING_CHUNK'; result.missingChunks = keys.filter(k => parts[k] == null).length; result.elapsedMs = Date.now()-started; return result; }
    const encoded = keys.map(k => parts[k]).join('');
    result.encodedChars = encoded.length;
    t = Date.now();
    const bytes = Utilities.base64Decode(encoded);
    const json = Utilities.ungzip(Utilities.newBlob(bytes, 'application/gzip')).getDataAsString('UTF-8');
    result.decodeMs = Date.now() - t;
    result.hit = true; result.reason = 'L1_HIT'; result.jsonChars = json.length; result.elapsedMs = Date.now()-started;
    return Object.assign(result, {json:json});
  } catch (e) {
    result.reason = 'L1_MISS_DECODE_ERROR';
    result.error = String(e && e.message || e).slice(0,180);
    result.elapsedMs = Date.now()-started;
    return result;
  }
}

function mantulFastCacheWrite_(cacheKey, expectedSignature, json) {
  const started = Date.now();
  const result = {ok:false, reason:'L1_WRITE_UNKNOWN'};
  try {
    result.jsonChars = json.length;
    // These two durable fact payloads are far beyond the ScriptCache L1 budget.
    // Avoid spending time gzip/Base64-encoding them on every Drive fallback.
    if ((cacheKey === 'P2_OUTLET_FACT' || cacheKey === 'P34_EVENT_FACT_V2') && json.length > 10000000) {
      result.reason = 'L1_WRITE_SKIPPED_KNOWN_OVERSIZE';
      result.elapsedMs = Date.now()-started;
      return result;
    }
    const blob = Utilities.gzip(Utilities.newBlob(json, 'application/json'));
    const bytes = blob.getBytes();
    const encoded = Utilities.base64Encode(bytes);
    const chunkSize = 80000;
    const count = Math.ceil(encoded.length / chunkSize);
    result.gzipBytes = bytes.length;
    result.encodedChars = encoded.length;
    result.chunkCount = count;
    if (!count || count > 12 || encoded.length > 900000) {
      result.reason = 'L1_WRITE_SKIPPED_TOO_LARGE';
      result.elapsedMs = Date.now()-started;
      return result;
    }
    const cache = CacheService.getScriptCache();
    const base = mantulFastCacheKey_(cacheKey, expectedSignature);
    const values = {};
    for (let i = 0; i < count; i++) values[base + '_' + i] = encoded.slice(i * chunkSize, (i + 1) * chunkSize);
    values[base + '_N'] = String(count);
    cache.putAll(values, 600);
    result.ok = true; result.reason = 'L1_WRITE_OK'; result.elapsedMs = Date.now()-started;
    return result;
  } catch (e) {
    result.reason = 'L1_WRITE_EXCEPTION';
    result.error = String(e && e.message || e).slice(0,180);
    result.elapsedMs = Date.now()-started;
    return result;
  }
}

function mantulFastReadJson_(cacheKey, expectedSignature, builderFn, caller) {
  const started = Date.now();
  caller = caller || 'UNSPECIFIED';
  const l1 = mantulFastCacheRead_(cacheKey, expectedSignature);
  if (l1.hit) {
    const parseStarted = Date.now();
    try {
      const parsed = JSON.parse(l1.json);
      Logger.log('MANTUL FAST READ ' + JSON.stringify({cacheKey:cacheKey,caller:caller,layer:'SCRIPT_CACHE_GZIP',cacheHit:true,l1Reason:l1.reason,chunkCount:l1.chunkCount,encodedChars:l1.encodedChars,jsonChars:l1.jsonChars,manifestMs:l1.manifestMs,chunksMs:l1.chunksMs,decodeMs:l1.decodeMs,parseMs:Date.now()-parseStarted,elapsedMs:Date.now()-started}));
      return parsed;
    } catch (e) {
      Logger.log('MANTUL FAST READ ' + JSON.stringify({cacheKey:cacheKey,caller:caller,layer:'SCRIPT_CACHE_GZIP',cacheHit:false,l1Reason:'L1_MISS_JSON_PARSE_ERROR',error:String(e && e.message || e).slice(0,180)}));
    }
  } else {
    Logger.log('MANTUL FAST READ L1 DIAGNOSTIC ' + JSON.stringify(Object.assign({cacheKey:cacheKey,caller:caller},l1)));
  }

  const props = PropertiesService.getScriptProperties();
  const filePropKey = 'MANTUL_FAST_FILE_' + cacheKey;
  const sigPropKey = 'MANTUL_FAST_SIG_' + cacheKey;
  const existingFileId = props.getProperty(filePropKey);
  const existingSig = props.getProperty(sigPropKey);
  if (existingFileId && existingSig === expectedSignature) {
    try {
      const driveStarted = Date.now();
      const file = DriveApp.getFileById(existingFileId);
      const blob = file.getBlob();
      const storageFormat = props.getProperty('MANTUL_FAST_FORMAT_' + cacheKey) || 'PLAIN';
      const decodeStarted = Date.now();
      const text = storageFormat === 'GZIP'
        ? Utilities.ungzip(blob).getDataAsString('UTF-8')
        : blob.getDataAsString('UTF-8');
      const decodeMs = Date.now()-decodeStarted;
      const driveReadMs = decodeStarted-driveStarted;
      if (text) {
        const write = mantulFastCacheWrite_(cacheKey, expectedSignature, text);
        const parseStarted = Date.now();
        const parsed = JSON.parse(text);
        let migration = 'NOT_NEEDED';
        if (storageFormat !== 'GZIP') {
          try {
            const gzipName = 'mantul_fast_cache_' + cacheKey + '.json.gz';
            const gzipBlob = Utilities.gzip(Utilities.newBlob(text, 'application/json')).setName(gzipName);
            const gzipFile = DriveApp.createFile(gzipBlob);
            props.setProperty('MANTUL_FAST_FILE_' + cacheKey, gzipFile.getId());
            props.setProperty('MANTUL_FAST_FORMAT_' + cacheKey, 'GZIP');
            try { file.setTrashed(true); } catch (cleanupError) {}
            migration = 'MIGRATED_TO_GZIP';
          } catch (migrationError) {
            migration = 'FAILED:' + String(migrationError && migrationError.message || migrationError);
          }
        }
        Logger.log('MANTUL FAST READ ' + JSON.stringify({cacheKey:cacheKey,caller:caller,layer:'DRIVE_FALLBACK',storageFormat:storageFormat,migration:migration,cacheHit:true,l1Reason:l1.reason,driveReadMs:driveReadMs,decodeMs:decodeMs,parseMs:Date.now()-parseStarted,driveBytes:blob.getBytes().length,l1Write:write,driveJsonChars:text.length,elapsedMs:Date.now()-started}));
        return parsed;
      }
    } catch (e) {
      Logger.log('MANTUL FAST READ DRIVE ERROR ' + JSON.stringify({cacheKey:cacheKey,caller:caller,error:String(e && e.message || e).slice(0,180),elapsedMs:Date.now()-started}));
    }
  } else {
    Logger.log('MANTUL FAST READ DRIVE SKIP ' + JSON.stringify({cacheKey:cacheKey,caller:caller,filePresent:!!existingFileId,signatureMatch:existingSig===expectedSignature}));
  }

  const buildStarted = Date.now();
  const data = builderFn();
  const buildMs = Date.now()-buildStarted;
  let persist = {ok:false,reason:'PERSIST_NOT_ATTEMPTED'};
  try {
    const json = JSON.stringify(data);
    const fileName = 'mantul_fast_cache_' + cacheKey + '.json.gz';
    const gzipBlob = Utilities.gzip(Utilities.newBlob(json, 'application/json')).setName(fileName);
    const oldFileId = existingFileId;
    // Write a new compressed file first, then switch the pointer; the previous
    // cache remains readable if creation fails before the property update.
    const file = DriveApp.createFile(gzipBlob);
    props.setProperty(filePropKey, file.getId());
    props.setProperty('MANTUL_FAST_FORMAT_' + cacheKey, 'GZIP');
    props.setProperty(sigPropKey, expectedSignature);
    if (oldFileId && oldFileId !== file.getId()) {
      try { DriveApp.getFileById(oldFileId).setTrashed(true); } catch (cleanupError) {}
    }
    persist = mantulFastCacheWrite_(cacheKey, expectedSignature, json);
    Logger.log('MANTUL FAST READ PERSIST ' + JSON.stringify({cacheKey:cacheKey,caller:caller,jsonChars:json.length,gzipBytes:gzipBlob.getBytes().length,storageFormat:'GZIP',l1Write:persist}));
  } catch (e) {
    Logger.log('MANTUL FAST READ PERSIST ERROR ' + JSON.stringify({cacheKey:cacheKey,caller:caller,error:String(e && e.message || e).slice(0,180)}));
  }
  Logger.log('MANTUL FAST READ ' + JSON.stringify({cacheKey:cacheKey,caller:caller,layer:'SHEETS_REBUILD',cacheHit:false,l1Reason:l1.reason,buildMs:buildMs,elapsedMs:Date.now()-started}));
  return data;
}
