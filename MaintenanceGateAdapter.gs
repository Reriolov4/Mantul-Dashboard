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
 *   result = mantulGateRunImportBegin_(type, metadata, () => existingBeginImport(payload));
 * The wrapper acquires the short begin lease, runs source begin without holding the
 * gate lock, registers the returned source token, then releases the lease. If source
 * begin fails before creating a session, it releases the lease. If source begin
 * succeeds but session registration fails, it atomically closes/fails the gate and
 * RETAINS the begin lease for explicit reconciliation; never put this path in finally.
 *
 * Import continuation integration contract (later phase):
 *   result = mantulGateRunImportContinuation_(type, payload.token, kind,
 *     () => existingAppendOrFinishOrAbort(payload), finishOrAbortSucceeded);
 * Continuations with a matching pre-existing session may drain during CLOSING /
 * QUIESCING. A successful finish/abort completes the mirror only after the source
 * token has disappeared. The lease is always released in finally.
 *
 * No stale lease/session is automatically expired or deleted. A source token
 * that expires in legacy import code does not erase its gate session record;
 * it remains a blocker until explicit, verified reconciliation.
 */
const MANTUL_GATE_STATE_PROPERTY_ = 'MANTUL_MAINTENANCE_GATE_STATE_V1';
const MANTUL_GATE_INITIALIZED_PROPERTY_ = 'MANTUL_MAINTENANCE_GATE_INITIALIZED_V1';
const MANTUL_GATE_LEASE_PREFIX_ = 'MANTUL_MAINTENANCE_LEASE_';
const MANTUL_GATE_SESSION_PREFIX_ = 'MANTUL_MAINTENANCE_SESSION_';
const MANTUL_GATE_BEGIN_FAILURE_PROPERTY_ = 'MANTUL_MAINTENANCE_BEGIN_FAILURE_V1';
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
  const initialized = props.getProperty(MANTUL_GATE_INITIALIZED_PROPERTY_);
  if (!raw) {
    if (initialized === '1') throw new Error('MAINTENANCE_GATE_STATE_MISSING');
    if (initialized !== null) throw new Error('MAINTENANCE_GATE_INITIALIZATION_MARKER_INVALID');
    throw new Error('MAINTENANCE_GATE_NOT_INITIALIZED');
  }
  if (initialized === null) throw new Error('MAINTENANCE_GATE_INITIALIZATION_MARKER_MISSING');
  if (initialized !== '1') throw new Error('MAINTENANCE_GATE_INITIALIZATION_MARKER_INVALID');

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
  // Persist the sentinel first: if the state write fails, subsequent reads fail closed.
  props.setProperty(MANTUL_GATE_INITIALIZED_PROPERTY_, '1');
  props.setProperty(MANTUL_GATE_STATE_PROPERTY_, JSON.stringify(state));
}

/**
 * Explicit first-use bootstrap. This dependency-injected helper is not exposed
 * as a runtime RPC or editor entrypoint; an operator wrapper requires a separate
 * actor/authorization contract before production use.
 */
function mantulGateInitializeWithDeps_(deps, confirmation) {
  if (confirmation !== 'INITIALIZE_MANTUL_MAINTENANCE_GATE') {
    throw new Error('MAINTENANCE_GATE_INITIALIZATION_CONFIRMATION_REQUIRED');
  }
  return mantulGateWithLock_(deps, () => {
    const stateRaw = deps.props.getProperty(MANTUL_GATE_STATE_PROPERTY_);
    const marker = deps.props.getProperty(MANTUL_GATE_INITIALIZED_PROPERTY_);
    if (stateRaw !== null || marker !== null) {
      throw new Error('MAINTENANCE_GATE_ALREADY_INITIALIZED_OR_PARTIAL');
    }
    const hasResidualActivity =
      mantulGateLeaseKeys_(deps.props).length > 0 ||
      mantulGateSessionKeys_(deps.props).length > 0 ||
      !!deps.props.getProperty(mantulGateLegacyImportTokenKey_('FULL')) ||
      !!deps.props.getProperty(mantulGateLegacyImportTokenKey_('MONTHLY')) ||
      !!deps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);
    if (hasResidualActivity) throw new Error('MAINTENANCE_GATE_INITIALIZATION_BLOCKED');
    const initial = mantulGateInitialState_();
    mantulGateWriteState_(deps.props, initial);
    return {ok:true,phase:initial.phase,initialized:true};
  });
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
    const normalizedKind = String(kind || '').trim().toUpperCase();
    if (state.phase === 'OPEN') {
      const leaseKeys = mantulGateLeaseKeys_(deps.props);
      const activeSessions = mantulGateImportSessionCount_(deps.props);
      const activeBuild = deps.props.getProperty(mantulGateBuildSessionKey_());
      const failedBegin = deps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);
      const legacyImport = deps.props.getProperty(mantulGateLegacyImportTokenKey_('FULL')) ||
        deps.props.getProperty(mantulGateLegacyImportTokenKey_('MONTHLY'));
      const isRead = normalizedKind.indexOf('READ_') === 0;
      const activeNonReadLease = leaseKeys.some(key => {
        const leaseId = key.slice(MANTUL_GATE_LEASE_PREFIX_.length);
        const record = mantulGateLeaseRecord_(deps.props, leaseId);
        return !record || String(record.kind || '').toUpperCase().indexOf('READ_') !== 0;
      });
      if (isRead) {
        if (activeNonReadLease || activeSessions || activeBuild || failedBegin || legacyImport) {
          throw new Error('MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY');
        }
        return mantulGateCreateLeaseRecord_(deps, kind);
      }
      // Rolling refresh and a standalone bootstrap are exclusive maintenance
      // writers even while the gate is OPEN. Previously OPEN admitted them
      // unconditionally, allowing a timed-out BUILD session and a new rolling
      // refresh lease to coexist.
      if (normalizedKind === 'REFRESH_ROLLING_TWO_MONTH' ||
          normalizedKind === 'BUILD_BEGIN_BOOTSTRAP') {
        if (leaseKeys.length || activeSessions || activeBuild || failedBegin || legacyImport) {
          throw new Error('MAINTENANCE_GATE_MAINTENANCE_WRITE_BLOCKED_BY_ACTIVITY');
        }
        return mantulGateCreateLeaseRecord_(deps, kind);
      }
      return mantulGateCreateLeaseRecord_(deps, kind);
    }
    // MAINTENANCE_READY remains closed to imports and writes, but permits
    // the explicitly enumerated read-only dashboard RPCs. Read leases may
    // coexist; any non-read lease, import, build, or unresolved begin failure
    // closes the read path. The gate never transitions to OPEN here.
    const maintenanceReadKinds = [
      'READ_PAGE2_INITIAL','READ_PAGE2_DASHBOARD','READ_PAGE2_CUSTOMER_TREND_CARTON',
      'READ_PAGE3_INITIAL','READ_PAGE3_OUTLET',
    ];
    if (state.phase === 'MAINTENANCE_READY' &&
        maintenanceReadKinds.indexOf(normalizedKind) >= 0) {
      const leaseKeys = mantulGateLeaseKeys_(deps.props);
      const activeNonReadLease = leaseKeys.some(key => {
        const leaseId = key.slice(MANTUL_GATE_LEASE_PREFIX_.length);
        const record = mantulGateLeaseRecord_(deps.props, leaseId);
        return !record || String(record.kind || '').toUpperCase().indexOf('READ_') !== 0;
      });
      const activeImports = mantulGateImportSessionCount_(deps.props);
      const activeBuild = deps.props.getProperty(mantulGateBuildSessionKey_());
      const failedBegin = deps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);
      if (activeNonReadLease || activeImports || activeBuild || failedBegin ||
          deps.props.getProperty(mantulGateLegacyImportTokenKey_('FULL')) ||
          deps.props.getProperty(mantulGateLegacyImportTokenKey_('MONTHLY'))) {
        throw new Error('MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY');
      }
      return mantulGateCreateLeaseRecord_(deps, kind);
    }

    // Only two narrowly scoped writes are permitted while admission stays closed:
    // a full bootstrap and the RAW-authoritative rolling two-month refresh.
    // The rolling core snapshots all three target tails, validates readback,
    // and restores data plus metadata on failure. Imports/general admission
    // remain closed; all other lease kinds continue to fail closed.
    if (state.phase === 'MAINTENANCE_READY' &&
        (normalizedKind === 'BUILD_BEGIN_BOOTSTRAP' ||
         normalizedKind === 'REFRESH_ROLLING_TWO_MONTH')) {
      const activeLeases = mantulGateLeaseKeys_(deps.props).length;
      const activeImports = mantulGateImportSessionCount_(deps.props);
      const activeBuild = deps.props.getProperty(mantulGateBuildSessionKey_());
      const failedBegin = deps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);
      if (activeLeases || activeImports || activeBuild || failedBegin ||
          deps.props.getProperty(mantulGateLegacyImportTokenKey_('FULL')) ||
          deps.props.getProperty(mantulGateLegacyImportTokenKey_('MONTHLY'))) {
        throw new Error('MAINTENANCE_GATE_MAINTENANCE_WRITE_BLOCKED_BY_ACTIVITY');
      }
      return mantulGateCreateLeaseRecord_(deps, kind);
    }
    throw new Error('MAINTENANCE_GATE_CLOSED:' + state.phase);
  });
}

function mantulGateAcquireImportBeginLeaseWithDeps_(deps, type) {
  const normalized = String(type || '').trim().toUpperCase();
  mantulGateLegacyImportTokenKey_(normalized);
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    if (state.phase !== 'OPEN') throw new Error('MAINTENANCE_GATE_CLOSED:' + state.phase);
    const activeBegin = mantulGateLeaseKeys_(deps.props).some(key => {
      const raw = deps.props.getProperty(key);
      let lease;
      try { lease = JSON.parse(raw); }
      catch (err) { throw new Error('MAINTENANCE_GATE_LEASE_CORRUPT'); }
      return String(lease.kind || '').indexOf('IMPORT_BEGIN') === 0;
    });
    if (activeBegin) throw new Error('MAINTENANCE_GATE_IMPORT_BEGIN_ALREADY_ACTIVE');
    if (mantulGateImportSessionCount_(deps.props) > 0) {
      throw new Error('MAINTENANCE_GATE_IMPORT_SESSION_ALREADY_ACTIVE');
    }
    return mantulGateCreateLeaseRecord_(deps,'IMPORT_BEGIN_' + normalized);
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

function mantulGateFailImportBeginWithDeps_(deps, type, beginLeaseId, reason) {
  const normalized = String(type || '').trim().toUpperCase();
  mantulGateLegacyImportTokenKey_(normalized);
  return mantulGateWithLock_(deps, () => {
    const lease = mantulGateLeaseRecord_(deps.props, beginLeaseId);
    if (!lease || lease.kind !== 'IMPORT_BEGIN_' + normalized) {
      throw new Error('MAINTENANCE_GATE_IMPORT_BEGIN_LEASE_REQUIRED');
    }
    let state = mantulGateReadState_(deps.props);
    if (['OPEN','CLOSING','QUIESCING','RECOVERY_REQUIRED'].indexOf(state.phase) < 0) {
      throw new Error('MAINTENANCE_GATE_BEGIN_FAILURE_PHASE_INVALID:' + state.phase);
    }
    if (state.phase === 'OPEN') {
      const close = mantulGateTransition_(state,'CLOSE',{
        activeLeases:mantulGateLeaseKeys_(deps.props).length,
        activeImportSessions:mantulGateImportSessionCount_(deps.props)
      });
      if (!close.ok) throw new Error('MAINTENANCE_GATE_BEGIN_FAILURE_CLOSE_REJECTED:' + close.error);
      state = close.state;
    }
    if (state.phase !== 'RECOVERY_REQUIRED') {
      const failed = mantulGateTransition_(state,'FAIL',{});
      if (!failed.ok) throw new Error('MAINTENANCE_GATE_BEGIN_FAILURE_REJECTED:' + failed.error);
      state = failed.state;
    }
    mantulGateWriteState_(deps.props,state);
    deps.props.setProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_,JSON.stringify({
      type:normalized,
      leaseId:String(beginLeaseId),
      reason:String(reason || 'SESSION_REGISTRATION_FAILED').slice(0,240),
      at:Number(deps.now())
    }));
    return {ok:true,phase:state.phase,leaseRetained:true,leaseId:String(beginLeaseId)};
  });
}

/**
 * Runs the two-phase begin protocol. The business callback runs outside the
 * gate lock. If it creates a source token but the mirror cannot be registered,
 * the begin lease is deliberately retained and the gate moves to RECOVERY_REQUIRED.
 */
function mantulGateRunImportBeginWithDeps_(deps, type, metadata, beginWork) {
  if (typeof beginWork !== 'function') throw new Error('MAINTENANCE_GATE_BEGIN_CALLBACK_REQUIRED');
  const normalized = String(type || '').trim().toUpperCase();
  const lease = mantulGateAcquireImportBeginLeaseWithDeps_(deps,normalized);
  const sourceKey = mantulGateLegacyImportTokenKey_(normalized);
  let priorToken = null;
  try { priorToken = deps.props.getProperty(sourceKey); }
  catch (readError) {
    let recoveryError = '';
    try {
      mantulGateExecuteSystemFailClosedWithDeps_(deps,{type:normalized},() =>
        mantulGateFailImportBeginWithDeps_(deps,normalized,lease.id,'SOURCE_SESSION_PRECHECK_UNREADABLE'));
    } catch (err) { recoveryError = err.message; }
    const error = new Error('MAINTENANCE_GATE_SOURCE_SESSION_PRECHECK_FAILED; begin lease retained: ' +
      lease.id + (recoveryError ? '; recovery transition error: ' + recoveryError : ''));
    error.code = 'MAINTENANCE_GATE_SOURCE_SESSION_PRECHECK_FAILED';
    error.leaseId = lease.id;
    throw error;
  }
  let sourceResult;
  try {
    sourceResult = beginWork();
  } catch (beginError) {
    let currentToken = null, tokenReadFailed = false;
    try { currentToken = deps.props.getProperty(sourceKey); }
    catch (readError) { tokenReadFailed = true; }
    if (tokenReadFailed || (currentToken && currentToken !== priorToken)) {
      let recoveryError = '';
      try {
        mantulGateExecuteSystemFailClosedWithDeps_(deps,{type:normalized},() =>
          mantulGateFailImportBeginWithDeps_(deps,normalized,lease.id,
            tokenReadFailed ? 'SOURCE_BEGIN_THROWN_SESSION_STATE_UNREADABLE' : 'SOURCE_BEGIN_THROWN_AFTER_TOKEN_CREATED'));
      } catch (err) { recoveryError = err.message; }
      const error = new Error('MAINTENANCE_GATE_BEGIN_OUTCOME_UNCERTAIN; source session may exist; ' +
        'begin lease retained for reconciliation: ' + lease.id +
        (recoveryError ? '; recovery transition error: ' + recoveryError : '') +
        '; original error: ' + beginError.message);
      error.code = 'MAINTENANCE_GATE_BEGIN_OUTCOME_UNCERTAIN';
      error.leaseId = lease.id;
      throw error;
    }
    mantulGateReleaseLeaseWithDeps_(deps,lease.id);
    throw beginError;
  }

  const token = sourceResult && sourceResult.token;
  if (!token) {
    const reason = 'SOURCE_BEGIN_RETURNED_NO_TOKEN';
    let recoveryError = '';
    try { mantulGateExecuteSystemFailClosedWithDeps_(deps,{type:normalized},() =>
      mantulGateFailImportBeginWithDeps_(deps,normalized,lease.id,reason)); }
    catch (err) { recoveryError = err.message; }
    const error = new Error('MAINTENANCE_GATE_BEGIN_RESULT_UNVERIFIABLE; lease retained: ' +
      lease.id + (recoveryError ? '; recovery transition error: ' + recoveryError : ''));
    error.code = 'MAINTENANCE_GATE_BEGIN_RESULT_UNVERIFIABLE';
    error.leaseId = lease.id;
    throw error;
  }

  try {
    mantulGateRegisterImportSessionWithDeps_(deps,normalized,token,lease.id,metadata || {});
  } catch (registrationError) {
    let recoveryError = '';
    try { mantulGateExecuteSystemFailClosedWithDeps_(deps,{type:normalized},() =>
      mantulGateFailImportBeginWithDeps_(deps,normalized,lease.id,registrationError.message)); }
    catch (err) { recoveryError = err.message; }
    const error = new Error('MAINTENANCE_GATE_SESSION_REGISTRATION_FAILED; source session may exist; ' +
      'begin lease retained for reconciliation: ' + lease.id +
      (recoveryError ? '; recovery transition error: ' + recoveryError : ''));
    error.code = 'MAINTENANCE_GATE_SESSION_REGISTRATION_FAILED';
    error.leaseId = lease.id;
    throw error;
  }

  try {
    mantulGateReleaseLeaseWithDeps_(deps,lease.id);
  } catch (releaseError) {
    // Keep the successful source result/token usable. The registered session
    // remains a blocker, and status diagnostics expose the retained lease.
    sourceResult.maintenanceGateWarning = 'SESSION_REGISTERED_BUT_BEGIN_LEASE_RELEASE_FAILED';
    sourceResult.maintenanceGateLeaseId = lease.id;
  }
  return sourceResult;
}

function mantulGateRunImportContinuationWithDeps_(deps, type, token, kind, work, completeSessionOnSuccess) {
  if (typeof work !== 'function') throw new Error('MAINTENANCE_GATE_CONTINUATION_CALLBACK_REQUIRED');
  const lease = mantulGateAdmitImportContinuationWithDeps_(deps,type,token,kind);
  try {
    const result = work();
    if (completeSessionOnSuccess === true) {
      mantulGateCompleteImportSessionWithDeps_(deps,type,token);
    }
    return result;
  } finally {
    mantulGateReleaseLeaseWithDeps_(deps,lease.id);
  }
}

