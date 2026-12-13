const visitRepository = require("../repositories/visitRepository");
const VisitFactoryModule = require("../patterns/VisitFactory");
const VisitStateMachineModule = require("../patterns/states/VisitStateMachine");
const QueueStrategiesModule = require("../patterns/strategies/QueueStrategies");
const BillingStrategiesModule = require("../patterns/strategies/BillingStrategies");
const ClinicEventBusModule = require("../patterns/observers/ClinicEventBus");

const VisitFactory = VisitFactoryModule.VisitFactory || VisitFactoryModule;
const VisitStateMachine =
  VisitStateMachineModule.VisitStateMachine || VisitStateMachineModule;
const DomainTransitionError =
  VisitStateMachineModule.DomainTransitionError || Error;

const QueueStrategies =
  QueueStrategiesModule.QueueStrategies || QueueStrategiesModule;
const { FifoQueueStrategy, SeverityQueueStrategy, FastTrackQueueStrategy } =
  QueueStrategiesModule;

const BillingStrategies =
  BillingStrategiesModule.BillingStrategies || BillingStrategiesModule;
const {
  CashBillingStrategy,
  SyndicateBillingStrategy,
  InsuranceBillingStrategy,
} = BillingStrategiesModule;

const { ClinicEventBus, AuditPersistenceObserver, MetricsCacheObserver } =
  ClinicEventBusModule;

const eventBus = ClinicEventBusModule.clinicEventBus || new ClinicEventBus();
const auditObserver =
  ClinicEventBusModule.auditPersistenceObserver ||
  (typeof AuditPersistenceObserver === "function"
    ? new AuditPersistenceObserver(visitRepository)
    : null);
const metricsObserver =
  ClinicEventBusModule.metricsCacheObserver ||
  (typeof MetricsCacheObserver === "function"
    ? new MetricsCacheObserver(visitRepository)
    : null);

if (
  !ClinicEventBusModule.clinicEventBus &&
  typeof eventBus.subscribe === "function"
) {
  if (auditObserver) eventBus.subscribe(auditObserver);
  if (metricsObserver) eventBus.subscribe(metricsObserver);
}

const VALID_VISIT_TYPES = ["WALK_IN", "SCHEDULED", "EMERGENCY"];
const VALID_BILLING_TIERS = ["CASH", "SYNDICATE", "INSURANCE"];
const VALID_STRATEGIES = ["FIFO", "SEVERITY", "FAST_TRACK"];
const WAITING_STATUSES = ["SCHEDULED", "CHECKED_IN", "TRIAGED"];

class DomainValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "DomainValidationError";
    this.statusCode = 400;
  }
}

function getQueueStrategyInstance(strategyName) {
  const normalized = String(strategyName || "SEVERITY")
    .trim()
    .toUpperCase();
  if (!VALID_STRATEGIES.includes(normalized)) {
    throw new DomainValidationError(
      `Invalid queue strategy "${strategyName}". Allowed values: ${VALID_STRATEGIES.join(", ")}.`,
    );
  }

  if (typeof QueueStrategies.getStrategy === "function") {
    return QueueStrategies.getStrategy(normalized);
  }
  if (typeof QueueStrategies.create === "function") {
    return QueueStrategies.create(normalized);
  }

  switch (normalized) {
    case "FIFO":
      return new FifoQueueStrategy();
    case "FAST_TRACK":
      return new FastTrackQueueStrategy();
    case "SEVERITY":
    default:
      return new SeverityQueueStrategy();
  }
}

function getBillingStrategyInstance(billingTier) {
  const normalized = String(billingTier || "CASH")
    .trim()
    .toUpperCase();
  if (!VALID_BILLING_TIERS.includes(normalized)) {
    throw new DomainValidationError(
      `Invalid billingTier "${billingTier}". Allowed values: ${VALID_BILLING_TIERS.join(", ")}.`,
    );
  }

  if (typeof BillingStrategies.getStrategy === "function") {
    return BillingStrategies.getStrategy(normalized);
  }
  if (typeof BillingStrategies.create === "function") {
    return BillingStrategies.create(normalized);
  }

  switch (normalized) {
    case "SYNDICATE":
      return new SyndicateBillingStrategy();
    case "INSURANCE":
      return new InsuranceBillingStrategy();
    case "CASH":
    default:
      return new CashBillingStrategy();
  }
}

function calculateBilling(baseFee, billingTier) {
  const strategy = getBillingStrategyInstance(billingTier);
  const result = strategy.calculate(Number(baseFee));
  return {
    billingTier,
    baseFee: Number(result.baseFee.toFixed(2)),
    discount: Number((result.discount ?? 0).toFixed(2)),
    insurerShare: Number((result.insurerShare ?? 0).toFixed(2)),
    netPayable: Number(result.netPayable.toFixed(2)),
  };
}

