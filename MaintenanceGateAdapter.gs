/**
 * MANTUL MAINTENANCE GATE — LEASE / IMPORT-SESSION ADAPTER
 *
 * This adapter is intentionally NOT wired to any RPC, trigger, cache, refresh,
 * build, or doGet path. Runtime wrappers below are dormant until integration.
 * Tests use injected in-memory ScriptProperties-like storage and fake locks.
 *
 * Locking contract:
 * - A short ScriptLock protects gate state and lease/session records only.
 * - The lock is released before business work starts.
 * - Every admitted request releases its lease in finally.
 * - Never call adapter methods while already holding the same ScriptLock.
 *
 * Import begin integration contract (later phase):
 *   lease = mantulGateAcquireLease_('IMPORT_BEGIN');
 *   try {
 *     result = existingBeginImport(payload); // creates source token/session
 *     mantulGateRegisterImportSession_(type, result.token, lease.id, metadata);
 *   } finally { mantulGateReleaseLease_(lease.id); }
 * Session registration MUST happen before releasing the begin lease.
 *
 * Import continuation integration contract (later phase):
 *   lease = mantulGateAdmitImportContinuation_(type, payload.token, 'IMPORT_APPEND');
 *   try {
 *     result = existingAppendOrFinishOrAbort(payload);
 *     if (finishOrAbortSucceeded) mantulGateCompleteImportSession_(type, payload.token);
 *   } finally { mantulGateReleaseLease_(lease.id); }
 *
 * No stale lease/session is automatically expired or deleted. A source token
 * that expires in legacy import code does not erase its gate session record;
 * it remains a blocker until explicit, verified reconciliation.
 */
const MANTUL_GATE_STATE_PROPERTY_ = 'MANTUL_MAINTENANCE_GATE_STATE_V1';
const MANTUL_GATE_LEASE_PREFIX_ = 'MANTUL_MAINTENANCE_LEASE_';
const MANTUL_GATE_SESSION_PREFIX_ = 'MANTUL_MAINTENANCE_SESSION_';
const MANTUL_GATE_LOCK_TIMEOUT_MS_ = 10000;

function mantulGateWithLock_(deps, callback) {
  const lock = deps.lockFactory();
  lock.waitLock(MANTUL_GATE_LOCK_TIMEOUT_MS_);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function mantulGateReadState_(props) {
  const raw = props.getProperty(MANTUL_GATE_STATE_PROPERTY_);
  if (!raw) return mantulGateInitialState_();
  let state;
  try { state = JSON.parse(raw); }
  catch (err) { throw new Error('MAINTENANCE_GATE_STATE_CORRUPT'); }
  if (!state || state.version !== MANTUL_GATE_CORE_VERSION_ ||
      MANTUL_GATE_PHASES_.indexOf(String(state.phase || '')) < 0) {
    throw new Error('MAINTENANCE_GATE_STATE_INVALID');
  }
  return state;
}

function mantulGateWriteState_(props, state) {
  props.setProperty(MANTUL_GATE_STATE_PROPERTY_, JSON.stringify(state));
}

function mantulGateLeaseKeys_(props) {
  return Object.keys(props.getProperties()).filter(key => key.indexOf(MANTUL_GATE_LEASE_PREFIX_) === 0);
}

function mantulGateSessionKeys_(props) {
  return Object.keys(props.getProperties()).filter(key => key.indexOf(MANTUL_GATE_SESSION_PREFIX_) === 0);
}

function mantulGateLegacyImportTokenKey_(type) {
  const normalized = String(type || '').trim().toUpperCase();
  if (normalized === 'FULL') return 'SALES_IMPORT_TOKEN';
  if (normalized === 'MONTHLY') return 'MANTUL_MONTHLY_IMPORT_TOKEN';
  throw new Error('MAINTENANCE_GATE_IMPORT_TYPE_INVALID');
}

function mantulGateImportSessionCount_(props) {
  const sessionKeys = mantulGateSessionKeys_(props);
  const registeredTypes = {};
  sessionKeys.forEach(key => {
    const type = key.slice(MANTUL_GATE_SESSION_PREFIX_.length);
    registeredTypes[type] = true;
  });
  let count = sessionKeys.length;
  ['FULL','MONTHLY'].forEach(type => {
    if (registeredTypes[type]) return;
    if (props.getProperty(mantulGateLegacyImportTokenKey_(type))) count++;
  });
  return count;
}

function mantulGateLeaseRecord_(props, leaseId) {
  if (!leaseId) return null;
  const raw = props.getProperty(MANTUL_GATE_LEASE_PREFIX_ + String(leaseId));
  if (!raw) return null;
  try { return JSON.parse(raw); }
  catch (err) { throw new Error('MAINTENANCE_GATE_LEASE_CORRUPT'); }
}

function mantulGateCreateLeaseRecord_(deps, kind, extra) {
  const id = String(deps.newId());
  const key = MANTUL_GATE_LEASE_PREFIX_ + id;
  if (!id || deps.props.getProperty(key)) throw new Error('MAINTENANCE_GATE_LEASE_ID_COLLISION');
  const record = Object.assign({
    id:id,
    kind:String(kind || 'UNSPECIFIED').trim().toUpperCase(),
    startedAt:Number(deps.now())
  }, extra || {});
  deps.props.setProperty(key, JSON.stringify(record));
  return record;
}

function mantulGateAcquireLeaseWithDeps_(deps, kind) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    if (state.phase !== 'OPEN') throw new Error('MAINTENANCE_GATE_CLOSED:' + state.phase);
    return mantulGateCreateLeaseRecord_(deps, kind);
  });
}