function mantulGateRegisterImportSessionWithDeps_(deps, type, token, beginLeaseId, metadata) {
  const normalized = String(type || '').trim().toUpperCase();
  mantulGateLegacyImportTokenKey_(normalized);
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    if (['OPEN','CLOSING','QUIESCING'].indexOf(state.phase) < 0) {
      throw new Error('MAINTENANCE_GATE_SESSION_REGISTRATION_CLOSED:' + state.phase);
    }
    const lease = mantulGateLeaseRecord_(deps.props, beginLeaseId);
    if (!lease || lease.kind !== 'IMPORT_BEGIN_' + normalized) {
      throw new Error('MAINTENANCE_GATE_IMPORT_BEGIN_LEASE_REQUIRED');
    }
    if (!token) throw new Error('MAINTENANCE_GATE_IMPORT_TOKEN_REQUIRED');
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


/** Persistent BUILD/BOOTSTRAP session. Register before exposing checkpoint or trigger. */
/**
 * Pure BUILD recovery classifier. Diagnostic only; never authorizes cleanup/resume.
 * Required facts are supplied by callers so fake tests never touch Apps Script services.
 */
function mantulClassifyBuildRecovery_(facts) {
  const f=facts||{};
  const errors=Array.isArray(f.diagnosticErrors)?f.diagnosticErrors:[];
  const hasCheckpoint=f.checkpointExists===true;
  const session=String(f.buildSessionStatus||'MISSING').toUpperCase();
  const activeLeases=Math.max(0,Number(f.activeLeases)||0);
  const triggerCount=Math.max(0,Number(f.triggerCount)||0);
  if(errors.length||activeLeases>0||triggerCount>1||
     (hasCheckpoint&&f.checkpointValid!==true)||
     (hasCheckpoint&&f.sourceMatches!==true)||
     (hasCheckpoint&&f.phaseKnown!==true)||
     (hasCheckpoint&&f.stagingConsistent!==true)||
     (!hasCheckpoint&&f.stagingConsistent!==true)||
     (!hasCheckpoint&&triggerCount!==0)||
     ['CORRUPT','INVALID','UNKNOWN'].indexOf(session)>=0) {
    return {classification:'NEEDS_MANUAL_REVIEW',safeToResume:false,safeToReconcile:false};
  }
  if(hasCheckpoint&&session==='ACTIVE')
    return {classification:'RESUMABLE_CANDIDATE',safeToResume:false,safeToReconcile:false};
  if(hasCheckpoint&&session==='MISSING')
    return {classification:'ORPHAN_CHECKPOINT',safeToResume:false,safeToReconcile:false};
  if(!hasCheckpoint&&session==='ACTIVE')
    return {classification:'ORPHAN_BUILD_SESSION',safeToResume:false,safeToReconcile:false};
  if(!hasCheckpoint&&session==='MISSING')
    return {classification:'IDLE',safeToResume:false,safeToReconcile:false};
  return {classification:'NEEDS_MANUAL_REVIEW',safeToResume:false,safeToReconcile:false};
}

function mantulGateBuildSessionKey_() { return MANTUL_GATE_SESSION_PREFIX_ + 'BUILD'; }
function mantulGateRegisterBuildSessionWithDeps_(deps,beginLeaseId,kind) {
  return mantulGateWithLock_(deps,()=>{
    const lease=mantulGateLeaseRecord_(deps.props,beginLeaseId);
    const normalized=String(kind||'BOOTSTRAP').toUpperCase();
    const leaseKind=String(lease&&lease.kind||'');
    const allowedBeginLease=leaseKind==='BUILD_BEGIN_'+normalized;
    // An admitted dashboard refresh may discover that it must start bootstrap.
    // Its outer lease is sufficient proof of admission; never acquire a nested lease.
    const allowedRefreshLease=normalized==='BOOTSTRAP'&&leaseKind==='REFRESH_DASHBOARD';
    if(!lease||(!allowedBeginLease&&!allowedRefreshLease))
      throw new Error('MAINTENANCE_GATE_BUILD_BEGIN_LEASE_REQUIRED');
    const key=mantulGateBuildSessionKey_(),existing=deps.props.getProperty(key);
    if(existing){let prior;try{prior=JSON.parse(existing);}catch(err){throw new Error('MAINTENANCE_GATE_BUILD_SESSION_CORRUPT');}
      if(prior.status!=='ACTIVE')throw new Error('MAINTENANCE_GATE_BUILD_SESSION_INVALID');
      throw new Error('MAINTENANCE_GATE_BUILD_SESSION_ALREADY_ACTIVE');}
    const record={type:'BUILD',status:'ACTIVE',kind:String(kind||'BOOTSTRAP').toUpperCase(),
      token:String(deps.newId()),startedAt:Number(deps.now()),beginLeaseId:String(beginLeaseId)};
    deps.props.setProperty(key,JSON.stringify(record));
    return record;
  });
}
function mantulGateBeginBuildSessionWithDeps_(deps,kind,work) {
  if(typeof work!=='function')throw new Error('MAINTENANCE_GATE_BUILD_CALLBACK_REQUIRED');
  const normalized=String(kind||'BOOTSTRAP').toUpperCase();
  const lease=mantulGateAcquireLeaseWithDeps_(deps,'BUILD_BEGIN_'+normalized);
  try {
    // Registration is atomic with respect to CLOSE and competing BUILD starts.
    // The admitted lease permits registration even if CLOSE wins after admission.
    const record=mantulGateRegisterBuildSessionWithDeps_(deps,lease.id,normalized);
    return work(record,lease);
  } finally { mantulGateReleaseLeaseWithDeps_(deps,lease.id); }
}
function mantulGateAdmitBuildContinuationWithDeps_(deps,kind) {
  return mantulGateWithLock_(deps,()=>{
    const state=mantulGateReadState_(deps.props);
    const normalizedKind=String(kind||'BOOTSTRAP').toUpperCase();
    const ordinaryPhase=['OPEN','CLOSING','QUIESCING'].indexOf(state.phase)>=0;
    const raw=deps.props.getProperty(mantulGateBuildSessionKey_());
    if(!raw)throw new Error('MAINTENANCE_GATE_BUILD_SESSION_NOT_REGISTERED');
    let session;try{session=JSON.parse(raw);}catch(err){throw new Error('MAINTENANCE_GATE_BUILD_SESSION_CORRUPT');}
    if(session.type!=='BUILD'||session.status!=='ACTIVE'||!session.token)
      throw new Error('MAINTENANCE_GATE_BUILD_SESSION_INVALID');
    // During MAINTENANCE_READY, allow only the manual/trigger continuation
    // paths for an already-registered BOOTSTRAP session. This does not admit
    // dashboard traffic, imports, or any other build-session kind.
    const maintenanceBootstrap=state.phase==='MAINTENANCE_READY'&&
      session.kind==='BOOTSTRAP'&&['BOOTSTRAP','MANUAL','TRIGGER'].indexOf(normalizedKind)>=0;
    if(!ordinaryPhase&&!maintenanceBootstrap)
      throw new Error('MAINTENANCE_GATE_BUILD_CONTINUATION_CLOSED:'+state.phase);
    return mantulGateCreateLeaseRecord_(deps,'BUILD_CONTINUATION_'+normalizedKind,{buildToken:session.token});
  });
}
function mantulGateCompleteBuildSessionWithDeps_(deps,checkpointExists) {
  if(typeof checkpointExists!=='function')throw new Error('MAINTENANCE_GATE_BUILD_CHECKPOINT_CHECK_REQUIRED');
  return mantulGateWithLock_(deps,()=>{
    if(checkpointExists()!==false)throw new Error('MAINTENANCE_GATE_BUILD_CHECKPOINT_STILL_ACTIVE');
    const key=mantulGateBuildSessionKey_(),raw=deps.props.getProperty(key);
    if(!raw)throw new Error('MAINTENANCE_GATE_BUILD_SESSION_NOT_REGISTERED');
    let session;try{session=JSON.parse(raw);}catch(err){throw new Error('MAINTENANCE_GATE_BUILD_SESSION_CORRUPT');}
    if(session.type!=='BUILD'||session.status!=='ACTIVE'||!session.token)throw new Error('MAINTENANCE_GATE_BUILD_SESSION_INVALID');
    deps.props.deleteProperty(key);return true;
  });
}
/** Refresh owns the outer admission lease; this helper completes only after the worker removed its checkpoint. */
function mantulGateRunRefreshBuildContinuationWithDeps_(deps,checkpointExists,work) {
  if(typeof work!=='function')throw new Error('MAINTENANCE_GATE_BUILD_CALLBACK_REQUIRED');
  const result=work();
  if(result&&result.status==='COMPLETE')
    mantulGateCompleteBuildSessionWithDeps_(deps,checkpointExists);
  return result;
}
function mantulGateRunBuildContinuationWithDeps_(deps,kind,checkpointExists,work) {
  if(typeof work!=='function')throw new Error('MAINTENANCE_GATE_BUILD_CALLBACK_REQUIRED');
  const lease=mantulGateAdmitBuildContinuationWithDeps_(deps,kind);
  try{const result=work();if(result&&result.status==='COMPLETE')mantulGateCompleteBuildSessionWithDeps_(deps,checkpointExists);return result;}
  finally{mantulGateReleaseLeaseWithDeps_(deps,lease.id);}
}
function mantulGateBeginBuildSession_(kind,work){return mantulGateBeginBuildSessionWithDeps_(mantulGateRuntimeDeps_(),kind,work);}
function mantulGateRegisterBuildSessionUnderLease_(lease,kind){
  return mantulGateRegisterBuildSessionWithDeps_(mantulGateRuntimeDeps_(),lease&&lease.id,kind);
}
function mantulGateRunBuildContinuation_(kind,checkpointExists,work){return mantulGateRunBuildContinuationWithDeps_(mantulGateRuntimeDeps_(),kind,checkpointExists,work);}
function mantulGateRunRefreshBuildContinuation_(checkpointExists,work){return mantulGateRunRefreshBuildContinuationWithDeps_(mantulGateRuntimeDeps_(),checkpointExists,work);}
function mantulGateCompleteBuildSession_(checkpointExists){return mantulGateCompleteBuildSessionWithDeps_(mantulGateRuntimeDeps_(),checkpointExists);}

/**
 * Atomic read-only snapshot for server-side evidence binding.
 * The generation is derived under the same ScriptLock as phase/blocker counts.
 * This is a consistency token, not a cryptographic authenticator.
 */
function mantulGateEvidenceGenerationFromState_(state) {
  const transitionCount=Number(state&&state.transitionCount);
  const lastAction=String(state&&state.lastAction||'').trim();
  if(!state||!Number.isSafeInteger(transitionCount)||transitionCount<0||!lastAction||
     !state.version||!state.phase)
    throw new Error('MAINTENANCE_GATE_STATE_INVALID');
  return JSON.stringify({
    version:state.version,phase:state.phase,
    transitionCount:transitionCount,lastAction:lastAction
  });
}

/**
 * Atomic read-only snapshot for server-side evidence binding.
 * The generation is derived under the same ScriptLock as phase/blocker counts.
 * This is a consistency token, not a cryptographic authenticator.
 */
function mantulGateEvidenceSnapshotWithDeps_(deps) {
  return mantulGateWithLock_(deps,()=>{
    const state=mantulGateReadState_(deps.props);
    const all=deps.props.getProperties();
    const leaseKeys=Object.keys(all).filter(k=>k.indexOf(MANTUL_GATE_LEASE_PREFIX_)===0);
    const sessionKeys=Object.keys(all).filter(k=>k.indexOf(MANTUL_GATE_SESSION_PREFIX_)===0);
    leaseKeys.forEach(key=>{
      let item;
      try{item=JSON.parse(all[key]);}catch(err){throw new Error('MAINTENANCE_GATE_LEASE_CORRUPT');}
      if(!item||typeof item!=='object'||Array.isArray(item)||
         String(item.id||'')!==key.slice(MANTUL_GATE_LEASE_PREFIX_.length)||
         typeof item.kind!=='string'||!item.kind.trim())
        throw new Error('MAINTENANCE_GATE_LEASE_CORRUPT');
    });
    sessionKeys.forEach(key=>{
      let item;
      try{item=JSON.parse(all[key]);}catch(err){throw new Error('MAINTENANCE_GATE_SESSION_CORRUPT');}
      if(!item||typeof item!=='object'||Array.isArray(item)||
         typeof item.type!=='string'||!item.type.trim()||
         typeof item.status!=='string'||!item.status.trim())
        throw new Error('MAINTENANCE_GATE_SESSION_CORRUPT');
    });
    const generation=mantulGateEvidenceGenerationFromState_(state);
    const legacyImportActive=!!(
      deps.props.getProperty(mantulGateLegacyImportTokenKey_('FULL'))||
      deps.props.getProperty(mantulGateLegacyImportTokenKey_('MONTHLY'))
    );
    const beginFailure=!!deps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);
    return {
      phase:state.phase,activeLeases:leaseKeys.length,activeSessions:sessionKeys.length,
      beginFailure:beginFailure,legacyImportActive:legacyImportActive,
      generation:generation,
      readOnly:true,gateTransitionAllowed:false,productionMutationAllowed:false
    };
  });
}

/** Fake-only tests: snapshot reads fake properties and a fake lock only. */
function testMantulGateEvidenceSnapshotAdapter() {
  const data={};
  const props={
    getProperty:key=>Object.prototype.hasOwnProperty.call(data,key)?data[key]:null,
    setProperty:(key,value)=>{data[key]=String(value);return props;},
    deleteProperty:key=>{delete data[key];return props;},
    getProperties:()=>Object.assign({},data)
  };
  const lock={waitLock:()=>true,releaseLock:()=>true};
  const deps={props:props,lockFactory:()=>lock};
  let tests=0;const failures=[];
  const check=(name,fn)=>{tests++;try{if(fn()!==true)failures.push(name);}
    catch(err){failures.push(name+':'+String(err&&err.message||err));}};
  const reset=()=>{
    Object.keys(data).forEach(k=>delete data[k]);
    mantulGateInitializeWithDeps_({props:props,lockFactory:()=>lock,now:()=>1764800000000,
      newId:()=> 'snapshot-test'},'INITIALIZE_MANTUL_MAINTENANCE_GATE');
    const state=mantulGateReadState_(props);state.phase='MAINTENANCE_READY';
    mantulGateWithLock_({lockFactory:()=>lock},()=>mantulGateWriteState_(props,state));
  };
  reset();
  check('READY_ZERO_BLOCKERS_AND_GENERATION',()=>{
    const x=mantulGateEvidenceSnapshotWithDeps_(deps);
    return x.phase==='MAINTENANCE_READY'&&x.activeLeases===0&&x.activeSessions===0&&
      x.beginFailure===false&&x.legacyImportActive===false&&!!x.generation&&
      x.readOnly===true&&x.gateTransitionAllowed===false&&x.productionMutationAllowed===false;
  });
  check('ACTIVE_LEASE_COUNTED',()=>{
    props.setProperty(MANTUL_GATE_LEASE_PREFIX_+'lease-1',
      JSON.stringify({id:'lease-1',kind:'TEST',startedAt:1}));
    const x=mantulGateEvidenceSnapshotWithDeps_(deps);
    return x.activeLeases===1;
  });
  check('ACTIVE_SESSION_COUNTED',()=>{
    props.setProperty(MANTUL_GATE_SESSION_PREFIX_+'TEST',
      JSON.stringify({type:'TEST',status:'ACTIVE'}));
    const x=mantulGateEvidenceSnapshotWithDeps_(deps);
    return x.activeSessions===1;
  });
  check('LEGACY_IMPORT_TOKEN_BLOCKS',()=>{
    props.setProperty('SALES_IMPORT_TOKEN','legacy-token');
    const x=mantulGateEvidenceSnapshotWithDeps_(deps);
    return x.legacyImportActive===true;
  });
  check('BEGIN_FAILURE_BLOCKS',()=>{
    props.setProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_,JSON.stringify({type:'FULL'}));
    const x=mantulGateEvidenceSnapshotWithDeps_(deps);
    return x.beginFailure===true;
  });
  check('CORRUPT_LEASE_FAILS_CLOSED',()=>{
    props.setProperty(MANTUL_GATE_LEASE_PREFIX_+'broken','{');
    try{mantulGateEvidenceSnapshotWithDeps_(deps);return false;}
    catch(err){return err.message==='MAINTENANCE_GATE_LEASE_CORRUPT';}
  });
  check('CORRUPT_SESSION_FAILS_CLOSED',()=>{
    props.deleteProperty(MANTUL_GATE_LEASE_PREFIX_+'broken');
    props.setProperty(MANTUL_GATE_SESSION_PREFIX_+'BROKEN','{');
    try{mantulGateEvidenceSnapshotWithDeps_(deps);return false;}
    catch(err){return err.message==='MAINTENANCE_GATE_SESSION_CORRUPT';}
  });
  check('GENERATION_CHANGES_WITH_GATE_TRANSITION',()=>{
    props.deleteProperty(MANTUL_GATE_SESSION_PREFIX_+'BROKEN');
    const before=mantulGateEvidenceSnapshotWithDeps_(deps).generation;
    const state=mantulGateReadState_(props);
    state.transitionCount=Number(state.transitionCount)+1;
    state.lastAction='TEST_TRANSITION';
    mantulGateWithLock_({lockFactory:()=>lock},()=>mantulGateWriteState_(props,state));
    const after=mantulGateEvidenceSnapshotWithDeps_(deps).generation;
    return before!==after;
  });
  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,productionResourcesAccessed:false,
    gateTransitionAllowed:false,productionMutationAllowed:false,
    message:failures.length===0
      ? 'Fake evidence gate snapshot adapter tests passed. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'
      : 'Fake evidence gate snapshot adapter tests found failures. No Apps Script service, spreadsheet, gate, audit ledger, or production resource was accessed.'};
  if(typeof Logger!=='undefined') Logger.log('MANTUL EVIDENCE GATE SNAPSHOT ADAPTER TEST\\n'+JSON.stringify(report,null,2));
  return report;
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
        return {type:s.type,status:s.status,kind:s.kind || '',startedAt:s.startedAt,metadata:s.metadata || {}};
      } catch (err) { throw new Error('MAINTENANCE_GATE_SESSION_CORRUPT'); }
    }),
    beginFailure:(() => {
      const raw = deps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);
      if (!raw) return null;
      try {
        const f = JSON.parse(raw);
        return {type:f.type,leaseId:f.leaseId,reason:f.reason,at:f.at};
      } catch (err) { throw new Error('MAINTENANCE_GATE_BEGIN_FAILURE_CORRUPT'); }
    })()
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
    deps.props.deleteProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);
    return result.state;
  });
}

/**
 * Operator authorization contract (dependency-injected; no runtime wrapper).
 *
 * Trust boundary for phase one: Apps Script project editors are trusted code
 * administrators. An exact effective-user email allowlist is defense-in-depth,
 * not protection against another project editor who can alter source/properties.
 * Audit persistence is injected and MUST fail closed; no production writer exists.
 */
const MANTUL_GATE_OPEN_CONFIRMATION_ = 'OPEN_MANTUL_MAINTENANCE_GATE';
const MANTUL_GATE_INITIALIZE_CONFIRMATION_ = 'INITIALIZE_MANTUL_MAINTENANCE_GATE';

const MANTUL_GATE_OPERATOR_ACTIONS_ = [
  'STATUS','INITIALIZE','CLOSE','QUIESCE','BIND_BACKUP_EVIDENCE','SNAPSHOT_VERIFIED',
  'RESTORE_START','VERIFY_START','VERIFY_PASS','RECOVERY_VERIFIED',
  'OPEN','MARK_FAILURE','RECONCILE_STALE_REFRESH_LEASE'
];