class VisitService {
  async getQueue() {
    const [config, allVisits, doctors] = await Promise.all([
      visitRepository.getClinicConfig(),
      visitRepository.findAllVisits(),
      visitRepository.findActiveDoctors(),
    ]);

    const activeStrategy = (config?.activeStrategy || "SEVERITY").toUpperCase();
    const strategy = getQueueStrategyInstance(activeStrategy);

    const waitingVisits = allVisits.filter((visit) =>
      WAITING_STATUSES.includes(visit.status),
    );
    const rankedWaiting = strategy.rank([...waitingVisits], doctors);

    if (rankedWaiting.length > 0) {
      await visitRepository.updateVisitEtas(rankedWaiting);
    }

    const rankedMap = new Map(
      rankedWaiting.map((visit, idx) => [
        visit.id,
        {
          ...visit,
          queuePosition: idx + 1,
        },
      ]),
    );

    const queue = rankedWaiting.map((visit, idx) => ({
      ...visit,
      queuePosition: idx + 1,
    }));

    const visits = allVisits.map((visit) => {
      const ranked = rankedMap.get(visit.id);
      return ranked
        ? {
            ...visit,
            estimatedEta: ranked.estimatedEta,
            queuePosition: ranked.queuePosition,
          }
        : {
            ...visit,
            queuePosition: null,
          };
    });

    return {
      strategy: activeStrategy,
      queue,
      visits,
      doctors,
      count: queue.length,
    };
  }

  async createVisit(input = {}) {
    const patientName = String(input.patientName || "").trim();
    if (!patientName) {
      throw new DomainValidationError("patientName is required.");
    }

    const visitType = String(input.visitType || "WALK_IN")
      .trim()
      .toUpperCase();
    if (!VALID_VISIT_TYPES.includes(visitType)) {
      throw new DomainValidationError(
        `Invalid visitType "${input.visitType}". Allowed values: ${VALID_VISIT_TYPES.join(", ")}.`,
      );
    }

    const rawTier = input.billingTier ?? input.billingCategory ?? "CASH";
    const billingTier = String(rawTier).trim().toUpperCase();
    if (!VALID_BILLING_TIERS.includes(billingTier)) {
      throw new DomainValidationError(
        `Invalid billingTier "${rawTier}". Allowed values: ${VALID_BILLING_TIERS.join(", ")}.`,
      );
    }

    let severity;
    if (
      input.severity !== undefined &&
      input.severity !== null &&
      input.severity !== ""
    ) {
      severity = Number(input.severity);
      if (!Number.isInteger(severity) || severity < 1 || severity > 5) {
        throw new DomainValidationError(
          "severity must be an integer between 1 and 5.",
        );
      }
    }

    const activeDoctors = await visitRepository.findActiveDoctors();
    const doctorId =
      input.doctorId !== undefined &&
      input.doctorId !== null &&
      input.doctorId !== ""
        ? Number(input.doctorId)
        : (activeDoctors[0]?.id ?? null);

    const nationalId =
      input.nationalId !== undefined &&
      input.nationalId !== null &&
      String(input.nationalId).trim() !== ""
        ? String(input.nationalId).trim()
        : `2990101${String(Date.now()).slice(-7)}`;

    const factoryPayload = {
      patientName,
      nationalId,
      visitType,
      severity,
      billingTier,
      baseFee:
        input.baseFee !== undefined && input.baseFee !== null
          ? Number(input.baseFee)
          : undefined,
      doctorId,
    };

    const visitDraft =
      typeof VisitFactory.createVisit === "function"
        ? VisitFactory.createVisit(visitType, factoryPayload)
        : new VisitFactory().createVisit(visitType, factoryPayload);

    const billing = calculateBilling(visitDraft.baseFee, billingTier);

    const createdVisit = await visitRepository.createVisit({
      patientName: visitDraft.patientName,
      nationalId: visitDraft.nationalId,
      visitType: visitDraft.visitType,
      status: visitDraft.status,
      severity: visitDraft.severity,
      billingTier: visitDraft.billingTier,
      baseFee: billing.baseFee,
      discount: billing.discount,
      insurerShare: billing.insurerShare,
      netPayable: billing.netPayable,
      estimatedEta: visitDraft.estimatedEta ?? 0,
      doctorId: visitDraft.doctorId ?? doctorId,
    });

    await eventBus.publish("VISIT_CREATED", {
      visit: createdVisit,
      visitId: createdVisit.id,
      billing,
      message: `Registered ${createdVisit.visitType} visit #${createdVisit.id} for ${createdVisit.patientName} (${createdVisit.billingTier}).`,
    });

    return {
      visit: createdVisit,
      billing,
    };
  }