function mantulGateReleaseLeaseWithDeps_(deps, leaseId) {
  if (!leaseId) return false;
  return mantulGateWithLock_(deps, () => {
    const key = MANTUL_GATE_LEASE_PREFIX_ + String(leaseId);
    const exists = deps.props.getProperty(key) !== null;
    if (exists) deps.props.deleteProperty(key);
    return exists;
  });
}

function mantulGateRunWithLeaseWithDeps_(deps, kind, work) {
  const lease = mantulGateAcquireLeaseWithDeps_(deps, kind);
  try { return work(lease); }
  finally { mantulGateReleaseLeaseWithDeps_(deps, lease.id); }
}

function mantulGateRegisterImportSessionWithDeps_(deps, type, token, beginLeaseId, metadata) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    if (['OPEN','CLOSING','QUIESCING'].indexOf(state.phase) < 0) {
      throw new Error('MAINTENANCE_GATE_SESSION_REGISTRATION_CLOSED:' + state.phase);
    }
    const lease = mantulGateLeaseRecord_(deps.props, beginLeaseId);
    if (!lease || lease.kind.indexOf('IMPORT_BEGIN') < 0) {
      throw new Error('MAINTENANCE_GATE_IMPORT_BEGIN_LEASE_REQUIRED');
    }
    if (!token) throw new Error('MAINTENANCE_GATE_IMPORT_TOKEN_REQUIRED');
    const normalized = String(type || '').trim().toUpperCase();
    const legacyKey = mantulGateLegacyImportTokenKey_(normalized);
    if (deps.props.getProperty(legacyKey) !== String(token)) {
      throw new Error('MAINTENANCE_GATE_SOURCE_IMPORT_SESSION_MISMATCH');
    }
    const key = MANTUL_GATE_SESSION_PREFIX_ + normalized;
    const existing = deps.props.getProperty(key);
    if (existing) {
      let prior;
      try { prior = JSON.parse(existing); } catch (err) { throw new Error('MAINTENANCE_GATE_SESSION_CORRUPT'); }
      if (prior.token !== String(token)) throw new Error('MAINTENANCE_GATE_SESSION_ALREADY_REGISTERED');
      return {type:normalized,registered:true,alreadyRegistered:true};
    }
    const record = {
      type:normalized,
      token:String(token),
      status:'ACTIVE',
      startedAt:Number(deps.now()),
      metadata:metadata || {}
    };
    deps.props.setProperty(key, JSON.stringify(record));
    return {type:normalized,registered:true,alreadyRegistered:false};
  });
}