function mantulGateNormalizeOperatorEmail_(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Authorize one operator intent and persist a minimal audit event before any
 * state-changing work. No client-supplied actor, token, payload, or approval
 * boolean is trusted. Dependencies provide server-observed identity, allowlist,
 * clock, and append-only audit sink. This helper is not wired to runtime.
 */
function mantulGateAuthorizeOperatorWithDeps_(deps, request) {
  const input = request || {};
  const action = String(input.action || '').trim().toUpperCase();
  if (MANTUL_GATE_OPERATOR_ACTIONS_.indexOf(action) < 0) {
    throw new Error('MAINTENANCE_GATE_OPERATOR_ACTION_INVALID');
  }
  const reason = String(input.reason || '').trim();
  if (!reason || reason.length > 500) {
    throw new Error('MAINTENANCE_GATE_OPERATOR_REASON_REQUIRED_OR_INVALID');
  }
  if (!deps || typeof deps.getActorEmail !== 'function' ||
      typeof deps.getAllowedEmails !== 'function' ||
      typeof deps.appendAudit !== 'function' || typeof deps.now !== 'function' ||
      typeof deps.newId !== 'function') {
    throw new Error('MAINTENANCE_GATE_OPERATOR_DEPENDENCIES_INVALID');
  }
  const actor = mantulGateNormalizeOperatorEmail_(deps.getActorEmail());
  if (!actor) throw new Error('MAINTENANCE_GATE_OPERATOR_IDENTITY_UNAVAILABLE');
  const allowed = (deps.getAllowedEmails() || [])
    .map(mantulGateNormalizeOperatorEmail_).filter(Boolean);
  if (!allowed.length || allowed.indexOf(actor) < 0) {
    throw new Error('MAINTENANCE_GATE_OPERATOR_NOT_AUTHORIZED');
  }
  const eventId = String(deps.newId() || '').trim();
  if (!eventId) throw new Error('MAINTENANCE_GATE_OPERATOR_EVENT_ID_UNAVAILABLE');
  const event = {
    eventId:eventId,
    event:'OPERATOR_ACTION_AUTHORIZED',
    actor:actor,
    action:action,
    reason:reason,
    at:Number(deps.now()),
    outcome:'AUTHORIZED'
  };
  try {
    deps.appendAudit(event);
  } catch (err) {
    throw new Error('MAINTENANCE_GATE_OPERATOR_AUDIT_WRITE_FAILED');
  }
  return {ok:true,actor:actor,action:action,eventId:eventId,audited:true};
}

/**
 * Fake dependency tests only. They do not read Session, Script Properties,
 * Sheets, Cloud Logging, or any production audit destination.
 */
function testMantulMaintenanceGateOperatorAuthorization() {
  const failures = [];
  let tests = 0;
  const check = (name, condition, actual) => {
    tests++;
    if (!condition) failures.push({test:name,actual:actual || null});
  };
  let eventSequence = 0;
  const makeDeps = (actor, allowed, sink) => ({
    getActorEmail:() => actor,
    getAllowedEmails:() => allowed,
    now:() => 1764700000000,
    newId:() => 'operator-event-' + (++eventSequence),
    appendAudit:event => sink.push(event)
  });
  const baseRequest = {action:'CLOSE',reason:'Scheduled maintenance rehearsal'};
  let sink = [];
  let result = mantulGateAuthorizeOperatorWithDeps_(
    makeDeps('Operator@Example.com',['operator@example.com'],sink),baseRequest);
  check('ALLOWLIST_EMAIL_MATCH_IS_CASE_INSENSITIVE',
    result.ok && result.actor==='operator@example.com' && result.audited && sink.length===1,sink);

  sink = [];
  let identityDenied = false;
  try { mantulGateAuthorizeOperatorWithDeps_(makeDeps('', ['operator@example.com'],sink),baseRequest); }
  catch(err) { identityDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_IDENTITY_UNAVAILABLE'; }
  check('MISSING_EFFECTIVE_IDENTITY_FAILS_CLOSED',identityDenied && sink.length===0,identityDenied);

  sink = [];
  let actorDenied = false;
  try { mantulGateAuthorizeOperatorWithDeps_(makeDeps('other@example.com',['operator@example.com'],sink),baseRequest); }
  catch(err) { actorDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_NOT_AUTHORIZED'; }
  check('NON_ALLOWLIST_ACTOR_DENIED',actorDenied && sink.length===0,actorDenied);

  sink = [];
  let emptyAllowlistDenied = false;
  try { mantulGateAuthorizeOperatorWithDeps_(makeDeps('operator@example.com',[],sink),baseRequest); }
  catch(err) { emptyAllowlistDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_NOT_AUTHORIZED'; }
  check('EMPTY_ALLOWLIST_FAILS_CLOSED',emptyAllowlistDenied && sink.length===0,emptyAllowlistDenied);

  sink = [];
  let unknownActionDenied = false;
  try { mantulGateAuthorizeOperatorWithDeps_(makeDeps('operator@example.com',['operator@example.com'],sink),
    {action:'DELETE_ALL',reason:'not allowed'}); }
  catch(err) { unknownActionDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_ACTION_INVALID'; }
  check('UNKNOWN_ACTION_DENIED',unknownActionDenied && sink.length===0,unknownActionDenied);

  sink = [];
  let missingReasonDenied = false;
  try { mantulGateAuthorizeOperatorWithDeps_(makeDeps('operator@example.com',['operator@example.com'],sink),
    {action:'OPEN',reason:' '}); }
  catch(err) { missingReasonDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_REASON_REQUIRED_OR_INVALID'; }
  check('REASON_REQUIRED',missingReasonDenied && sink.length===0,missingReasonDenied);

  let auditFailureDenied = false;
  const brokenDeps = {
    getActorEmail:() => 'operator@example.com',
    getAllowedEmails:() => ['operator@example.com'],
    now:() => 1764700000000,
    newId:() => 'operator-event-failure',
    appendAudit:() => { throw new Error('sink unavailable'); }
  };
  try { mantulGateAuthorizeOperatorWithDeps_(brokenDeps,baseRequest); }
  catch(err) { auditFailureDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_AUDIT_WRITE_FAILED'; }
  check('AUDIT_FAILURE_DENIES_AUTHORIZATION',auditFailureDenied,true);

  sink = [];
  result = mantulGateAuthorizeOperatorWithDeps_(
    makeDeps('operator@example.com',['operator@example.com'],sink),baseRequest);
  const keys = Object.keys(sink[0] || {}).sort().join(',');
  check('AUDIT_EVENT_HAS_MINIMAL_ALLOWLISTED_FIELDS',
    result.ok && keys==='action,actor,at,event,eventId,outcome,reason' &&
    sink[0].event==='OPERATOR_ACTION_AUTHORIZED' && sink[0].eventId.indexOf('operator-event-')===0 &&
    sink[0].outcome==='AUTHORIZED' && sink[0].action==='CLOSE' &&
    sink[0].reason===baseRequest.reason && sink[0].at===1764700000000,true);

  sink = [];
  let oversizedReasonDenied = false;
  try { mantulGateAuthorizeOperatorWithDeps_(makeDeps('operator@example.com',['operator@example.com'],sink),
    {action:'STATUS',reason:new Array(503).join('x')}); }
  catch(err) { oversizedReasonDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_REASON_REQUIRED_OR_INVALID'; }
  check('OVERSIZED_REASON_DENIED',oversizedReasonDenied && sink.length===0,oversizedReasonDenied);

  const report = {
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    message:failures.length===0
      ? 'Fake operator authorization and audit-contract tests passed. No runtime identity provider or persistent audit sink was exercised.'
      : 'Operator authorization contract test failed; do not integrate.'
  };
  if (typeof Logger!=='undefined') Logger.log('MANTUL MAINTENANCE GATE OPERATOR AUTH TEST\\n'+JSON.stringify(report,null,2));
  return report;
}


/**
 * Editor-runnable read-only identity probe.
 * The detailed email values are written only to the Apps Script execution log;
 * the return value is sanitized for any accidental client invocation.
 */
function testMantulOperatorIdentityContextReadOnly() {
  const report = testMantulOperatorIdentityContextReadOnly_();
  return {
    ok:report.ok,
    testOnly:true,
    readOnly:true,
    activeUserAvailable:!!report.activeUserEmail,
    effectiveUserAvailable:!!report.effectiveUserEmail,
    sameIdentity:report.sameIdentity,
    message:report.message
  };
}

/**
 * Read-only identity probe for manual Apps Script editor execution.
 * This does not authorize an operator or change gate state.
 * Keep the trailing underscore so it is not callable through google.script.run.
 */
function testMantulOperatorIdentityContextReadOnly_() {
  const readEmail = getter => {
    try {
      return String(getter() || '').trim().toLowerCase();
    } catch (err) {
      return '';
    }
  };
  const activeUserEmail = readEmail(() => Session.getActiveUser().getEmail());
  const effectiveUserEmail = readEmail(() => Session.getEffectiveUser().getEmail());
  const report = {
    ok:!!activeUserEmail && !!effectiveUserEmail && activeUserEmail===effectiveUserEmail,
    testOnly:true,
    readOnly:true,
    activeUserEmail:activeUserEmail,
    effectiveUserEmail:effectiveUserEmail,
    sameIdentity:!!activeUserEmail && activeUserEmail===effectiveUserEmail,
    message:!activeUserEmail || !effectiveUserEmail
      ? 'One or both identities are unavailable; operator authorization must fail closed.'
      : activeUserEmail===effectiveUserEmail
        ? 'Active and effective identities match in this execution context.'
        : 'Active and effective identities differ; operator authorization must fail closed.'
  };
  if (typeof Logger!=='undefined') {
    Logger.log('MANTUL OPERATOR IDENTITY CONTEXT READ ONLY\\n'+JSON.stringify(report,null,2));
  }
  return report;
}

/** Apps Script dependency adapter. Calling this function accesses Script Properties and ScriptLock. */
function mantulGateRuntimeDeps_() {
  return {
    props:PropertiesService.getScriptProperties(),
    lockFactory:() => LockService.getScriptLock(),
    now:() => Date.now(),
    newId:() => Utilities.getUuid(),
    appendAudit:event => mantulGateAppendOperationalAudit_(event)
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

/** Read RPC admission. The lease covers source resolution, cache access, and response construction. */
function mantulGateRunReadWithDeps_(deps,kind,work) {
  return mantulGateRunWithLeaseWithDeps_(deps,'READ_' + String(kind || 'RPC').trim().toUpperCase(),work);
}
function mantulGateRunRead_(kind,work) {
  return mantulGateRunReadWithDeps_(mantulGateRuntimeDeps_(),kind,work);
}
function mantulGateRegisterImportSession_(type,token,beginLeaseId,metadata) {
  return mantulGateRegisterImportSessionWithDeps_(mantulGateRuntimeDeps_(),type,token,beginLeaseId,metadata);
}
function mantulGateRunImportBegin_(type,metadata,beginWork) {
  return mantulGateRunImportBeginWithDeps_(mantulGateRuntimeDeps_(),type,metadata,beginWork);
}
function mantulGateRunImportContinuation_(type,token,kind,work,completeSessionOnSuccess) {
  return mantulGateRunImportContinuationWithDeps_(mantulGateRuntimeDeps_(),type,token,kind,work,completeSessionOnSuccess);
}
function mantulGateAdmitImportContinuation_(type,token,kind) {
  return mantulGateAdmitImportContinuationWithDeps_(mantulGateRuntimeDeps_(),type,token,kind);
}
function mantulGateCompleteImportSession_(type,token) {
  return mantulGateCompleteImportSessionWithDeps_(mantulGateRuntimeDeps_(),type,token);
}
/**
 * Bind a private runtime mutation entrypoint to one fixed operator action.
 * Audit STARTED is persisted before the gate mutator acquires ScriptLock;
 * terminal audit is persisted only after the mutator releases ScriptLock.
 * The caller cannot select a different action through request.action.
 */
function mantulGateRunAuthorizedMutationWithDeps_(operatorDeps,request,expectedAction,operation) {
  if(typeof operation!=='function') throw new Error('MAINTENANCE_GATE_OPERATOR_CALLBACK_REQUIRED');
  const action=String(expectedAction||'').trim().toUpperCase();
  const input=request||{};
  if(String(input.action||'').trim().toUpperCase()!==action) {
    throw new Error('MAINTENANCE_GATE_OPERATOR_ACTION_MISMATCH');
  }
  return mantulGateExecuteOperatorActionWithDeps_(operatorDeps,{
    action:action,
    reason:input.reason,
    confirmation:input.confirmation
  },operation);
}

/**
 * Initialize the maintenance gate only through an audited operator lifecycle.
 * Exact confirmation is checked before authorization/audit; the gate helper
 * still performs its own independent confirmation and residual-state checks.
 */
function mantulGateInitializeOperatorWithDeps_(operatorDeps,gateDeps,request) {
  const input=request||{};
  if(input.confirmation!==MANTUL_GATE_INITIALIZE_CONFIRMATION_) {
    throw new Error('MAINTENANCE_GATE_INITIALIZATION_CONFIRMATION_REQUIRED');
  }
  return mantulGateRunAuthorizedMutationWithDeps_(operatorDeps,input,'INITIALIZE',
    ()=>mantulGateInitializeWithDeps_(gateDeps,MANTUL_GATE_INITIALIZE_CONFIRMATION_));
}

function mantulGateInitialize_(request) {
  return mantulGateInitializeOperatorWithDeps_(
    mantulGateOperatorRuntimeDeps_(),mantulGateRuntimeDeps_(),request);
}

function mantulGateCloseAdmission_(request) {
  return mantulGateRunAuthorizedMutationWithDeps_(
    mantulGateOperatorRuntimeDeps_(),request,'CLOSE',
    ()=>mantulGateCloseWithDeps_(mantulGateRuntimeDeps_()));
}
function mantulGateQuiesce_(request) {
  return mantulGateRunAuthorizedMutationWithDeps_(
    mantulGateOperatorRuntimeDeps_(),request,'QUIESCE',
    ()=>mantulGateQuiesceWithDeps_(mantulGateRuntimeDeps_()));
}
function mantulGateStatus_() {
  return mantulGateStatusWithDeps_(mantulGateRuntimeDeps_());
}
function mantulGateMarkFailure_(request) {
  return mantulGateRunAuthorizedMutationWithDeps_(
    mantulGateOperatorRuntimeDeps_(),request,'MARK_FAILURE',
    ()=>mantulGateMarkFailureWithDeps_(mantulGateRuntimeDeps_()));
}
function mantulGateOpen_(request) {
  return mantulGateRunAuthorizedMutationWithDeps_(
    mantulGateOperatorRuntimeDeps_(),request,'OPEN',
    ()=>mantulGateOpenWithDeps_(mantulGateRuntimeDeps_(),true));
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
  const systemAuditEvents=[];
  const deps = {
    props:props,lockFactory:() => lock,now:() => clock,
    newId:() => 'lease-' + (++sequence),
    appendAudit:event => { systemAuditEvents.push(Object.assign({},event)); return {ok:true,acknowledged:true}; }
  };
  const failures = [];
  const check = (name,condition,actual) => {
    tests++;
    if (!condition) failures.push({test:name,actual:actual || null});
  };
  const clearTestStore = () => {
    Object.keys(data).forEach(key => delete data[key]);
  };
  const resetTestStore = () => {
    clearTestStore();
    mantulGateInitializeWithDeps_(deps,'INITIALIZE_MANTUL_MAINTENANCE_GATE');
  };

  let uninitializedFailsClosed = false;
  try { mantulGateReadState_(props); }
  catch (err) { uninitializedFailsClosed=String(err.message)==='MAINTENANCE_GATE_NOT_INITIALIZED'; }
  check('UNINITIALIZED_GATE_FAILS_CLOSED',uninitializedFailsClosed,null);

  let missingConfirmationDenied = false;
  try { mantulGateInitializeWithDeps_(deps,''); }
  catch (err) { missingConfirmationDenied=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_CONFIRMATION_REQUIRED'; }
  check('INITIALIZER_REQUIRES_CONFIRMATION',missingConfirmationDenied,null);

  const initialized = mantulGateInitializeWithDeps_(deps,'INITIALIZE_MANTUL_MAINTENANCE_GATE');
  check('EXPLICIT_INITIALIZER_CREATES_OPEN_GATE',
    initialized.ok && initialized.initialized && mantulGateReadState_(props).phase==='OPEN',initialized);

  let repeatedInitializationDenied = false;
  try { mantulGateInitializeWithDeps_(deps,'INITIALIZE_MANTUL_MAINTENANCE_GATE'); }
  catch (err) { repeatedInitializationDenied=String(err.message)==='MAINTENANCE_GATE_ALREADY_INITIALIZED_OR_PARTIAL'; }
  check('INITIALIZER_REJECTS_REPEAT',repeatedInitializationDenied,null);

  props.deleteProperty(MANTUL_GATE_INITIALIZED_PROPERTY_);
  let missingMarkerFailsClosed = false;
  try { mantulGateReadState_(props); }
  catch (err) { missingMarkerFailsClosed=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_MARKER_MISSING'; }
  check('STATE_WITHOUT_INITIALIZATION_MARKER_FAILS_CLOSED',missingMarkerFailsClosed,null);
  props.setProperty(MANTUL_GATE_INITIALIZED_PROPERTY_,'1');

  props.deleteProperty(MANTUL_GATE_STATE_PROPERTY_);
  let missingStateFailsClosed=false;
  try { mantulGateAcquireLeaseWithDeps_(deps,'MUST_NOT_ADMIT_WITH_MISSING_STATE'); }
  catch (err) { missingStateFailsClosed=String(err.message)==='MAINTENANCE_GATE_STATE_MISSING'; }
  check('INITIALIZED_GATE_MISSING_STATE_REJECTS_ADMISSION',missingStateFailsClosed,null);

  props.setProperty(MANTUL_GATE_INITIALIZED_PROPERTY_,'invalid');
  let invalidMarkerFailsClosed=false;
  try { mantulGateReadState_(props); }
  catch (err) { invalidMarkerFailsClosed=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_MARKER_INVALID'; }
  check('INVALID_INITIALIZATION_MARKER_FAILS_CLOSED',invalidMarkerFailsClosed,null);

  clearTestStore();
  props.setProperty(MANTUL_GATE_LEASE_PREFIX_+'orphan','{}');
  let residualLeaseDenied = false;
  try { mantulGateInitializeWithDeps_(deps,'INITIALIZE_MANTUL_MAINTENANCE_GATE'); }
  catch (err) { residualLeaseDenied=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_BLOCKED'; }
  check('INITIALIZER_REJECTS_RESIDUAL_LEASE',residualLeaseDenied,null);

  clearTestStore();
  props.setProperty(MANTUL_GATE_SESSION_PREFIX_+'FULL','{}');
  let residualSessionDenied = false;
  try { mantulGateInitializeWithDeps_(deps,'INITIALIZE_MANTUL_MAINTENANCE_GATE'); }
  catch (err) { residualSessionDenied=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_BLOCKED'; }
  check('INITIALIZER_REJECTS_RESIDUAL_SESSION',residualSessionDenied,null);

  clearTestStore();
  props.setProperty('SALES_IMPORT_TOKEN','legacy-token');
  let residualImportDenied = false;
  try { mantulGateInitializeWithDeps_(deps,'INITIALIZE_MANTUL_MAINTENANCE_GATE'); }
  catch (err) { residualImportDenied=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_BLOCKED'; }
  check('INITIALIZER_REJECTS_LEGACY_IMPORT_TOKEN',residualImportDenied,null);

  resetTestStore();

  // OPEN must not admit a rolling writer alongside an orphaned/active BUILD session.
  props.setProperty(mantulGateBuildSessionKey_(),JSON.stringify({
    type:'BUILD',status:'ACTIVE',kind:'BOOTSTRAP',token:'test-active-build',startedAt:clock
  }));
  let openRefreshBlockedByBuild=false;
  try { mantulGateAcquireLeaseWithDeps_(deps,'REFRESH_ROLLING_TWO_MONTH'); }
  catch(err) { openRefreshBlockedByBuild=String(err.message)==='MAINTENANCE_GATE_MAINTENANCE_WRITE_BLOCKED_BY_ACTIVITY'; }
  check('OPEN_REJECTS_ROLLING_REFRESH_WHILE_BUILD_SESSION_ACTIVE',
    openRefreshBlockedByBuild && mantulGateLeaseKeys_(props).length===0,true);
  let openReadBlockedByBuild=false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE2_INITIAL',()=>({ok:true})); }
  catch(err) { openReadBlockedByBuild=String(err.message)==='MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY'; }
  check('OPEN_REJECTS_DASHBOARD_READ_WHILE_BUILD_SESSION_ACTIVE',
    openReadBlockedByBuild && mantulGateLeaseKeys_(props).length===0,true);
  props.deleteProperty(mantulGateBuildSessionKey_());

  // OPEN allows concurrent read-only leases, but blocks a read behind a writer.
  const openReadA=mantulGateAcquireLeaseWithDeps_(deps,'READ_PAGE2_INITIAL');
  const openReadB=mantulGateAcquireLeaseWithDeps_(deps,'READ_PAGE3_INITIAL');
  check('OPEN_ALLOWS_CONCURRENT_READ_ONLY_LEASES',
    mantulGateLeaseKeys_(props).length===2,true);
  mantulGateReleaseLeaseWithDeps_(deps,openReadA.id);
  mantulGateReleaseLeaseWithDeps_(deps,openReadB.id);
  const openWriter=mantulGateAcquireLeaseWithDeps_(deps,'REFRESH_ROLLING_TWO_MONTH');
  let openReadBlockedByWriter=false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE3_OUTLET',()=>({ok:true})); }
  catch(err) { openReadBlockedByWriter=String(err.message)==='MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY'; }
  check('OPEN_REJECTS_DASHBOARD_READ_WHILE_ROLLING_REFRESH_ACTIVE',
    openReadBlockedByWriter && mantulGateLeaseKeys_(props).length===1,true);
  mantulGateReleaseLeaseWithDeps_(deps,openWriter.id);

  // Existing state-machine test path: request lease -> CLOSE -> QUIESCE.
  const first = mantulGateAcquireLeaseWithDeps_(deps,'TEST_READ');
  check('OPEN_ADMITS_LEASE',first.id==='lease-4',first);
  const close = mantulGateCloseWithDeps_(deps);
  check('CLOSES_WITH_ACTIVE_LEASE',close.ok && close.phase==='CLOSING' && close.activeLeases===1,close);
  check('STATE_WRITE_PERSISTS_INITIALIZATION_MARKER',
    props.getProperty(MANTUL_GATE_INITIALIZED_PROPERTY_)==='1',props.getProperty(MANTUL_GATE_INITIALIZED_PROPERTY_));
  let denied = false;
  try { mantulGateAcquireLeaseWithDeps_(deps,'LATE_READ'); }
  catch (err) { denied = String(err.message).indexOf('MAINTENANCE_GATE_CLOSED:')===0; }
  check('CLOSING_REJECTS_NEW_LEASE',denied,denied);
  const waiting = mantulGateQuiesceWithDeps_(deps);
  check('ACTIVE_LEASE_HOLDS_QUIESCENCE',waiting.ok && waiting.phase==='QUIESCING' && waiting.activeLeases===1,waiting);
  mantulGateReleaseLeaseWithDeps_(deps,first.id);
  const ready = mantulGateQuiesceWithDeps_(deps);
  check('ZERO_LEASES_REACH_MAINTENANCE_READY',ready.ok && ready.ready && ready.phase==='MAINTENANCE_READY',ready);
  const rollingMaintenanceLease=mantulGateAcquireLeaseWithDeps_(deps,'REFRESH_ROLLING_TWO_MONTH');
  check('MAINTENANCE_READY_ADMITS_ONLY_GUARDED_ROLLING_REFRESH',
    rollingMaintenanceLease.kind==='REFRESH_ROLLING_TWO_MONTH',rollingMaintenanceLease);
  mantulGateReleaseLeaseWithDeps_(deps,rollingMaintenanceLease.id);
  let unrelatedMaintenanceLeaseDenied=false;
  try { mantulGateAcquireLeaseWithDeps_(deps,'UNRELATED_WRITE'); }
  catch(err) { unrelatedMaintenanceLeaseDenied=String(err.message)==='MAINTENANCE_GATE_CLOSED:MAINTENANCE_READY'; }
  check('MAINTENANCE_READY_REJECTS_UNRELATED_WRITE',unrelatedMaintenanceLeaseDenied,null);

    // All dashboard reads remain read-only and are admitted while maintenance is
  // ready, provided there is no concurrent write/build/import activity.
  const maintenanceReadNames = [
    'PAGE2_INITIAL','PAGE2_DASHBOARD','PAGE2_CUSTOMER_TREND_CARTON',
    'PAGE3_INITIAL','PAGE3_OUTLET',
  ];
  let admittedMaintenanceReads=0;
  maintenanceReadNames.forEach(name=>{
    const out=mantulGateRunReadWithDeps_(deps,name,()=>({ok:true,readOnly:true,kind:name}));
    if(out.ok===true && out.readOnly===true)admittedMaintenanceReads++;
  });
  check('MAINTENANCE_READY_ADMITS_ALLOWLISTED_DASHBOARD_READS',
    admittedMaintenanceReads===maintenanceReadNames.length &&
    mantulGateLeaseKeys_(props).length===0,{admitted:admittedMaintenanceReads,expected:maintenanceReadNames.length});

  // Concurrent read leases may coexist, but any active write lease blocks reads.
  const readLease=mantulGateAcquireLeaseWithDeps_(deps,'READ_PAGE2_INITIAL');
  const concurrentRead=mantulGateRunReadWithDeps_(deps,'PAGE3_INITIAL',()=>({ok:true,readOnly:true}));
  check('MAINTENANCE_READY_ALLOWS_CONCURRENT_READ_LEASES',
    concurrentRead.ok===true && mantulGateLeaseKeys_(props).length===1,concurrentRead);
  mantulGateReleaseLeaseWithDeps_(deps,readLease.id);

  const blockerLease=mantulGateCreateLeaseRecord_(deps,'TEST_BLOCKER');
  let page3ReadBlockedByLease=false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE3_OUTLET',()=>{throw new Error('MUST_NOT_RUN');}); }
  catch(err) { page3ReadBlockedByLease=String(err.message)==='MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY'; }
  check('MAINTENANCE_READY_READ_REJECTS_ACTIVE_WRITE_LEASE',
    page3ReadBlockedByLease && mantulGateLeaseKeys_(props).length===1,true);
  mantulGateReleaseLeaseWithDeps_(deps,blockerLease.id);

  props.setProperty('SALES_IMPORT_TOKEN','dashboard-read-test-import');
  let page3ReadBlockedByImport=false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE3_OUTLET',()=>{throw new Error('MUST_NOT_RUN');}); }
  catch(err) { page3ReadBlockedByImport=String(err.message)==='MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY'; }
  check('MAINTENANCE_READY_READ_REJECTS_IMPORT_TOKEN',page3ReadBlockedByImport,true);
  props.deleteProperty('SALES_IMPORT_TOKEN');

  props.setProperty(mantulGateBuildSessionKey_(),JSON.stringify({type:'BUILD',status:'ACTIVE',token:'test-build'}));
  let page3ReadBlockedByBuild=false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE3_OUTLET',()=>{throw new Error('MUST_NOT_RUN');}); }
  catch(err) { page3ReadBlockedByBuild=String(err.message)==='MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY'; }
  check('MAINTENANCE_READY_PAGE3_READ_REJECTS_BUILD_SESSION',page3ReadBlockedByBuild,true);
  props.deleteProperty(mantulGateBuildSessionKey_());

  props.setProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_,JSON.stringify({type:'FULL'}));
  let page3ReadBlockedByBeginFailure=false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE3_OUTLET',()=>{throw new Error('MUST_NOT_RUN');}); }
  catch(err) { page3ReadBlockedByBeginFailure=String(err.message)==='MAINTENANCE_GATE_READ_BLOCKED_BY_ACTIVITY'; }
  check('MAINTENANCE_READY_PAGE3_READ_REJECTS_BEGIN_FAILURE',page3ReadBlockedByBeginFailure,true);
  props.deleteProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_);

  // Full import can register after CLOSE because its begin lease is still active.
  resetTestStore();
  const begin = mantulGateAcquireImportBeginLeaseWithDeps_(deps,'FULL');
  props.setProperty('SALES_IMPORT_TOKEN','full-token');
  const closeWithSession = mantulGateCloseWithDeps_(deps);
  check('CLOSE_ADMISSION_WITH_ACTIVE_IMPORT',closeWithSession.ok && closeWithSession.phase==='CLOSING' && closeWithSession.activeImportSessions===1,closeWithSession);
  let mismatchedBeginTypeDenied = false;
  try { mantulGateRegisterImportSessionWithDeps_(deps,'MONTHLY','full-token',begin.id,{}); }
  catch (err) { mismatchedBeginTypeDenied = String(err.message).indexOf('IMPORT_BEGIN_LEASE_REQUIRED')>=0; }
  check('BEGIN_LEASE_TYPE_MUST_MATCH_SESSION_TYPE',mismatchedBeginTypeDenied,mismatchedBeginTypeDenied);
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
  resetTestStore();
  props.setProperty('MANTUL_MONTHLY_IMPORT_TOKEN','legacy-month-token');
  const legacyClose = mantulGateCloseWithDeps_(deps);
  const legacyContinuation = mantulGateAdmitImportContinuationWithDeps_(deps,'MONTHLY','legacy-month-token','IMPORT_APPEND');
  check('LEGACY_SESSION_CAN_DRAIN_AFTER_CLOSE',legacyClose.ok && legacyContinuation.importType==='MONTHLY',legacyContinuation);
  mantulGateReleaseLeaseWithDeps_(deps,legacyContinuation.id);
  props.deleteProperty('MANTUL_MONTHLY_IMPORT_TOKEN');
  mantulGateCompleteImportSessionWithDeps_(deps,'MONTHLY','legacy-month-token');
  check('LEGACY_SESSION_COMPLETION_UNBLOCKS',mantulGateQuiesceWithDeps_(deps).ready,true);

  // Neither lease nor registered session expires merely because time passed.
  resetTestStore();
  const oldLease = mantulGateAcquireLeaseWithDeps_(deps,'NO_TTL_TEST');
  mantulGateCloseWithDeps_(deps);
  clock += 3*60*60*1000;
  const staleLease = mantulGateQuiesceWithDeps_(deps);
  check('LEASE_DOES_NOT_AUTO_EXPIRE',staleLease.activeLeases===1 && !staleLease.ready,staleLease);
  mantulGateReleaseLeaseWithDeps_(deps,oldLease.id);

  resetTestStore();
  const oldBegin = mantulGateAcquireImportBeginLeaseWithDeps_(deps,'MONTHLY');
  props.setProperty('MANTUL_MONTHLY_IMPORT_TOKEN','old-month-token');
  mantulGateRegisterImportSessionWithDeps_(deps,'MONTHLY','old-month-token',oldBegin.id);
  mantulGateReleaseLeaseWithDeps_(deps,oldBegin.id);
  mantulGateCloseWithDeps_(deps);
  clock += 3*60*60*1000;
  const staleSession = mantulGateQuiesceWithDeps_(deps);
  check('IMPORT_SESSION_DOES_NOT_AUTO_EXPIRE',staleSession.activeImportSessions===1 && !staleSession.ready,staleSession);

  // finally release and fail-closed behavior.
  resetTestStore();
  let finallyReleased = false;
  try {
    mantulGateRunWithLeaseWithDeps_(deps,'THROWING_TEST',() => { throw new Error('EXPECTED_TEST_ERROR'); });
  } catch (err) { finallyReleased = String(err.message)==='EXPECTED_TEST_ERROR'; }
  check('LEASE_RELEASES_IN_FINALLY',finallyReleased && mantulGateLeaseKeys_(props).length===0,mantulGateLeaseKeys_(props));
  const status = mantulGateStatusWithDeps_(deps);
  check('STATUS_REPORTS_CLEAN_LEASE_COUNT',status.activeLeases===0,status);

  // Only one import-begin transaction may be in flight across FULL and MONTHLY.
  resetTestStore();
  const exclusiveBegin = mantulGateAcquireImportBeginLeaseWithDeps_(deps,'FULL');
  let secondBeginDenied = false;
  try { mantulGateAcquireImportBeginLeaseWithDeps_(deps,'MONTHLY'); }
  catch (err) { secondBeginDenied = String(err.message).indexOf('IMPORT_BEGIN_ALREADY_ACTIVE')>=0; }
  check('IMPORT_BEGIN_LEASE_IS_EXCLUSIVE',secondBeginDenied && mantulGateLeaseKeys_(props).length===1,secondBeginDenied);
  mantulGateReleaseLeaseWithDeps_(deps,exclusiveBegin.id);

  // Import lifecycle wrapper: success registers before releasing the begin lease.
  resetTestStore();
  const beginSuccess = mantulGateRunImportBeginWithDeps_(deps,'FULL',{filename:'wrapped.xlsx'},() => {
    props.setProperty('SALES_IMPORT_TOKEN','wrapped-full-token');
    return {ok:true,token:'wrapped-full-token',expected:10};
  });
  check('BEGIN_WRAPPER_REGISTERS_SESSION_AND_RELEASES_LEASE',
    beginSuccess.token==='wrapped-full-token' &&
    mantulGateLeaseKeys_(props).length===0 &&
    mantulGateImportSessionCount_(props)===1,true);
  let activeSessionBeginDenied = false;
  try { mantulGateAcquireImportBeginLeaseWithDeps_(deps,'MONTHLY'); }
  catch (err) { activeSessionBeginDenied = String(err.message).indexOf('IMPORT_SESSION_ALREADY_ACTIVE')>=0; }
  check('NEW_IMPORT_BEGIN_BLOCKED_WHILE_SESSION_ACTIVE',activeSessionBeginDenied,activeSessionBeginDenied);

  // A source begin failure before creating a token safely releases its lease.
  resetTestStore();
  let beginSourceError = false;
  try {
    mantulGateRunImportBeginWithDeps_(deps,'MONTHLY',{},() => { throw new Error('EXPECTED_BEGIN_FAILURE'); });
  } catch (err) { beginSourceError = String(err.message)==='EXPECTED_BEGIN_FAILURE'; }
  check('BEGIN_SOURCE_FAILURE_RELEASES_LEASE',
    beginSourceError && mantulGateLeaseKeys_(props).length===0 &&
    mantulGateReadState_(props).phase==='OPEN',beginSourceError);

  // If source begin throws after persisting its token, the outcome is uncertain: retain lease.
  resetTestStore();
  let uncertainBeginError = null;
  try {
    mantulGateRunImportBeginWithDeps_(deps,'FULL',{},() => {
      props.setProperty('SALES_IMPORT_TOKEN','token-written-before-throw');
      throw new Error('EXPECTED_POST_TOKEN_BEGIN_FAILURE');
    });
  } catch (err) { uncertainBeginError = err; }
  const uncertainBeginStatus = mantulGateStatusWithDeps_(deps);
  check('BEGIN_THROW_AFTER_SOURCE_TOKEN_RETAINS_LEASE_AND_FAILS_CLOSED',
    !!uncertainBeginError &&
    uncertainBeginError.code==='MAINTENANCE_GATE_BEGIN_OUTCOME_UNCERTAIN' &&
    uncertainBeginStatus.phase==='RECOVERY_REQUIRED' &&
    uncertainBeginStatus.activeLeases===1,uncertainBeginStatus);

  // If source begin returned a token but registration failed, retain the lease and fail closed.
  resetTestStore();
  systemAuditEvents.length=0;
  let registrationFailure = null;
  try {
    mantulGateRunImportBeginWithDeps_(deps,'FULL',{},() => ({ok:true,token:'unmirrored-token'}));
  } catch (err) { registrationFailure = err; }
  const failedBeginStatus = mantulGateStatusWithDeps_(deps);
  check('BEGIN_REGISTRATION_FAILURE_RETAINS_LEASE_AND_FAILS_CLOSED',
    !!registrationFailure &&
    registrationFailure.code==='MAINTENANCE_GATE_SESSION_REGISTRATION_FAILED' &&
    failedBeginStatus.phase==='RECOVERY_REQUIRED' &&
    failedBeginStatus.activeLeases===1 &&
    failedBeginStatus.beginFailure &&
    failedBeginStatus.beginFailure.leaseId===registrationFailure.leaseId,failedBeginStatus);
  check('IMPORT_BEGIN_REGISTRATION_FAILURE_WRITES_SYSTEM_AUDIT_LIFECYCLE',
    systemAuditEvents.length===2 &&
    systemAuditEvents[0].event==='SYSTEM_FAIL_CLOSED_STARTED' &&
    systemAuditEvents[1].event==='SYSTEM_FAIL_CLOSED_SUCCEEDED' &&
    systemAuditEvents.every(event=>event.actor==='SYSTEM' &&
      event.action==='IMPORT_BEGIN_FULL' &&
      event.eventId===systemAuditEvents[0].eventId &&
      event.reason==='IMPORT_BEGIN_RECOVERY_REQUIRED'),systemAuditEvents);

  // CLOSE may win after begin admission; the in-flight begin must still register and drain.
  resetTestStore();
  const beginDuringClose = mantulGateRunImportBeginWithDeps_(deps,'MONTHLY',{},() => {
    props.setProperty('MANTUL_MONTHLY_IMPORT_TOKEN','close-race-token');
    mantulGateCloseWithDeps_(deps);
    return {ok:true,token:'close-race-token'};
  });
  const closeRaceStatus = mantulGateStatusWithDeps_(deps);
  check('BEGIN_ADMITTED_BEFORE_CLOSE_REGISTERS_DURING_CLOSING',
    beginDuringClose.token==='close-race-token' &&
    closeRaceStatus.phase==='CLOSING' &&
    closeRaceStatus.activeLeases===0 &&
    closeRaceStatus.activeImportSessions===1,closeRaceStatus);

  // A successful finish clears the source token, then removes the mirror and releases its lease.
  resetTestStore();
  mantulGateRunImportBeginWithDeps_(deps,'FULL',{},() => {
    props.setProperty('SALES_IMPORT_TOKEN','finish-token');
    return {ok:true,token:'finish-token'};
  });
  mantulGateCloseWithDeps_(deps);
  const finishResult = mantulGateRunImportContinuationWithDeps_(deps,'FULL','finish-token','IMPORT_FINISH',() => {
    props.deleteProperty('SALES_IMPORT_TOKEN');
    return {ok:true,published:true};
  },true);
  check('SUCCESSFUL_FINISH_COMPLETES_MIRROR_AND_RELEASES_LEASE',
    finishResult.published===true &&
    mantulGateLeaseKeys_(props).length===0 &&
    mantulGateImportSessionCount_(props)===0 &&
    mantulGateQuiesceWithDeps_(deps).ready,true);

  // A failed continuation releases only its request lease; the session remains a blocker.
  resetTestStore();
  mantulGateRunImportBeginWithDeps_(deps,'MONTHLY',{},() => {
    props.setProperty('MANTUL_MONTHLY_IMPORT_TOKEN','failed-finish-token');
    return {ok:true,token:'failed-finish-token'};
  });
  mantulGateCloseWithDeps_(deps);
  let continuationError = false;
  try {
    mantulGateRunImportContinuationWithDeps_(deps,'MONTHLY','failed-finish-token','IMPORT_FINISH',() => {
      throw new Error('EXPECTED_FINISH_FAILURE');
    },true);
  } catch (err) { continuationError = String(err.message)==='EXPECTED_FINISH_FAILURE'; }
  const failedContinuationStatus = mantulGateStatusWithDeps_(deps);
  check('FAILED_CONTINUATION_RELEASES_LEASE_BUT_RETAINS_SESSION',
    continuationError &&
    failedContinuationStatus.activeLeases===0 &&
    failedContinuationStatus.activeImportSessions===1 &&
    failedContinuationStatus.phase==='CLOSING',failedContinuationStatus);

  // Recovery failure remains closed until an explicit open approval.
  resetTestStore();
  mantulGateCloseWithDeps_(deps);
  const failed = mantulGateMarkFailureWithDeps_(deps);
  let openDenied = false;
  try { mantulGateOpenWithDeps_(deps,true); }
  catch (err) { openDenied = String(err.message).indexOf('OPEN_REQUIRES_READY_TO_OPEN')>=0; }
  check('RECOVERY_REQUIRED_CANNOT_BE_OPENED_DIRECTLY',failed.phase==='RECOVERY_REQUIRED' && openDenied,failed);
  props.setProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_,JSON.stringify({
    type:'FULL',leaseId:'reconciled-lease',reason:'TEST_ONLY',at:clock
  }));
  const recoveryVerified = mantulGateTransition_(failed,'RECOVERY_VERIFIED',{
    snapshotRecoveryVerified:true,cellsMatch:true,metadataMatch:true
  });
  if (recoveryVerified.ok) mantulGateWriteState_(props,recoveryVerified.state);
  const reopened = recoveryVerified.ok ? mantulGateOpenWithDeps_(deps,true) : null;
  check('VERIFIED_REOPEN_CLEARS_BEGIN_FAILURE_DIAGNOSTIC',
    !!reopened && reopened.phase==='OPEN' && mantulGateStatusWithDeps_(deps).beginFailure===null,reopened);

  // Read RPC admission: lease spans the callback, always releases, and rejects after CLOSE.
  resetTestStore();
  let readRan = false;
  const readValue = mantulGateRunReadWithDeps_(deps,'PAGE2_INITIAL',() => { readRan=true; return 'read-ok'; });
  check('READ_RPC_RUNS_UNDER_LEASE_AND_RELEASES',readValue==='read-ok' && readRan && mantulGateLeaseKeys_(props).length===0,readValue);
  let readThrowReleased = false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE3_OUTLET',() => { throw new Error('EXPECTED_READ_FAILURE'); }); }
  catch (err) { readThrowReleased=String(err.message)==='EXPECTED_READ_FAILURE' && mantulGateLeaseKeys_(props).length===0; }
  check('READ_RPC_FAILURE_RELEASES_LEASE',readThrowReleased,readThrowReleased);
  mantulGateCloseWithDeps_(deps);
  let closedReadDenied = false, closedReadCallbackRan = false;
  try { mantulGateRunReadWithDeps_(deps,'PAGE3_OUTLET',() => { closedReadCallbackRan=true; }); }
  catch (err) { closedReadDenied=String(err.message).indexOf('MAINTENANCE_GATE_CLOSED:CLOSING')===0; }
  check('CLOSED_GATE_REJECTS_READ_BEFORE_CALLBACK',closedReadDenied && !closedReadCallbackRan,closedReadDenied);



  // BUILD registration must be backed by an admitted begin lease.
  resetTestStore();
  let buildRegistrationLeaseDenied=false;
  try{mantulGateRegisterBuildSessionWithDeps_(deps,'missing-build-lease','BOOTSTRAP');}
  catch(err){buildRegistrationLeaseDenied=String(err.message).indexOf('BUILD_BEGIN_LEASE_REQUIRED')>=0;}
  check('BUILD_SESSION_REGISTRATION_REQUIRES_BEGIN_LEASE',buildRegistrationLeaseDenied,true);
  let buildRegisteredUnderLock=false;
  const registrationProbe=mantulGateBeginBuildSessionWithDeps_(deps,'BOOTSTRAP',record=>{
    buildRegisteredUnderLock=!!record.token&&!!props.getProperty(mantulGateBuildSessionKey_());
    return {status:'STARTED'};
  });
  check('BUILD_SESSION_REGISTERED_BEFORE_BEGIN_CALLBACK',
    registrationProbe.status==='STARTED'&&buildRegisteredUnderLock,true);
  props.deleteProperty(mantulGateBuildSessionKey_());

  // A refresh already admitted before CLOSE may register bootstrap atomically
  // without acquiring a nested BUILD_BEGIN lease.
  resetTestStore();
  const refreshLease=mantulGateAcquireLeaseWithDeps_(deps,'REFRESH_DASHBOARD');
  const refreshClose=mantulGateCloseWithDeps_(deps);
  const refreshBuild=mantulGateRegisterBuildSessionWithDeps_(deps,refreshLease.id,'BOOTSTRAP');
  mantulGateReleaseLeaseWithDeps_(deps,refreshLease.id);
  const refreshBuildWait=mantulGateQuiesceWithDeps_(deps);
  check('ADMITTED_REFRESH_REGISTERS_BOOTSTRAP_AFTER_CLOSE',
    refreshClose.phase==='CLOSING'&&refreshBuild.type==='BUILD'&&
    refreshBuildWait.phase==='QUIESCING'&&refreshBuildWait.activeImportSessions===1&&!refreshBuildWait.ready,true);
  resetTestStore();
  const otherLease=mantulGateAcquireLeaseWithDeps_(deps,'REFRESH_DASHBOARD');
  let refreshLeaseWrongKindDenied=false;
  try {
    mantulGateRegisterBuildSessionWithDeps_(deps,otherLease.id,'OTHER_BUILD');
  } catch(err) {
    refreshLeaseWrongKindDenied=String(err.message).indexOf('BUILD_BEGIN_LEASE_REQUIRED')>=0;
  } finally {
    mantulGateReleaseLeaseWithDeps_(deps,otherLease.id);
  }
  check('REFRESH_LEASE_ONLY_REGISTERS_BOOTSTRAP',refreshLeaseWrongKindDenied,true);
  resetTestStore();

  // Persistent BUILD/BOOTSTRAP session lifecycle and gate interleavings.
  resetTestStore();
  let fakeCheckpoint=false,fakeTrigger=false,buildWorkRan=false;
  const buildStart=mantulGateBeginBuildSessionWithDeps_(deps,'BOOTSTRAP',()=>{
    fakeCheckpoint=true;fakeTrigger=true;return {ok:true,status:'STARTED'};
  });
  check('BUILD_SESSION_REGISTERED_BEFORE_CHECKPOINT_TRIGGER',buildStart.status==='STARTED'&&fakeCheckpoint&&fakeTrigger&&mantulGateImportSessionCount_(props)===1,true);
  mantulGateCloseWithDeps_(deps);
  const buildWait=mantulGateQuiesceWithDeps_(deps);
  check('ACTIVE_BUILD_SESSION_BLOCKS_QUIESCE',buildWait.phase==='QUIESCING'&&buildWait.activeImportSessions===1&&!buildWait.ready,buildWait);
  const buildDrain=mantulGateRunBuildContinuationWithDeps_(deps,'TRIGGER',()=>fakeCheckpoint,()=>{
    buildWorkRan=true;return {ok:true,status:'IN_PROGRESS'};
  });
  check('REGISTERED_BUILD_CONTINUES_DURING_CLOSING',buildDrain.status==='IN_PROGRESS'&&buildWorkRan&&mantulGateLeaseKeys_(props).length===0,true);
  const buildFinish=mantulGateRunBuildContinuationWithDeps_(deps,'TRIGGER',()=>fakeCheckpoint,()=>{
    fakeCheckpoint=false;fakeTrigger=false;return {ok:true,status:'COMPLETE'};
  });
  check('BUILD_SESSION_CLEARS_ONLY_AFTER_CHECKPOINT_GONE',buildFinish.status==='COMPLETE'&&!fakeCheckpoint&&!fakeTrigger&&mantulGateImportSessionCount_(props)===0&&mantulGateQuiesceWithDeps_(deps).ready,true);

  // Refresh continuation is covered by its already-admitted outer lease.
  resetTestStore();
  fakeCheckpoint=true;fakeTrigger=true;buildWorkRan=false;
  mantulGateBeginBuildSessionWithDeps_(deps,'BOOTSTRAP',()=>({status:'STARTED'}));
  const refreshContinuation=mantulGateRunRefreshBuildContinuationWithDeps_(deps,()=>fakeCheckpoint,()=>{
    buildWorkRan=true;fakeCheckpoint=false;fakeTrigger=false;return {status:'COMPLETE'};
  });
  check('REFRESH_CONTINUATION_COMPLETES_SESSION_AFTER_CHECKPOINT_REMOVAL',
    refreshContinuation.status==='COMPLETE'&&buildWorkRan&&!fakeCheckpoint&&!fakeTrigger&&mantulGateImportSessionCount_(props)===0,true);

  resetTestStore();
  fakeCheckpoint=true;fakeTrigger=true;buildWorkRan=false;
  mantulGateBeginBuildSessionWithDeps_(deps,'BOOTSTRAP',()=>({status:'STARTED'}));
  let refreshPrematureCompletionDenied=false;
  try{mantulGateRunRefreshBuildContinuationWithDeps_(deps,()=>fakeCheckpoint,()=>{
    buildWorkRan=true;return {status:'COMPLETE'};
  });}catch(err){refreshPrematureCompletionDenied=String(err.message).indexOf('CHECKPOINT_STILL_ACTIVE')>=0;}
  check('REFRESH_CANNOT_COMPLETE_SESSION_WITH_CHECKPOINT_ACTIVE',
    refreshPrematureCompletionDenied&&buildWorkRan&&fakeCheckpoint&&fakeTrigger&&mantulGateImportSessionCount_(props)===1,true);

  resetTestStore();
  fakeCheckpoint=true;fakeTrigger=true;buildWorkRan=false;
  mantulGateBeginBuildSessionWithDeps_(deps,'BOOTSTRAP',()=>({status:'STARTED'}));
  let refreshWorkerFailure=false;
  try{mantulGateRunRefreshBuildContinuationWithDeps_(deps,()=>fakeCheckpoint,()=>{buildWorkRan=true;throw new Error('EXPECTED_REFRESH_BUILD_FAILURE');});}
  catch(err){refreshWorkerFailure=String(err.message)==='EXPECTED_REFRESH_BUILD_FAILURE';}
  check('REFRESH_WORKER_FAILURE_RETAINS_BUILD_BLOCKER',
    refreshWorkerFailure&&buildWorkRan&&fakeCheckpoint&&fakeTrigger&&mantulGateImportSessionCount_(props)===1,true);

  // Gate denial must not invoke worker or mutate its checkpoint/trigger.
  // The preceding refresh-worker-failure scenario intentionally leaves a BUILD
  // blocker behind; clear that fake session so this orphan-checkpoint case is isolated.
  resetTestStore();
  props.deleteProperty(mantulGateBuildSessionKey_());
  fakeCheckpoint=true;fakeTrigger=true;buildWorkRan=false;
  let missingBuildDenied=false;
  try{mantulGateRunBuildContinuationWithDeps_(deps,'TRIGGER',()=>fakeCheckpoint,()=>{
    buildWorkRan=true;fakeCheckpoint=false;fakeTrigger=false;return {status:'COMPLETE'};
  });}catch(err){missingBuildDenied=String(err.message).indexOf('BUILD_SESSION_NOT_REGISTERED')>=0;}
  check('UNREGISTERED_CHECKPOINT_CANNOT_RUN_OR_CLEANUP',missingBuildDenied&&!buildWorkRan&&fakeCheckpoint&&fakeTrigger,true);

  // Failed work keeps persistent session and checkpoint for manual recovery.
  resetTestStore();fakeCheckpoint=true;fakeTrigger=true;
  mantulGateBeginBuildSessionWithDeps_(deps,'BOOTSTRAP',()=>({status:'STARTED'}));
  let buildFailure=false;
  try{mantulGateRunBuildContinuationWithDeps_(deps,'MANUAL',()=>fakeCheckpoint,()=>{throw new Error('EXPECTED_BUILD_FAILURE');});}
  catch(err){buildFailure=String(err.message)==='EXPECTED_BUILD_FAILURE';}
  check('FAILED_BUILD_RETAINS_SESSION_AND_CHECKPOINT',buildFailure&&fakeCheckpoint&&fakeTrigger&&mantulGateImportSessionCount_(props)===1&&mantulGateLeaseKeys_(props).length===0,true);
  let prematureBuildCompletionDenied=false;
  try{mantulGateCompleteBuildSessionWithDeps_(deps,()=>fakeCheckpoint);}
  catch(err){prematureBuildCompletionDenied=String(err.message).indexOf('CHECKPOINT_STILL_ACTIVE')>=0;}
  check('BUILD_SESSION_CANNOT_CLEAR_WHILE_CHECKPOINT_EXISTS',prematureBuildCompletionDenied,true);
  clock+=24*60*60*1000;
  let duplicateBuildDenied=false;
  try{mantulGateBeginBuildSessionWithDeps_(deps,'BOOTSTRAP',()=>({status:'STARTED'}));}
  catch(err){duplicateBuildDenied=String(err.message).indexOf('BUILD_SESSION_ALREADY_ACTIVE')>=0||
    String(err.message)==='MAINTENANCE_GATE_MAINTENANCE_WRITE_BLOCKED_BY_ACTIVITY';}
  check('STALE_BUILD_SESSION_FAILS_CLOSED_WITHOUT_TTL',duplicateBuildDenied&&mantulGateImportSessionCount_(props)===1,true);

  // Pure BUILD recovery classification matrix; no Apps Script services are accessed.
  const classify=f=>mantulClassifyBuildRecovery_(f).classification;
  const base={checkpointExists:true,checkpointValid:true,sourceMatches:true,phaseKnown:true,
    stagingConsistent:true,buildSessionStatus:'ACTIVE',activeLeases:0,triggerCount:1,diagnosticErrors:[]};
  check('RECOVERY_CLASSIFIES_RESUMABLE_CANDIDATE',classify(base)==='RESUMABLE_CANDIDATE',classify(base));
  check('RECOVERY_CLASSIFIES_ORPHAN_CHECKPOINT',
    classify(Object.assign({},base,{buildSessionStatus:'MISSING'}))==='ORPHAN_CHECKPOINT',true);
  check('RECOVERY_CLASSIFIES_ORPHAN_BUILD_SESSION',
    classify(Object.assign({},base,{checkpointExists:false,checkpointValid:false,sourceMatches:false,phaseKnown:false,
      stagingConsistent:true,buildSessionStatus:'ACTIVE',triggerCount:0}))==='ORPHAN_BUILD_SESSION',true);
  check('RECOVERY_CLASSIFIES_IDLE',
    classify(Object.assign({},base,{checkpointExists:false,checkpointValid:false,sourceMatches:false,phaseKnown:false,
      stagingConsistent:true,buildSessionStatus:'MISSING',triggerCount:0}))==='IDLE',true);
  check('RECOVERY_CORRUPT_SESSION_REQUIRES_MANUAL_REVIEW',
    classify(Object.assign({},base,{buildSessionStatus:'CORRUPT'}))==='NEEDS_MANUAL_REVIEW',true);
  check('RECOVERY_SOURCE_MISMATCH_REQUIRES_MANUAL_REVIEW',
    classify(Object.assign({},base,{sourceMatches:false}))==='NEEDS_MANUAL_REVIEW',true);
  check('RECOVERY_ACTIVE_LEASE_REQUIRES_MANUAL_REVIEW',
    classify(Object.assign({},base,{activeLeases:1}))==='NEEDS_MANUAL_REVIEW',true);
  check('RECOVERY_DUPLICATE_TRIGGER_REQUIRES_MANUAL_REVIEW',
    classify(Object.assign({},base,{triggerCount:2}))==='NEEDS_MANUAL_REVIEW',true);
  check('RECOVERY_CANDIDATE_NEVER_AUTHORIZES_RESUME',
    mantulClassifyBuildRecovery_(base).safeToResume===false,true);
  check('RECOVERY_STRAY_STAGING_WITHOUT_CHECKPOINT_REQUIRES_REVIEW',
    classify(Object.assign({},base,{checkpointExists:false,buildSessionStatus:'MISSING',stagingConsistent:false,triggerCount:0}))==='NEEDS_MANUAL_REVIEW',true);
  check('RECOVERY_STRAY_TRIGGER_WITHOUT_CHECKPOINT_REQUIRES_REVIEW',
    classify(Object.assign({},base,{checkpointExists:false,buildSessionStatus:'MISSING',stagingConsistent:true,triggerCount:1}))==='NEEDS_MANUAL_REVIEW',true);

  const report = {
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    message:failures.length===0
      ? 'Fake lease/import-session adapter tests passed. This does not test real Apps Script ScriptLock concurrency or endpoint integration.'
      : 'Lease/import-session adapter fake test failed; do not integrate.'
  };
  if (typeof Logger!=='undefined') Logger.log('MANTUL MAINTENANCE GATE LEASE ADAPTER TEST\n'+JSON.stringify(report,null,2));
  return report;
}



const MANTUL_GATE_OPERATOR_ALLOWLIST_PROPERTY_ = 'MANTUL_MAINTENANCE_GATE_OPERATOR_ALLOWLIST_V1';
const MANTUL_GATE_AUDIT_SPREADSHEET_ID_PROPERTY_ = 'MANTUL_MAINTENANCE_GATE_AUDIT_SPREADSHEET_ID_V1';
const MANTUL_GATE_AUDIT_SPREADSHEET_NAME_ = 'MANTUL MAINTENANCE GATE OPERATIONAL AUDIT';
const MANTUL_GATE_AUDIT_SHEET_NAME_ = 'AUDIT_LOG';
const MANTUL_GATE_AUDIT_HEADERS_ = ['EVENT_ID','EVENT','ACTOR_EMAIL','ACTION','REASON_JSON','AT_EPOCH_MS','OUTCOME'];

/**
 * No-GCP operational audit adapter. This is not immutable: trusted project editors
 * can edit Script Properties and the ledger spreadsheet. Write acknowledgement
 * requires append, flush, and exact read-back before authorization can proceed.
 */
function mantulGateAppendOperationalAuditWithDeps_(deps,event) {
  if(!deps || typeof deps.getSpreadsheetId!=='function' || typeof deps.lockFactory!=='function' ||
     typeof deps.openSpreadsheetById!=='function' || typeof deps.flush!=='function') {
    throw new Error('MAINTENANCE_GATE_AUDIT_DEPENDENCIES_INVALID');
  }
  const spreadsheetId=String(deps.getSpreadsheetId()||'').trim();
  if(!spreadsheetId) throw new Error('MAINTENANCE_GATE_AUDIT_NOT_CONFIGURED');
  const e=event||{};
  const eventId=String(e.eventId||'').trim();
  const eventName=String(e.event||'').trim();
  const rawActor=String(e.actor||'').trim();
  // The existing ACTOR_EMAIL column uses the literal SYSTEM sentinel only for
  // SYSTEM_* events. Human/operator events must still contain a normalized email.
  const isSystemEvent=eventName.indexOf('SYSTEM_')===0;
  const actor=isSystemEvent
    ? (rawActor==='SYSTEM'?'SYSTEM':'')
    : (rawActor==='SYSTEM'?'':mantulGateNormalizeOperatorEmail_(rawActor));
  const action=String(e.action||'').trim().toUpperCase();
  const reason=String(e.reason||'');
  const at=Number(e.at);
  const outcome=String(e.outcome||'').trim().toUpperCase();
  if(!eventId || !eventName || !actor || !action || !reason || !isFinite(at) || !outcome) {
    throw new Error('MAINTENANCE_GATE_AUDIT_EVENT_INVALID');
  }
  let lock;
  try {
    lock=deps.lockFactory();
    if(!lock || typeof lock.waitLock!=='function' || typeof lock.releaseLock!=='function') throw new Error('LOCK_UNAVAILABLE');
    lock.waitLock(MANTUL_GATE_LOCK_TIMEOUT_MS_);
  } catch(err) { throw new Error('MAINTENANCE_GATE_AUDIT_LOCK_FAILED'); }
  try {
    let ss;
    try { ss=deps.openSpreadsheetById(spreadsheetId); }
    catch(err) { throw new Error('MAINTENANCE_GATE_AUDIT_WRITE_FAILED'); }
    if(!ss || (typeof ss.getId==='function' && String(ss.getId())!==spreadsheetId)) {
      throw new Error('MAINTENANCE_GATE_AUDIT_SPREADSHEET_ID_MISMATCH');
    }
    const sh=ss.getSheetByName(MANTUL_GATE_AUDIT_SHEET_NAME_);
    if(!sh) throw new Error('MAINTENANCE_GATE_AUDIT_SHEET_MISSING');
    const header=sh.getRange(1,1,1,MANTUL_GATE_AUDIT_HEADERS_.length).getValues()[0]||[];
    if(header.length!==MANTUL_GATE_AUDIT_HEADERS_.length ||
       !MANTUL_GATE_AUDIT_HEADERS_.every((value,index)=>String(header[index]||'')===value)) {
      throw new Error('MAINTENANCE_GATE_AUDIT_SCHEMA_INVALID');
    }
    const nextRow=Math.max(1,Number(sh.getLastRow())||1)+1;
    const row=[eventId,eventName,actor,action,JSON.stringify(reason),String(at),outcome];
    try {
      sh.getRange(nextRow,1,1,row.length).setValues([row]);
      deps.flush();
    } catch(err) { throw new Error('MAINTENANCE_GATE_AUDIT_WRITE_FAILED'); }
    let saved;
    try { saved=sh.getRange(nextRow,1,1,row.length).getValues()[0]||[]; }
    catch(err) { throw new Error('MAINTENANCE_GATE_AUDIT_READBACK_FAILED'); }
    let savedReason=null;
    try { savedReason=JSON.parse(String(saved[4])); } catch(err) {}
    const matches=String(saved[0]||'')===eventId && String(saved[1]||'')===eventName &&
      String(saved[2]||'')===actor && String(saved[3]||'')===action && savedReason===reason &&
      String(saved[5]||'')===String(at) && String(saved[6]||'')===outcome;
    if(!matches) throw new Error('MAINTENANCE_GATE_AUDIT_READBACK_FAILED');
    return {ok:true,eventId:eventId,row:nextRow,acknowledged:true};
  } finally { lock.releaseLock(); }
}

function mantulGateAppendOperationalAudit_(event) {
  const props=PropertiesService.getScriptProperties();
  return mantulGateAppendOperationalAuditWithDeps_({
    getSpreadsheetId:()=>props.getProperty(MANTUL_GATE_AUDIT_SPREADSHEET_ID_PROPERTY_),
    lockFactory:()=>LockService.getScriptLock(),
    openSpreadsheetById:id=>SpreadsheetApp.openById(id),
    flush:()=>SpreadsheetApp.flush()
  },event);
}

function mantulGateRequireMatchingEditorIdentity_() {
  let active='',effective='';
  try { active=mantulGateNormalizeOperatorEmail_(Session.getActiveUser().getEmail()); } catch(err) {}
  try { effective=mantulGateNormalizeOperatorEmail_(Session.getEffectiveUser().getEmail()); } catch(err) {}
  if(!active || !effective) throw new Error('MAINTENANCE_GATE_OPERATOR_IDENTITY_UNAVAILABLE');
  if(active!==effective) throw new Error('MAINTENANCE_GATE_OPERATOR_IDENTITY_MISMATCH');
  return active;
}

function mantulGateOperatorRuntimeDeps_() {
  const props=PropertiesService.getScriptProperties();
  return {
    getActorEmail:()=>mantulGateRequireMatchingEditorIdentity_(),
    getAllowedEmails:()=>{
      const raw=props.getProperty(MANTUL_GATE_OPERATOR_ALLOWLIST_PROPERTY_);
      if(!raw) return [];
      try { const parsed=JSON.parse(raw); return Array.isArray(parsed)?parsed:[]; }
      catch(err) { return []; }
    },
    appendAudit:event=>mantulGateAppendOperationalAudit_(event),
    now:()=>Date.now(),
    newId:()=>Utilities.getUuid()
  };
}

/** Private runtime helper only; it is not connected to any gate transition yet. */
function mantulGateAuthorizeOperator_(request) {
  return mantulGateAuthorizeOperatorWithDeps_(mantulGateOperatorRuntimeDeps_(),request);
}

function initializeMantulGateOperationalAuditLedger() {
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty(MANTUL_GATE_AUDIT_SPREADSHEET_ID_PROPERTY_)) throw new Error('MAINTENANCE_GATE_AUDIT_ALREADY_CONFIGURED');
  mantulGateRequireMatchingEditorIdentity_();
  let created=null;
  try {
    created=SpreadsheetApp.create(MANTUL_GATE_AUDIT_SPREADSHEET_NAME_);
    const sheets=created.getSheets();
    if(!sheets || !sheets.length) throw new Error('AUDIT_LEDGER_DEFAULT_SHEET_MISSING');
    const sh=sheets[0];
    sh.setName(MANTUL_GATE_AUDIT_SHEET_NAME_);
    sh.getRange(1,1,1,MANTUL_GATE_AUDIT_HEADERS_.length).setValues([MANTUL_GATE_AUDIT_HEADERS_]);
    sh.setFrozenRows(1);
    SpreadsheetApp.flush();
    const actual=sh.getRange(1,1,1,MANTUL_GATE_AUDIT_HEADERS_.length).getValues()[0]||[];
    if(!MANTUL_GATE_AUDIT_HEADERS_.every((value,index)=>String(actual[index]||'')===value)) {
      throw new Error('AUDIT_LEDGER_HEADER_VERIFY_FAILED');
    }
    props.setProperty(MANTUL_GATE_AUDIT_SPREADSHEET_ID_PROPERTY_,created.getId());
    if(String(props.getProperty(MANTUL_GATE_AUDIT_SPREADSHEET_ID_PROPERTY_)||'')!==String(created.getId())) {
      throw new Error('AUDIT_LEDGER_PROPERTY_VERIFY_FAILED');
    }
  } catch(err) {
    const orphanId=created&&created.getId?created.getId():'';
    Logger.log('MANTUL AUDIT LEDGER SETUP FAILED; inspect any created file manually. spreadsheetId='+orphanId+' error='+String(err&&err.message||err));
    throw err;
  }
  const report={ok:true,configured:true,operationalOnly:true,immutable:false,
    spreadsheetId:created.getId(),spreadsheetName:created.getName(),sheetName:MANTUL_GATE_AUDIT_SHEET_NAME_,
    message:'Operational audit ledger created. This is not an immutable/tamper-proof security log.'};
  Logger.log('MANTUL OPERATIONAL AUDIT LEDGER SETUP\n'+JSON.stringify(report,null,2));
  return report;
}

function registerCurrentMantulGateOperator() {
  const actor=mantulGateRequireMatchingEditorIdentity_();
  const props=PropertiesService.getScriptProperties();
  const raw=props.getProperty(MANTUL_GATE_OPERATOR_ALLOWLIST_PROPERTY_);
  let allowed=[];
  if(raw) {
    try {
      const parsed=JSON.parse(raw);
      if(!Array.isArray(parsed)) throw new Error('INVALID');
      allowed=parsed.map(mantulGateNormalizeOperatorEmail_).filter(Boolean);
    } catch(err) { throw new Error('MAINTENANCE_GATE_OPERATOR_ALLOWLIST_INVALID'); }
  }
  if(allowed.indexOf(actor)<0) allowed.push(actor);
  props.setProperty(MANTUL_GATE_OPERATOR_ALLOWLIST_PROPERTY_,JSON.stringify(allowed));
  const saved=JSON.parse(String(props.getProperty(MANTUL_GATE_OPERATOR_ALLOWLIST_PROPERTY_)||'[]'));
  if(!Array.isArray(saved) || saved.map(mantulGateNormalizeOperatorEmail_).indexOf(actor)<0) {
    throw new Error('MAINTENANCE_GATE_OPERATOR_ALLOWLIST_WRITE_FAILED');
  }
  const report={ok:true,registered:true,operatorCount:saved.length,identityMatched:true};
  Logger.log('MANTUL OPERATOR ALLOWLIST REGISTERED '+JSON.stringify(report));
  return report;
}

function inspectMantulGateOperationalAuditLedger() {
  const props=PropertiesService.getScriptProperties();
  const id=String(props.getProperty(MANTUL_GATE_AUDIT_SPREADSHEET_ID_PROPERTY_)||'').trim();
  if(!id) return {ok:false,readOnly:true,configured:false,operatorCount:0};
  const raw=props.getProperty(MANTUL_GATE_OPERATOR_ALLOWLIST_PROPERTY_);
  let operatorCount=0,allowlistValid=false;
  try {
    const parsed=JSON.parse(String(raw||''));
    allowlistValid=Array.isArray(parsed);
    operatorCount=allowlistValid?parsed.map(mantulGateNormalizeOperatorEmail_).filter(Boolean).length:0;
  } catch(err) {}
  const ss=SpreadsheetApp.openById(id),sh=ss.getSheetByName(MANTUL_GATE_AUDIT_SHEET_NAME_);
  const header=sh?sh.getRange(1,1,1,MANTUL_GATE_AUDIT_HEADERS_.length).getValues()[0]||[]:[];
  const schemaValid=!!sh && MANTUL_GATE_AUDIT_HEADERS_.every((value,index)=>String(header[index]||'')===value);
  const report={ok:schemaValid && allowlistValid && operatorCount>0,readOnly:true,configured:true,
    schemaValid:schemaValid,allowlistValid:allowlistValid,operatorCount:operatorCount,
    auditRows:sh?Math.max(0,sh.getLastRow()-1):null,spreadsheetName:ss.getName(),
    sheetName:MANTUL_GATE_AUDIT_SHEET_NAME_,trustLevel:'OPERATIONAL_ONLY_NOT_IMMUTABLE'};
  Logger.log('MANTUL OPERATIONAL AUDIT LEDGER INSPECTION '+JSON.stringify(report));
  return report;
}

function testMantulGateOperationalAuditSink() {
  const failures=[];
  let tests=0;
  const check=(name,condition,actual)=>{tests++;if(!condition)failures.push({test:name,actual:actual||null});};
  const headers=MANTUL_GATE_AUDIT_HEADERS_.slice();
  const event={eventId:'operator-event-test-1',event:'OPERATOR_ACTION_AUTHORIZED',
    actor:'operator@example.com',action:'CLOSE',reason:'=IMPORTXML("https://invalid.example","//x")',
    at:1764700000000,outcome:'AUTHORIZED'};
  const makeFixture=options=>{
    const opts=options||{},rows=[(opts.headers||headers).slice()];
    let released=0,waited=0,flushed=0;
    const sh={
      getLastRow:()=>rows.length,
      getRange:(row,col,numRows,numCols)=>({
        getValues:()=>{
          const values=[];
          for(let r=0;r<numRows;r++){
            const source=rows[row-1+r]||[];
            values.push(source.slice(col-1,col-1+numCols));
            while(values[r].length<numCols) values[r].push('');
          }
          if(opts.corruptReadback && row>1 && values[0]) values[0][0]='tampered-event-id';
          return values;
        },
        setValues:values=>{
          if(opts.writeFailure) throw new Error('FAKE_WRITE_FAILURE');
          values.forEach((source,r)=>{
            const targetRow=row-1+r;
            while(rows.length<=targetRow) rows.push([]);
            for(let c=0;c<source.length;c++) rows[targetRow][col-1+c]=source[c];
          });
        }
      })
    };
    const spreadsheet={getId:()=>opts.spreadsheetIdMismatch?'another-id':'audit-sheet-id',
      getName:()=>MANTUL_GATE_AUDIT_SPREADSHEET_NAME_,
      getSheetByName:name=>opts.missingSheet||name!==MANTUL_GATE_AUDIT_SHEET_NAME_?null:sh};
    const lock={waitLock:()=>{waited++;if(opts.lockFailure)throw new Error('FAKE_LOCK_FAILURE');},
      releaseLock:()=>{released++;}};
    return {rows,stats:()=>({released,waited,flushed}),
      deps:{getSpreadsheetId:()=>opts.unconfigured?'':'audit-sheet-id',lockFactory:()=>lock,
        openSpreadsheetById:()=>spreadsheet,flush:()=>{if(opts.flushFailure)throw new Error('FAKE_FLUSH_FAILURE');flushed++;}}};
  };

  let noConfig=false;
  try { const f=makeFixture({unconfigured:true});mantulGateAppendOperationalAuditWithDeps_(f.deps,event); }
  catch(err) { noConfig=String(err.message)==='MAINTENANCE_GATE_AUDIT_NOT_CONFIGURED'; }
  check('MISSING_LEDGER_ID_FAILS_CLOSED',noConfig,true);

  let invalidEvent=false;
  try { const f=makeFixture({});mantulGateAppendOperationalAuditWithDeps_(f.deps,{event:'OPERATOR_ACTION_AUTHORIZED'}); }
  catch(err) { invalidEvent=String(err.message)==='MAINTENANCE_GATE_AUDIT_EVENT_INVALID'; }
  check('INVALID_EVENT_FAILS_CLOSED',invalidEvent,true);

  const success=makeFixture({});
  const ack=mantulGateAppendOperationalAuditWithDeps_(success.deps,event),stats=success.stats();
  check('APPEND_ACK_REQUIRES_FULL_READBACK',ack.ok && ack.acknowledged && success.rows.length===2 &&
    success.rows[1][0]===event.eventId && success.rows[1][1]===event.event &&
    success.rows[1][2]===event.actor && success.rows[1][3]===event.action &&
    success.rows[1][4]===JSON.stringify(event.reason) && success.rows[1][5]===String(event.at) &&
    success.rows[1][6]===event.outcome,success.rows[1]);
  check('LOCK_RELEASED_AFTER_SUCCESS',stats.waited===1 && stats.released===1,stats);
  check('FLUSH_COMPLETED_BEFORE_ACK',stats.flushed===1,stats);
  const systemFixture=makeFixture({});
  const systemEvent={eventId:'system-event-test-1',event:'SYSTEM_FAIL_CLOSED_STARTED',
    actor:'SYSTEM',action:'IMPORT_BEGIN_FULL',reason:'IMPORT_BEGIN_RECOVERY_REQUIRED',
    at:1764700000001,outcome:'STARTED'};
  const systemAck=mantulGateAppendOperationalAuditWithDeps_(systemFixture.deps,systemEvent);
  check('SYSTEM_SENTINEL_ACCEPTED_FOR_SYSTEM_EVENT_ONLY',
    systemAck.ok&&systemAck.acknowledged&&systemFixture.rows[1][2]==='SYSTEM',systemFixture.rows[1]);
  let systemSpoofDenied=false;
  try {
    const spoof=Object.assign({},event,{event:'OPERATOR_ACTION_STARTED',actor:'SYSTEM'});
    mantulGateAppendOperationalAuditWithDeps_(makeFixture({}).deps,spoof);
  } catch(err) { systemSpoofDenied=String(err.message)==='MAINTENANCE_GATE_AUDIT_EVENT_INVALID'; }
  check('SYSTEM_SENTINEL_REJECTED_FOR_OPERATOR_EVENT',systemSpoofDenied,true);


  let missingSheet=false;const noSheet=makeFixture({missingSheet:true});
  try { mantulGateAppendOperationalAuditWithDeps_(noSheet.deps,event); }
  catch(err) { missingSheet=String(err.message)==='MAINTENANCE_GATE_AUDIT_SHEET_MISSING'; }
  check('MISSING_AUDIT_TAB_FAILS_CLOSED',missingSheet && noSheet.stats().released===1,missingSheet);

  let badSchema=false;const wrongSchema=makeFixture({headers:['EVENT','ACTOR']});
  try { mantulGateAppendOperationalAuditWithDeps_(wrongSchema.deps,event); }
  catch(err) { badSchema=String(err.message)==='MAINTENANCE_GATE_AUDIT_SCHEMA_INVALID'; }
  check('INVALID_AUDIT_SCHEMA_FAILS_CLOSED',badSchema && wrongSchema.stats().released===1,badSchema);

  let wrongSpreadsheet=false;const wrongId=makeFixture({spreadsheetIdMismatch:true});
  try { mantulGateAppendOperationalAuditWithDeps_(wrongId.deps,event); }
  catch(err) { wrongSpreadsheet=String(err.message)==='MAINTENANCE_GATE_AUDIT_SPREADSHEET_ID_MISMATCH'; }
  check('WRONG_SPREADSHEET_ID_FAILS_CLOSED',wrongSpreadsheet && wrongId.stats().released===1,wrongSpreadsheet);

  let writeDenied=false;const writeFail=makeFixture({writeFailure:true});
  try { mantulGateAppendOperationalAuditWithDeps_(writeFail.deps,event); }
  catch(err) { writeDenied=String(err.message)==='MAINTENANCE_GATE_AUDIT_WRITE_FAILED'; }
  check('WRITE_FAILURE_FAILS_CLOSED',writeDenied && writeFail.stats().released===1,writeDenied);

  let flushDenied=false;const flushFail=makeFixture({flushFailure:true});
  try { mantulGateAppendOperationalAuditWithDeps_(flushFail.deps,event); }
  catch(err) { flushDenied=String(err.message)==='MAINTENANCE_GATE_AUDIT_WRITE_FAILED'; }
  check('FLUSH_FAILURE_FAILS_CLOSED',flushDenied && flushFail.stats().released===1,flushDenied);

  let readbackDenied=false;const readbackFail=makeFixture({corruptReadback:true});
  try { mantulGateAppendOperationalAuditWithDeps_(readbackFail.deps,event); }
  catch(err) { readbackDenied=String(err.message)==='MAINTENANCE_GATE_AUDIT_READBACK_FAILED'; }
  check('READBACK_MISMATCH_FAILS_CLOSED',readbackDenied && readbackFail.stats().released===1,readbackDenied);

  let lockDenied=false;const lockFail=makeFixture({lockFailure:true});
  try { mantulGateAppendOperationalAuditWithDeps_(lockFail.deps,event); }
  catch(err) { lockDenied=String(err.message)==='MAINTENANCE_GATE_AUDIT_LOCK_FAILED' && lockFail.stats().released===0; }
  check('LOCK_FAILURE_FAILS_CLOSED',lockDenied,true);

  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    trustLevel:'OPERATIONAL_ONLY_NOT_IMMUTABLE',
    message:failures.length===0
      ? 'Fake operational audit spreadsheet adapter tests passed. No real spreadsheet, Script Properties, gate state, or production resource was accessed.'
      : 'Operational audit sink fake tests failed; do not connect the sink to operator actions.'};
  if(typeof Logger!=='undefined') Logger.log('MANTUL OPERATIONAL AUDIT SINK TEST\n'+JSON.stringify(report,null,2));
  return report;
}




/** Writes one clearly marked, non-mutating test event to the configured ledger. */
function testMantulGateOperationalAuditLedgerWrite() {
  const actor=mantulGateRequireMatchingEditorIdentity_();
  const props=PropertiesService.getScriptProperties();
  let allowed=[];
  try {
    const parsed=JSON.parse(String(props.getProperty(MANTUL_GATE_OPERATOR_ALLOWLIST_PROPERTY_)||'[]'));
    allowed=Array.isArray(parsed)?parsed.map(mantulGateNormalizeOperatorEmail_).filter(Boolean):[];
  } catch(err) { throw new Error('MAINTENANCE_GATE_OPERATOR_ALLOWLIST_INVALID'); }
  if(allowed.indexOf(actor)<0) throw new Error('MAINTENANCE_GATE_OPERATOR_NOT_AUTHORIZED');
  const event={
    eventId:Utilities.getUuid(),event:'OPERATOR_AUDIT_SINK_TEST',
    actor:actor,action:'AUDIT_TEST',
    reason:'Non-mutating operational audit sink write/read-back test',
    at:Date.now(),outcome:'TEST_ONLY'
  };
  const ack=mantulGateAppendOperationalAudit_(event);
  const report={
    ok:!!(ack && ack.ok && ack.acknowledged),testOnly:true,writePerformed:true,
    gateStateTouched:false,productionSpreadsheetTouched:false,
    auditRow:ack&&ack.row,eventId:ack&&ack.eventId,
    trustLevel:'OPERATIONAL_ONLY_NOT_IMMUTABLE'
  };
  Logger.log('MANTUL OPERATIONAL AUDIT LEDGER WRITE TEST '+JSON.stringify(report));
  return report;
}


/**
 * Dependency-injected operator action lifecycle.
 * All intent/start records are persisted before invoking the mutation callback.
 * The same EVENT_ID correlates AUTHORIZED, STARTED, and terminal outcome rows.
 * This helper is intentionally NOT connected to runtime transition wrappers.
 */
function mantulGateExecuteOperatorActionWithDeps_(deps,request,operation) {
  if(typeof operation!=='function') throw new Error('MAINTENANCE_GATE_OPERATOR_CALLBACK_REQUIRED');
  const input=request||{};
  const requestedAction=String(input.action||'').trim().toUpperCase();
  // Exact phrase is an anti-accident confirmation, not a secret or identity proof.
  // OPEN still requires server-observed identity, allowlist, reason, and audited lifecycle.
  if(requestedAction==='OPEN' && input.confirmation!==MANTUL_GATE_OPEN_CONFIRMATION_) {
    throw new Error('MAINTENANCE_GATE_OPEN_CONFIRMATION_REQUIRED');
  }
  const authorization=mantulGateAuthorizeOperatorWithDeps_(deps,request);
  const eventId=authorization.eventId;
  const actor=authorization.actor;
  const action=authorization.action;
  const reason=String((request||{}).reason||'').trim();
  const append=(event,outcome,eventReason)=>{
    deps.appendAudit({
      eventId:eventId,event:event,actor:actor,action:action,
      reason:String(eventReason===undefined?reason:eventReason),
      at:Number(deps.now()),outcome:outcome
    });
  };

  try {
    append('OPERATOR_ACTION_STARTED','STARTED');
  } catch(err) {
    throw new Error('MAINTENANCE_GATE_OPERATOR_START_AUDIT_WRITE_FAILED');
  }

  let result;
  try {
    result=operation();
  } catch(operationError) {
    try {
      // Do not persist raw exception text; it may contain tokens or business data.
      append('OPERATOR_ACTION_FAILED','FAILED','OPERATION_FAILED');
    } catch(auditError) {
      const failure=new Error('MAINTENANCE_GATE_OPERATOR_FAILURE_AUDIT_WRITE_FAILED');
      failure.code='MAINTENANCE_GATE_OPERATOR_FAILURE_AUDIT_WRITE_FAILED';
      failure.eventId=eventId;
      failure.operationMayHaveMutated=true;
      throw failure;
    }
    if(operationError && typeof operationError==='object') {
      operationError.operatorAuditEventId=eventId;
      operationError.operatorAuditOutcomeRecorded=true;
    }
    throw operationError;
  }

  if(result && result.ok===false) {
    try {
      append('OPERATOR_ACTION_FAILED','FAILED','OPERATION_REJECTED');
    } catch(err) {
      const failure=new Error('MAINTENANCE_GATE_OPERATOR_FAILURE_AUDIT_WRITE_FAILED');
      failure.code='MAINTENANCE_GATE_OPERATOR_FAILURE_AUDIT_WRITE_FAILED';
      failure.eventId=eventId;
      failure.operationMayHaveMutated=false;
      throw failure;
    }
    return {ok:false,eventId:eventId,actor:actor,action:action,audited:true,result:result};
  }

  try {
    append('OPERATOR_ACTION_SUCCEEDED','SUCCEEDED');
  } catch(err) {
    const failure=new Error('MAINTENANCE_GATE_OPERATOR_OUTCOME_AUDIT_WRITE_FAILED');
    failure.code='MAINTENANCE_GATE_OPERATOR_OUTCOME_AUDIT_WRITE_FAILED';
    failure.eventId=eventId;
    failure.operationCompleted=true;
    throw failure;
  }
  return {ok:true,eventId:eventId,actor:actor,action:action,audited:true,result:result};
}

/**
 * System fail-closed lifecycle.
 *
 * Unlike a human operator action, failure to write the audit STARTED row must
 * never prevent the safety transition: the gate must still move toward
 * RECOVERY_REQUIRED when an import begin outcome is uncertain. Audit writes
 * happen before/after the supplied transition callback, never inside its gate
 * critical section. Missing audit acknowledgements are returned as warnings;
 * callers must not retry the transition blindly.
 */
function mantulGateExecuteSystemFailClosedWithDeps_(deps,request,operation) {
  if(typeof operation!=='function') throw new Error('MAINTENANCE_GATE_SYSTEM_CALLBACK_REQUIRED');
  if(!deps || typeof deps.appendAudit!=='function' ||
     typeof deps.now!=='function' || typeof deps.newId!=='function') {
    throw new Error('MAINTENANCE_GATE_SYSTEM_AUDIT_DEPENDENCIES_INVALID');
  }
  const input=request||{};
  const type=String(input.type||'').trim().toUpperCase();
  if(['FULL','MONTHLY'].indexOf(type)<0) throw new Error('MAINTENANCE_GATE_SYSTEM_IMPORT_TYPE_INVALID');
  const action='IMPORT_BEGIN_'+type;
  let eventId='';
  try { eventId=String(deps.newId()||'').trim(); } catch(err) {}
  const audit={eventId:eventId||null,startedRecorded:false,outcomeRecorded:false,
    trustLevel:'OPERATIONAL_ONLY_NOT_IMMUTABLE'};
  const append=(event,outcome,reason)=>{
    if(!eventId) return false;
    try {
      const ack=deps.appendAudit({
        eventId:eventId,event:event,actor:'SYSTEM',action:action,
        reason:reason,at:Number(deps.now()),outcome:outcome
      });
      return !!(ack && ack.ok!==false && ack.acknowledged!==false);
    } catch(err) { return false; }
  };

  // Best effort only: system fail-closed action has priority over audit availability.
  audit.startedRecorded=append('SYSTEM_FAIL_CLOSED_STARTED','STARTED','IMPORT_BEGIN_RECOVERY_REQUIRED');
  let result;
  try {
    result=operation();
  } catch(operationError) {
    audit.outcomeRecorded=append('SYSTEM_FAIL_CLOSED_FAILED','FAILED','SYSTEM_TRANSITION_FAILED');
    if(operationError && typeof operationError==='object') {
      operationError.systemAuditEventId=eventId||null;
      operationError.systemAuditStartedRecorded=audit.startedRecorded;
      operationError.systemAuditOutcomeRecorded=audit.outcomeRecorded;
    }
    throw operationError;
  }

  if(result && result.ok===false) {
    audit.outcomeRecorded=append('SYSTEM_FAIL_CLOSED_FAILED','FAILED','SYSTEM_TRANSITION_REJECTED');
    return {ok:false,result:result,systemAudit:audit};
  }
  audit.outcomeRecorded=append('SYSTEM_FAIL_CLOSED_SUCCEEDED','SUCCEEDED','IMPORT_BEGIN_RECOVERY_REQUIRED');
  return {ok:true,result:result,systemAudit:audit};
}

/**
 * Fake-only tests for automatic SYSTEM fail-closed audit semantics.
 * No gate state, Script Properties, Sheets, imports, or production resources.
 */
function testMantulGateSystemFailClosedLifecycle() {
  const failures=[];
  let tests=0,sequence=0,clock=1764701000000;
  const check=(name,condition,actual)=>{
    tests++;
    if(!condition) failures.push({test:name,actual:actual||null});
  };
  const makeDeps=(options)=>{
    const opts=options||{},events=[];
    return {
      events:events,
      deps:{
        newId:()=>{if(opts.idFailure) throw new Error('FAKE_ID_FAILURE');return 'system-event-'+(++sequence);},
        now:()=>++clock,
        appendAudit:event=>{
          if(opts.failStarted&&event.event==='SYSTEM_FAIL_CLOSED_STARTED') throw new Error('FAKE_START_AUDIT_FAILURE');
          if(opts.failOutcome&&event.event!=='SYSTEM_FAIL_CLOSED_STARTED') throw new Error('FAKE_OUTCOME_AUDIT_FAILURE');
          events.push(Object.assign({},event));
          return {ok:true,acknowledged:true};
        }
      }
    };
  };
  let fixture=makeDeps(),phase='OPEN',callbackRan=false,callbackOutsideAudit=false;
  let insideOperation=false,auditWrittenInsideOperation=false;
  const originalAppend=fixture.deps.appendAudit;
  fixture.deps.appendAudit=event=>{
    if(insideOperation) auditWrittenInsideOperation=true;
    return originalAppend(event);
  };
  const success=mantulGateExecuteSystemFailClosedWithDeps_(fixture.deps,
    {type:'FULL',reason:'DO NOT WRITE THIS RAW DETAIL'},()=>{
      callbackRan=true;insideOperation=true;phase='RECOVERY_REQUIRED';
      callbackOutsideAudit=true;insideOperation=false;
      return {ok:true,phase:phase};
    });
  check('SYSTEM_SENTINEL_AND_LIFECYCLE_CORRELATION',
    success.ok&&success.systemAudit.startedRecorded&&success.systemAudit.outcomeRecorded&&
    fixture.events.length===2&&fixture.events.every(e=>e.actor==='SYSTEM'&&
      e.action==='IMPORT_BEGIN_FULL'&&e.eventId===success.systemAudit.eventId),fixture.events);
  check('SYSTEM_CALLBACK_EXECUTES_BETWEEN_AUDIT_ROWS',
    callbackRan&&callbackOutsideAudit&&phase==='RECOVERY_REQUIRED'&&
    fixture.events[0].event==='SYSTEM_FAIL_CLOSED_STARTED'&&
    fixture.events[1].event==='SYSTEM_FAIL_CLOSED_SUCCEEDED',fixture.events);
  check('AUDIT_WRITES_STAY_OUTSIDE_TRANSITION_CALLBACK',
    !auditWrittenInsideOperation&&fixture.events.every(e=>e.reason==='IMPORT_BEGIN_RECOVERY_REQUIRED'),fixture.events);

  fixture=makeDeps({failStarted:true});phase='OPEN';callbackRan=false;
  const startAuditFailure=mantulGateExecuteSystemFailClosedWithDeps_(fixture.deps,{type:'MONTHLY'},()=>{
    callbackRan=true;phase='RECOVERY_REQUIRED';return {ok:true,phase:phase};
  });
  check('START_AUDIT_FAILURE_DOES_NOT_BLOCK_FAIL_CLOSED',
    callbackRan&&phase==='RECOVERY_REQUIRED'&&!startAuditFailure.systemAudit.startedRecorded&&
    startAuditFailure.ok,startAuditFailure);

  fixture=makeDeps({failOutcome:true});phase='OPEN';callbackRan=false;
  const outcomeAuditFailure=mantulGateExecuteSystemFailClosedWithDeps_(fixture.deps,{type:'FULL'},()=>{
    callbackRan=true;phase='RECOVERY_REQUIRED';return {ok:true,phase:phase};
  });
  check('OUTCOME_AUDIT_FAILURE_DOES_NOT_REVERSE_TRANSITION',
    callbackRan&&phase==='RECOVERY_REQUIRED'&&!outcomeAuditFailure.systemAudit.outcomeRecorded&&
    outcomeAuditFailure.ok,outcomeAuditFailure);

  fixture=makeDeps();let caught=false;
  try {
    mantulGateExecuteSystemFailClosedWithDeps_(fixture.deps,{type:'FULL'},()=>{
      throw new Error('RAW TOKEN OR BUSINESS DETAIL MUST NOT BE AUDITED');
    });
  } catch(err) { caught=String(err.message).indexOf('RAW TOKEN')>=0&&err.systemAuditOutcomeRecorded===true; }
  check('TRANSITION_ERROR_RETHROWN_AFTER_FAILED_EVENT',caught,fixture.events);
  check('RAW_EXCEPTION_TEXT_NOT_PERSISTED',
    fixture.events.length===2&&fixture.events[1].reason==='SYSTEM_TRANSITION_FAILED'&&
    fixture.events.every(e=>!Object.prototype.hasOwnProperty.call(e,'leaseId')&&
      !Object.prototype.hasOwnProperty.call(e,'token')),fixture.events);

  fixture=makeDeps();const rejected=mantulGateExecuteSystemFailClosedWithDeps_(fixture.deps,{type:'MONTHLY'},()=>{
    return {ok:false,error:'SAFE_REJECTION'};
  });
  check('REJECTED_TRANSITION_GETS_FAILED_OUTCOME',
    !rejected.ok&&rejected.systemAudit.outcomeRecorded&&
    fixture.events[1].event==='SYSTEM_FAIL_CLOSED_FAILED'&&
    fixture.events[1].reason==='SYSTEM_TRANSITION_REJECTED',fixture.events);

  fixture=makeDeps({idFailure:true});phase='OPEN';
  const noId=mantulGateExecuteSystemFailClosedWithDeps_(fixture.deps,{type:'FULL'},()=>{
    phase='RECOVERY_REQUIRED';return {ok:true};
  });
  check('EVENT_ID_FAILURE_DOES_NOT_BLOCK_SAFETY_TRANSITION',
    noId.ok&&phase==='RECOVERY_REQUIRED'&&noId.systemAudit.eventId===null&&
    !noId.systemAudit.startedRecorded&&!noId.systemAudit.outcomeRecorded,noId);

  let invalidType=false;
  try { mantulGateExecuteSystemFailClosedWithDeps_(makeDeps().deps,{type:'OTHER'},()=>({ok:true})); }
  catch(err) { invalidType=String(err.message)==='MAINTENANCE_GATE_SYSTEM_IMPORT_TYPE_INVALID'; }
  check('UNKNOWN_IMPORT_TYPE_REJECTED_BEFORE_CALLBACK',invalidType,true);

  let missingCallback=false;
  try { mantulGateExecuteSystemFailClosedWithDeps_(makeDeps().deps,{type:'FULL'},null); }
  catch(err) { missingCallback=String(err.message)==='MAINTENANCE_GATE_SYSTEM_CALLBACK_REQUIRED'; }
  check('MISSING_CALLBACK_REJECTED',missingCallback,true);

  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,
    message:failures.length===0
      ? 'Fake SYSTEM fail-closed lifecycle tests passed. No gate transition or production resource was accessed.'
      : 'SYSTEM fail-closed lifecycle tests failed; do not integrate.'};
  Logger.log('MANTUL MAINTENANCE GATE SYSTEM FAIL-CLOSED LIFECYCLE TEST\n'+JSON.stringify(report,null,2));
  return report;
}

/**
 * Fake lifecycle tests only. No Apps Script services or production resources.
 * These tests prove ordering/contract behavior, not real Spreadsheet/Lock concurrency.
 */
/**
 * Fake-only initialization operator lifecycle tests.
 * No Session, Script Properties, real lock, spreadsheet, or production gate.
 */
function testMantulMaintenanceGateInitializeOperatorLifecycle() {
  const failures=[];
  let tests=0,sequence=0,clock=1764702000000;
  const check=(name,condition,actual)=>{
    tests++;
    if(!condition)failures.push({test:name,actual:actual||null});
  };
  const makeOperatorDeps=(sink,failEvent)=>({
    getActorEmail:()=> 'operator@example.com',
    getAllowedEmails:()=> ['operator@example.com'],
    now:()=> ++clock,
    newId:()=> 'initialize-action-'+(++sequence),
    appendAudit:event=>{
      if(typeof failEvent==='function'&&failEvent(event))throw new Error('FAKE_AUDIT_FAILURE');
      sink.push(Object.assign({},event));
    }
  });
  const makeGateDeps=(sink,options)=>{
    const store={},opts=options||{};
    const props={
      getProperty:key=>Object.prototype.hasOwnProperty.call(store,key)?store[key]:null,
      setProperty:(key,value)=>{
        if(opts.observeAudit && sink.length!==2)opts.observeAudit.ok=false;
        store[key]=String(value);return props;
      },
      deleteProperty:key=>{delete store[key];return props;},
      getProperties:()=>Object.assign({},store)
    };
    const lock={waitLock:()=>true,releaseLock:()=>true};
    return {props:props,lockFactory:()=>lock,now:()=>++clock,newId:()=> 'fake-init-id'};
  };
  const request={action:'INITIALIZE',reason:'Approved first-time gate setup',
    confirmation:MANTUL_GATE_INITIALIZE_CONFIRMATION_};

  let sink=[],gateDeps=makeGateDeps(sink),denied=false;
  try {
    mantulGateInitializeOperatorWithDeps_(makeOperatorDeps(sink),gateDeps,
      {action:'INITIALIZE',reason:request.reason});
  } catch(err) {
    denied=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_CONFIRMATION_REQUIRED';
  }
  check('INITIALIZE_MISSING_CONFIRMATION_DENIED_BEFORE_AUDIT',
    denied&&sink.length===0&&
    gateDeps.props.getProperty(MANTUL_GATE_STATE_PROPERTY_)===null&&
    gateDeps.props.getProperty(MANTUL_GATE_INITIALIZED_PROPERTY_)===null,
    {denied,sink});

  sink=[];gateDeps=makeGateDeps(sink);denied=false;
  try {
    mantulGateInitializeOperatorWithDeps_(makeOperatorDeps(sink),gateDeps,
      {action:'INITIALIZE',reason:request.reason,confirmation:true});
  } catch(err) {
    denied=String(err.message)==='MAINTENANCE_GATE_INITIALIZATION_CONFIRMATION_REQUIRED';
  }
  check('INITIALIZE_BOOLEAN_CONFIRMATION_REJECTED',
    denied&&sink.length===0&&gateDeps.props.getProperty(MANTUL_GATE_STATE_PROPERTY_)===null,
    {denied,sink});

  sink=[];gateDeps=makeGateDeps(sink);denied=false;
  try {
    mantulGateInitializeOperatorWithDeps_(makeOperatorDeps(sink),gateDeps,
      {action:'CLOSE',reason:request.reason,confirmation:MANTUL_GATE_INITIALIZE_CONFIRMATION_});
  } catch(err) {
    denied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_ACTION_MISMATCH';
  }
  check('INITIALIZE_ACTION_MISMATCH_DENIED_BEFORE_AUDIT',
    denied&&sink.length===0&&gateDeps.props.getProperty(MANTUL_GATE_STATE_PROPERTY_)===null,
    {denied,sink});

  sink=[];let auditBeforeWrite={ok:true};
  gateDeps=makeGateDeps(sink,{observeAudit:auditBeforeWrite});
  const success=mantulGateInitializeOperatorWithDeps_(makeOperatorDeps(sink),gateDeps,request);
  const initializedState=mantulGateReadState_(gateDeps.props);
  check('INITIALIZE_AUDIT_START_PRECEDES_GATE_STATE_WRITE',
    auditBeforeWrite.ok&&success.ok&&success.action==='INITIALIZE'&&
    sink.length===3&&sink[0].event==='OPERATOR_ACTION_AUTHORIZED'&&
    sink[1].event==='OPERATOR_ACTION_STARTED'&&sink[2].event==='OPERATOR_ACTION_SUCCEEDED'&&
    sink.every(e=>e.action==='INITIALIZE'&&e.eventId===success.eventId)&&
    initializedState.phase==='OPEN',
    {auditBeforeWrite,success,sink,initializedState});

  sink=[];gateDeps=makeGateDeps(sink);
  const first=mantulGateInitializeOperatorWithDeps_(makeOperatorDeps(sink),gateDeps,request);
  let repeatedDenied=false,repeatedError='';
  try {
    mantulGateInitializeOperatorWithDeps_(makeOperatorDeps(sink),gateDeps,request);
  } catch(err) {
    repeatedDenied=true;repeatedError=String(err.message);
  }
  check('INITIALIZE_REPEAT_IS_DENIED_AND_AUDITED',
    first.ok&&repeatedDenied&&repeatedError==='MAINTENANCE_GATE_ALREADY_INITIALIZED_OR_PARTIAL'&&
    sink.length===6&&sink[3].event==='OPERATOR_ACTION_AUTHORIZED'&&
    sink[4].event==='OPERATOR_ACTION_STARTED'&&sink[5].event==='OPERATOR_ACTION_FAILED'&&
    mantulGateReadState_(gateDeps.props).phase==='OPEN',
    {repeatedDenied,repeatedError,sink});

  sink=[];gateDeps=makeGateDeps(sink);
  let terminalError=null;
  try {
    mantulGateInitializeOperatorWithDeps_(makeOperatorDeps(sink,e=>e.event==='OPERATOR_ACTION_SUCCEEDED'),
      gateDeps,request);
  } catch(err) { terminalError=err; }
  check('INITIALIZE_TERMINAL_AUDIT_FAILURE_FLAGS_COMPLETED_OPERATION',
    terminalError&&terminalError.code==='MAINTENANCE_GATE_OPERATOR_OUTCOME_AUDIT_WRITE_FAILED'&&
    terminalError.operationCompleted===true&&
    gateDeps.props.getProperty(MANTUL_GATE_STATE_PROPERTY_)!==null&&
    mantulGateReadState_(gateDeps.props).phase==='OPEN'&&sink.length===2,
    {terminalError:terminalError&&terminalError.code,sink,
      state:gateDeps.props.getProperty(MANTUL_GATE_STATE_PROPERTY_)});

  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,
    message:failures.length===0
      ? 'Fake initialization operator lifecycle tests passed. No runtime gate initialization or production resource was accessed.'
      : 'Initialization operator lifecycle fake tests failed; do not integrate.'};
  if(typeof Logger!=='undefined')Logger.log('MANTUL MAINTENANCE GATE INITIALIZE OPERATOR LIFECYCLE TEST\\n'+JSON.stringify(report,null,2));
  return report;
}

function testMantulMaintenanceGateOperatorExecutionLifecycle() {
  const failures=[];
  let tests=0,sequence=0,clock=1764700000000;
  const check=(name,condition,actual)=>{
    tests++;
    if(!condition)failures.push({test:name,actual:actual||null});
  };
  const makeDeps=(sink,failEvent)=>{
    return {
      getActorEmail:()=> 'operator@example.com',
      getAllowedEmails:()=> ['operator@example.com'],
      now:()=> ++clock,
      newId:()=> 'operator-action-'+(++sequence),
      appendAudit:event=>{
        if(typeof failEvent==='function'&&failEvent(event))throw new Error('FAKE_AUDIT_SINK_FAILURE');
        sink.push(Object.assign({},event));
      }
    };
  };
  const request={action:'CLOSE',reason:'Approved maintenance window'};

  sink=[];
  let openCallbackRan=false,openConfirmationDenied=false;
  try {
    mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink),{
      action:'OPEN',reason:'Approved gate reopening'
    },()=>{openCallbackRan=true;return {ok:true};});
  } catch(err) {
    openConfirmationDenied=String(err.message)==='MAINTENANCE_GATE_OPEN_CONFIRMATION_REQUIRED';
  }
  check('OPEN_REQUIRES_EXACT_CONFIRMATION_BEFORE_AUTH_OR_MUTATION',
    openConfirmationDenied&&!openCallbackRan&&sink.length===0,{openConfirmationDenied,openCallbackRan,sink});

  sink=[];
  openCallbackRan=false;openConfirmationDenied=false;
  try {
    mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink),{
      action:'OPEN',reason:'Approved gate reopening',confirmation:true
    },()=>{openCallbackRan=true;return {ok:true};});
  } catch(err) {
    openConfirmationDenied=String(err.message)==='MAINTENANCE_GATE_OPEN_CONFIRMATION_REQUIRED';
  }
  check('OPEN_BOOLEAN_APPROVAL_IS_NOT_ACCEPTED',
    openConfirmationDenied&&!openCallbackRan&&sink.length===0,{openConfirmationDenied,openCallbackRan,sink});

  sink=[];
  openCallbackRan=false;
  const openResult=mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink),{
    action:'OPEN',reason:'Approved gate reopening',
    confirmation:MANTUL_GATE_OPEN_CONFIRMATION_
  },()=>{openCallbackRan=true;return {ok:true,phase:'OPEN'};});
  check('OPEN_EXACT_CONFIRMATION_AUDITS_COMPLETE_LIFECYCLE',
    openCallbackRan&&openResult.ok&&openResult.action==='OPEN'&&sink.length===3&&
    sink.every(e=>e.action==='OPEN'&&e.eventId===openResult.eventId)&&
    sink[0].event==='OPERATOR_ACTION_AUTHORIZED'&&
    sink[1].event==='OPERATOR_ACTION_STARTED'&&
    sink[2].event==='OPERATOR_ACTION_SUCCEEDED',sink);

  // Isolate the CLOSE lifecycle from the preceding OPEN confirmation lifecycle.
  sink=[];
  sink=[];
  let dispatchCallbackRan=false,dispatchMismatchDenied=false;
  try {
    mantulGateRunAuthorizedMutationWithDeps_(makeDeps(sink),
      {action:'OPEN',reason:'Wrong route'},'CLOSE',()=>{
        dispatchCallbackRan=true;return {ok:true};
      });
  } catch(err) {
    dispatchMismatchDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_ACTION_MISMATCH';
  }
  check('RUNTIME_DISPATCH_REJECTS_ACTION_MISMATCH_BEFORE_AUDIT',
    dispatchMismatchDenied&&!dispatchCallbackRan&&sink.length===0,
    {dispatchMismatchDenied,dispatchCallbackRan,sink});

  sink=[];
  let dispatchResult=null,dispatchSeenAction='';
  dispatchResult=mantulGateRunAuthorizedMutationWithDeps_(makeDeps(sink),
    {action:'CLOSE',reason:'Approved maintenance window'},'CLOSE',()=>{
      dispatchSeenAction='CLOSE';return {ok:true,phase:'CLOSING'};
    });
  check('RUNTIME_DISPATCH_BINDS_FIXED_ACTION_AND_AUDITS',
    dispatchResult.ok&&dispatchSeenAction==='CLOSE'&&sink.length===3&&
    sink.every(e=>e.action==='CLOSE'&&e.eventId===dispatchResult.eventId),
    {dispatchResult,dispatchSeenAction,sink});

  sink=[];
  let openDispatchDenied=false,openDispatchCallbackRan=false;
  try {
    mantulGateRunAuthorizedMutationWithDeps_(makeDeps(sink),
      {action:'OPEN',reason:'Approved reopening'},'OPEN',()=>{
        openDispatchCallbackRan=true;return {ok:true};
      });
  } catch(err) {
    openDispatchDenied=String(err.message)==='MAINTENANCE_GATE_OPEN_CONFIRMATION_REQUIRED';
  }
  check('RUNTIME_DISPATCH_PRESERVES_OPEN_CONFIRMATION',
    openDispatchDenied&&!openDispatchCallbackRan&&sink.length===0,
    {openDispatchDenied,openDispatchCallbackRan,sink});

  sink=[];
  let callbackObservedPreAudit=false;
  const success=mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink),request,()=>{
    callbackObservedPreAudit=sink.length===2&&sink[0].event==='OPERATOR_ACTION_AUTHORIZED'&&
      sink[1].event==='OPERATOR_ACTION_STARTED';
    return {ok:true,phase:'CLOSING'};
  });
  check('AUTHORIZATION_AND_STARTED_AUDITED_BEFORE_MUTATION',
    success.ok&&callbackObservedPreAudit&&sink.length===3&&
    sink[2].event==='OPERATOR_ACTION_SUCCEEDED',sink);
  check('ONE_EVENT_ID_CORRELATES_COMPLETE_LIFECYCLE',
    sink.length===3&&sink.every(e=>e.eventId===success.eventId),sink);

  sink=[];
  let callbackRan=false,authorizationDenied=false;
  try {
    mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink,()=>true),request,()=>{
      callbackRan=true;return {ok:true};
    });
  } catch(err) {
    authorizationDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_AUDIT_WRITE_FAILED';
  }
  check('AUTHORIZATION_AUDIT_FAILURE_PREVENTS_MUTATION',
    authorizationDenied&&!callbackRan&&sink.length===0,{authorizationDenied,callbackRan,sink});

  sink=[];
  callbackRan=false;
  let startDenied=false;
  try {
    mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink,e=>e.event==='OPERATOR_ACTION_STARTED'),request,()=>{
      callbackRan=true;return {ok:true};
    });
  } catch(err) {
    startDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_START_AUDIT_WRITE_FAILED';
  }
  check('START_AUDIT_FAILURE_PREVENTS_MUTATION',
    startDenied&&!callbackRan&&sink.length===1&&sink[0].event==='OPERATOR_ACTION_AUTHORIZED',
    {startDenied,callbackRan,sink});

  sink=[];
  let originalError=null;
  try {
    mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink),request,()=>{
      const err=new Error('SECRET_TOKEN_SHOULD_NOT_BE_LOGGED');
      err.code='FAKE_OPERATION_ERROR';
      throw err;
    });
  } catch(err) { originalError=err; }
  check('OPERATION_FAILURE_IS_RETHROWN_AFTER_FAILED_OUTCOME_AUDIT',
    originalError&&originalError.code==='FAKE_OPERATION_ERROR'&&
    originalError.operatorAuditOutcomeRecorded===true&&
    sink.length===3&&sink[2].event==='OPERATOR_ACTION_FAILED',originalError);
  check('RAW_EXCEPTION_TEXT_IS_NOT_WRITTEN_TO_AUDIT',
    sink.length===3&&sink.every(e=>String(e.reason).indexOf('SECRET_TOKEN')<0),sink);

  sink=[];
  const rejected=mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink),request,()=>({
    ok:false,error:'PHASE_PRECONDITION_FAILED'
  }));
  check('EXPLICIT_REJECTION_RECORDS_FAILED_OUTCOME',
    rejected.ok===false&&sink.length===3&&sink[2].outcome==='FAILED'&&
    sink[2].reason==='OPERATION_REJECTED',rejected);

  sink=[];
  callbackRan=false;
  let successOutcomeFailure=null;
  try {
    mantulGateExecuteOperatorActionWithDeps_(
      makeDeps(sink,e=>e.event==='OPERATOR_ACTION_SUCCEEDED'),request,()=>{
        callbackRan=true;return {ok:true};
      });
  } catch(err) { successOutcomeFailure=err; }
  check('SUCCESS_OUTCOME_AUDIT_FAILURE_REPORTS_OPERATION_ALREADY_COMPLETED',
    callbackRan&&successOutcomeFailure&&
    successOutcomeFailure.code==='MAINTENANCE_GATE_OPERATOR_OUTCOME_AUDIT_WRITE_FAILED'&&
    successOutcomeFailure.operationCompleted===true,sink);

  sink=[];
  let failureOutcomeFailure=null;
  try {
    mantulGateExecuteOperatorActionWithDeps_(
      makeDeps(sink,e=>e.event==='OPERATOR_ACTION_FAILED'),request,()=>{
        throw new Error('EXPECTED_FAILURE');
      });
  } catch(err) { failureOutcomeFailure=err; }
  check('FAILED_OUTCOME_AUDIT_FAILURE_FLAGS_UNCERTAIN_OPERATION_RESULT',
    failureOutcomeFailure&&
    failureOutcomeFailure.code==='MAINTENANCE_GATE_OPERATOR_FAILURE_AUDIT_WRITE_FAILED'&&
    failureOutcomeFailure.operationMayHaveMutated===true,sink);

  sink=[];
  let missingCallbackDenied=false;
  try { mantulGateExecuteOperatorActionWithDeps_(makeDeps(sink),request,null); }
  catch(err) { missingCallbackDenied=String(err.message)==='MAINTENANCE_GATE_OPERATOR_CALLBACK_REQUIRED'; }
  check('MISSING_CALLBACK_REJECTED_BEFORE_AUTHORIZATION',
    missingCallbackDenied&&sink.length===0,sink);

  const report={
    ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,
    message:failures.length===0
      ? 'Fake operator action lifecycle tests passed. No runtime gate transition or production resource was accessed.'
      : 'Operator lifecycle fake tests failed; do not integrate.'
  };
  if(typeof Logger!=='undefined')Logger.log('MANTUL MAINTENANCE GATE OPERATOR EXECUTION LIFECYCLE TEST\\n'+JSON.stringify(report,null,2));
  return report;
}


