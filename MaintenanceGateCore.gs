/**
 * MANTUL MAINTENANCE GATE — PURE STATE MACHINE CORE
 *
 * This file intentionally has no SpreadsheetApp, PropertiesService, LockService,
 * CacheService, ScriptApp, or production side effects. It defines and tests the
 * transition rules only. It is NOT yet wired to dashboard endpoints or triggers.
 *
 * The live admission/lease adapter must be implemented separately after this
 * core is reviewed. Never treat this file alone as a production maintenance gate.
 */
const MANTUL_GATE_CORE_VERSION_ = 1;
const MANTUL_GATE_PHASES_ = [
  'OPEN',
  'CLOSING',
  'QUIESCING',
  'MAINTENANCE_READY',
  'SNAPSHOT_VERIFIED',
  'RESTORING',
  'VERIFYING',
  'RECOVERY_REQUIRED',
  'READY_TO_OPEN'
];

function mantulGateInitialState_() {
  return {
    version: MANTUL_GATE_CORE_VERSION_,
    phase: 'OPEN',
    transitionCount: 0,
    lastAction: 'INIT'
  };
}

function mantulGateTransition_(currentState, action, facts) {
  const state = currentState || mantulGateInitialState_();
  const input = facts || {};
  const phase = String(state.phase || 'OPEN');
  const op = String(action || '').trim().toUpperCase();
  const activeLeases = Math.max(0, Number(input.activeLeases) || 0);
  const activeImportSessions = Math.max(0, Number(input.activeImportSessions) || 0);
  const blockers = [];

  if (MANTUL_GATE_PHASES_.indexOf(phase) < 0) {
    return {ok:false, state:state, error:'UNKNOWN_CURRENT_PHASE'};
  }

  let nextPhase = phase;
  let ready = false;

  if (op === 'CLOSE') {
    if (phase !== 'OPEN') return {ok:false,state:state,error:'CLOSE_REQUIRES_OPEN'};
    // Close admission immediately. Existing import sessions are drained during
    // QUIESCING; they must not prevent the gate from rejecting new work.
    if (activeImportSessions > 0) blockers.push('activeImportSessions='+activeImportSessions);
    nextPhase = 'CLOSING';
  } else if (op === 'QUIESCE') {
    if (phase !== 'CLOSING' && phase !== 'QUIESCING') {
      return {ok:false,state:state,error:'QUIESCE_REQUIRES_CLOSING'};
    }
    if (activeLeases > 0) blockers.push('activeLeases='+activeLeases);
    if (activeImportSessions > 0) blockers.push('activeImportSessions='+activeImportSessions);
    if (blockers.length) {
      nextPhase = 'QUIESCING';
    } else {
      nextPhase = 'MAINTENANCE_READY';
      ready = true;
    }
  } else if (op === 'SNAPSHOT_VERIFIED') {
    if (phase !== 'MAINTENANCE_READY') return {ok:false,state:state,error:'SNAPSHOT_REQUIRES_MAINTENANCE_READY'};
    if (input.snapshotVerified !== true) return {ok:false,state:state,error:'SNAPSHOT_NOT_VERIFIED'};
    nextPhase = 'SNAPSHOT_VERIFIED';
  } else if (op === 'RESTORE_START') {
    if (phase !== 'SNAPSHOT_VERIFIED') return {ok:false,state:state,error:'RESTORE_REQUIRES_VERIFIED_SNAPSHOT'};
    if (input.preflightPassed !== true) return {ok:false,state:state,error:'PREFLIGHT_NOT_PASSED'};
    nextPhase = 'RESTORING';
  } else if (op === 'VERIFY_START') {
    if (phase !== 'RESTORING') return {ok:false,state:state,error:'VERIFY_REQUIRES_RESTORING'};
    if (input.writesComplete !== true) return {ok:false,state:state,error:'RESTORE_WRITES_INCOMPLETE'};
    nextPhase = 'VERIFYING';
  } else if (op === 'VERIFY_PASS') {
    if (phase !== 'VERIFYING') return {ok:false,state:state,error:'VERIFY_PASS_REQUIRES_VERIFYING'};
    if (input.cellsMatch !== true || input.metadataMatch !== true || input.selectorMatch !== true) {
      return {ok:false,state:state,error:'VERIFY_CHECKS_INCOMPLETE'};
    }
    nextPhase = 'READY_TO_OPEN';
  } else if (op === 'RECOVERY_VERIFIED') {
    if (phase !== 'RECOVERY_REQUIRED') return {ok:false,state:state,error:'RECOVERY_REQUIRES_RECOVERY_REQUIRED'};
    if (input.snapshotRecoveryVerified !== true || input.cellsMatch !== true || input.metadataMatch !== true) {
      return {ok:false,state:state,error:'RECOVERY_CHECKS_INCOMPLETE'};
    }
    nextPhase = 'READY_TO_OPEN';
  } else if (op === 'OPEN') {
    if (phase !== 'READY_TO_OPEN') return {ok:false,state:state,error:'OPEN_REQUIRES_READY_TO_OPEN'};
    if (input.explicitApproval !== true) return {ok:false,state:state,error:'EXPLICIT_APPROVAL_REQUIRED'};
    nextPhase = 'OPEN';
  } else if (op === 'FAIL') {
    if (phase === 'OPEN') return {ok:false,state:state,error:'FAIL_NOT_ALLOWED_WHEN_OPEN'};
    nextPhase = 'RECOVERY_REQUIRED';
  } else {
    return {ok:false,state:state,error:'UNKNOWN_ACTION'};
  }

  const nextState = Object.assign({}, state, {
    version: MANTUL_GATE_CORE_VERSION_,
    phase: nextPhase,
    transitionCount: (Number(state.transitionCount) || 0) + (nextPhase !== phase ? 1 : 0),
    lastAction: op
  });
  return {ok:true,ready:ready,state:nextState,blockers:blockers};
}

