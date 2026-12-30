/**
 * Fast-read Drive JSON cache for large fact tables (P34_EVENT_FACT, P2_OUTLET_FACT).
 * L1: compressed ScriptCache chunks for low-latency repeated reads.
 * L2: Drive JSON file for durable fallback when ScriptCache evicts or payload is too large.
 * Spreadsheet reads remain the rebuild fallback. Cache is never authoritative.
 */

function mantulFastCacheKey_(cacheKey, expectedSignature) {
  const raw = String(cacheKey) + '|' + String(expectedSignature);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw, Utilities.Charset.UTF_8);
  return 'MFR2_' + Utilities.base64EncodeWebSafe(digest).replace(/=+$/g, '');
}

function mantulFastCacheRead_(cacheKey, expectedSignature) {
  try {
    const cache = CacheService.getScriptCache();
    const base = mantulFastCacheKey_(cacheKey, expectedSignature);
    const manifest = cache.get(base + '_N');
    const count = Number(manifest);
    if (!count || count > 12) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(base + '_' + i);
    const parts = cache.getAll(keys);
    const encoded = keys.map(k => parts[k]).join('');
    if (!encoded || keys.some(k => parts[k] == null)) return null;
    const bytes = Utilities.base64Decode(encoded);
    return Utilities.ungzip(Utilities.newBlob(bytes, 'application/gzip')).getDataAsString('UTF-8');
  } catch (e) {
    return null;
  }
}

function mantulFastCacheWrite_(cacheKey, expectedSignature, json) {
  try {
    const blob = Utilities.gzip(Utilities.newBlob(json, 'application/json'));
    const encoded = Utilities.base64Encode(blob.getBytes());
    const chunkSize = 80000;
    const count = Math.ceil(encoded.length / chunkSize);
    // Stay below the ScriptCache per-script quota; Drive remains the fallback.
    if (!count || count > 12 || encoded.length > 900000) return false;
    const cache = CacheService.getScriptCache();
    const base = mantulFastCacheKey_(cacheKey, expectedSignature);
    const values = {};
    for (let i = 0; i < count; i++) values[base + '_' + i] = encoded.slice(i * chunkSize, (i + 1) * chunkSize);
    values[base + '_N'] = String(count);
    cache.putAll(values, 600);
    return true;
  } catch (e) {
    return false;
  }
}

function mantulFastReadJson_(cacheKey, expectedSignature, builderFn) {
  const started = Date.now();
  const fastCached = mantulFastCacheRead_(cacheKey, expectedSignature);
  if (fastCached) {
    try {
      const parsed = JSON.parse(fastCached);
      Logger.log('MANTUL FAST READ ' + JSON.stringify({cacheKey:cacheKey,layer:'SCRIPT_CACHE_GZIP',cacheHit:true,elapsedMs:Date.now()-started}));
      return parsed;
    } catch (e) {
      // Invalid or partial cache is ignored; continue to durable fallback.
    }
  }

  const props = PropertiesService.getScriptProperties();
  const filePropKey = 'MANTUL_FAST_FILE_' + cacheKey;
  const sigPropKey = 'MANTUL_FAST_SIG_' + cacheKey;
  const existingFileId = props.getProperty(filePropKey);
  const existingSig = props.getProperty(sigPropKey);

  if (existingFileId && existingSig === expectedSignature) {
    try {
      const file = DriveApp.getFileById(existingFileId);
      const text = file.getBlob().getDataAsString('UTF-8');
      if (text) {
        mantulFastCacheWrite_(cacheKey, expectedSignature, text);
        Logger.log('MANTUL FAST READ ' + JSON.stringify({cacheKey:cacheKey,layer:'DRIVE_FALLBACK',cacheHit:true,elapsedMs:Date.now()-started}));
        return JSON.parse(text);
      }
    } catch (e) {
      // Fall through to rebuild from the validated spreadsheet source.
    }
  }

  const data = builderFn();
  try {
    const json = JSON.stringify(data);
    const fileName = 'mantul_fast_cache_' + cacheKey + '.json';
    let file = null;
    if (existingFileId) {
      try {
        file = DriveApp.getFileById(existingFileId);
        file.setContent(json);
      } catch (e) {
        file = null;
      }
    }
    if (!file) {
      file = DriveApp.createFile(fileName, json, MimeType.PLAIN_TEXT);
      props.setProperty(filePropKey, file.getId());
    }
    props.setProperty(sigPropKey, expectedSignature);
    mantulFastCacheWrite_(cacheKey, expectedSignature, json);
  } catch (e) {
    // Non-fatal: still return built data.
  }
  Logger.log('MANTUL FAST READ ' + JSON.stringify({cacheKey:cacheKey,layer:'SHEETS_REBUILD',cacheHit:false,elapsedMs:Date.now()-started}));
  return data;
}