/**
 * Single-slot maintenance operation evidence record.
 * This stage only binds already-verified backup evidence; it does not
 * transition the gate, start restore, or authorize any production write.
 */
const MANTUL_GATE_OPERATION_EVIDENCE_PROPERTY_ = 'MANTUL_MAINTENANCE_OPERATION_EVIDENCE_V1';

function mantulGateNormalizeOperationEvidenceInput_(input, expectedSourceId) {
  const x=input||{};
  const evidence=x.backupEvidence||{};
  const source=evidence.source||{};
  const backup=evidence.backup||{};
  const required=value=>String(value===undefined||value===null?'':value).trim();
  const sourceId=required(x.sourceId),targetId=required(x.targetId);
  const backupId=required(x.backupId),fingerprint=required(evidence.manifestFingerprint);
  const revision=required(source.revision);
  const backupName=required(backup.name),verifiedAt=required(evidence.verifiedAt);
  const currentness=evidence.currentness||{};
  const bindingFingerprint=required(currentness.bindingFingerprint);
  if(!sourceId||!targetId||!backupId||!revision||!fingerprint||!backupName||!verifiedAt||
     !bindingFingerprint)
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_FIELDS_REQUIRED');
  if(sourceId!==String(expectedSourceId||'')||required(source.id)!==sourceId||
     required(backup.id)!==backupId||backupId===sourceId||targetId!==sourceId)
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_IDENTITY_MISMATCH');
  if(!/^[a-f0-9]{64}$/i.test(fingerprint)||
     !/^[a-f0-9]{64}$/i.test(bindingFingerprint))
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_FINGERPRINT_INVALID');
  if(!isFinite(Date.parse(verifiedAt)))
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_VERIFIED_AT_INVALID');
  if(evidence.ok!==true||evidence.readOnly!==true||
     evidence.evidenceStatus!=='BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH'||
     evidence.gateTransitionAllowed!==false||evidence.operationBinding!==null)
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_NOT_VERIFIED');
  if(!Array.isArray(evidence.sheets)||evidence.sheets.length!==2)
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_SHEETS_INVALID');
  const expected=[['P2_OUTLET_FACT','P2'],['P34_EVENT_FACT','P34']];
  const sheets=expected.map(pair=>{
    const matches=evidence.sheets.filter(s=>s&&s.name===pair[0]&&s.kind===pair[1]);
    if(matches.length!==1)
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_SHEET_INVALID:'+pair[0]);
    const item=matches[0],rows=Number(item.rows),verifiedRows=Number(item.verifiedRows);
    if(!Number.isSafeInteger(rows)||rows<1||
       !Number.isSafeInteger(verifiedRows)||verifiedRows!==rows)
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_SHEET_INVALID:'+pair[0]);
    return {name:pair[0],kind:pair[1],rows:rows,verifiedRows:verifiedRows};
  });
  if(currentness.verified!==true||
     typeof currentness.sentinelStart!=='string'||!currentness.sentinelStart.trim()||
     currentness.sentinelStart!==currentness.sentinelEnd||
     !Number.isSafeInteger(currentness.rowsCompared)||
     currentness.rowsCompared!==sheets.reduce((sum,s)=>sum+s.rows,0)||
     !Number.isSafeInteger(currentness.batchesCompared)||currentness.batchesCompared<1||
     !Array.isArray(currentness.sheets)||currentness.sheets.length!==2)
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_CURRENTNESS_INVALID');
  const currentnessSheets=expected.map(pair=>{
    const matches=currentness.sheets.filter(s=>s&&s.name===pair[0]);
    const sourceSheet=sheets.find(s=>s.name===pair[0]);
    if(matches.length!==1||!Number.isSafeInteger(matches[0].rows)||
       matches[0].rows!==sourceSheet.rows||
       !Number.isSafeInteger(matches[0].comparedRows)||
       matches[0].comparedRows!==sourceSheet.rows)
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_CURRENTNESS_SHEET_INVALID:'+pair[0]);
    return {name:pair[0],rows:matches[0].rows,comparedRows:matches[0].comparedRows};
  });
  return {
    sourceId:sourceId,targetId:targetId,backupId:backupId,
    backupName:backupName,sourceRevision:revision,
    backupVerifiedAt:verifiedAt,
    manifestFingerprint:fingerprint.toLowerCase(),
    currentnessBindingFingerprint:bindingFingerprint.toLowerCase(),
    currentness:{
      sentinelStart:currentness.sentinelStart,sentinelEnd:currentness.sentinelEnd,
      rowsCompared:currentness.rowsCompared,batchesCompared:currentness.batchesCompared,
      sheets:currentnessSheets
    },
    sheets:sheets
  };
}

