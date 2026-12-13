const {
  visitService,
  DomainValidationError,
  DomainTransitionError,
} = require("../services/visitService");

function isClientDomainError(error) {
  return (
    error instanceof DomainValidationError ||
    error instanceof DomainTransitionError ||
    error?.statusCode === 400 ||
    error?.name === "DomainTransitionError" ||
    error?.name === "DomainValidationError" ||
    error?.name === "ValidationError"
  );
}

function handleError(res, error, next) {
  if (isClientDomainError(error)) {
    return res.status(400).json({
      error: error.message || "Invalid domain operation",
      code: error.name || "BAD_REQUEST",
    });
  }
  return next(error);
}

async function getQueue(req, res, next) {
  try {
    const result = await visitService.getQueue();
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, next);
  }
}

async function createVisit(req, res, next) {
  try {
    const result = await visitService.createVisit(req.body || {});
    return res.status(201).json(result);
  } catch (error) {
    return handleError(res, error, next);
  }
}

async function transitionVisit(req, res, next) {
  try {
    const { id } = req.params;
    const targetStatus =
      req.body?.targetStatus ??
      req.body?.status ??
      req.body?.targetState ??
      req.body?.nextState;
    const result = await visitService.transitionVisit(id, targetStatus);
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, next);
  }
}

async function switchStrategy(req, res, next) {
  try {
    const strategy = req.body?.strategy ?? req.body?.activeStrategy;
    const result = await visitService.switchStrategy(strategy);
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, next);
  }
}

async function getAuditLogs(req, res, next) {
  try {
    const result = await visitService.getAuditLogs(req.query?.limit);
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, next);
  }
}

async function getMetrics(req, res, next) {
  try {
    const metrics = await visitService.getMetrics();
    return res.status(200).json({ metrics });
  } catch (error) {
    return handleError(res, error, next);
  }
}

async function resetDemo(req, res, next) {
  try {
    const result = await visitService.resetDemo();
    return res.status(200).json(result);
  } catch (error) {
    return handleError(res, error, next);
  }
}

module.exports = {
  getQueue,
  createVisit,
  transitionVisit,
  switchStrategy,
  getAuditLogs,
  getMetrics,
  resetDemo,
};