/**
 * Pure unit test. Does not access production spreadsheets, Script Properties,
 * locks, triggers, caches, or any Apps Script service.
 */
function testMantulMaintenanceGateStateMachine() {
  const failures = [];
  let tests = 0;
  let state = mantulGateInitialState_();
  const check = (name, condition, actual) => {
    tests++;
    if (!condition) failures.push({test:name,actual:actual});
  };
  const apply = (action, facts) => mantulGateTransition_(state,action,facts);

  let result = apply('OPEN',{explicitApproval:true});
  check('OPEN_REQUIRES_READY_TO_OPEN',!result.ok && result.error==='OPEN_REQUIRES_READY_TO_OPEN',result);

  result = apply('CLOSE',{activeImportSessions:1});
  check('CLOSE_ADMISSION_WITH_ACTIVE_IMPORT',result.ok && result.state.phase==='CLOSING' && result.blockers.length===1,result);
  if (result.ok) state=result.state;

  result = apply('QUIESCE',{activeLeases:2,activeImportSessions:1});
  check('ACTIVE_LEASE_AND_IMPORT_BLOCK_QUIESCENCE',result.ok && result.state.phase==='QUIESCING' && result.blockers.length===2,result);
  if (result.ok) state=result.state;

  result = apply('QUIESCE',{activeLeases:0,activeImportSessions:1});
  check('ACTIVE_IMPORT_BLOCKS_MAINTENANCE_READY',result.ok && result.state.phase==='QUIESCING' && result.blockers.length===1,result);
  if (result.ok) state=result.state;

  result = apply('QUIESCE',{activeLeases:0,activeImportSessions:0});
  check('ZERO_LEASES_TO_MAINTENANCE_READY',result.ok && result.ready && result.state.phase==='MAINTENANCE_READY',result);
  if (result.ok) state=result.state;

  result = apply('RESTORE_START',{preflightPassed:true});
  check('RESTORE_REQUIRES_SNAPSHOT',!result.ok && result.error==='RESTORE_REQUIRES_VERIFIED_SNAPSHOT',result);

  result = apply('SNAPSHOT_VERIFIED',{snapshotVerified:false});
  check('SNAPSHOT_REJECTS_UNVERIFIED_SNAPSHOT',!result.ok && result.error==='SNAPSHOT_NOT_VERIFIED',result);

  result = apply('SNAPSHOT_VERIFIED',{snapshotVerified:true});
  check('SNAPSHOT_VERIFIED',result.ok && result.state.phase==='SNAPSHOT_VERIFIED',result);
  if (result.ok) state=result.state;

  result = apply('RESTORE_START',{preflightPassed:false});
  check('RESTORE_REQUIRES_PREFLIGHT',!result.ok && result.error==='PREFLIGHT_NOT_PASSED',result);

  result = apply('RESTORE_START',{preflightPassed:true});
  check('RESTORE_START',result.ok && result.state.phase==='RESTORING',result);
  if (result.ok) state=result.state;

  result = apply('VERIFY_START',{writesComplete:false});
  check('VERIFY_REQUIRES_COMPLETED_WRITES',!result.ok && result.error==='RESTORE_WRITES_INCOMPLETE',result);

  result = apply('VERIFY_START',{writesComplete:true});
  check('VERIFY_START',result.ok && result.state.phase==='VERIFYING',result);
  if (result.ok) state=result.state;

  result = apply('VERIFY_PASS',{cellsMatch:true,metadataMatch:true,selectorMatch:false});
  check('VERIFY_REQUIRES_ALL_MATCHES',!result.ok && result.error==='VERIFY_CHECKS_INCOMPLETE',result);

  result = apply('VERIFY_PASS',{cellsMatch:true,metadataMatch:true,selectorMatch:true});
  check('VERIFY_TO_READY_TO_OPEN',result.ok && result.state.phase==='READY_TO_OPEN',result);
  if (result.ok) state=result.state;

  result = apply('OPEN',{explicitApproval:false});
  check('OPEN_REQUIRES_EXPLICIT_APPROVAL',!result.ok && result.error==='EXPLICIT_APPROVAL_REQUIRED',result);

  result = apply('OPEN',{explicitApproval:true});
  check('EXPLICIT_OPEN',result.ok && result.state.phase==='OPEN',result);
  if (result.ok) state=result.state;

  let failedState = mantulGateTransition_(Object.assign({},state,{phase:'RESTORING'}),'FAIL',{});
  check('FAIL_CLOSED',failedState.ok && failedState.state.phase==='RECOVERY_REQUIRED',failedState);
  if (failedState.ok) {
    const directOpen = mantulGateTransition_(failedState.state,'OPEN',{explicitApproval:true});
    check('RECOVERY_CANNOT_OPEN_WITHOUT_VERIFICATION',
      !directOpen.ok && directOpen.error==='OPEN_REQUIRES_READY_TO_OPEN',directOpen);

    const incompleteRecovery = mantulGateTransition_(failedState.state,'RECOVERY_VERIFIED',{
      snapshotRecoveryVerified:true,cellsMatch:true,metadataMatch:false
    });
    check('RECOVERY_REQUIRES_COMPLETE_EVIDENCE',
      !incompleteRecovery.ok && incompleteRecovery.error==='RECOVERY_CHECKS_INCOMPLETE',incompleteRecovery);

    result = mantulGateTransition_(failedState.state,'RECOVERY_VERIFIED',{
      snapshotRecoveryVerified:true,cellsMatch:true,metadataMatch:true
    });
    check('RECOVERY_ONLY_TO_READY_TO_OPEN',result.ok && result.state.phase==='READY_TO_OPEN',result);
    if (result.ok) {
      const approvalDenied = mantulGateTransition_(result.state,'OPEN',{explicitApproval:false});
      check('RECOVERY_OPEN_REQUIRES_EXPLICIT_APPROVAL',
        !approvalDenied.ok && approvalDenied.error==='EXPLICIT_APPROVAL_REQUIRED',approvalDenied);
      const recoveryOpened = mantulGateTransition_(result.state,'OPEN',{explicitApproval:true});
      check('RECOVERY_OPENS_ONLY_AFTER_APPROVAL',
        recoveryOpened.ok && recoveryOpened.state.phase==='OPEN',recoveryOpened);
    }
  }

  const report = {
    ok:failures.length===0,
    testOnly:true,
    tests:tests,
    failures:failures,
    finalPhase:state.phase,
    message:failures.length===0
      ? 'Pure maintenance-gate state-machine tests passed. This does not test Apps Script locks, leases, endpoint integration, or production.'
      : 'State-machine test failed; do not integrate the gate until corrected.'
  };
  if (typeof Logger !== 'undefined') Logger.log('MANTUL MAINTENANCE GATE CORE TEST\n'+JSON.stringify(report,null,2));
  return report;
}
