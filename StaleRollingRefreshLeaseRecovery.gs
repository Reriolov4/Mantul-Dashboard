/**
 * One-time, explicitly audited recovery for the known rolling-refresh timeout.
 *
 * This does NOT reopen the maintenance gate, rebuild data, touch sheets, or
 * remove any lease except the exact reviewed lease passed by the fixed editor
 * entrypoint below. It fails closed if any other activity is present.
 */
const MANTUL_STALE_REFRESH_LEASE_ID_ = '8de7d6e7-b8cd-4291-a856-cf8dd4a469d6';
const MANTUL_STALE_REFRESH_LEASE_STARTED_AT_ = 1798425083282;
const MANTUL_STALE_REFRESH_LEASE_KIND_ = 'REFRESH_ROLLING_TWO_MONTH';
const MANTUL_STALE_REFRESH_MIN_AGE_MS_ = 10 * 60 * 1000;
const MANTUL_STALE_REFRESH_CONFIRMATION_ = 'RECONCILE_STALE_REFRESH_LEASE';

function mantulGateReconcileStaleRefreshLeaseWithDeps_(operatorDeps, gateDeps, request) {
  const input = request || {};
  if (input.confirmation !== MANTUL_STALE_REFRESH_CONFIRMATION_) {
    throw new Error('MAINTENANCE_GATE_STALE_LEASE_CONFIRMATION_REQUIRED');
  }
  const expectedId = String(input.leaseId || '');
  const expectedStartedAt = Number(input.startedAt);
  return mantulGateRunAuthorizedMutationWithDeps_(
    operatorDeps, input, 'RECONCILE_STALE_REFRESH_LEASE',
    () => mantulGateWithLock_(gateDeps, () => {
      const state = mantulGateReadState_(gateDeps.props);
      if (state.phase !== 'MAINTENANCE_READY') {
        throw new Error('MAINTENANCE_GATE_STALE_LEASE_PHASE_MISMATCH');
      }
      const all = gateDeps.props.getProperties();
      const leaseKeys = Object.keys(all).filter(k => k.indexOf(MANTUL_GATE_LEASE_PREFIX_) === 0);
      const sessionKeys = Object.keys(all).filter(k => k.indexOf(MANTUL_GATE_SESSION_PREFIX_) === 0);
      if (leaseKeys.length !== 1 || sessionKeys.length !== 0 ||
          gateDeps.props.getProperty(mantulGateBuildSessionKey_()) ||
          gateDeps.props.getProperty(MANTUL_GATE_BEGIN_FAILURE_PROPERTY_) ||
          gateDeps.props.getProperty(mantulGateLegacyImportTokenKey_('FULL')) ||
          gateDeps.props.getProperty(mantulGateLegacyImportTokenKey_('MONTHLY'))) {
        throw new Error('MAINTENANCE_GATE_STALE_LEASE_OTHER_ACTIVITY_PRESENT');
      }
      const key = MANTUL_GATE_LEASE_PREFIX_ + expectedId;
      if (leaseKeys[0] !== key) {
        throw new Error('MAINTENANCE_GATE_STALE_LEASE_ID_MISMATCH');
      }
      let lease;
      try { lease = JSON.parse(all[key]); }
      catch (err) { throw new Error('MAINTENANCE_GATE_LEASE_CORRUPT'); }
      if (!lease || lease.id !== expectedId ||
          lease.kind !== MANTUL_STALE_REFRESH_LEASE_KIND_ ||
          Number(lease.startedAt) !== expectedStartedAt) {
        throw new Error('MAINTENANCE_GATE_STALE_LEASE_RECORD_MISMATCH');
      }
      if (!Number.isFinite(expectedStartedAt) ||
          Number(gateDeps.now()) - expectedStartedAt < MANTUL_STALE_REFRESH_MIN_AGE_MS_) {
        throw new Error('MAINTENANCE_GATE_STALE_LEASE_NOT_OLD_ENOUGH');
      }
      gateDeps.props.deleteProperty(key);
      if (gateDeps.props.getProperty(key) !== null) {
        throw new Error('MAINTENANCE_GATE_STALE_LEASE_DELETE_NOT_VERIFIED');
      }
      return {
        ok: true,
        reconciled: true,
        leaseId: expectedId,
        leaseKind: lease.kind,
        phase: state.phase,
        remainingLeases: Object.keys(gateDeps.props.getProperties())
          .filter(k => k.indexOf(MANTUL_GATE_LEASE_PREFIX_) === 0).length,
        note: 'Only the exact reviewed stale refresh lease was removed. Gate remains MAINTENANCE_READY.'
      };
    })
  );
}

/**
 * Run once from the Apps Script editor after this commit has been deployed.
 * The exact lease ID, kind, and start time are pinned to the read-only
 * diagnostic supplied by the owner; no caller-provided target is accepted.
 */
function runMantulReconcileStaleRollingRefreshLease() {
  const result = mantulGateReconcileStaleRefreshLeaseWithDeps_(
    mantulGateOperatorRuntimeDeps_(),
    mantulGateRuntimeDeps_(),
    {
      action: 'RECONCILE_STALE_REFRESH_LEASE',
      reason: 'Reconcile the exact REFRESH_ROLLING_TWO_MONTH lease left by the timed-out execution after owner-confirmed no other executions and successful Nov-Dec post-refresh reconciliation.',
      confirmation: MANTUL_STALE_REFRESH_CONFIRMATION_,
      leaseId: MANTUL_STALE_REFRESH_LEASE_ID_,
      startedAt: MANTUL_STALE_REFRESH_LEASE_STARTED_AT_
    }
  );
  const report = {
    ok: !!(result && result.ok && result.result && result.result.ok),
    action: 'RECONCILE_STALE_REFRESH_LEASE',
    auditEventId: result && result.eventId || null,
    actor: result && result.actor || null,
    auditOutcomeRecorded: !!(result && result.audited),
    recovery: result && result.result || null,
    nextStep: 'If reconciled is true and remainingLeases is 0, reload Pages 2, 3, and 4. Do not rerun the rolling refresh.'
  };
  Logger.log('MANTUL STALE ROLLING REFRESH LEASE RECOVERY\\n' + JSON.stringify(report, null, 2));
  return report;
}