function mantulGateOperationEvidenceBindingPayload_(sourceId,backupId,manifestFingerprint,currentness) {
  const sheets=(currentness&&Array.isArray(currentness.sheets)?currentness.sheets:[]).map(s=>({
    name:String(s.name||''),rows:s.rows,comparedRows:s.comparedRows
  }));
  return JSON.stringify({
    kind:'MANTUL_OPERATION_EVIDENCE_CURRENTNESS_BINDING_V1',
    sourceId:String(sourceId||''),backupId:String(backupId||''),
    backupManifestFingerprint:String(manifestFingerprint||''),
    sentinelStart:String(currentness&&currentness.sentinelStart||''),
    sentinelEnd:String(currentness&&currentness.sentinelEnd||''),
    rowsCompared:currentness&&currentness.rowsCompared,
    batchesCompared:currentness&&currentness.batchesCompared,
    sheets:sheets
  });
}

function mantulGateSha256Hex_(payload) {
  return Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,String(payload),Utilities.Charset.UTF_8
  ).map(byte=>('0'+((byte+256)%256).toString(16)).slice(-2)).join('');
}

function mantulGateValidateOperationEvidenceRecord_(record, expectedSourceId, digest) {
  const fail=()=>{throw new Error('MAINTENANCE_OPERATION_EVIDENCE_INVALID');};
  if(!record||typeof record!=='object'||Array.isArray(record))fail();
  const allowed=[
    'version','kind','operationId','status','createdAt','sourceId','targetId',
    'backupId','backupName','sourceRevision','backupVerifiedAt',
    'manifestFingerprint','fingerprintStrength','currentnessBindingFingerprint',
    'currentness','sheets'
  ];
  const keys=Object.keys(record).sort(),expectedKeys=allowed.slice().sort();
  if(keys.length!==expectedKeys.length||
     keys.some((key,index)=>key!==expectedKeys[index]))fail();
  if(record.version!==2||record.kind!=='MANTUL_MAINTENANCE_OPERATION_EVIDENCE'||
     typeof record.operationId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(record.operationId)||
     record.status!=='BACKUP_EVIDENCE_BOUND'||
     !Number.isSafeInteger(record.createdAt)||record.createdAt<=0||
     !record.sourceId||record.sourceId!==String(expectedSourceId||'')||
     record.targetId!==record.sourceId||
     !record.backupId||record.backupId===record.sourceId||
     typeof record.backupName!=='string'||!record.backupName.trim()||
     typeof record.sourceRevision!=='string'||!record.sourceRevision.trim()||
     typeof record.backupVerifiedAt!=='string'||!record.backupVerifiedAt.trim()||
     !isFinite(Date.parse(record.backupVerifiedAt))||
     typeof record.manifestFingerprint!=='string'||
     !/^[a-f0-9]{64}$/.test(record.manifestFingerprint)||
     record.fingerprintStrength!=='CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED'||
     typeof record.currentnessBindingFingerprint!=='string'||
     !/^[a-f0-9]{64}$/.test(record.currentnessBindingFingerprint))fail();
  if(!Array.isArray(record.sheets)||record.sheets.length!==2)fail();
  const currentness=record.currentness;
  if(!currentness||Object.keys(currentness).sort().join('|')!=='batchesCompared|rowsCompared|sentinelEnd|sentinelStart|sheets'||
     typeof currentness.sentinelStart!=='string'||!currentness.sentinelStart.trim()||
     currentness.sentinelStart!==currentness.sentinelEnd||
     !Number.isSafeInteger(currentness.rowsCompared)||currentness.rowsCompared<1||
     !Number.isSafeInteger(currentness.batchesCompared)||currentness.batchesCompared<1||
     !Array.isArray(currentness.sheets)||currentness.sheets.length!==2)fail();
  const expectedSheets=[['P2_OUTLET_FACT','P2'],['P34_EVENT_FACT','P34']];
  let expectedComparedRows=0;
  expectedSheets.forEach(pair=>{
    const matches=record.sheets.filter(s=>s&&s.name===pair[0]&&s.kind===pair[1]);
    if(matches.length!==1)fail();
    const sheet=matches[0];
    if(Object.keys(sheet).sort().join('|')!=='kind|name|rows|verifiedRows'||
       !Number.isSafeInteger(sheet.rows)||sheet.rows<1||
       !Number.isSafeInteger(sheet.verifiedRows)||sheet.verifiedRows!==sheet.rows)fail();
    expectedComparedRows+=sheet.rows;
    const compared=currentness.sheets.filter(s=>s&&s.name===pair[0]);
    if(compared.length!==1||Object.keys(compared[0]).sort().join('|')!=='comparedRows|name|rows'||
       compared[0].rows!==sheet.rows||compared[0].comparedRows!==sheet.rows)fail();
  });
  if(currentness.rowsCompared!==expectedComparedRows||typeof digest!=='function')fail();
  const bindingPayload=mantulGateOperationEvidenceBindingPayload_(
    record.sourceId,record.backupId,record.manifestFingerprint,currentness
  );
  const recomputed=String(digest(bindingPayload)||'').toLowerCase();
  if(!/^[a-f0-9]{64}$/.test(recomputed)||
     recomputed!==record.currentnessBindingFingerprint)fail();
  return true;
}

