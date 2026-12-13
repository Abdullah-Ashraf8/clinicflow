const VALID_VISIT_TYPES = Object.freeze(["WALK_IN", "SCHEDULED", "EMERGENCY"]);
const VALID_BILLING_TIERS = Object.freeze(["CASH", "SYNDICATE", "INSURANCE"]);

const DEFAULT_BASE_FEES = Object.freeze({
  WALK_IN: 400,
  SCHEDULED: 350,
  EMERGENCY: 500,
});

const VISIT_TYPE_CONFIG = Object.freeze({
  EMERGENCY: {
    status: "TRIAGED",
    defaultSeverity: 5,
    lockSeverity: true,
  },
  WALK_IN: {
    status: "CHECKED_IN",
    defaultSeverity: 2,
    lockSeverity: false,
  },
  SCHEDULED: {
    status: "SCHEDULED",
    defaultSeverity: 2,
    lockSeverity: false,
  },
});

function createValidationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  error.statusCode = 400;
  return error;
}

class VisitFactory {
  /**
   * Instantiates a standardized patient visit data object based on visitType.
   *
   * @param {"WALK_IN" | "SCHEDULED" | "EMERGENCY"} type
   * @param {Object} [payload={}]
   * @returns {{
   *   patientName: string,
   *   nationalId: string,
   *   visitType: string,
   *   status: string,
   *   severity: number,
   *   billingTier: string,
   *   baseFee: number,
   *   discount: number,
   *   netPayable: number,
   *   doctorId: number | null
   * }}
   */
  static createVisit(type, payload = {}) {
    const data = payload && typeof payload === "object" ? payload : {};
    const rawType = type !== undefined && type !== null ? type : data.visitType;
    const visitType = String(rawType || "")
      .trim()
      .toUpperCase();

    if (!VALID_VISIT_TYPES.includes(visitType)) {
      throw createValidationError(
        `Invalid visitType "${rawType}". Expected one of: ${VALID_VISIT_TYPES.join(", ")}.`,
      );
    }

    const typeRules = VISIT_TYPE_CONFIG[visitType];

    // Resolve severity (1-5); EMERGENCY always enforces severity 5
    let severity;
    if (typeRules.lockSeverity) {
      severity = typeRules.defaultSeverity;
    } else if (
      data.severity !== undefined &&
      data.severity !== null &&
      data.severity !== ""
    ) {
      const parsedSeverity = Number(data.severity);
      if (
        !Number.isInteger(parsedSeverity) ||
        parsedSeverity < 1 ||
        parsedSeverity > 5
      ) {
        throw createValidationError(
          "Severity must be an integer between 1 and 5.",
        );
      }
      severity = parsedSeverity;
    } else {
      severity = typeRules.defaultSeverity;
    }

    // Resolve billing tier (defaults to CASH)
    const rawTier =
      data.billingTier !== undefined &&
      data.billingTier !== null &&
      data.billingTier !== ""
        ? String(data.billingTier).trim().toUpperCase()
        : "CASH";

    if (!VALID_BILLING_TIERS.includes(rawTier)) {
      throw createValidationError(
        `Invalid billingTier "${data.billingTier}". Expected one of: ${VALID_BILLING_TIERS.join(", ")}.`,
      );
    }

    // Resolve base consultation fee
    let baseFee;
    if (
      data.baseFee !== undefined &&
      data.baseFee !== null &&
      data.baseFee !== ""
    ) {
      baseFee = Number(data.baseFee);
      if (!Number.isFinite(baseFee) || baseFee < 0) {
        throw createValidationError("baseFee must be a non-negative number.");
      }
    } else {
      baseFee = DEFAULT_BASE_FEES[visitType];
    }

    // Resolve optional doctorId
    let doctorId = null;
    if (
      data.doctorId !== undefined &&
      data.doctorId !== null &&
      data.doctorId !== ""
    ) {
      const parsedDoctorId = Number(data.doctorId);
      if (!Number.isInteger(parsedDoctorId) || parsedDoctorId <= 0) {
        throw createValidationError("doctorId must be a positive integer.");
      }
      doctorId = parsedDoctorId;
    }

    const patientName =
      data.patientName !== undefined && String(data.patientName).trim() !== ""
        ? String(data.patientName).trim()
        : "Unregistered Patient";

    const nationalId =
      data.nationalId !== undefined && String(data.nationalId).trim() !== ""
        ? String(data.nationalId).trim()
        : "00000000000000";

    return {
      patientName,
      nationalId,
      visitType,
      status: typeRules.status,
      severity,
      billingTier: rawTier,
      baseFee,
      discount: 0,
      netPayable: baseFee,
      doctorId,
    };
  }
}

VisitFactory.VisitFactory = VisitFactory;
module.exports = VisitFactory;
