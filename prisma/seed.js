process.env.DATABASE_URL = process.env.DATABASE_URL || "file:./dev.db";

const { PrismaClient } = require("@prisma/client");

const BASE_TIME = new Date("2026-12-13T08:00:00.000Z");
const minsAfterStart = (minutes) =>
  new Date(BASE_TIME.getTime() + minutes * 60 * 1000);

const DOCTORS = [
  {
    id: 1,
    name: "Dr. Layla Mansour",
    specialty: "Internal Medicine",
    roomNumber: "Room 101",
    avgConsultMins: 15,
    isAvailable: true,
  },
  {
    id: 2,
    name: "Dr. Karim El-Sayed",
    specialty: "Emergency & Urgent Care",
    roomNumber: "Room 102",
    avgConsultMins: 10,
    isAvailable: true,
  },
  {
    id: 3,
    name: "Dr. Nadia Farouk",
    specialty: "Pediatrics",
    roomNumber: "Room 103",
    avgConsultMins: 15,
    isAvailable: true,
  },
  {
    id: 4,
    name: "Dr. Omar Haddad",
    specialty: "Cardiology",
    roomNumber: "Room 104",
    avgConsultMins: 20,
    isAvailable: true,
  },
];

const VISITS = [
  {
    id: 1,
    patientName: "Mahmoud El-Gamal",
    nationalId: "29403120104512",
    visitType: "WALK_IN",
    status: "COMPLETED",
    severity: 2,
    billingTier: "CASH",
    baseFee: 400,
    discount: 0,
    insurerShare: 0,
    netPayable: 400,
    estimatedEta: 0,
    doctorId: 1,
    createdAt: minsAfterStart(0),
  },
  {
    id: 2,
    patientName: "Heba Abdel-Nasser",
    nationalId: "29108240103389",
    visitType: "SCHEDULED",
    status: "COMPLETED",
    severity: 3,
    billingTier: "SYNDICATE",
    baseFee: 500,
    discount: 150,
    insurerShare: 0,
    netPayable: 350,
    estimatedEta: 0,
    doctorId: 4,
    createdAt: minsAfterStart(5),
  },
  {
    id: 3,
    patientName: "Tarek Mostafa",
    nationalId: "28811050107821",
    visitType: "EMERGENCY",
    status: "COMPLETED",
    severity: 5,
    billingTier: "INSURANCE",
    baseFee: 600,
    discount: 0,
    insurerShare: 480,
    netPayable: 120,
    estimatedEta: 0,
    doctorId: 2,
    createdAt: minsAfterStart(10),
  },
  {
    id: 4,
    patientName: "Rana Soliman",
    nationalId: "29705190102194",
    visitType: "SCHEDULED",
    status: "CANCELLED",
    severity: 1,
    billingTier: "CASH",
    baseFee: 350,
    discount: 0,
    insurerShare: 0,
    netPayable: 350,
    estimatedEta: 0,
    doctorId: 3,
    createdAt: minsAfterStart(15),
  },
  {
    id: 5,
    patientName: "Youssef Ibrahim",
    nationalId: "28502140106433",
    visitType: "EMERGENCY",
    status: "IN_CONSULTATION",
    severity: 5,
    billingTier: "SYNDICATE",
    baseFee: 550,
    discount: 0,
    insurerShare: 0,
    netPayable: 550,
    estimatedEta: 0,
    doctorId: 2,
    createdAt: minsAfterStart(20),
  },
  {
    id: 6,
    patientName: "Salma El-Masry",
    nationalId: "29309300105571",
    visitType: "SCHEDULED",
    status: "IN_CONSULTATION",
    severity: 3,
    billingTier: "INSURANCE",
    baseFee: 500,
    discount: 0,
    insurerShare: 0,
    netPayable: 500,
    estimatedEta: 0,
    doctorId: 1,
    createdAt: minsAfterStart(25),
  },
  {
    id: 7,
    patientName: "Khaled Abou-Zeid",
    nationalId: "27907110108914",
    visitType: "EMERGENCY",
    status: "TRIAGED",
    severity: 5,
    billingTier: "CASH",
    baseFee: 600,
    discount: 0,
    insurerShare: 0,
    netPayable: 600,
    estimatedEta: 5,
    doctorId: 2,
    createdAt: minsAfterStart(30),
  },
  {
    id: 8,
    patientName: "Mona Zaki",
    nationalId: "29004180104127",
    visitType: "WALK_IN",
    status: "TRIAGED",
    severity: 4,
    billingTier: "INSURANCE",
    baseFee: 450,
    discount: 0,
    insurerShare: 0,
    netPayable: 450,
    estimatedEta: 10,
    doctorId: 4,
    createdAt: minsAfterStart(35),
  },
  {
    id: 9,
    patientName: "Amr Diab-El-Din",
    nationalId: "29612030103948",
    visitType: "WALK_IN",
    status: "TRIAGED",
    severity: 3,
    billingTier: "SYNDICATE",
    baseFee: 400,
    discount: 0,
    insurerShare: 0,
    netPayable: 400,
    estimatedEta: 15,
    doctorId: 1,
    createdAt: minsAfterStart(40),
  },
  {
    id: 10,
    patientName: "Dina El-Sherbiny",
    nationalId: "29506220101765",
    visitType: "SCHEDULED",
    status: "TRIAGED",
    severity: 2,
    billingTier: "CASH",
    baseFee: 350,
    discount: 0,
    insurerShare: 0,
    netPayable: 350,
    estimatedEta: 25,
    doctorId: 3,
    createdAt: minsAfterStart(45),
  },
  {
    id: 11,
    patientName: "Mostafa Kamel",
    nationalId: "28701090109241",
    visitType: "WALK_IN",
    status: "CHECKED_IN",
    severity: 3,
    billingTier: "CASH",
    baseFee: 400,
    discount: 0,
    insurerShare: 0,
    netPayable: 400,
    estimatedEta: 20,
    doctorId: 4,
    createdAt: minsAfterStart(50),
  },
  {
    id: 12,
    patientName: "Nourhan Tamer",
    nationalId: "29903150106082",
    visitType: "WALK_IN",
    status: "CHECKED_IN",
    severity: 2,
    billingTier: "SYNDICATE",
    baseFee: 400,
    discount: 0,
    insurerShare: 0,
    netPayable: 400,
    estimatedEta: 30,
    doctorId: 1,
    createdAt: minsAfterStart(55),
  },
  {
    id: 13,
    patientName: "Ziad Hamdy",
    nationalId: "30107280102837",
    visitType: "WALK_IN",
    status: "CHECKED_IN",
    severity: 1,
    billingTier: "INSURANCE",
    baseFee: 350,
    discount: 0,
    insurerShare: 0,
    netPayable: 350,
    estimatedEta: 35,
    doctorId: 3,
    createdAt: minsAfterStart(60),
  },
  {
    id: 14,
    patientName: "Farida Shawky",
    nationalId: "29210110105190",
    visitType: "SCHEDULED",
    status: "SCHEDULED",
    severity: 2,
    billingTier: "SYNDICATE",
    baseFee: 450,
    discount: 0,
    insurerShare: 0,
    netPayable: 450,
    estimatedEta: 40,
    doctorId: 4,
    createdAt: minsAfterStart(65),
  },
  {
    id: 15,
    patientName: "Hassan El-Shafei",
    nationalId: "28904040107316",
    visitType: "SCHEDULED",
    status: "SCHEDULED",
    severity: 1,
    billingTier: "CASH",
    baseFee: 350,
    discount: 0,
    insurerShare: 0,
    netPayable: 350,
    estimatedEta: 45,
    doctorId: 3,
    createdAt: minsAfterStart(70),
  },
];