function mantulGateCreateOperationEvidenceWithDeps_(deps,input,expectedGeneration) {
  const normalized=mantulGateNormalizeOperationEvidenceInput_(input,deps.expectedSourceId);
  if(typeof expectedGeneration!=='string'||!expectedGeneration.trim())
    throw new Error('MAINTENANCE_OPERATION_EVIDENCE_GENERATION_REQUIRED');
  return mantulGateWithLock_(deps,()=>{
    const gate=mantulGateReadState_(deps.props);
    const lockedGeneration=mantulGateEvidenceGenerationFromState_(gate);
    if(lockedGeneration!==expectedGeneration)
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_GATE_GENERATION_CHANGED');
    if(gate.phase!=='MAINTENANCE_READY')
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_REQUIRES_MAINTENANCE_READY');
    if(mantulGateLeaseKeys_(deps.props).length||
       mantulGateSessionKeys_(deps.props).length||
       !!deps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_)||
       !!deps.props.getProperty(mantulGateLegacyImportTokenKey_('FULL'))||
       !!deps.props.getProperty(mantulGateLegacyImportTokenKey_('MONTHLY')))
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_ACTIVITY_BLOCKER');
    if(deps.props.getProperty(MANTUL_GATE_OPERATION_EVIDENCE_PROPERTY_)!==null)
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_SLOT_OCCUPIED');
    const operationId=String(deps.newId()||'').trim();
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(operationId))
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_ID_UNAVAILABLE');
    const createdAt=Number(deps.now());
    if(!Number.isSafeInteger(createdAt)||createdAt<=0)
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_TIMESTAMP_INVALID');
    const record={
      version:2,kind:'MANTUL_MAINTENANCE_OPERATION_EVIDENCE',
      operationId:operationId,status:'BACKUP_EVIDENCE_BOUND',
      createdAt:createdAt,sourceId:normalized.sourceId,
      targetId:normalized.targetId,backupId:normalized.backupId,
      backupName:normalized.backupName,sourceRevision:normalized.sourceRevision,
      backupVerifiedAt:normalized.backupVerifiedAt,
      manifestFingerprint:normalized.manifestFingerprint,
      fingerprintStrength:'CONSISTENCY_CHECKSUM_NOT_AUTHENTICATED',
      currentnessBindingFingerprint:normalized.currentnessBindingFingerprint,
      currentness:normalized.currentness,
      sheets:normalized.sheets
    };
    mantulGateValidateOperationEvidenceRecord_(record,deps.expectedSourceId,deps.digest);
    const serialized=JSON.stringify(record);
    deps.props.setProperty(MANTUL_GATE_OPERATION_EVIDENCE_PROPERTY_,serialized);
    if(deps.props.getProperty(MANTUL_GATE_OPERATION_EVIDENCE_PROPERTY_)!==serialized)
      throw new Error('MAINTENANCE_OPERATION_EVIDENCE_WRITE_UNCONFIRMED');
    return {ok:true,created:true,readOnly:false,record:JSON.parse(serialized),
      gateTransitionAllowed:false,productionMutationAllowed:false};
  });
}

