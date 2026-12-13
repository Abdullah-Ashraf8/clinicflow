/**
 * Strategy Pattern implementation for dynamic outpatient queue ranking
 * and Estimated Wait Time (ETA) calculation.
 *
 * Supported strategies:
 * - FIFO: Strict First-In, First-Out arrival order.
 * - SEVERITY: Clinical triage severity (5 -> 1), tie-broken by arrival order.
 * - FAST_TRACK: Clinical triage severity (5 -> 1), prioritizing contracted
 *   tiers (SYNDICATE > INSURANCE > CASH) within equal severity levels.
 */

const DEFAULT_CONSULT_MINS = 15;

const WAITING_STATUSES = new Set(["SCHEDULED", "CHECKED_IN", "TRIAGED"]);

const TIER_PRIORITY = Object.freeze({
  SYNDICATE: 2,
  INSURANCE: 1,
  CASH: 0,
});

function createDomainValidationError(message) {
  const error = new Error(message);
  error.name = "DomainValidationError";
  error.statusCode = 400;
  return error;
}

function compareArrivalOrder(a, b) {
  if (a.createdAt && b.createdAt) {
    const timeDiff =
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
  }

  if (typeof a.id === "number" && typeof b.id === "number" && a.id !== b.id) {
    return a.id - b.id;
  }

  return a._origIndex - b._origIndex;
}

function normalizeDoctorsMap(doctorsById) {
  const map = new Map();
  if (!doctorsById) {
    return map;
  }

  if (doctorsById instanceof Map) {
    for (const [key, doc] of doctorsById.entries()) {
      map.set(Number(key), doc);
    }
    return map;
  }

  if (Array.isArray(doctorsById)) {
    for (const doc of doctorsById) {
      if (doc && doc.id != null) {
        map.set(Number(doc.id), doc);
      }
    }
    return map;
  }

  if (typeof doctorsById === "object") {
    for (const [key, doc] of Object.entries(doctorsById)) {
      map.set(Number(key), doc);
    }
  }

  return map;
}

function getDoctorConsultMins(doctor) {
  if (!doctor || typeof doctor !== "object") {
    return DEFAULT_CONSULT_MINS;
  }

  const candidate =
    doctor.avgConsultMins ??
    doctor.avgConsultationMins ??
    doctor.consultDurationMins ??
    doctor.consultationMinutes;

  return typeof candidate === "number" && candidate > 0
    ? candidate
    : DEFAULT_CONSULT_MINS;
}

class QueueStrategy {
  constructor(name) {
    this.name = name;
  }

  /**
   * Override in subclasses to define waiting visit ordering.
   * @param {Object} _a
   * @param {Object} _b
   * @returns {number}
   */
  compare(_a, _b) {
    throw new Error(
      "QueueStrategy.compare() must be implemented by subclasses.",
    );
  }

  /**
   * Ranks waiting visits according to the concrete strategy and computes
   * updated integer `estimatedEta` values (in minutes).
   *
   * @param {Array<Object>} visits
   * @param {Object|Map|Array} [doctorsById]
   * @returns {Array<Object>}
   */
  rank(visits = [], doctorsById = {}) {
    if (!Array.isArray(visits) || visits.length === 0) {
      return [];
    }

    const doctorsMap = normalizeDoctorsMap(doctorsById);

    const indexed = visits.map((visit, index) => ({
      ...visit,
      _origIndex: index,
    }));

    const inConsultation = [];
    const waiting = [];
    const terminal = [];

    for (const visit of indexed) {
      if (visit.status === "IN_CONSULTATION") {
        inConsultation.push(visit);
      } else if (!visit.status || WAITING_STATUSES.has(visit.status)) {
        waiting.push(visit);
      } else {
        terminal.push(visit);
      }
    }

    inConsultation.sort(compareArrivalOrder);
    waiting.sort((a, b) => this.compare(a, b));

    // Track cumulative queue depth per doctor, seeded with active consultations
    const doctorQueueDepth = new Map();
    for (const activeVisit of inConsultation) {
      if (activeVisit.doctorId != null) {
        const docId = Number(activeVisit.doctorId);
        doctorQueueDepth.set(docId, (doctorQueueDepth.get(docId) || 0) + 1);
      }
    }

    let unassignedQueueDepth = 0;

    const rankedInConsultation = inConsultation.map(
      ({ _origIndex, ...visit }) => ({
        ...visit,
        estimatedEta: 0,
      }),
    );

    const rankedWaiting = waiting.map(({ _origIndex, ...visit }) => {
      let estimatedEta;

      if (visit.doctorId != null) {
        const docId = Number(visit.doctorId);
        const doctor = doctorsMap.get(docId);
        const consultMins = getDoctorConsultMins(doctor);
        const aheadCount = doctorQueueDepth.get(docId) || 0;

        estimatedEta = Math.round(aheadCount * consultMins);
        doctorQueueDepth.set(docId, aheadCount + 1);
      } else {
        const doctorCount = Math.max(1, doctorsMap.size);
        const slotIndex = Math.floor(unassignedQueueDepth / doctorCount);
        estimatedEta = Math.round(slotIndex * DEFAULT_CONSULT_MINS);
        unassignedQueueDepth += 1;
      }

      return {
        ...visit,
        estimatedEta,
      };
    });

    const rankedTerminal = terminal.map(({ _origIndex, ...visit }) => ({
      ...visit,
      estimatedEta: 0,
    }));

    return [...rankedInConsultation, ...rankedWaiting, ...rankedTerminal];
  }
}

class FifoQueueStrategy extends QueueStrategy {
  constructor() {
    super("FIFO");
  }

  compare(a, b) {
    return compareArrivalOrder(a, b);
  }
}

class SeverityQueueStrategy extends QueueStrategy {
  constructor() {
    super("SEVERITY");
  }

  compare(a, b) {
    const severityDiff = (Number(b.severity) || 0) - (Number(a.severity) || 0);
    if (severityDiff !== 0) {
      return severityDiff;
    }
    return compareArrivalOrder(a, b);
  }
}

class FastTrackQueueStrategy extends QueueStrategy {
  constructor() {
    super("FAST_TRACK");
  }

  compare(a, b) {
    const severityDiff = (Number(b.severity) || 0) - (Number(a.severity) || 0);
    if (severityDiff !== 0) {
      return severityDiff;
    }

    const tierA =
      TIER_PRIORITY[String(a.billingTier || "CASH").toUpperCase()] ?? 0;
    const tierB =
      TIER_PRIORITY[String(b.billingTier || "CASH").toUpperCase()] ?? 0;
    if (tierB !== tierA) {
      return tierB - tierA;
    }

    return compareArrivalOrder(a, b);
  }
}

const STRATEGY_REGISTRY = Object.freeze({
  FIFO: () => new FifoQueueStrategy(),
  SEVERITY: () => new SeverityQueueStrategy(),
  FAST_TRACK: () => new FastTrackQueueStrategy(),
});

class QueueStrategies {
  static getStrategy(name) {
    const key = String(name || "")
      .toUpperCase()
      .trim();
    const factory = STRATEGY_REGISTRY[key];

    if (!factory) {
      throw createDomainValidationError(`Unknown queue strategy: ${name}`);
    }

    return factory();
  }
}

QueueStrategies.QueueStrategies = QueueStrategies;
QueueStrategies.QueueStrategy = QueueStrategy;
QueueStrategies.FifoQueueStrategy = FifoQueueStrategy;
QueueStrategies.SeverityQueueStrategy = SeverityQueueStrategy;
QueueStrategies.FastTrackQueueStrategy = FastTrackQueueStrategy;

module.exports = QueueStrategies;
