const VisitFactoryModule = require("../src/patterns/VisitFactory");
const VisitStateMachineModule = require("../src/patterns/states/VisitStateMachine");
const QueueStrategiesModule = require("../src/patterns/strategies/QueueStrategies");
const BillingStrategiesModule = require("../src/patterns/strategies/BillingStrategies");

const VisitFactory = VisitFactoryModule.VisitFactory || VisitFactoryModule;
const VisitStateMachine =
  VisitStateMachineModule.VisitStateMachine || VisitStateMachineModule;
const DomainTransitionError =
  VisitStateMachineModule.DomainTransitionError || Error;

const QueueStrategies =
  QueueStrategiesModule.QueueStrategies || QueueStrategiesModule;
const { SeverityQueueStrategy, FastTrackQueueStrategy } = QueueStrategiesModule;

const BillingStrategies =
  BillingStrategiesModule.BillingStrategies || BillingStrategiesModule;
const {
  CashBillingStrategy,
  SyndicateBillingStrategy,
  InsuranceBillingStrategy,
} = BillingStrategiesModule;

describe("ClinicFlow Domain Design Patterns Unit Tests (TC-01 to TC-07)", () => {
  test("TC-01: VisitFactory initializes EMERGENCY visits with status TRIAGED and severity 5", () => {
    const emergencyVisit = VisitFactory.createVisit("EMERGENCY", {
      patientName: "Mona El-Sayed",
      nationalId: "29805140100234",
      billingTier: "CASH",
      baseFee: 500,
      doctorId: 1,
    });

    expect(emergencyVisit.visitType).toBe("EMERGENCY");
    expect(emergencyVisit.status).toBe("TRIAGED");
    expect(emergencyVisit.severity).toBe(5);
    expect(emergencyVisit.baseFee).toBe(500);

    const walkInVisit = VisitFactory.createVisit("WALK_IN", {
      patientName: "Omar Farouk",
      nationalId: "29703120100567",
      billingTier: "SYNDICATE",
      baseFee: 300,
      doctorId: 1,
    });
    expect(walkInVisit.status).toBe("CHECKED_IN");

    const scheduledVisit = VisitFactory.createVisit("SCHEDULED", {
      patientName: "Nourhan Tarek",
      nationalId: "30001010100891",
      billingTier: "INSURANCE",
      baseFee: 400,
      doctorId: 2,
    });
    expect(scheduledVisit.status).toBe("SCHEDULED");
  });

  test("TC-02: VisitStateMachine allows valid sequential transitions from SCHEDULED to COMPLETED", () => {
    const s1 = VisitStateMachine.transition("SCHEDULED", "ADVANCE");
    expect(s1).toBe("CHECKED_IN");

    const s2 = VisitStateMachine.transition(s1, "ADVANCE");
    expect(s2).toBe("TRIAGED");

    const s3 = VisitStateMachine.transition(s2, "ADVANCE");
    expect(s3).toBe("IN_CONSULTATION");

    const s4 = VisitStateMachine.transition(s3, "ADVANCE");
    expect(s4).toBe("COMPLETED");
  });

  test("TC-03: VisitStateMachine throws DomainTransitionError on illegal jump SCHEDULED -> COMPLETED", () => {
    expect(() => {
      VisitStateMachine.transition("SCHEDULED", "COMPLETED");
    }).toThrow(DomainTransitionError);

    expect(() => {
      VisitStateMachine.transition("COMPLETED", "ADVANCE");
    }).toThrow(DomainTransitionError);
  });

  test("TC-04: VisitStateMachine throws DomainTransitionError when cancelling an IN_CONSULTATION visit", () => {
    expect(() => {
      VisitStateMachine.transition("IN_CONSULTATION", "CANCEL");
    }).toThrow(DomainTransitionError);
  });

  test("TC-05: SeverityQueueStrategy orders waiting visits [2, 5, 3] into [5, 3, 2] and calculates ETAs", () => {
    const strategy =
      typeof QueueStrategies.getStrategy === "function"
        ? QueueStrategies.getStrategy("SEVERITY")
        : new SeverityQueueStrategy();

    const baseTime = new Date("2026-12-14T09:00:00.000Z");
    const waitingVisits = [
      {
        id: 101,
        patientName: "Patient A",
        status: "CHECKED_IN",
        severity: 2,
        billingTier: "CASH",
        createdAt: new Date(baseTime.getTime() + 1000),
      },
      {
        id: 102,
        patientName: "Patient B",
        status: "TRIAGED",
        severity: 5,
        billingTier: "CASH",
        createdAt: new Date(baseTime.getTime() + 2000),
      },
      {
        id: 103,
        patientName: "Patient C",
        status: "TRIAGED",
        severity: 3,
        billingTier: "CASH",
        createdAt: new Date(baseTime.getTime() + 3000),
      },
    ];

    const doctors = [{ id: 1, name: "Dr. Karim", isActive: true }];
    const ranked = strategy.rank(waitingVisits, doctors);

    expect(ranked.map((v) => v.severity)).toEqual([5, 3, 2]);
    expect(typeof ranked[0].estimatedEta).toBe("number");
    expect(ranked[0].estimatedEta).toBeLessThanOrEqual(ranked[1].estimatedEta);
  });

  test("TC-06: FastTrackQueueStrategy ranks equal-severity SYNDICATE patient ahead of CASH patient", () => {
    const strategy =
      typeof QueueStrategies.getStrategy === "function"
        ? QueueStrategies.getStrategy("FAST_TRACK")
        : new FastTrackQueueStrategy();

    const baseTime = new Date("2026-12-14T09:00:00.000Z");
    const waitingVisits = [
      {
        id: 201,
        patientName: "Cash Patient",
        status: "CHECKED_IN",
        severity: 3,
        billingTier: "CASH",
        createdAt: new Date(baseTime.getTime() + 1000),
      },
      {
        id: 202,
        patientName: "Syndicate Patient",
        status: "CHECKED_IN",
        severity: 3,
        billingTier: "SYNDICATE",
        createdAt: new Date(baseTime.getTime() + 2000),
      },
    ];

    const doctors = [{ id: 1, name: "Dr. Karim", isActive: true }];
    const ranked = strategy.rank(waitingVisits, doctors);

    expect(ranked[0].billingTier).toBe("SYNDICATE");
    expect(ranked[1].billingTier).toBe("CASH");
  });

  test("TC-07: BillingStrategies computes 30% SYNDICATE discount and 80/20 INSURANCE co-pay on 500 EGP fee", () => {
    const syndicateStrategy =
      typeof BillingStrategies.getStrategy === "function"
        ? BillingStrategies.getStrategy("SYNDICATE")
        : new SyndicateBillingStrategy();
    const insuranceStrategy =
      typeof BillingStrategies.getStrategy === "function"
        ? BillingStrategies.getStrategy("INSURANCE")
        : new InsuranceBillingStrategy();
    const cashStrategy =
      typeof BillingStrategies.getStrategy === "function"
        ? BillingStrategies.getStrategy("CASH")
        : new CashBillingStrategy();

    const syndicateBill = syndicateStrategy.calculate(500);
    expect(syndicateBill.discount).toBe(150);
    expect(syndicateBill.netPayable).toBe(350);

    const insuranceBill = insuranceStrategy.calculate(500);
    expect(insuranceBill.insurerShare).toBe(400);
    expect(insuranceBill.netPayable).toBe(100);

    const cashBill = cashStrategy.calculate(500);
    expect(cashBill.discount).toBe(0);
    expect(cashBill.netPayable).toBe(500);
  });
});
