/**
 * ClinicFlow Frontend REST API Client
 * Encapsulates all HTTP communication with the Express backend.
 */
(function attachClinicApi(global) {
  "use strict";

  const API_BASE = "/api";

  async function request(path, options = {}) {
    const config = {
      method: options.method || "GET",
      headers: {
        Accept: "application/json",
        ...(options.headers || {}),
      },
    };

    if (options.body !== undefined) {
      config.headers["Content-Type"] = "application/json";
      config.body = JSON.stringify(options.body);
    }

    const response = await fetch(`${API_BASE}${path}`, config);
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json")
      ? await response.json()
      : null;

    if (!response.ok) {
      const errorMessage =
        (payload && (payload.error || payload.message)) ||
        `Request failed with status ${response.status}`;
      const error = new Error(errorMessage);
      error.status = response.status;
      error.code = payload && payload.code ? payload.code : "API_ERROR";
      throw error;
    }

    return payload;
  }

  function unwrap(data) {
    return data && typeof data === "object" && data.data
      ? data.data
      : data || {};
  }

  function extractStrategy(raw, fallback = null) {
    const obj = unwrap(raw);
    return (
      obj.activeStrategy ||
      obj.strategy ||
      obj.currentStrategy ||
      obj.config?.activeStrategy ||
      fallback
    );
  }

  async function getHealth() {
    return request("/health");
  }

  async function getQueue() {
    const raw = await request("/queue");
    const data = unwrap(raw);
    return {
      activeStrategy: extractStrategy(data, "SEVERITY"),
      visits: Array.isArray(data.visits) ? data.visits : [],
      doctors: Array.isArray(data.doctors) ? data.doctors : [],
    };
  }

  async function createVisit(visitPayload) {
    const raw = await request("/visits", {
      method: "POST",
      body: visitPayload,
    });
    const data = unwrap(raw);
    return {
      visit: data && data.visit ? data.visit : data,
    };
  }

  /**
   * Sends domain transition action ("ADVANCE" or "CANCEL") to PATCH /api/visits/:id/transition.
   */
  async function transitionVisit(visitId, action) {
    const normalizedAction = String(action || "").toUpperCase();
    const raw = await request(
      `/visits/${encodeURIComponent(visitId)}/transition`,
      {
        method: "PATCH",
        body: {
          action: normalizedAction,
          targetStatus: normalizedAction,
        },
      },
    );
    const data = unwrap(raw);
    return {
      visit: data && data.visit ? data.visit : null,
      billing: data && data.billing ? data.billing : null,
    };
  }

  async function switchStrategy(strategy) {
    const raw = await request("/config/strategy", {
      method: "PUT",
      body: { strategy },
    });
    const data = unwrap(raw);
    return {
      activeStrategy: extractStrategy(data, strategy),
      visits: Array.isArray(data.visits) ? data.visits : [],
    };
  }

  async function getAuditLogs(limit = 50) {
    const raw = await request(`/audit?limit=${encodeURIComponent(limit)}`);
    const data = unwrap(raw);
    const logs = Array.isArray(raw)
      ? raw
      : Array.isArray(data.logs)
        ? data.logs
        : [];
    return { logs };
  }

  async function getMetrics() {
    const raw = await request("/metrics");
    const unwrapped = unwrap(raw);
    const metrics =
      unwrapped && unwrapped.metrics ? unwrapped.metrics : unwrapped || {};
    const tierMap =
      metrics.revenueByTier ||
      metrics.revenueByBillingTier ||
      metrics.tierRevenue ||
      {};

    return {
      waitingCount: Number(metrics.waitingCount || 0),
      avgWaitMins: Number(metrics.avgWaitMins || 0),
      completedCount: Number(metrics.completedCount || 0),
      totalRevenue: Number(metrics.totalRevenue || 0),
      revenueByTier: {
        CASH: Number(tierMap.CASH ?? tierMap.cash ?? metrics.cashRevenue ?? 0),
        SYNDICATE: Number(
          tierMap.SYNDICATE ??
            tierMap.syndicate ??
            metrics.syndicateRevenue ??
            0,
        ),
        INSURANCE: Number(
          tierMap.INSURANCE ??
            tierMap.insurance ??
            metrics.insuranceRevenue ??
            0,
        ),
      },
      totalVisits:
        metrics.totalVisits !== undefined ? Number(metrics.totalVisits) : null,
      inConsultationCount:
        metrics.inConsultationCount !== undefined
          ? Number(metrics.inConsultationCount)
          : null,
      criticalCount:
        metrics.criticalCount !== undefined
          ? Number(metrics.criticalCount)
          : null,
    };
  }

  async function resetDemo() {
    const raw = await request("/admin/reset", {
      method: "POST",
    });
    const data = unwrap(raw);
    return {
      message: (data && data.message) || "Demo database reset",
      count: data && data.count !== undefined ? Number(data.count) : 15,
    };
  }

  global.ClinicAPI = {
    getHealth,
    getQueue,
    createVisit,
    transitionVisit,
    switchStrategy,
    getAuditLogs,
    getMetrics,
    resetDemo,
  };
})(window);