function mantulGateAdmitImportContinuationWithDeps_(deps, type, token, kind) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    if (['OPEN','CLOSING','QUIESCING'].indexOf(state.phase) < 0) {
      throw new Error('MAINTENANCE_GATE_CONTINUATION_CLOSED:' + state.phase);
    }
    const normalized = String(type || '').trim().toUpperCase();
    const sourceKey = mantulGateLegacyImportTokenKey_(normalized);
    const sourceToken = deps.props.getProperty(sourceKey);
    const sessionKey = MANTUL_GATE_SESSION_PREFIX_ + normalized;
    const raw = deps.props.getProperty(sessionKey);
    let session = null;
    if (raw) {
      try { session = JSON.parse(raw); }
      catch (err) { throw new Error('MAINTENANCE_GATE_SESSION_CORRUPT'); }
    }
    // Registered sessions remain authoritative even if legacy code has expired
    // and cleared its source token. In that case business code will reject the
    // token; the gate deliberately retains the blocker for manual reconciliation.
    const registeredMatch = !!session && session.status === 'ACTIVE' && session.token === String(token);
    const legacyMatch = !session && !!sourceToken && sourceToken === String(token);
    if (!registeredMatch && !legacyMatch) throw new Error('MAINTENANCE_GATE_IMPORT_SESSION_NOT_REGISTERED');
    return mantulGateCreateLeaseRecord_(deps, kind || 'IMPORT_CONTINUATION', {
      importType:normalized
    });
  });
}

function mantulGateCompleteImportSessionWithDeps_(deps, type, token) {
  return mantulGateWithLock_(deps, () => {
    const normalized = String(type || '').trim().toUpperCase();
    const sourceKey = mantulGateLegacyImportTokenKey_(normalized);
    const sessionKey = MANTUL_GATE_SESSION_PREFIX_ + normalized;
    const raw = deps.props.getProperty(sessionKey);
    if (raw) {
      let session;
      try { session = JSON.parse(raw); }
      catch (err) { throw new Error('MAINTENANCE_GATE_SESSION_CORRUPT'); }
      if (!token || session.token !== String(token)) throw new Error('MAINTENANCE_GATE_IMPORT_SESSION_TOKEN_MISMATCH');
      if (deps.props.getProperty(sourceKey) === String(token)) {
        throw new Error('MAINTENANCE_GATE_SOURCE_SESSION_STILL_ACTIVE');
      }
      deps.props.deleteProperty(sessionKey);
      return true;
    }
    // A pre-adapter legacy session may drain without a registered mirror.
    if (token && !deps.props.getProperty(sourceKey)) return true;
    throw new Error('MAINTENANCE_GATE_IMPORT_SESSION_NOT_REGISTERED');
  });
}

function mantulGateCloseWithDeps_(deps) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    const activeLeases = mantulGateLeaseKeys_(deps.props).length;
    const activeImportSessions = mantulGateImportSessionCount_(deps.props);
    const transition = mantulGateTransition_(state, 'CLOSE', {
      activeLeases:activeLeases,
      activeImportSessions:activeImportSessions
    });
    if (!transition.ok) return {
      ok:false,error:transition.error,phase:state.phase,
      activeLeases:activeLeases,activeImportSessions:activeImportSessions
    };
    mantulGateWriteState_(deps.props, transition.state);
    return {
      ok:true,phase:transition.state.phase,
      activeLeases:activeLeases,activeImportSessions:activeImportSessions,
      blockers:transition.blockers || []
    };
  });
}

function mantulGateQuiesceWithDeps_(deps) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    const activeLeases = mantulGateLeaseKeys_(deps.props).length;
    const activeImportSessions = mantulGateImportSessionCount_(deps.props);
    const transition = mantulGateTransition_(state, 'QUIESCE', {
      activeLeases:activeLeases,
      activeImportSessions:activeImportSessions
    });
    if (!transition.ok) return {
      ok:false,error:transition.error,phase:state.phase,
      activeLeases:activeLeases,activeImportSessions:activeImportSessions
    };
    mantulGateWriteState_(deps.props, transition.state);
    return {
      ok:true,phase:transition.state.phase,ready:!!transition.ready,
      blockers:transition.blockers || [],
      activeLeases:activeLeases,activeImportSessions:activeImportSessions
    };
  });
}