function mantulGateReadOperationEvidenceWithDeps_(deps) {
  return mantulGateWithLock_(deps,()=>{
    const raw=deps.props.getProperty(MANTUL_GATE_OPERATION_EVIDENCE_PROPERTY_);
    if(raw===null)return {ok:true,exists:false,readOnly:true,record:null};
    let record;
    try{record=JSON.parse(raw);}catch(err){throw new Error('MAINTENANCE_OPERATION_EVIDENCE_CORRUPT');}
    mantulGateValidateOperationEvidenceRecord_(record,deps.expectedSourceId,deps.digest);
    return {ok:true,exists:true,readOnly:true,record:JSON.parse(JSON.stringify(record)),
      gateTransitionAllowed:false,productionMutationAllowed:false};
  });
}

/** Fake-only tests for the single-slot operation evidence record. */
function testMantulMaintenanceOperationEvidenceRecord() {
  const data={};let tests=0,sequence=0,failures=[];
  const props={
    getProperty:key=>Object.prototype.hasOwnProperty.call(data,key)?data[key]:null,
    setProperty:(key,value)=>{data[key]=String(value);return props;},
    deleteProperty:key=>{delete data[key];return props;},
    getProperties:()=>Object.assign({},data)
  };
  const lock={waitLock:()=>true,releaseLock:()=>true};
  function fakeDigest(payload){
    let h=2166136261;
    const s=String(payload);
    for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;
    return ('00000000'+h.toString(16)).slice(-8).repeat(8);
  }
  const deps={props:props,lockFactory:()=>lock,expectedSourceId:'SOURCE-1',digest:fakeDigest,
    newId:()=> 'operation-'+(++sequence),now:()=>1764800000000+sequence};
  const check=(name,fn)=>{
    tests++;try{if(fn()!==true)failures.push(name);}
    catch(err){failures.push(name+':'+String(err&&err.message||err));}
  };
  function reset(phase) {
    Object.keys(data).forEach(k=>delete data[k]);
    mantulGateInitializeWithDeps_({
      props:props,lockFactory:()=>lock,now:deps.now,newId:deps.newId
    },'INITIALIZE_MANTUL_MAINTENANCE_GATE');
    const state=mantulGateReadState_(props);
    state.phase=phase||'MAINTENANCE_READY';
    mantulGateWithLock_({lockFactory:()=>lock},()=>mantulGateWriteState_(props,state));
  }
  function evidence() {
    const currentness={verified:true,sentinelStart:'REV-1|DRIVE-1',
      sentinelEnd:'REV-1|DRIVE-1',rowsCompared:7,batchesCompared:3,
      sheets:[{name:'P2_OUTLET_FACT',rows:3,comparedRows:3},
        {name:'P34_EVENT_FACT',rows:4,comparedRows:4}]};
    currentness.bindingFingerprint=fakeDigest(mantulGateOperationEvidenceBindingPayload_(
      'SOURCE-1','BACKUP-1','a'.repeat(64),currentness
    ));
    return {ok:true,readOnly:true,evidenceStatus:'BACKUP_CELL_VERIFY_PASS_CURRENT_SOURCE_REVISION_MATCH',
      source:{id:'SOURCE-1',revision:'REV-1'},backup:{id:'BACKUP-1',name:'Verified backup'},
      verifiedAt:'2026-12-04T04:00:00.000Z',manifestFingerprint:'a'.repeat(64),
      operationBinding:null,gateTransitionAllowed:false,currentness:currentness,
      sheets:[{name:'P2_OUTLET_FACT',kind:'P2',rows:3,verifiedRows:3},
        {name:'P34_EVENT_FACT',kind:'P34',rows:4,verifiedRows:4}]};
  }
  function input(){return {sourceId:'SOURCE-1',targetId:'SOURCE-1',backupId:'BACKUP-1',backupEvidence:evidence()};}
  function currentGeneration(){
    return mantulGateEvidenceGenerationFromState_(mantulGateReadState_(props));
  }
  function createValidRecord(){
    reset();
    return mantulGateCreateOperationEvidenceWithDeps_(deps,input(),currentGeneration()).record;
  }
  function tamperRecord(mutator){
    const record=createValidRecord();
    mutator(record);
    props.setProperty(MANTUL_GATE_OPERATION_EVIDENCE_PROPERTY_,JSON.stringify(record));
    try{mantulGateReadOperationEvidenceWithDeps_(deps);return false;}
    catch(err){return String(err.message)==='MAINTENANCE_OPERATION_EVIDENCE_INVALID';}
  }
  reset();
  check('EXPECTED_GATE_GENERATION_REQUIRED',()=>{
    reset();
    try{mantulGateCreateOperationEvidenceWithDeps_(deps,input());return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_GENERATION_REQUIRED';}
  });
  check('EXPECTED_GATE_GENERATION_MATCHES',()=>{
    reset();
    const expected=currentGeneration();
    const out=mantulGateCreateOperationEvidenceWithDeps_(deps,input(),expected);
    return out.ok&&out.created===true;
  });
  check('GATE_GENERATION_DRIFT_REJECTED_EVEN_AFTER_PHASE_RETURN',()=>{
    reset();
    const expected=currentGeneration();
    const state=mantulGateReadState_(props);
    state.transitionCount=Number(state.transitionCount)+2;
    state.lastAction='CLOSE_OPEN_CYCLE';
    state.phase='MAINTENANCE_READY';
    mantulGateWithLock_({lockFactory:()=>lock},()=>mantulGateWriteState_(props,state));
    try{mantulGateCreateOperationEvidenceWithDeps_(deps,input(),expected);return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_GATE_GENERATION_CHANGED';}
  });
  check('VALID_EVIDENCE_BINDS_SINGLE_OPERATION',()=>{
    const out=mantulGateCreateOperationEvidenceWithDeps_(deps,input(),currentGeneration());
    const read=mantulGateReadOperationEvidenceWithDeps_(deps);
    return out.ok&&out.created&&out.record.status==='BACKUP_EVIDENCE_BOUND'&&
      read.exists&&read.record.operationId===out.record.operationId&&
      read.record.manifestFingerprint==='a'.repeat(64)&&
      read.record.currentnessBindingFingerprint===evidence().currentness.bindingFingerprint&&
      read.record.currentness.rowsCompared===7&&
      out.gateTransitionAllowed===false&&out.productionMutationAllowed===false;
  });
  check('DUPLICATE_OPERATION_SLOT_REJECTED',()=>{
    try{mantulGateCreateOperationEvidenceWithDeps_(deps,input(),currentGeneration());return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_SLOT_OCCUPIED';}
  });
  check('WRONG_SOURCE_OR_TARGET_REJECTED',()=>{
    const x=input();x.targetId='OTHER';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_IDENTITY_MISMATCH';}
  });
  check('WRONG_BACKUP_ID_REJECTED',()=>{
    const x=input();x.backupId='OTHER';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_IDENTITY_MISMATCH';}
  });
  check('INVALID_FINGERPRINT_REJECTED',()=>{
    const x=input();x.backupEvidence.manifestFingerprint='not-a-sha';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_FINGERPRINT_INVALID';}
  });
  check('UNVERIFIED_EVIDENCE_REJECTED',()=>{
    const x=input();x.backupEvidence.gateTransitionAllowed=true;
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_NOT_VERIFIED';}
  });
  check('BACKUP_NAME_REQUIRED',()=>{
    const x=input();x.backupEvidence.backup.name=' ';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_FIELDS_REQUIRED';}
  });
  check('VERIFIED_AT_REQUIRED',()=>{
    const x=input();x.backupEvidence.verifiedAt='';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_FIELDS_REQUIRED';}
  });
  check('MALFORMED_VERIFIED_AT_REJECTED',()=>{
    const x=input();x.backupEvidence.verifiedAt='not-a-date';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_VERIFIED_AT_INVALID';}
  });
  check('DUPLICATE_SHEET_REJECTED',()=>{
    const x=input();x.backupEvidence.sheets[1].name='P2_OUTLET_FACT';x.backupEvidence.sheets[1].kind='P2';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message).indexOf('MAINTENANCE_OPERATION_EVIDENCE_SHEET_INVALID:')===0;}
  });
  check('FRACTIONAL_ROW_COUNT_REJECTED',()=>{
    const x=input();x.backupEvidence.sheets[0].rows=3.5;
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_SHEET_INVALID:P2_OUTLET_FACT';}
  });
  check('INCOMPLETE_VERIFIED_ROWS_REJECTED',()=>{
    const x=input();x.backupEvidence.sheets[1].verifiedRows=3;
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_SHEET_INVALID:P34_EVENT_FACT';}
  });
  check('NON_QUIESCED_GATE_REJECTED',()=>{
    reset('CLOSING');
    try{mantulGateCreateOperationEvidenceWithDeps_(deps,input(),currentGeneration());return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_REQUIRES_MAINTENANCE_READY';}
  });
  check('ACTIVE_LEASE_BLOCKER_REJECTED',()=>{
    reset();props.setProperty(MANTUL_GATE_LEASE_PREFIX_+'active','{}');
    try{mantulGateCreateOperationEvidenceWithDeps_(deps,input(),currentGeneration());return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_ACTIVITY_BLOCKER';}
  });
  check('CORRUPT_RECORD_READ_FAILS_CLOSED',()=>{
    reset();props.setProperty(MANTUL_GATE_OPERATION_EVIDENCE_PROPERTY_,'{bad');
    try{mantulGateReadOperationEvidenceWithDeps_(deps);return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_CORRUPT';}
  });
  check('MISSING_RECORD_IS_READ_ONLY_EMPTY',()=>{
    reset();const out=mantulGateReadOperationEvidenceWithDeps_(deps);
    return out.ok&&out.exists===false&&out.readOnly===true;
  });
  check('TAMPERED_SHEET_ROWS_REJECTED',()=>tamperRecord(r=>{r.sheets[0].rows=0;}));
  check('WRONG_PINNED_SOURCE_IN_RECORD_REJECTED',()=>tamperRecord(r=>{r.sourceId='OTHER';}));
  check('INVALID_CREATED_AT_REJECTED',()=>tamperRecord(r=>{r.createdAt='yesterday';}));
  check('UNKNOWN_RECORD_FIELD_REJECTED',()=>tamperRecord(r=>{r.unexpected='extra';}));
  check('MISSING_BACKUP_REVISION_REJECTED',()=>tamperRecord(r=>{r.sourceRevision=' ';}));
  check('MANIFEST_AND_CURRENTNESS_FINGERPRINTS_STAY_DISTINCT',()=>{
    const r=createValidRecord();
    return r.version===2&&r.manifestFingerprint==='a'.repeat(64)&&
      r.currentnessBindingFingerprint===evidence().currentness.bindingFingerprint&&
      r.currentness.rowsCompared===7&&r.currentness.sheets.length===2;
  });
  check('MISSING_CURRENTNESS_REJECTED',()=>{
    const x=input();delete x.backupEvidence.currentness;
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_FIELDS_REQUIRED';}
  });
  check('TAMPERED_CURRENTNESS_FINGERPRINT_REJECTED',()=>tamperRecord(r=>{
    r.currentnessBindingFingerprint='c'.repeat(64);
  }));
  check('TAMPERED_CURRENTNESS_ROW_SUMMARY_REJECTED',()=>tamperRecord(r=>{
    r.currentness.sheets[0].comparedRows=2;
  }));
  check('CURRENTNESS_SENTINEL_DRIFT_REJECTED',()=>{
    const x=input();x.backupEvidence.currentness.sentinelEnd='REV-2';
    try{mantulGateNormalizeOperationEvidenceInput_(x,'SOURCE-1');return false;}
    catch(e){return String(e.message)==='MAINTENANCE_OPERATION_EVIDENCE_CURRENTNESS_INVALID';}
  });
  const report={ok:failures.length===0,testOnly:true,tests:tests,failures:failures,
    runtimeIntegrated:false,gateTransitionAllowed:false,productionMutationAllowed:false,
    message:'Fake operation evidence hardening tests passed. No Apps Script service, spreadsheet, gate transition, audit ledger, or production resource was accessed.'};
  if(typeof Logger!=='undefined')Logger.log('MANTUL MAINTENANCE OPERATION EVIDENCE RECORD TEST\\n'+JSON.stringify(report,null,2));
  return report;
}

/**
 * Operator entrypoint: initialize the production maintenance gate only.
 * This is an audited mutation of Script Properties and the operational audit
 * ledger. It deliberately does not close admission or quiesce in the same run;
 * verify the initialization result before the separately audited CLOSE step.
 */
function runMantulInitializeMaintenanceGate() {
  const result = mantulGateInitialize_({
    action: 'INITIALIZE',
    reason: 'Initialize the production maintenance gate after the read-only backup currentness inspection was blocked because the gate was not initialized.',
    confirmation: 'INITIALIZE_MANTUL_MAINTENANCE_GATE'
  });
  const report = {
    ok: !!(result && result.ok && result.result && result.result.ok),
    action: 'INITIALIZE',
    auditEventId: result && result.eventId || null,
    actor: result && result.actor || null,
    auditOutcomeRecorded: !!(result && result.audited),
    gate: result && result.result || null,
    nextStep: 'Verify this report, then perform separately audited CLOSE and QUIESCE actions.'
  };
  Logger.log('MANTUL MAINTENANCE GATE INITIALIZATION\n' + JSON.stringify(report, null, 2));
  return report;
}


/**
 * Operator editor entrypoint: close new admission after successful initialization.
 * Existing admitted leases/import sessions are not deleted; they must drain normally.
 * This action is separately authorized and audited before/after the gate transition.
 */
function runMantulCloseMaintenanceGate() {
  const result=mantulGateCloseAdmission_({
    action:'CLOSE',
    reason:'Close new Mantul Dashboard admission after the operator verified successful maintenance gate initialization.'
  });
  const gate=result&&result.result||null;
  const report={
    ok:!!(result&&result.ok&&gate&&gate.ok),
    action:'CLOSE',
    auditEventId:result&&result.eventId||null,
    actor:result&&result.actor||null,
    auditOutcomeRecorded:!!(result&&result.audited),
    gate:gate,
    nextStep:gate&&gate.ok
      ? 'Admission is closed. Review activeLeases and activeImportSessions; then run the separately audited QUIESCE entrypoint. Do not delete blockers.'
      : 'CLOSE did not complete. Inspect the full audit and gate status before retrying.'
  };
  Logger.log('MANTUL MAINTENANCE GATE CLOSE\\n'+JSON.stringify(report,null,2));
  return report;
}

/**
 * Operator editor entrypoint: attempt quiescence after audited CLOSE.
 * A QUIESCING result with blockers is not maintenance-ready; repeat only after
 * the already-admitted work has naturally drained and the blockers are reviewed.
 */
function runMantulQuiesceMaintenanceGate() {
  const result=mantulGateQuiesce_({
    action:'QUIESCE',
    reason:'Quiesce Mantul Dashboard after admission was closed; retain all active leases and sessions until they drain normally.'
  });
  const gate=result&&result.result||null;
  const report={
    ok:!!(result&&result.ok&&gate&&gate.ok),
    action:'QUIESCE',
    auditEventId:result&&result.eventId||null,
    actor:result&&result.actor||null,
    auditOutcomeRecorded:!!(result&&result.audited),
    gate:gate,
    maintenanceReady:!!(gate&&gate.ready&&gate.phase==='MAINTENANCE_READY'),
    nextStep:gate&&gate.ready
      ? 'Gate reached MAINTENANCE_READY. Only now may the separately approved read-only backup/currentness inspection be considered.'
      : 'Gate remains QUIESCING or was rejected. Review activeLeases, activeImportSessions, and audit outcome; allow admitted work to drain and do not remove blockers manually.'
  };
  Logger.log('MANTUL MAINTENANCE GATE QUIESCE\\n'+JSON.stringify(report,null,2));
  return report;
}
