/**
 * MANTUL MAINTENANCE GATE — LEASE / PERSISTENCE ADAPTER
 *
 * Adapter is intentionally NOT wired to any RPC, trigger, cache, or build path.
 * Runtime entrypoints below are dormant until explicitly integrated.
 * Tests use injected in-memory dependencies and do not touch Apps Script services.
 */

const MANTUL_GATE_STATE_PROPERTY_ = 'MANTUL_MAINTENANCE_GATE_STATE_V1';
const MANTUL_GATE_LEASE_PREFIX_ = 'MANTUL_MAINTENANCE_LEASE_';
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
  try {
    state = JSON.parse(raw);
  } catch (err) {
    throw new Error('MAINTENANCE_GATE_STATE_CORRUPT');
  }
  if (!state || MANTUL_GATE_PHASES_.indexOf(String(state.phase || '')) < 0) {
    throw new Error('MAINTENANCE_GATE_STATE_INVALID');
  }
  return state;
}

function mantulGateWriteState_(props, state) {
  props.setProperty(MANTUL_GATE_STATE_PROPERTY_, JSON.stringify(state));
}

function mantulGateLeaseKeys_(props) {
  return Object.keys(props.getProperties()).filter(key =>
    key.indexOf(MANTUL_GATE_LEASE_PREFIX_) === 0
  );
}

function mantulGateImportSessionCount_(props) {
  const keys = ['SALES_IMPORT_TOKEN', 'MANTUL_MONTHLY_IMPORT_TOKEN'];
  return keys.reduce((count, key) => count + (props.getProperty(key) ? 1 : 0), 0);
}

function mantulGateAcquireLeaseWithDeps_(deps, kind) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    if (state.phase !== 'OPEN') throw new Error('MAINTENANCE_GATE_CLOSED:' + state.phase);
    const id = deps.newId();
    const record = {
      id: id,
      kind: String(kind || 'UNSPECIFIED'),
      startedAt: deps.now()
    };
    deps.props.setProperty(MANTUL_GATE_LEASE_PREFIX_ + id, JSON.stringify(record));
    return record;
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
  try {
    return work(lease);
  } finally {
    mantulGateReleaseLeaseWithDeps_(deps, lease.id);
  }
}

function mantulGateCloseWithDeps_(deps) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    const importSessions = mantulGateImportSessionCount_(deps.props);
    const transition = mantulGateTransition_(state, 'CLOSE', {
      activeImportSessions: importSessions
    });
    if (!transition.ok) return {
      ok: false,
      error: transition.error,
      phase: state.phase,
      activeImportSessions: importSessions,
      activeLeases: mantulGateLeaseKeys_(deps.props).length
    };
    mantulGateWriteState_(deps.props, transition.state);
    return {
      ok: true,
      phase: transition.state.phase,
      activeImportSessions: importSessions,
      activeLeases: mantulGateLeaseKeys_(deps.props).length
    };
  });
}

function mantulGateQuiesceWithDeps_(deps) {
  return mantulGateWithLock_(deps, () => {
    const state = mantulGateReadState_(deps.props);
    const activeLeases = mantulGateLeaseKeys_(deps.props).length;
    const activeImportSessions = mantulGateImportSessionCount_(deps.props);
    const transition = mantulGateTransition_(state, 'QUIESCE', {
      activeLeases: activeLeases,
      activeImportSessions: activeImportSessions
    });
    if (!transition.ok) return {
      ok: false,
      error: transition.error,
      phase: state.phase,
      activeLeases: activeLeases,
      activeImportSessions: activeImportSessions
    };
    mantulGateWriteState_(deps.props, transition.state);
    return {
      ok: true,
      phase: transition.state.phase,
      ready: !!transition.ready,
      blockers: transition.blockers || [],
      activeLeases: activeLeases,
      activeImportSessions: activeImportSessions
    };
  });
}

function mantulGateStatusWithDeps_(deps) {
  return mantulGateWithLock_(deps, () => ({
    phase: mantulGateReadState_(deps.props).phase,
    activeLeases: mantulGateLeaseKeys_(deps.props).length,
    activeImportSessions: mantulGateImportSessionCount_(deps.props)
  }));
}

/** Apps Script dependency adapter. Calling these wrappers accesses Script Properties/ScriptLock. */
function mantulGateRuntimeDeps_() {
  return {
    props: PropertiesService.getScriptProperties(),
    lockFactory: () => LockService.getScriptLock(),
    now: () => Date.now(),
    newId: () => Utilities.getUuid()
  };
}

function mantulGateAcquireLease_(kind) {
  return mantulGateAcquireLeaseWithDeps_(mantulGateRuntimeDeps_(), kind);
}