function mantulGateStatusWithDeps_(deps) {
  return mantulGateWithLock_(deps, () => ({
    phase:mantulGateReadState_(deps.props).phase,
    activeLeases:mantulGateLeaseKeys_(deps.props).length,
    activeImportSessions:mantulGateImportSessionCount_(deps.props),
    leases:mantulGateLeaseKeys_(deps.props).map(key => {
      const raw = deps.props.getProperty(key);
      try {
        const lease = JSON.parse(raw);
        return {id:lease.id,kind:lease.kind,startedAt:lease.startedAt,importType:lease.importType || ''};
      } catch (err) { throw new Error('MAINTENANCE_GATE_LEASE_CORRUPT'); }
    }),
    sessions:mantulGateSessionKeys_(deps.props).map(key => {
      const raw = deps.props.getProperty(key);
      try {
        const s = JSON.parse(raw);
        return {type:s.type,status:s.status,startedAt:s.startedAt,metadata:s.metadata || {}};
      } catch (err) { throw new Error('MAINTENANCE_GATE_SESSION_CORRUPT'); }
    })
  }));
}

function mantulGateMarkFailureWithDeps_(deps) {
  return mantulGateWithLock_(deps, () => {
    const result = mantulGateTransition_(mantulGateReadState_(deps.props),'FAIL',{});
    if (!result.ok) throw new Error('MAINTENANCE_GATE_FAIL_REJECTED:' + result.error);
    mantulGateWriteState_(deps.props,result.state);
    return result.state;
  });
}

function mantulGateOpenWithDeps_(deps, explicitApproval) {
  return mantulGateWithLock_(deps, () => {
    const result = mantulGateTransition_(mantulGateReadState_(deps.props),'OPEN',{
      explicitApproval:explicitApproval === true
    });
    if (!result.ok) throw new Error('MAINTENANCE_GATE_OPEN_REJECTED:' + result.error);
    mantulGateWriteState_(deps.props,result.state);
    return result.state;
  });
}

/** Apps Script dependency adapter. Calling this function accesses Script Properties and ScriptLock. */
function mantulGateRuntimeDeps_() {
  return {
    props:PropertiesService.getScriptProperties(),
    lockFactory:() => LockService.getScriptLock(),
    now:() => Date.now(),
    newId:() => Utilities.getUuid()
  };
}

function mantulGateAcquireLease_(kind) {
  return mantulGateAcquireLeaseWithDeps_(mantulGateRuntimeDeps_(),kind);
}
function mantulGateReleaseLease_(leaseId) {
  return mantulGateReleaseLeaseWithDeps_(mantulGateRuntimeDeps_(),leaseId);
}
function mantulGateRunWithLease_(kind,work) {
  return mantulGateRunWithLeaseWithDeps_(mantulGateRuntimeDeps_(),kind,work);
}
function mantulGateRegisterImportSession_(type,token,beginLeaseId,metadata) {
  return mantulGateRegisterImportSessionWithDeps_(mantulGateRuntimeDeps_(),type,token,beginLeaseId,metadata);
}
function mantulGateAdmitImportContinuation_(type,token,kind) {
  return mantulGateAdmitImportContinuationWithDeps_(mantulGateRuntimeDeps_(),type,token,kind);
}
function mantulGateCompleteImportSession_(type,token) {
  return mantulGateCompleteImportSessionWithDeps_(mantulGateRuntimeDeps_(),type,token);
}
function mantulGateCloseAdmission_() {
  return mantulGateCloseWithDeps_(mantulGateRuntimeDeps_());
}
function mantulGateQuiesce_() {
  return mantulGateQuiesceWithDeps_(mantulGateRuntimeDeps_());
}
function mantulGateStatus_() {
  return mantulGateStatusWithDeps_(mantulGateRuntimeDeps_());
}
function mantulGateMarkFailure_() {
  return mantulGateMarkFailureWithDeps_(mantulGateRuntimeDeps_());
}
function mantulGateOpen_(explicitApproval) {
  return mantulGateOpenWithDeps_(mantulGateRuntimeDeps_(),explicitApproval);
}

/**
 * Fake lock/store test only. No Apps Script service, endpoint, import, trigger,
 * cache, spreadsheet, or production resource is accessed.
 */
