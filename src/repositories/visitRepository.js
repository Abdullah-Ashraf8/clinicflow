process.env.DATABASE_URL = process.env.DATABASE_URL || "file:./dev.db";

const { PrismaClient } = require("@prisma/client");
const { seedDatabase } = require("../../prisma/seed");

const prisma = global.__clinicflowPrisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") {
  global.__clinicflowPrisma = prisma;
}

const ACTIVE_STATUSES = [
  "SCHEDULED",
  "CHECKED_IN",
  "TRIAGED",
  "IN_CONSULTATION",
];

const WAITING_STATUSES = ["SCHEDULED", "CHECKED_IN", "TRIAGED"];

/**
 * Retrieve all patient visits ordered chronologically.
 */
async function findAllVisits() {
  return prisma.patientVisit.findMany({
    include: { doctor: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/**
 * Retrieve non-terminal visits (SCHEDULED, CHECKED_IN, TRIAGED, IN_CONSULTATION).
 */
async function findActiveVisits() {
  return prisma.patientVisit.findMany({
    where: {
      status: { in: ACTIVE_STATUSES },
    },
    include: { doctor: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/**
 * Retrieve visits waiting to enter consultation (SCHEDULED, CHECKED_IN, TRIAGED).
 */
async function findWaitingVisits() {
  return prisma.patientVisit.findMany({
    where: {
      status: { in: WAITING_STATUSES },
    },
    include: { doctor: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/**
 * Retrieve a single patient visit by primary key ID.
 */
async function findVisitById(id) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return null;
  }

  return prisma.patientVisit.findUnique({
    where: { id: numericId },
    include: { doctor: true },
  });
}

/**
 * Persist a new PatientVisit record.
 */
async function createVisit(visitData) {
  const baseFee = Number(visitData.baseFee ?? 0);
  const discount = Number(visitData.discount ?? 0);
  const insurerShare = Number(visitData.insurerShare ?? 0);
  const netPayable =
    visitData.netPayable !== undefined
      ? Number(visitData.netPayable)
      : baseFee - discount - insurerShare;

  return prisma.patientVisit.create({
    data: {
      patientName: String(visitData.patientName).trim(),
      nationalId: String(visitData.nationalId).trim(),
      visitType: visitData.visitType,
      status: visitData.status,
      severity: Number(visitData.severity),
      billingTier: visitData.billingTier,
      baseFee,
      discount,
      insurerShare,
      netPayable,
      estimatedEta: Number(visitData.estimatedEta ?? 0),
      doctorId:
        visitData.doctorId !== undefined && visitData.doctorId !== null
          ? Number(visitData.doctorId)
          : null,
    },
    include: { doctor: true },
  });
}

/**
 * Update an existing PatientVisit record by ID.
 */
async function updateVisit(id, updates) {
  const numericId = Number(id);
  const data = { ...updates };

  if (data.severity !== undefined) data.severity = Number(data.severity);
  if (data.baseFee !== undefined) data.baseFee = Number(data.baseFee);
  if (data.discount !== undefined) data.discount = Number(data.discount);
  if (data.insurerShare !== undefined) {
    data.insurerShare = Number(data.insurerShare);
  }
  if (data.netPayable !== undefined) {
    data.netPayable = Number(data.netPayable);
  }
  if (data.estimatedEta !== undefined) {
    data.estimatedEta = Number(data.estimatedEta);
  }
  if (data.doctorId !== undefined) {
    data.doctorId = data.doctorId !== null ? Number(data.doctorId) : null;
  }

  delete data.id;
  delete data.doctor;
  delete data.createdAt;
  delete data.updatedAt;

  return prisma.patientVisit.update({
    where: { id: numericId },
    data,
    include: { doctor: true },
  });
}

/**
 * Create or update a PatientVisit record depending on presence of `id`.
 */
async function save(visit) {
  if (visit && visit.id) {
    return updateVisit(visit.id, visit);
  }
  return createVisit(visit);
}

/**
 * Atomically persist recalculated estimated wait times (ETAs) across visits.
 */
async function updateVisitEtas(visitsWithEta) {
  if (!Array.isArray(visitsWithEta) || visitsWithEta.length === 0) {
    return [];
  }

  return prisma.$transaction(
    visitsWithEta.map((visit) =>
      prisma.patientVisit.update({
        where: { id: Number(visit.id) },
        data: {
          estimatedEta: Math.max(
            0,
            Math.round(Number(visit.estimatedEta ?? 0)),
          ),
        },
      }),
    ),
  );
}

/**
 * Retrieve all currently available doctors.
 */
async function findActiveDoctors() {
  return prisma.doctor.findMany({
    where: { isAvailable: true },
    orderBy: { id: "asc" },
  });
}

/**
 * Retrieve all doctors regardless of availability status.
 */
async function findAllDoctors() {
  return prisma.doctor.findMany({
    orderBy: { id: "asc" },
  });
}

/**
 * Retrieve a single doctor by ID.
 */
async function findDoctorById(id) {
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return null;
  }

  return prisma.doctor.findUnique({
    where: { id: numericId },
  });
}

/**
 * Persist an immutable AuditLog entry.
 */
async function createAuditLog(entry) {
  const serializedMetadata =
    entry.metadata === undefined || entry.metadata === null
      ? null
      : typeof entry.metadata === "string"
        ? entry.metadata
        : JSON.stringify(entry.metadata);

  return prisma.auditLog.create({
    data: {
      eventType: entry.eventType,
      visitId:
        entry.visitId !== undefined && entry.visitId !== null
          ? Number(entry.visitId)
          : null,
      message: String(entry.message),
      metadata: serializedMetadata,
    },
  });
}

/**
 * Retrieve recent AuditLog entries ordered newest-first.
 */
async function findAuditLogs(limit = 50) {
  const query = {
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  };
  if (limit !== undefined && limit !== null) {
    query.take = Number(limit);
  }
  return prisma.auditLog.findMany(query);
}

/**
 * Retrieve the singleton ClinicConfig record, initializing default SEVERITY if absent.
 */
async function getClinicConfig() {
  let config = await prisma.clinicConfig.findUnique({
    where: { id: 1 },
  });

  if (!config) {
    config = await prisma.clinicConfig.create({
      data: { id: 1, activeStrategy: "SEVERITY" },
    });
  }

  return config;
}

/**
 * Update the active queue prioritization strategy in ClinicConfig.
 */
async function updateActiveStrategy(strategy) {
  return prisma.clinicConfig.upsert({
    where: { id: 1 },
    update: { activeStrategy: strategy },
    create: { id: 1, activeStrategy: strategy },
  });
}

/**
 * Atomically reset the SQLite database back to the 15-patient demo seed baseline.
 */
async function resetDatabase() {
  return prisma.$transaction(async (tx) => {
    return seedDatabase(tx);
  });
}

/**
 * Gracefully close the underlying Prisma client connection.
 */
async function disconnect() {
  await prisma.$disconnect();
}

module.exports = {
  findAllVisits,
  findActiveVisits,
  findWaitingVisits,
  findVisitById,
  findById: findVisitById,
  createVisit,
  updateVisit,
  save,
  updateVisitEtas,
  findActiveDoctors,
  findAllDoctors,
  findDoctorById,
  createAuditLog,
  findAuditLogs,
  getClinicConfig,
  updateActiveStrategy,
  resetDatabase,
  disconnect,
};
