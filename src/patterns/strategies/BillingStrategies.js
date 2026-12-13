/**
 * Strategy Pattern implementation for outpatient consultation tiered billing.
 *
 * Supported tiers:
 * - CASH: 100% net patient payable (0% discount, 0% insurer share).
 * - SYNDICATE: 30% syndicate discount, 70% net patient payable.
 * - INSURANCE: 80% insurer share, 20% patient co-pay.
 */

function createDomainValidationError(message) {
  const error = new Error(message);
  error.name = "DomainValidationError";
  error.statusCode = 400;
  return error;
}

function roundCurrency(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

function validateBaseFee(baseFee) {
  const numericFee = Number(baseFee);
  if (
    baseFee === null ||
    baseFee === undefined ||
    Number.isNaN(numericFee) ||
    numericFee < 0
  ) {
    throw createDomainValidationError(`Invalid baseFee: ${baseFee}`);
  }
  return roundCurrency(numericFee);
}

class BillingStrategy {
  constructor(tier) {
    this.tier = tier;
  }

  /**
   * Computes gross fee, discount, insurer share, and net patient payable.
   *
   * @param {number} _baseFee
   * @returns {{ baseFee: number, discount: number, insurerShare: number, netPayable: number }}
   */
  calculate(_baseFee) {
    throw new Error(
      "BillingStrategy.calculate() must be implemented by subclasses.",
    );
  }
}

class CashBillingStrategy extends BillingStrategy {
  constructor() {
    super("CASH");
  }

  calculate(baseFee) {
    const fee = validateBaseFee(baseFee);
    return {
      baseFee: fee,
      discount: 0,
      insurerShare: 0,
      netPayable: fee,
    };
  }
}

class SyndicateBillingStrategy extends BillingStrategy {
  constructor() {
    super("SYNDICATE");
  }

  calculate(baseFee) {
    const fee = validateBaseFee(baseFee);
    const discount = roundCurrency(fee * 0.3);
    const insurerShare = 0;
    const netPayable = roundCurrency(fee - discount);

    return {
      baseFee: fee,
      discount,
      insurerShare,
      netPayable,
    };
  }
}

class InsuranceBillingStrategy extends BillingStrategy {
  constructor() {
    super("INSURANCE");
  }

  calculate(baseFee) {
    const fee = validateBaseFee(baseFee);
    const discount = 0;
    const insurerShare = roundCurrency(fee * 0.8);
    const netPayable = roundCurrency(fee - insurerShare);

    return {
      baseFee: fee,
      discount,
      insurerShare,
      netPayable,
    };
  }
}

const BILLING_REGISTRY = Object.freeze({
  CASH: () => new CashBillingStrategy(),
  SYNDICATE: () => new SyndicateBillingStrategy(),
  INSURANCE: () => new InsuranceBillingStrategy(),
});

class BillingStrategies {
  static getStrategy(tier) {
    const key = String(tier || "")
      .toUpperCase()
      .trim();
    const factory = BILLING_REGISTRY[key];

    if (!factory) {
      throw createDomainValidationError(`Unknown billing tier: ${tier}`);
    }

    return factory();
  }
}

BillingStrategies.BillingStrategies = BillingStrategies;
BillingStrategies.BillingStrategy = BillingStrategy;
BillingStrategies.CashBillingStrategy = CashBillingStrategy;
BillingStrategies.SyndicateBillingStrategy = SyndicateBillingStrategy;
BillingStrategies.InsuranceBillingStrategy = InsuranceBillingStrategy;

module.exports = BillingStrategies;
