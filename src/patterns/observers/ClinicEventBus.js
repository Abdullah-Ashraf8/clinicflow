/**
 * Observer Pattern implementation for decoupled ClinicFlow domain events.
 *
 * Supported event types:
 * - VISIT_CREATED
 * - STATE_CHANGED
 * - STRATEGY_SWITCHED
 *
 * Concrete subscribers:
 * - AuditPersistenceObserver: formats and persists timestamped AuditLog entries via repository.
 * - MetricsCacheObserver: recomputes and caches live clinic KPIs upon domain mutations.
 */

const QueueStrategies = require("../strategies/QueueStrategies");

const VALID_EVENT_TYPES = Object.freeze([
  "VISIT_CREATED",
  "STATE_CHANGED",
  "STRATEGY_SWITCHED",
]);

const VALID_EVENT_SET = new Set(VALID_EVENT_TYPES);

const WAITING_STATUSES = new Set(["SCHEDULED", "CHECKED_IN", "TRIAGED"]);

function createDomainValidationError(message) {
  const error = new Error(message);
  error.name = "DomainValidationError";
  error.statusCode = 400;
  return error;
}

function roundCurrency(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

function createEmptyMetrics() {
  return {
    waitingCount: 0,
    avgWaitMins: 0,
    completedCount: 0,
    totalRevenue: 0,
    revenueByTier: {
      CASH: 0,
      SYNDICATE: 0,
      INSURANCE: 0,
    },
  };
}

class ClinicEventBus {
  constructor() {
    this.observers = [];
  }

  /**
   * Registers an observer implementing `async update(event)`.
   *
   * @param {Object} observer
   * @returns {ClinicEventBus}
   */
  subscribe(observer) {
    if (!observer || typeof observer.update !== "function") {
      throw new Error("Observer must implement an update(event) method.");
    }

    if (!this.observers.includes(observer)) {
      this.observers.push(observer);
    }

    return this;
  }

  /**
   * Removes a previously registered observer.
   *
   * @param {Object} observer
   * @returns {boolean}
   */
  unsubscribe(observer) {
    const index = this.observers.indexOf(observer);
    if (index === -1) {
      return false;
    }
    this.observers.splice(index, 1);
    return true;
  }

  /**
   * Publishes a domain event sequentially to all subscribed observers.
   *
   * @param {string} eventType
   * @param {Object} [payload={}]
   * @returns {Promise<{ eventType: string, payload: Object, timestamp: string }>}
   */
  async publish(eventType, payload = {}) {
    const normalizedType = String(eventType || "")
      .toUpperCase()
      .trim();

    if (!VALID_EVENT_SET.has(normalizedType)) {
      throw createDomainValidationError(
        `Unknown domain event type: ${eventType}`,
      );
    }

    const event = {
      eventType: normalizedType,
      payload: payload ?? {},
      timestamp: new Date().toISOString(),
    };

    for (const observer of [...this.observers]) {
      await observer.update(event);
    }

    return event;
  }
}

class AuditPersistenceObserver {
  /**
   * @param {Object|Function} repository - Data access layer exposing `createAuditLog(entry)`.
   */
  constructor(repository) {
    if (!repository) {
      throw new Error(
        "AuditPersistenceObserver requires a visitRepository instance.",
      );
    }
    this.repository = repository;
  }

  /**
   * Formats a human-readable audit log message from a domain event.
   *
   * @param {{ eventType: string, payload?: Object }} event
   * @returns {string}
   */
  formatMessage(event) {
    const { eventType, payload = {} } = event;

    if (
      typeof payload.message === "string" &&
      payload.message.trim().length > 0
    ) {
      return payload.message.trim();
    }

    const visit = payload.visit || payload;
    const visitLabel = visit.patientName
      ? `${visit.patientName}${visit.id != null ? ` (#${visit.id})` : ""}`
      : visit.id != null
        ? `Visit #${visit.id}`
        : "Patient visit";

    switch (eventType) {
      case "VISIT_CREATED": {
        const type = visit.visitType || "VISIT";
        const status = visit.status ? ` [${visit.status}]` : "";
        const severity =
          visit.severity != null ? `, severity ${visit.severity}` : "";
        const tier = visit.billingTier ? `, ${visit.billingTier}` : "";
        return `Registered ${type} visit for ${visitLabel}${status}${severity}${tier}`;
      }

      case "STATE_CHANGED": {
        const from = payload.fromStatus || payload.previousStatus;
        const to = payload.toStatus || payload.newStatus || visit.status;
        if (from && to) {
          return `${visitLabel} transitioned from ${from} to ${to}`;
        }
        if (to) {
          return `${visitLabel} transitioned to ${to}`;
        }
        return `${visitLabel} state updated`;
      }

      case "STRATEGY_SWITCHED": {
        const strategy =
          payload.strategy || payload.activeStrategy || "UNKNOWN";
        const previous = payload.previousStrategy
          ? ` from ${payload.previousStrategy}`
          : "";
        return `Queue ranking strategy switched${previous} to ${strategy}`;
      }

      default:
        return `Domain event ${eventType} recorded`;
    }
  }

  /**
   * Persists a formatted audit entry through the injected repository.
   *
   * @param {{ eventType: string, payload?: Object, timestamp?: string }} event
   * @returns {Promise<Object>}
   */
  async update(event) {
    const entry = {
      eventType: event.eventType,
      message: this.formatMessage(event),
    };

    if (typeof this.repository === "function") {
      return await this.repository(entry, event);
    }

    if (typeof this.repository.createAuditLog === "function") {
      return await this.repository.createAuditLog(entry);
    }

    if (typeof this.repository.saveAuditLog === "function") {
      return await this.repository.saveAuditLog(entry);
    }

    throw new Error(
      "Repository provided to AuditPersistenceObserver must implement createAuditLog(entry).",
    );
  }
}

class MetricsCacheObserver {
  /**
   * @param {Object} [repository=null] - Optional repository exposing visit query methods.
   */
  constructor(repository = null) {
    this.repository = repository;
    this.cachedMetrics = createEmptyMetrics();
  }

  /**
   * Returns a defensive snapshot of the latest cached KPIs.
   *
   * @returns {{
   *   waitingCount: number,
   *   avgWaitMins: number,
   *   completedCount: number,
   *   totalRevenue: number,
   *   revenueByTier: { CASH: number, SYNDICATE: number, INSURANCE: number }
   * }}
   */
  getMetrics() {
    return {
      waitingCount: this.cachedMetrics.waitingCount,
      avgWaitMins: this.cachedMetrics.avgWaitMins,
      completedCount: this.cachedMetrics.completedCount,
      totalRevenue: this.cachedMetrics.totalRevenue,
      revenueByTier: { ...this.cachedMetrics.revenueByTier },
    };
  }

  async _loadVisitsFromRepository() {
    if (!this.repository) {
      return null;
    }

    if (typeof this.repository.findAllVisits === "function") {
      return await this.repository.findAllVisits();
    }

    if (typeof this.repository.getAllVisits === "function") {
      return await this.repository.getAllVisits();
    }

    if (typeof this.repository.findVisits === "function") {
      return await this.repository.findVisits();
    }

    if (typeof this.repository.findAll === "function") {
      return await this.repository.findAll();
    }

    return null;
  }

  async _loadDoctorsAndStrategy() {
    let doctors = {};
    let activeStrategy = "SEVERITY";

    if (!this.repository) {
      return { doctors, activeStrategy };
    }

    if (typeof this.repository.findAllDoctors === "function") {
      doctors = await this.repository.findAllDoctors();
    } else if (typeof this.repository.getDoctors === "function") {
      doctors = await this.repository.getDoctors();
    } else if (typeof this.repository.findActiveDoctors === "function") {
      doctors = await this.repository.findActiveDoctors();
    }

    if (typeof this.repository.getConfig === "function") {
      const config = await this.repository.getConfig();
      if (config && config.activeStrategy) {
        activeStrategy = config.activeStrategy;
      }
    } else if (typeof this.repository.getActiveStrategy === "function") {
      const strategy = await this.repository.getActiveStrategy();
      if (strategy) {
        activeStrategy = strategy;
      }
    }

    return { doctors, activeStrategy };
  }

  /**
   * Computes clinic KPIs from a list of patient visits.
   *
   * @param {Array<Object>} visits
   * @returns {Object}
   */
  calculateMetrics(visits = []) {
    const metrics = createEmptyMetrics();
    if (!Array.isArray(visits) || visits.length === 0) {
      return metrics;
    }

    let totalWaitMins = 0;

    for (const visit of visits) {
      if (!visit || !visit.status) {
        continue;
      }

      if (WAITING_STATUSES.has(visit.status)) {
        metrics.waitingCount += 1;
        totalWaitMins += Number(visit.estimatedEta) || 0;
      } else if (visit.status === "COMPLETED") {
        metrics.completedCount += 1;
        const net = Number(visit.netPayable ?? visit.baseFee ?? 0) || 0;
        metrics.totalRevenue = roundCurrency(metrics.totalRevenue + net);

        const tier = String(visit.billingTier || "CASH").toUpperCase();
        if (Object.prototype.hasOwnProperty.call(metrics.revenueByTier, tier)) {
          metrics.revenueByTier[tier] = roundCurrency(
            metrics.revenueByTier[tier] + net,
          );
        }
      }
    }

    metrics.avgWaitMins =
      metrics.waitingCount > 0
        ? Math.round(totalWaitMins / metrics.waitingCount)
        : 0;

    return metrics;
  }

  /**
   * Recomputes and caches live clinic KPIs when triggered by the event bus.
   *
   * @param {{ eventType: string, payload?: Object }} [event={}]
   * @returns {Promise<Object>}
   */
  async update(event = {}) {
    const payload = event.payload || {};
    let visits = Array.isArray(payload.visits)
      ? payload.visits
      : await this._loadVisitsFromRepository();

    if (!Array.isArray(visits)) {
      return this.getMetrics();
    }

    const hasMissingEta = visits.some(
      (v) =>
        v &&
        WAITING_STATUSES.has(v.status) &&
        typeof v.estimatedEta !== "number",
    );

    if (hasMissingEta) {
      const { doctors, activeStrategy } = await this._loadDoctorsAndStrategy();
      const strategyName =
        payload.strategy || payload.activeStrategy || activeStrategy;
      visits = QueueStrategies.getStrategy(strategyName).rank(visits, doctors);
    }

    this.cachedMetrics = this.calculateMetrics(visits);
    return this.getMetrics();
  }
}

ClinicEventBus.ClinicEventBus = ClinicEventBus;
ClinicEventBus.AuditPersistenceObserver = AuditPersistenceObserver;
ClinicEventBus.MetricsCacheObserver = MetricsCacheObserver;
ClinicEventBus.VALID_EVENT_TYPES = VALID_EVENT_TYPES;

module.exports = ClinicEventBus;