function mantulGateReleaseLease_(leaseId) {
  return mantulGateReleaseLeaseWithDeps_(mantulGateRuntimeDeps_(), leaseId);
}

function mantulGateRunWithLease_(kind, work) {
  return mantulGateRunWithLeaseWithDeps_(mantulGateRuntimeDeps_(), kind, work);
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

/**
 * Mock-only adapter test. No PropertiesService, LockService, spreadsheet, cache,
 * trigger, import, endpoint, or production resource is accessed.
 */
function testMantulMaintenanceGateLeaseAdapter() {
  const data = {};
  let clock = 1000;
  let sequence = 0;
  const props = {
    getProperty: key => Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null,
    setProperty: (key, value) => { data[key] = String(value); return props; },
    deleteProperty: key => { delete data[key]; return props; },
    getProperties: () => Object.assign({}, data)
  };
  const lock = {
    waitLock: () => true,
    releaseLock: () => true
  };
  const deps = {
    props: props,
    lockFactory: () => lock,
    now: () => clock,
    newId: () => 'lease-' + (++sequence)
  };
  const failures = [];
  let tests = 0;
  const check = (name, condition, actual) => {
    tests++;
    if (!condition) failures.push({test:name,actual:actual});
  };

  const first = mantulGateAcquireLeaseWithDeps_(deps, 'TEST_READ');
  check('OPEN_ADMITS_LEASE', first.id === 'lease-1', first);

  const close = mantulGateCloseWithDeps_(deps);
  check('CLOSE_STOPS_NEW_ADMISSION', close.ok && close.phase === 'CLOSING', close);

  let denied = false;
  try { mantulGateAcquireLeaseWithDeps_(deps, 'LATE_READ'); }
  catch (err) { denied = String(err.message).indexOf('MAINTENANCE_GATE_CLOSED') === 0; }
  check('CLOSING_REJECTS_NEW_LEASE', denied, denied);

  const waiting = mantulGateQuiesceWithDeps_(deps);
  check('ACTIVE_LEASE_HOLDS_QUIESCENCE', waiting.ok && waiting.phase === 'QUIESCING' && waiting.activeLeases === 1, waiting);

  mantulGateReleaseLeaseWithDeps_(deps, first.id);
  const ready = mantulGateQuiesceWithDeps_(deps);
  check('ZERO_LEASES_REACH_MAINTENANCE_READY', ready.ok && ready.ready && ready.phase === 'MAINTENANCE_READY', ready);

  const freshPropsData = {};
  const savedData = Object.assign({}, data);
  Object.keys(data).forEach(key => delete data[key]);
  props.setProperty('MANTUL_MONTHLY_IMPORT_TOKEN', 'active-token');
  const importBlocked = mantulGateCloseWithDeps_(deps);
  check('IMPORT_SESSION_BLOCKS_CLOSE', !importBlocked.ok && importBlocked.error === 'ACTIVE_IMPORT_SESSION', importBlocked);
  props.deleteProperty('MANTUL_MONTHLY_IMPORT_TOKEN');
  Object.keys(data).forEach(key => delete data[key]);
  Object.keys(savedData).forEach(key => { data[key] = savedData[key]; });

  let finallyReleased = false;
  try {
    mantulGateRunWithLeaseWithDeps_(deps, 'THROWING_TEST', () => { throw new Error('EXPECTED_TEST_ERROR'); });
  } catch (err) {
    finallyReleased = String(err.message) === 'EXPECTED_TEST_ERROR';
  }
  check('LEASE_RELEASES_IN_FINALLY', finallyReleased && mantulGateLeaseKeys_(props).length === 0, mantulGateLeaseKeys_(props));

  const persistent = mantulGateAcquireLeaseWithDeps_(deps, 'NO_TTL_TEST');
  clock += 24 * 60 * 60 * 1000;
  check('LEASE_DOES_NOT_AUTO_EXPIRE', mantulGateLeaseKeys_(props).length === 1, persistent);
  mantulGateReleaseLeaseWithDeps_(deps, persistent.id);

  const status = mantulGateStatusWithDeps_(deps);
  check('STATUS_REPORTS_CLEAN_COUNTS', status.activeLeases === 0 && status.activeImportSessions === 0, status);

  const report = {
    ok: failures.length === 0,
    testOnly: true,
    tests: tests,
    failures: failures,
    message: failures.length === 0
      ? 'Mock lease-adapter tests passed. This does not test real Apps Script ScriptLock concurrency or endpoint integration.'
      : 'Lease-adapter mock test failed; do not integrate.'
  };
  if (typeof Logger !== 'undefined') Logger.log('MANTUL MAINTENANCE GATE LEASE ADAPTER TEST\n' + JSON.stringify(report, null, 2));
  return report;
}