  async transitionVisit(visitId, targetStatusInput) {
    const numericId = Number(visitId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new DomainValidationError(`Invalid visit ID "${visitId}".`);
    }

    const nextStatus = String(targetStatusInput || "")
      .trim()
      .toUpperCase();
    if (!nextStatus) {
      throw new DomainValidationError(
        "targetStatus (or targetState) is required.",
      );
    }

    const existingVisit = await visitRepository.findVisitById(numericId);
    if (!existingVisit) {
      throw new DomainValidationError(`Visit #${numericId} was not found.`);
    }

    const previousStatus = existingVisit.status;

    const transitionResult =
      typeof VisitStateMachine.transition === "function"
        ? VisitStateMachine.transition(previousStatus, nextStatus)
        : new VisitStateMachine(previousStatus).transition(nextStatus);

    const validatedStatus =
      typeof transitionResult === "string"
        ? transitionResult
        : transitionResult?.status || nextStatus;

    const updates = { status: validatedStatus };
    if (!WAITING_STATUSES.includes(validatedStatus)) {
      updates.estimatedEta = 0;
    }

    const updatedVisit = await visitRepository.updateVisit(numericId, updates);

    await eventBus.publish("STATE_CHANGED", {
      visit: updatedVisit,
      visitId: numericId,
      previousStatus,
      newStatus: validatedStatus,
      message: `Visit #${numericId} (${updatedVisit.patientName}) transitioned from ${previousStatus} to ${validatedStatus}.`,
    });

    return {
      visit: updatedVisit,
      transition: {
        from: previousStatus,
        to: validatedStatus,
      },
    };
  }

  async switchStrategy(strategyInput) {
    const normalized = String(strategyInput || "")
      .trim()
      .toUpperCase();
    if (!VALID_STRATEGIES.includes(normalized)) {
      throw new DomainValidationError(
        `Invalid strategy "${strategyInput}". Allowed values: ${VALID_STRATEGIES.join(", ")}.`,
      );
    }

    const currentConfig = await visitRepository.getClinicConfig();
    const previousStrategy = (
      currentConfig?.activeStrategy || "SEVERITY"
    ).toUpperCase();

    const updatedConfig =
      await visitRepository.updateActiveStrategy(normalized);

    await eventBus.publish("STRATEGY_SWITCHED", {
      previousStrategy,
      newStrategy: normalized,
      strategy: normalized,
      message: `Queue prioritization strategy switched from ${previousStrategy} to ${normalized}.`,
    });

    return {
      strategy: normalized,
      previousStrategy,
      config: updatedConfig,
    };
  }

  async getAuditLogs(limitInput = 50) {
    const parsedLimit = Number(limitInput);
    const limit =
      Number.isInteger(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, 200)
        : 50;

    const logs = await visitRepository.findAuditLogs(limit);
    return {
      logs,
      count: logs.length,
    };
  }

  async getMetrics() {
    const [config, allVisits, doctors] = await Promise.all([
      visitRepository.getClinicConfig(),
      visitRepository.findAllVisits(),
      visitRepository.findActiveDoctors(),
    ]);

    const byStatus = {
      SCHEDULED: 0,
      CHECKED_IN: 0,
      TRIAGED: 0,
      IN_CONSULTATION: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };

    const bySeverity = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };

    let waitingCount = 0;
    let criticalCount = 0;
    let totalRevenue = 0;
    let totalEta = 0;
    let etaSamples = 0;

    for (const visit of allVisits) {
      const status = visit.status || "CHECKED_IN";
      if (Object.prototype.hasOwnProperty.call(byStatus, status)) {
        byStatus[status] += 1;
      }

      const severity = Number(visit.severity || 1);
      if (Object.prototype.hasOwnProperty.call(bySeverity, severity)) {
        bySeverity[severity] += 1;
      }

      if (WAITING_STATUSES.includes(status)) {
        waitingCount += 1;
        if (severity >= 4 || visit.visitType === "EMERGENCY") {
          criticalCount += 1;
        }
        if (typeof visit.estimatedEta === "number") {
          totalEta += visit.estimatedEta;
          etaSamples += 1;
        }
      }

      if (status !== "CANCELLED") {
        totalRevenue += Number(visit.netPayable ?? visit.baseFee ?? 0);
      }
    }

    const averageWaitMinutes =
      etaSamples > 0 ? Math.round(totalEta / etaSamples) : 0;

    return {
      totalVisits: allVisits.length,
      waitingCount,
      inConsultationCount: byStatus.IN_CONSULTATION,
      completedCount: byStatus.COMPLETED,
      cancelledCount: byStatus.CANCELLED,
      criticalCount,
      averageWaitMinutes,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      activeStrategy: (config?.activeStrategy || "SEVERITY").toUpperCase(),
      activeDoctorsCount: doctors.length,
      byStatus,
      bySeverity,
    };
  }

  async resetDemo() {
    await visitRepository.resetDatabase();

    if (metricsObserver) {
      if (typeof metricsObserver.invalidate === "function") {
        metricsObserver.invalidate();
      } else if (typeof metricsObserver.reset === "function") {
        metricsObserver.reset();
      }
    }

    const queueState = await this.getQueue();
    return {
      message:
        "ClinicFlow database reset to deterministic 15-patient baseline.",
      strategy: queueState.strategy,
      count: queueState.visits.length,
    };
  }
}

const visitService = new VisitService();

module.exports = {
  VisitService,
  visitService,
  DomainValidationError,
  DomainTransitionError,
};
