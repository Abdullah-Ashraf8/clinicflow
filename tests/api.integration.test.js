const path = require("path");
const { execSync } = require("child_process");

// Point Prisma to an isolated SQLite test database before importing application modules
process.env.DATABASE_URL = "file:./test.db";

const request = require("supertest");
const app = require("../src/app");
const visitRepository = require("../src/repositories/visitRepository");
const { visitService } = require("../src/services/visitService");

describe("ClinicFlow Event Bus & REST API Integration Tests (TC-08 to TC-10)", () => {
  beforeAll(async () => {
    const projectRoot = path.join(__dirname, "..");
    execSync("npx prisma db push --skip-generate", {
      cwd: projectRoot,
      env: {
        ...process.env,
        DATABASE_URL: "file:./test.db",
      },
      stdio: "pipe",
    });

    await visitRepository.resetDatabase();
  });

  test("TC-08: ClinicEventBus persists 1 AuditLog row via AuditPersistenceObserver when VisitService completes a visit", async () => {
    await visitRepository.resetDatabase();

    const allVisits = await visitRepository.findAllVisits();
    let inConsultVisit = allVisits.find((v) => v.status === "IN_CONSULTATION");

    if (!inConsultVisit) {
      const created = await visitService.createVisit({
        patientName: "Hossam Adel",
        nationalId: "29508190100412",
        visitType: "EMERGENCY",
        billingTier: "CASH",
        baseFee: 450,
      });
      const transitioned = await visitService.transitionVisit(
        created.visit.id,
        "ADVANCE",
      );
      inConsultVisit = transitioned.visit;
    }

    const beforeLogs = await visitRepository.findAuditLogs(200);
    const beforeCount = beforeLogs.length;

    const result = await visitService.transitionVisit(
      inConsultVisit.id,
      "ADVANCE",
    );
    expect(result.visit.status).toBe("COMPLETED");

    const afterLogs = await visitRepository.findAuditLogs(200);
    expect(afterLogs.length).toBe(beforeCount + 1);
    expect(afterLogs[0].eventType).toBe("STATE_CHANGED");
  });

  test("TC-09: POST /api/visits persists a new visit (HTTP 201) and GET /api/queue returns it in the ranked queue", async () => {
    await visitRepository.resetDatabase();

    const newVisitPayload = {
      patientName: "Salma Mahmoud",
      nationalId: "29911220100777",
      visitType: "EMERGENCY",
      severity: 5,
      billingTier: "SYNDICATE",
      baseFee: 500,
    };

    const postRes = await request(app)
      .post("/api/visits")
      .send(newVisitPayload)
      .expect(201);

    const createdVisit = postRes.body.visit || postRes.body.data?.visit;
    expect(createdVisit).toBeDefined();
    expect(createdVisit.patientName).toBe("Salma Mahmoud");
    expect(createdVisit.status).toBe("TRIAGED");
    expect(createdVisit.netPayable).toBe(350);

    const queueRes = await request(app).get("/api/queue").expect(200);
    const visits = queueRes.body.visits || [];
    const foundInQueue = visits.find((v) => v.id === createdVisit.id);

    expect(foundInQueue).toBeDefined();
    expect(foundInQueue.patientName).toBe("Salma Mahmoud");
  });

  test("TC-10: POST /api/admin/reset restores the isolated SQLite database to the exact 15 seeded baseline visits", async () => {
    // Mutate state by adding a 16th visit
    await request(app)
      .post("/api/visits")
      .send({
        patientName: "Extra Demo Patient",
        nationalId: "29401010100999",
        visitType: "WALK_IN",
        billingTier: "CASH",
        baseFee: 300,
      })
      .expect(201);

    const mutatedQueue = await request(app).get("/api/queue").expect(200);
    expect(mutatedQueue.body.visits.length).toBeGreaterThan(15);

    const resetRes = await request(app).post("/api/admin/reset").expect(200);
    expect(resetRes.body.count).toBe(15);

    const restoredQueue = await request(app).get("/api/queue").expect(200);
    expect(restoredQueue.body.visits).toHaveLength(15);
  });
});