/** Fake-only tests; no Apps Script production services or properties are accessed. */
function testMantulStaleRefreshLeaseRecoveryAdapter() {
  const data = {};
  const props = {
    getProperty: k => Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null,
    setProperty: (k, v) => { data[k] = String(v); return props; },
    deleteProperty: k => { delete data[k]; return props; },
    getProperties: () => Object.assign({}, data)
  };
  const lock = { waitLock: () => true, releaseLock: () => true };
  let now = MANTUL_STALE_REFRESH_LEASE_STARTED_AT_ + MANTUL_STALE_REFRESH_MIN_AGE_MS_ + 1;
  const gateDeps = { props, lockFactory: () => lock, now: () => now };
  const audit = [];
  const operatorDeps = {
    getActorEmail: () => 'operator@example.com',
    getAllowedEmails: () => ['operator@example.com'],
    appendAudit: e => { audit.push(e); return { ok: true, acknowledged: true }; },
    now: () => now,
    newId: () => 'stale-lease-test-event'
  };
  let tests = 0;
  const failures = [];
  const check = (name, condition) => { tests++; if (!condition) failures.push(name); };
  const reset = () => {
    Object.keys(data).forEach(k => delete data[k]);
    mantulGateInitializeWithDeps_(gateDeps, 'INITIALIZE_MANTUL_MAINTENANCE_GATE');
    const state = mantulGateReadState_(props);
    state.phase = 'MAINTENANCE_READY';
    mantulGateWithLock_(gateDeps, () => mantulGateWriteState_(props, state));
    props.setProperty(MANTUL_GATE_LEASE_PREFIX_ + MANTUL_STALE_REFRESH_LEASE_ID_,
      JSON.stringify({id:MANTUL_STALE_REFRESH_LEASE_ID_,kind:MANTUL_STALE_REFRESH_LEASE_KIND_,
        startedAt:MANTUL_STALE_REFRESH_LEASE_STARTED_AT_}));
    audit.length = 0;
  };
  const request = () => ({
    action:'RECONCILE_STALE_REFRESH_LEASE',
    reason:'Test exact stale lease reconciliation',
    confirmation:MANTUL_STALE_REFRESH_CONFIRMATION_,
    leaseId:MANTUL_STALE_REFRESH_LEASE_ID_,
    startedAt:MANTUL_STALE_REFRESH_LEASE_STARTED_AT_
  });

  reset();
  const success = mantulGateReconcileStaleRefreshLeaseWithDeps_(operatorDeps, gateDeps, request());
  check('EXACT_STALE_LEASE_REMOVED_WITHOUT_OPENING_GATE',
    success.ok && success.result.ok && success.result.remainingLeases === 0 &&
    mantulGateReadState_(props).phase === 'MAINTENANCE_READY');

  reset();
  props.setProperty(MANTUL_GATE_SESSION_PREFIX_ + 'FULL', JSON.stringify({type:'FULL',status:'ACTIVE'}));
  let otherActivityDenied = false;
  try { mantulGateReconcileStaleRefreshLeaseWithDeps_(operatorDeps, gateDeps, request()); }
  catch (e) { otherActivityDenied = e.message === 'MAINTENANCE_GATE_STALE_LEASE_OTHER_ACTIVITY_PRESENT'; }
  check('OTHER_ACTIVITY_BLOCKS_RECONCILIATION',
    otherActivityDenied && !!props.getProperty(MANTUL_GATE_LEASE_PREFIX_ + MANTUL_STALE_REFRESH_LEASE_ID_));

  reset();
  let wrongIdDenied = false;
  const wrong = request(); wrong.leaseId = 'different-lease';
  try { mantulGateReconcileStaleRefreshLeaseWithDeps_(operatorDeps, gateDeps, wrong); }
  catch (e) { wrongIdDenied = e.message === 'MAINTENANCE_GATE_STALE_LEASE_ID_MISMATCH'; }
  check('WRONG_LEASE_ID_BLOCKED', wrongIdDenied);

  reset();
  now = MANTUL_STALE_REFRESH_LEASE_STARTED_AT_ + 1;
  let youngDenied = false;
  try { mantulGateReconcileStaleRefreshLeaseWithDeps_(operatorDeps, gateDeps, request()); }
  catch (e) { youngDenied = e.message === 'MAINTENANCE_GATE_STALE_LEASE_NOT_OLD_ENOUGH'; }
  check('RECENT_LEASE_BLOCKED', youngDenied);

  const report = {ok:failures.length===0,testOnly:true,tests,failures,
    message:failures.length===0
      ? 'Exact stale refresh lease recovery adapter tests passed; fake properties only.'
      : 'Recovery adapter tests failed; do not run the production entrypoint.'};
  Logger.log('MANTUL STALE REFRESH LEASE RECOVERY TEST\\n' + JSON.stringify(report, null, 2));
  return report;
}
