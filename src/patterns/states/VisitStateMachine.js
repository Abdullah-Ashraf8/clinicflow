class DomainTransitionError extends Error {
  constructor(message) {
    super(message);
    this.name = "DomainTransitionError";
    this.statusCode = 400;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, DomainTransitionError);
    }
  }
}

class VisitState {
  constructor(name) {
    this.name = name;
  }

  advance() {
    throw new DomainTransitionError(
      `Illegal transition: cannot advance visit from status "${this.name}".`,
    );
  }

  cancel() {
    throw new DomainTransitionError(
      `Illegal transition: cannot cancel visit in status "${this.name}".`,
    );
  }
}

class ScheduledState extends VisitState {
  constructor() {
    super("SCHEDULED");
  }

  advance() {
    return new CheckedInState();
  }

  cancel() {
    return new CancelledState();
  }
}

class CheckedInState extends VisitState {
  constructor() {
    super("CHECKED_IN");
  }

  advance() {
    return new TriagedState();
  }

  cancel() {
    return new CancelledState();
  }
}

class TriagedState extends VisitState {
  constructor() {
    super("TRIAGED");
  }

  advance() {
    return new InConsultationState();
  }

  cancel() {
    return new CancelledState();
  }
}

class InConsultationState extends VisitState {
  constructor() {
    super("IN_CONSULTATION");
  }

  advance() {
    return new CompletedState();
  }

  cancel() {
    throw new DomainTransitionError(
      'Illegal transition: cannot cancel a visit currently in "IN_CONSULTATION".',
    );
  }
}

class CompletedState extends VisitState {
  constructor() {
    super("COMPLETED");
  }

  advance() {
    throw new DomainTransitionError(
      'Illegal transition: visit is already in terminal status "COMPLETED".',
    );
  }

  cancel() {
    throw new DomainTransitionError(
      'Illegal transition: cannot cancel a visit in terminal status "COMPLETED".',
    );
  }
}

class CancelledState extends VisitState {
  constructor() {
    super("CANCELLED");
  }

  advance() {
    throw new DomainTransitionError(
      'Illegal transition: cannot advance a visit in terminal status "CANCELLED".',
    );
  }

  cancel() {
    throw new DomainTransitionError(
      'Illegal transition: visit is already in terminal status "CANCELLED".',
    );
  }
}

const STATE_REGISTRY = Object.freeze({
  SCHEDULED: new ScheduledState(),
  CHECKED_IN: new CheckedInState(),
  TRIAGED: new TriagedState(),
  IN_CONSULTATION: new InConsultationState(),
  COMPLETED: new CompletedState(),
  CANCELLED: new CancelledState(),
});

class VisitStateMachine {
  /**
   * Resolves a status string to its corresponding polymorphic VisitState instance.
   *
   * @param {string} status
   * @returns {VisitState}
   */
  static getState(status) {
    const normalizedStatus = String(status || "")
      .trim()
      .toUpperCase();
    const state = STATE_REGISTRY[normalizedStatus];

    if (!state) {
      throw new DomainTransitionError(`Unknown visit status "${status}".`);
    }

    return state;
  }

  /**
   * Executes a guarded state transition ("ADVANCE" or "CANCEL") from currentStatus.
   *
   * @param {string} currentStatus
   * @param {"ADVANCE" | "CANCEL"} action
   * @returns {string} Next valid lifecycle status
   */
  static transition(currentStatus, action) {
    const state = VisitStateMachine.getState(currentStatus);
    const normalizedAction = String(action || "")
      .trim()
      .toUpperCase();

    if (normalizedAction === "ADVANCE") {
      return state.advance().name;
    }

    if (normalizedAction === "CANCEL") {
      return state.cancel().name;
    }

    throw new DomainTransitionError(
      `Invalid transition action "${action}" from status "${state.name}". Expected "ADVANCE" or "CANCEL".`,
    );
  }
}

VisitStateMachine.VisitStateMachine = VisitStateMachine;
VisitStateMachine.DomainTransitionError = DomainTransitionError;
VisitStateMachine.VisitState = VisitState;
VisitStateMachine.ScheduledState = ScheduledState;
VisitStateMachine.CheckedInState = CheckedInState;
VisitStateMachine.TriagedState = TriagedState;
VisitStateMachine.InConsultationState = InConsultationState;
VisitStateMachine.CompletedState = CompletedState;
VisitStateMachine.CancelledState = CancelledState;

module.exports = VisitStateMachine;