const INITIAL_AUDIT_LOGS = [
  {
    id: 1,
    eventType: "STRATEGY_SWITCHED",
    visitId: null,
    message: "Queue prioritization strategy initialized to SEVERITY",
    metadata: JSON.stringify({ activeStrategy: "SEVERITY" }),
    createdAt: minsAfterStart(0),
  },
  {
    id: 2,
    eventType: "STATE_CHANGED",
    visitId: 1,
    message:
      "Visit #1 (Mahmoud El-Gamal) transitioned to COMPLETED — Net payable: 400 EGP (CASH)",
    metadata: JSON.stringify({
      fromStatus: "IN_CONSULTATION",
      toStatus: "COMPLETED",
      netPayable: 400,
    }),
    createdAt: minsAfterStart(18),
  },
  {
    id: 3,
    eventType: "STATE_CHANGED",
    visitId: 2,
    message:
      "Visit #2 (Heba Abdel-Nasser) transitioned to COMPLETED — Net payable: 350 EGP (SYNDICATE)",
    metadata: JSON.stringify({
      fromStatus: "IN_CONSULTATION",
      toStatus: "COMPLETED",
      netPayable: 350,
    }),
    createdAt: minsAfterStart(24),
  },
  {
    id: 4,
    eventType: "STATE_CHANGED",
    visitId: 3,
    message:
      "Visit #3 (Tarek Mostafa) transitioned to COMPLETED — Net payable: 120 EGP (INSURANCE)",
    metadata: JSON.stringify({
      fromStatus: "IN_CONSULTATION",
      toStatus: "COMPLETED",
      netPayable: 120,
    }),
    createdAt: minsAfterStart(28),
  },
  {
    id: 5,
    eventType: "STATE_CHANGED",
    visitId: 4,
    message: "Visit #4 (Rana Soliman) transitioned from SCHEDULED to CANCELLED",
    metadata: JSON.stringify({
      fromStatus: "SCHEDULED",
      toStatus: "CANCELLED",
    }),
    createdAt: minsAfterStart(29),
  },
  {
    id: 6,
    eventType: "VISIT_CREATED",
    visitId: 7,
    message:
      "Emergency visit #7 (Khaled Abou-Zeid) registered in TRIAGED state at severity 5",
    metadata: JSON.stringify({
      visitType: "EMERGENCY",
      status: "TRIAGED",
      severity: 5,
    }),
    createdAt: minsAfterStart(30),
  },
];

const DEFAULT_CONFIG = {
  id: 1,
  activeStrategy: "SEVERITY",
};

async function seedDatabase(prisma) {
  await prisma.auditLog.deleteMany();
  await prisma.patientVisit.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.clinicConfig.deleteMany();

  await prisma.clinicConfig.create({
    data: DEFAULT_CONFIG,
  });

  for (const doctor of DOCTORS) {
    await prisma.doctor.create({ data: doctor });
  }

  for (const visit of VISITS) {
    await prisma.patientVisit.create({ data: visit });
  }

  for (const log of INITIAL_AUDIT_LOGS) {
    await prisma.auditLog.create({ data: log });
  }

  return {
    doctorsCount: DOCTORS.length,
    visitsCount: VISITS.length,
    auditLogsCount: INITIAL_AUDIT_LOGS.length,
    activeStrategy: DEFAULT_CONFIG.activeStrategy,
  };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedDatabase(prisma)
    .then((summary) => {
      console.log("ClinicFlow database seeded successfully:", summary);
    })
    .catch((err) => {
      console.error("Failed to seed ClinicFlow database:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = {
  seedDatabase,
  SEED_DATA: {
    DOCTORS,
    VISITS,
    INITIAL_AUDIT_LOGS,
    DEFAULT_CONFIG,
  },
};