function testMantulMaintenanceGateLeaseAdapter() {
  const data = {};
  let clock = 1000, sequence = 0, tests = 0;
  const props = {
    getProperty:key => Object.prototype.hasOwnProperty.call(data,key) ? data[key] : null,
    setProperty:(key,value) => { data[key]=String(value); return props; },
    deleteProperty:key => { delete data[key]; return props; },
    getProperties:() => Object.assign({},data)
  };
  const lock = {waitLock:() => true,releaseLock:() => true};
  const deps = {
    props:props,lockFactory:() => lock,now:() => clock,
    newId:() => 'lease-' + (++sequence)
  };
  const failures = [];
  const check = (name,condition,actual) => {
    tests++;
    if (!condition) failures.push({test:name,actual:actual || null});
  };

  // Existing state-machine test path: request lease -> CLOSE -> QUIESCE.
  const first = mantulGateAcquireLeaseWithDeps_(deps,'TEST_READ');
  check('OPEN_ADMITS_LEASE',first.id==='lease-1',first);
  const close = mantulGateCloseWithDeps_(deps);
  check('CLOSES_WITH_ACTIVE_LEASE',close.ok && close.phase==='CLOSING' && close.activeLeases===1,close);
  let denied = false;
  try { mantulGateAcquireLeaseWithDeps_(deps,'LATE_READ'); }
  catch (err) { denied = String(err.message).indexOf('MAINTENANCE_GATE_CLOSED:')===0; }
  check('CLOSING_REJECTS_NEW_LEASE',denied,denied);
  const waiting = mantulGateQuiesceWithDeps_(deps);
  check('ACTIVE_LEASE_HOLDS_QUIESCENCE',waiting.ok && waiting.phase==='QUIESCING' && waiting.activeLeases===1,waiting);
  mantulGateReleaseLeaseWithDeps_(deps,first.id);
  const ready = mantulGateQuiesceWithDeps_(deps);
  check('ZERO_LEASES_REACH_MAINTENANCE_READY',ready.ok && ready.ready && ready.phase==='MAINTENANCE_READY',ready);

  // Full import can register after CLOSE because its begin lease is still active.
  props.deleteProperty(MANTUL_GATE_STATE_PROPERTY_);
  const begin = mantulGateAcquireLeaseWithDeps_(deps,'IMPORT_BEGIN');
  props.setProperty('SALES_IMPORT_TOKEN','full-token');
  const closeWithSession = mantulGateCloseWithDeps_(deps);
  check('CLOSE_ADMISSION_WITH_ACTIVE_IMPORT',closeWithSession.ok && closeWithSession.phase==='CLOSING' && closeWithSession.activeImportSessions===1,closeWithSession);
  const registered = mantulGateRegisterImportSessionWithDeps_(deps,'FULL','full-token',begin.id,{filename:'sample.xlsx'});
  mantulGateReleaseLeaseWithDeps_(deps,begin.id);
  const sessionWait = mantulGateQuiesceWithDeps_(deps);
  check('REGISTERED_SESSION_BLOCKS_QUIESCE',registered.registered && sessionWait.activeImportSessions===1 && !sessionWait.ready,sessionWait);
  const continuation = mantulGateAdmitImportContinuationWithDeps_(deps,'FULL','full-token','IMPORT_APPEND');
  check('REGISTERED_SESSION_CONTINUES_DURING_CLOSING',!!continuation.id,continuation);
  mantulGateReleaseLeaseWithDeps_(deps,continuation.id);
  let wrongTokenDenied = false;
  try { mantulGateAdmitImportContinuationWithDeps_(deps,'FULL','wrong-token','IMPORT_APPEND'); }
  catch (err) { wrongTokenDenied = String(err.message).indexOf('SESSION_NOT_REGISTERED')>=0; }
  check('WRONG_IMPORT_TOKEN_REJECTED',wrongTokenDenied,wrongTokenDenied);
  let prematureCompletionDenied = false;
  try { mantulGateCompleteImportSessionWithDeps_(deps,'FULL','full-token'); }
  catch (err) { prematureCompletionDenied = String(err.message).indexOf('SOURCE_SESSION_STILL_ACTIVE')>=0; }
  check('SESSION_CANNOT_COMPLETE_WHILE_SOURCE_TOKEN_ACTIVE',prematureCompletionDenied,prematureCompletionDenied);
  props.deleteProperty('SALES_IMPORT_TOKEN');
  check('SESSION_COMPLETION_REMOVES_REGISTERED_BLOCKER',
    mantulGateCompleteImportSessionWithDeps_(deps,'FULL','full-token') &&
    mantulGateQuiesceWithDeps_(deps).ready,true);

  // Legacy sessions begun before adapter integration can still drain by token.
  props.deleteProperty(MANTUL_GATE_STATE_PROPERTY_);
  props.setProperty('MANTUL_MONTHLY_IMPORT_TOKEN','legacy-month-token');
  const legacyClose = mantulGateCloseWithDeps_(deps);
  const legacyContinuation = mantulGateAdmitImportContinuationWithDeps_(deps,'MONTHLY','legacy-month-token','IMPORT_APPEND');
  check('LEGACY_SESSION_CAN_DRAIN_AFTER_CLOSE',legacyClose.ok && legacyContinuation.importType==='MONTHLY',legacyContinuation);
  mantulGateReleaseLeaseWithDeps_(deps,legacyContinuation.id);
  props.deleteProperty('MANTUL_MONTHLY_IMPORT_TOKEN');
  mantulGateCompleteImportSessionWithDeps_(deps,'MONTHLY','legacy-month-token');
  check('LEGACY_SESSION_COMPLETION_UNBLOCKS',mantulGateQuiesceWithDeps_(deps).ready,true);

  // Neither lease nor registered session expires merely because time passed.
  props.deleteProperty(MANTUL_GATE_STATE_PROPERTY_);
  const oldLease = mantulGateAcquireLeaseWithDeps_(deps,'NO_TTL_TEST');
  mantulGateCloseWithDeps_(deps);
  clock += 3*60*60*1000;
  const staleLease = mantulGateQuiesceWithDeps_(deps);
  check('LEASE_DOES_NOT_AUTO_EXPIRE',staleLease.activeLeases===1 && !staleLease.ready,staleLease);
  mantulGateReleaseLeaseWithDeps_(deps,oldLease.id);

  props.deleteProperty(MANTUL_GATE_STATE_PROPERTY_);
  const oldBegin = mantulGateAcquireLeaseWithDeps_(deps,'IMPORT_BEGIN');
  props.setProperty('MANTUL_MONTHLY_IMPORT_TOKEN','old-month-token');
  mantulGateRegisterImportSessionWithDeps_(deps,'MONTHLY','old-month-token',oldBegin.id);
  mantulGateReleaseLeaseWithDeps_(deps,oldBegin.id);
  mantulGateCloseWithDeps_(deps);
  clock += 3*60*60*1000;
  const staleSession = mantulGateQuiesceWithDeps_(deps);
  check('IMPORT_SESSION_DOES_NOT_AUTO_EXPIRE',staleSession.activeImportSessions===1 && !staleSession.ready,staleSession);

  // finally release and fail-closed behavior.
  Object.keys(data).forEach(key => delete data[key]);
  let finallyReleased = false;
  try {
    mantulGateRunWithLeaseWithDeps_(deps,'THROWING_TEST',() => { throw new Error('EXPECTED_TEST_ERROR'); });
  } catch (err) { finallyReleased = String(err.message)==='EXPECTED_TEST_ERROR'; }
  check('LEASE_RELEASES_IN_FINALLY',finallyReleased && mantulGateLeaseKeys_(props).length===0,mantulGateLeaseKeys_(props));
  const status = mantulGateStatusWithDeps_(deps);
  check('STATUS_REPORTS_CLEAN_LEASE_COUNT',status.activeLeases===0,status);

  // Recovery failure remains closed until an explicit open approval.
  Object.keys(data).forEach(key => delete data[key]);
  mantulGateCloseWithDeps_(deps);
  const failed = mantulGateMarkFailureWithDeps_(deps);
  let openDenied = false;
  try { mantulGateOpenWithDeps_(deps,true); }
  catch (err) { openDenied = String(err.message).indexOf('OPEN_REQUIRES_READY_TO_OPEN')>=0; }
  check('RECOVERY_REQUIRED_CANNOT_BE_OPENED_DIRECTLY',failed.phase==='RECOVERY_REQUIRED' && openDenied,failed);

  const report = {
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    message:failures.length===0
      ? 'Fake lease/import-session adapter tests passed. This does not test real Apps Script ScriptLock concurrency or endpoint integration.'
      : 'Lease/import-session adapter fake test failed; do not integrate.'
  };
  if (typeof Logger!=='undefined') Logger.log('MANTUL MAINTENANCE GATE LEASE ADAPTER TEST\n'+JSON.stringify(report,null,2));
  return report;
}
