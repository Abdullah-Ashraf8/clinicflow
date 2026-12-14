/**
 * ClinicFlow Interactive Dashboard Controller
 * Connects UI controls to ClinicAPI and ClinicCharts without page reloads.
 */
(function initClinicFlowApp(global) {
  "use strict";

  const WAITING_STATUSES = new Set(["SCHEDULED", "CHECKED_IN", "TRIAGED"]);

  const SEVERITY_LABELS = {
    1: "SEV 1 · Routine",
    2: "SEV 2 · Low",
    3: "SEV 3 · Moderate",
    4: "SEV 4 · High",
    5: "SEV 5 · Critical",
  };

  const BILLING_TIER_LABELS = {
    CASH: "CASH (100% Payable)",
    SYNDICATE: "SYNDICATE (30% Discount)",
    INSURANCE: "INSURANCE (20% Co-pay)",
  };

  const state = {
    activeStrategy: "SEVERITY",
    visits: [],
    doctors: [],
    metrics: {
      waitingCount: 0,
      avgWaitMins: 0,
      completedCount: 0,
      totalRevenue: 0,
      revenueByTier: { CASH: 0, SYNDICATE: 0, INSURANCE: 0 },
    },
    auditLogs: [],
    currentFilter: "ALL",
    collapsedGroups: {
      WAITING: false,
      IN_CONSULTATION: false,
      HISTORY: false,
    },
    billingReceiptsByVisitId: new Map(),
    toastTimerId: null,
  };

  const dom = {};

  function cacheDom() {
    dom.strategySelector = document.getElementById("strategy-selector");
    dom.activeStrategyBadge = document.getElementById("active-strategy-badge");
    dom.toggleAuditBtn = document.getElementById("toggle-audit-btn");
    dom.auditCountBadge = document.getElementById("audit-count-badge");
    dom.resetDemoBtn = document.getElementById("reset-demo-btn");
    dom.globalToast = document.getElementById("global-toast");

    if (dom.globalToast) {
      dom.globalToast.style.position = "fixed";
      dom.globalToast.style.top = "78px";
      dom.globalToast.style.right = "24px";
      dom.globalToast.style.zIndex = "9999";
      dom.globalToast.style.maxWidth = "440px";
      dom.globalToast.style.margin = "0";
      dom.globalToast.style.boxShadow = "0 10px 25px rgba(15, 23, 42, 0.18)";
    }

    // KPI Elements
    dom.kpiTotalVisits = document.getElementById("kpi-total-visits");
    dom.kpiWaitingCount = document.getElementById("kpi-waiting-count");
    dom.kpiInConsultation = document.getElementById("kpi-in-consultation");
    dom.kpiCompletedCount = document.getElementById("kpi-completed-count");
    dom.kpiCriticalCount = document.getElementById("kpi-critical-count");
    dom.kpiAvgWait = document.getElementById("kpi-avg-wait");
    dom.kpiTotalRevenue = document.getElementById("kpi-total-revenue");

    // Intake Form Elements
    dom.intakeForm = document.getElementById("intake-form");
    dom.patientNameInput = document.getElementById("patient-name");
    dom.nationalIdInput = document.getElementById("national-id");
    dom.visitTypeSelect = document.getElementById("visit-type");
    dom.triageSeveritySelect = document.getElementById("triage-severity");
    dom.billingTierSelect = document.getElementById("billing-tier");
    dom.doctorSelect = document.getElementById("doctor-select");
    dom.baseFeeInput = document.getElementById("base-fee");
    dom.intakeFeedback = document.getElementById("intake-feedback");
    dom.submitIntakeBtn = document.getElementById("submit-intake-btn");

    // Queue & Filter Elements
    dom.queueFilters = document.getElementById("queue-filters");
    dom.queueCardsGrid = document.getElementById("queue-cards-grid");

    // Charts Slots
    dom.statusChartSlot = document.getElementById("status-chart-slot");
    dom.severityChartSlot = document.getElementById("severity-chart-slot");

    // Audit Drawer Elements
    dom.auditDrawerBackdrop = document.getElementById("audit-drawer-backdrop");
    dom.auditDrawer = document.getElementById("audit-drawer");
    dom.closeAuditBtn = document.getElementById("close-audit-btn");
    dom.auditFeedList = document.getElementById("audit-feed-list");

    // Billing Modal Elements
    dom.billingModalBackdrop = document.getElementById(
      "billing-modal-backdrop",
    );
    dom.billingModal = document.getElementById("billing-modal");
    dom.closeBillingBtn = document.getElementById("close-billing-btn");
    dom.confirmBillingCloseBtn = document.getElementById(
      "confirm-billing-close-btn",
    );
    dom.billingModalSubtitle = document.getElementById(
      "billing-modal-subtitle",
    );
    dom.billingDetailTier = document.getElementById("billing-detail-tier");
    dom.billingDetailBase = document.getElementById("billing-detail-base");
    dom.billingDetailDiscount = document.getElementById(
      "billing-detail-discount",
    );
    dom.billingDetailInsurer = document.getElementById(
      "billing-detail-insurer",
    );
    dom.billingDetailNet = document.getElementById("billing-detail-net");
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMoney(amount) {
    return Number(amount || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatInteger(amount) {
    return Number(amount || 0).toLocaleString("en-US", {
      maximumFractionDigits: 0,
    });
  }

  function formatRelativeTime(isoString) {
    if (!isoString) return "Just now";
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) return String(isoString);

    const diffSeconds = Math.max(
      0,
      Math.floor((Date.now() - parsed.getTime()) / 1000),
    );
    if (diffSeconds < 10) return "Just now";
    if (diffSeconds < 60) return `${diffSeconds}s ago`;
    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    return parsed.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function showToast(message, type = "info") {
    if (!dom.globalToast) return;

    if (state.toastTimerId) {
      clearTimeout(state.toastTimerId);
      state.toastTimerId = null;
    }

    dom.globalToast.textContent = message;
    dom.globalToast.classList.toggle("error", type === "error");
    dom.globalToast.hidden = false;

    state.toastTimerId = setTimeout(() => {
      dom.globalToast.hidden = true;
      state.toastTimerId = null;
    }, 4500);
  }

  function setIntakeFeedback(message, isError = false) {
    if (!dom.intakeFeedback) return;
    dom.intakeFeedback.textContent = message;
    dom.intakeFeedback.classList.toggle("error", Boolean(isError));
  }

  function renderStrategyControls() {
    if (dom.strategySelector && state.activeStrategy) {
      dom.strategySelector.value = state.activeStrategy;
    }
    if (dom.activeStrategyBadge) {
      dom.activeStrategyBadge.textContent = state.activeStrategy;
    }
  }

  function renderDoctorOptions() {
    if (!dom.doctorSelect || state.doctors.length === 0) return;
    const previousValue = dom.doctorSelect.value;

    dom.doctorSelect.innerHTML = state.doctors
      .map(
        (doc) =>
          `<option value="${escapeHtml(doc.id)}">${escapeHtml(doc.name)}</option>`,
      )
      .join("");

    const stillExists = state.doctors.some(
      (doc) => String(doc.id) === String(previousValue),
    );
    if (stillExists) {
      dom.doctorSelect.value = previousValue;
    }
  }

  function renderKpis() {
    const visits = state.visits;
    const metrics = state.metrics;

    const totalVisits =
      metrics.totalVisits !== null ? metrics.totalVisits : visits.length;
    const waitingCount = metrics.waitingCount;
    const inConsultationCount =
      metrics.inConsultationCount !== null
        ? metrics.inConsultationCount
        : visits.filter((v) => v.status === "IN_CONSULTATION").length;
    const completedCount = metrics.completedCount;
    const criticalCount =
      metrics.criticalCount !== null
        ? metrics.criticalCount
        : visits.filter(
            (v) =>
              Number(v.severity) >= 4 &&
              v.status !== "COMPLETED" &&
              v.status !== "CANCELLED",
          ).length;

    if (dom.kpiTotalVisits)
      dom.kpiTotalVisits.textContent = String(totalVisits);
    if (dom.kpiWaitingCount)
      dom.kpiWaitingCount.textContent = String(waitingCount);
    if (dom.kpiInConsultation)
      dom.kpiInConsultation.textContent = String(inConsultationCount);
    if (dom.kpiCompletedCount)
      dom.kpiCompletedCount.textContent = String(completedCount);
    if (dom.kpiCriticalCount)
      dom.kpiCriticalCount.textContent = String(criticalCount);
    if (dom.kpiAvgWait)
      dom.kpiAvgWait.textContent = `${Math.round(metrics.avgWaitMins)}m`;
    if (dom.kpiTotalRevenue)
      dom.kpiTotalRevenue.textContent = `${formatInteger(metrics.totalRevenue)} EGP`;
  }

  function getDoctorNameById(doctorId) {
    const doctor = state.doctors.find((d) => Number(d.id) === Number(doctorId));
    return doctor ? doctor.name : `Doctor #${doctorId || 1}`;
  }

  function compareArrival(a, b) {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (timeA !== timeB) return timeA - timeB;
    return Number(a.id) - Number(b.id);
  }

  function sortWaitingByStrategy(waitingVisits, strategy) {
    const list = [...waitingVisits];

    if (strategy === "FIFO") {
      return list.sort(compareArrival);
    }

    if (strategy === "FAST_TRACK") {
      return list.sort((a, b) => {
        const aEmergency =
          a.visitType === "EMERGENCY" || Number(a.severity) === 5 ? 1 : 0;
        const bEmergency =
          b.visitType === "EMERGENCY" || Number(b.severity) === 5 ? 1 : 0;
        if (bEmergency !== aEmergency) return bEmergency - aEmergency;

        const aQuick =
          a.visitType === "WALK_IN" && Number(a.severity) <= 2 ? 1 : 0;
        const bQuick =
          b.visitType === "WALK_IN" && Number(b.severity) <= 2 ? 1 : 0;
        if (bQuick !== aQuick) return bQuick - aQuick;

        const sevDiff = Number(b.severity || 0) - Number(a.severity || 0);
        if (sevDiff !== 0) return sevDiff;

        return compareArrival(a, b);
      });
    }

    return list.sort((a, b) => {
      const sevDiff = Number(b.severity || 0) - Number(a.severity || 0);
      if (sevDiff !== 0) return sevDiff;
      return compareArrival(a, b);
    });
  }

  function buildCardActionsHtml(visit) {
    const id = escapeHtml(visit.id);
    const tier = escapeHtml(visit.billingTier || "CASH");

    switch (visit.status) {
      case "SCHEDULED":
        return `
          <button type="button" class="btn btn-sm btn-primary" data-action="transition" data-transition-action="ADVANCE" data-visit-id="${id}">Check In</button>
          <button type="button" class="btn btn-sm btn-danger-ghost" data-action="transition" data-transition-action="CANCEL" data-visit-id="${id}">Cancel</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="billing" data-visit-id="${id}">Billing (${tier})</button>
        `;
      case "CHECKED_IN":
        return `
          <button type="button" class="btn btn-sm btn-primary" data-action="transition" data-transition-action="ADVANCE" data-visit-id="${id}">Triage</button>
          <button type="button" class="btn btn-sm btn-danger-ghost" data-action="transition" data-transition-action="CANCEL" data-visit-id="${id}">Cancel</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="billing" data-visit-id="${id}">Billing (${tier})</button>
        `;
      case "TRIAGED":
        return `
          <button type="button" class="btn btn-sm btn-primary" data-action="transition" data-transition-action="ADVANCE" data-visit-id="${id}">Start Consult</button>
          <button type="button" class="btn btn-sm btn-danger-ghost" data-action="transition" data-transition-action="CANCEL" data-visit-id="${id}">Cancel</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="billing" data-visit-id="${id}">Billing (${tier})</button>
        `;
      case "IN_CONSULTATION":
        return `
          <button type="button" class="btn btn-sm btn-primary" data-action="transition" data-transition-action="ADVANCE" data-completing="true" data-visit-id="${id}">Complete Visit</button>
          <button type="button" class="btn btn-sm btn-danger-ghost" data-action="transition" data-transition-action="CANCEL" data-visit-id="${id}">Cancel</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="billing" data-visit-id="${id}">Billing (${tier})</button>
        `;
      case "COMPLETED":
        return `
          <button type="button" class="btn btn-sm btn-ghost" data-action="billing" data-visit-id="${id}">View Receipt (${tier})</button>
        `;
      case "CANCELLED":
      default:
        return `
          <button type="button" class="btn btn-sm btn-ghost" data-action="billing" data-visit-id="${id}">Billing Summary</button>
        `;
    }
  }

  function renderVisitCardHtml(visit, waitingRank = null) {
    const isWaiting = WAITING_STATUSES.has(visit.status);
    const severity = Math.min(5, Math.max(1, Number(visit.severity || 2)));
    const severityLabel = SEVERITY_LABELS[severity] || `SEV ${severity}`;
    const doctorName =
      (visit.doctor && visit.doctor.name) || getDoctorNameById(visit.doctorId);

    let subtitleText = "";
    if (isWaiting) {
      const eta =
        visit.estimatedEta !== undefined && visit.estimatedEta !== null
          ? `${visit.estimatedEta} min`
          : "0 min";
      subtitleText = `Est. Wait: ${eta} · Net Payable: ${formatMoney(visit.netPayable ?? visit.baseFee)} EGP`;
    } else if (visit.status === "IN_CONSULTATION") {
      subtitleText = `In Exam Room · Net Payable: ${formatMoney(visit.netPayable ?? visit.baseFee)} EGP`;
    } else if (visit.status === "COMPLETED") {
      subtitleText = `Discharged · Paid: ${formatMoney(visit.netPayable ?? visit.baseFee)} EGP`;
    } else {
      subtitleText = "Visit cancelled prior to consultation";
    }

    const rankHtml =
      isWaiting && waitingRank !== null
        ? `<span class="queue-rank">#${waitingRank}</span>`
        : "";

    return `
      <article class="visit-card severity-${severity}" data-visit-id="${escapeHtml(visit.id)}" data-status="${escapeHtml(visit.status)}">
        <div class="card-top">
          <div class="ticket-group">
            ${rankHtml}
            <span class="ticket-id">VISIT-${escapeHtml(visit.id)}</span>
            <span class="visit-type-tag">${escapeHtml(visit.visitType)}</span>
          </div>
          <span class="badge badge-severity-${severity}">${escapeHtml(severityLabel)}</span>
        </div>
        <div class="card-body">
          <h3 class="patient-name">
            ${escapeHtml(visit.patientName)}
            <span class="patient-nid">· NID ${escapeHtml(visit.nationalId)}</span>
          </h3>
          <p class="patient-eta">${escapeHtml(subtitleText)}</p>
        </div>
        <div class="card-meta">
          <span class="badge badge-state-${escapeHtml(visit.status)}">${escapeHtml(visit.status)}</span>
          <span class="doctor-tag">${escapeHtml(doctorName)}</span>
        </div>
        <div class="card-actions">
          ${buildCardActionsHtml(visit)}
        </div>
      </article>
    `;
  }

  function buildCollapsibleSectionHtml({
    groupKey,
    title,
    countText,
    cardsHtml,
  }) {
    const isCollapsed = Boolean(state.collapsedGroups[groupKey]);
    return `
      <button
        type="button"
        class="queue-group-header ${isCollapsed ? "is-collapsed" : ""}"
        data-toggle-group="${escapeHtml(groupKey)}"
        aria-expanded="${!isCollapsed}"
      >
        <span class="queue-group-left">
          <svg
            class="queue-group-chevron"
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M5 7.5L10 12.5L15 7.5"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span class="queue-group-title">${escapeHtml(title)}</span>
        </span>
        <span class="queue-group-count">${escapeHtml(countText)}</span>
      </button>
      ${isCollapsed ? "" : cardsHtml}
    `;
  }

  function renderQueueCards() {
    if (!dom.queueCardsGrid) return;

    const waitingVisits = sortWaitingByStrategy(
      state.visits.filter((v) => WAITING_STATUSES.has(v.status)),
      state.activeStrategy,
    );
    const inConsultVisits = state.visits.filter(
      (v) => v.status === "IN_CONSULTATION",
    );
    const completedVisits = state.visits.filter(
      (v) => v.status === "COMPLETED",
    );
    const cancelledVisits = state.visits.filter(
      (v) => v.status === "CANCELLED",
    );

    const filter = state.currentFilter;

    if (filter === "ALL") {
      if (state.visits.length === 0) {
        dom.queueCardsGrid.innerHTML = `
          <div class="visit-card severity-1">
            <div class="card-body">
              <h3 class="patient-name">No patient visits recorded</h3>
              <p class="patient-eta">Register a new patient visit on the left to begin.</p>
            </div>
          </div>
        `;
        return;
      }

      const sections = [];

      if (waitingVisits.length > 0) {
        sections.push(
          buildCollapsibleSectionHtml({
            groupKey: "WAITING",
            title: `Waiting Room Queue (${state.activeStrategy})`,
            countText: `${waitingVisits.length} waiting`,
            cardsHtml: waitingVisits
              .map((v, idx) => renderVisitCardHtml(v, idx + 1))
              .join(""),
          }),
        );
      }

      if (inConsultVisits.length > 0) {
        sections.push(
          buildCollapsibleSectionHtml({
            groupKey: "IN_CONSULTATION",
            title: "Active Exam Rooms",
            countText: `${inConsultVisits.length} in consultation`,
            cardsHtml: inConsultVisits
              .map((v) => renderVisitCardHtml(v))
              .join(""),
          }),
        );
      }

      const historyVisits = [...completedVisits, ...cancelledVisits];
      if (historyVisits.length > 0) {
        sections.push(
          buildCollapsibleSectionHtml({
            groupKey: "HISTORY",
            title: "Discharged & Cancelled History",
            countText: `${historyVisits.length} archived`,
            cardsHtml: historyVisits
              .map((v) => renderVisitCardHtml(v))
              .join(""),
          }),
        );
      }

      dom.queueCardsGrid.innerHTML = sections.join("");
      return;
    }

    let targetList = [];
    if (filter === "WAITING") targetList = waitingVisits;
    else if (filter === "IN_CONSULTATION") targetList = inConsultVisits;
    else if (filter === "COMPLETED") targetList = completedVisits;
    else if (filter === "CANCELLED") targetList = cancelledVisits;

    if (targetList.length === 0) {
      dom.queueCardsGrid.innerHTML = `
        <div class="visit-card severity-1">
          <div class="card-body">
            <h3 class="patient-name">No patient visits in this view</h3>
            <p class="patient-eta">Switch status filter tabs or register a new patient visit.</p>
          </div>
        </div>
      `;
      return;
    }

    dom.queueCardsGrid.innerHTML = targetList
      .map((visit, idx) =>
        renderVisitCardHtml(visit, filter === "WAITING" ? idx + 1 : null),
      )
      .join("");
  }

  function resolveRevenueByTierForChart() {
    const apiBreakdown = state.metrics.revenueByTier || {
      CASH: 0,
      SYNDICATE: 0,
      INSURANCE: 0,
    };
    const apiSum =
      Number(apiBreakdown.CASH || 0) +
      Number(apiBreakdown.SYNDICATE || 0) +
      Number(apiBreakdown.INSURANCE || 0);

    if (apiSum > 0 || Number(state.metrics.totalRevenue || 0) <= 0) {
      return apiBreakdown;
    }

    const totals = { CASH: 0, SYNDICATE: 0, INSURANCE: 0 };
    const completedVisits = state.visits.filter(
      (v) => v.status === "COMPLETED",
    );
    const completedSum = completedVisits.reduce(
      (acc, v) => acc + Number(v.netPayable ?? v.baseFee ?? 0),
      0,
    );

    const sourceVisits =
      Math.abs(completedSum - Number(state.metrics.totalRevenue)) < 1
        ? completedVisits
        : state.visits.filter((v) => v.status !== "CANCELLED");

    sourceVisits.forEach((v) => {
      const tier = String(v.billingTier || "CASH").toUpperCase();
      if (Object.prototype.hasOwnProperty.call(totals, tier)) {
        totals[tier] += Number(v.netPayable ?? v.baseFee ?? 0);
      }
    });

    return totals;
  }

  function renderCharts() {
    if (!global.ClinicCharts) return;

    global.ClinicCharts.renderRevenueByTierChart(
      dom.statusChartSlot,
      resolveRevenueByTierForChart(),
    );
    global.ClinicCharts.renderLifecycleChart(
      dom.severityChartSlot,
      state.visits,
    );
  }

  function renderAuditFeed() {
    if (dom.auditCountBadge) {
      dom.auditCountBadge.textContent = String(state.auditLogs.length);
    }

    if (!dom.auditFeedList) return;

    if (state.auditLogs.length === 0) {
      dom.auditFeedList.innerHTML = `
        <div class="audit-item">
          <p class="audit-message">No audit events recorded yet.</p>
        </div>
      `;
      return;
    }

    dom.auditFeedList.innerHTML = state.auditLogs
      .map((log) => {
        const eventType = log.eventType || log.action || "DOMAIN_EVENT";
        const message = log.message || log.details || "System state updated.";
        const timeText = formatRelativeTime(log.createdAt);

        return `
          <div class="audit-item">
            <div class="audit-item-header">
              <span class="audit-event-tag">${escapeHtml(eventType)}</span>
              <time class="audit-time">${escapeHtml(timeText)}</time>
            </div>
            <p class="audit-message">${escapeHtml(message)}</p>
          </div>
        `;
      })
      .join("");
  }

  function renderAll() {
    renderStrategyControls();
    renderDoctorOptions();
    renderKpis();
    renderQueueCards();
    renderCharts();
    renderAuditFeed();
  }

  async function refreshAll(preserveStrategy = null) {
    const [queueData, metricsData, auditData] = await Promise.all([
      global.ClinicAPI.getQueue(),
      global.ClinicAPI.getMetrics(),
      global.ClinicAPI.getAuditLogs(50),
    ]);

    state.activeStrategy = preserveStrategy || queueData.activeStrategy;
    state.visits = queueData.visits;
    state.doctors = queueData.doctors;
    state.metrics = metricsData;
    state.auditLogs = auditData.logs;

    renderAll();
  }

  function openAuditDrawer() {
    if (!dom.auditDrawer || !dom.auditDrawerBackdrop) return;
    dom.auditDrawerBackdrop.hidden = false;
    dom.auditDrawer.hidden = false;
    if (dom.toggleAuditBtn) {
      dom.toggleAuditBtn.setAttribute("aria-expanded", "true");
    }
    global.ClinicAPI.getAuditLogs(50)
      .then((auditData) => {
        state.auditLogs = auditData.logs;
        renderAuditFeed();
      })
      .catch((err) => {
        showToast(err.message || "Failed to load audit logs", "error");
      });
  }

  function closeAuditDrawer() {
    if (!dom.auditDrawer || !dom.auditDrawerBackdrop) return;
    dom.auditDrawer.hidden = true;
    dom.auditDrawerBackdrop.hidden = true;
    if (dom.toggleAuditBtn) {
      dom.toggleAuditBtn.setAttribute("aria-expanded", "false");
    }
  }

  function openBillingModal(visit, explicitBilling = null) {
    if (!dom.billingModal || !dom.billingModalBackdrop || !visit) return;

    const cached =
      explicitBilling || state.billingReceiptsByVisitId.get(Number(visit.id));
    const baseFee = Number(cached?.baseFee ?? visit.baseFee ?? 0);
    const netPayable = Number(
      cached?.netPayable ?? visit.netPayable ?? baseFee,
    );
    const tier = visit.billingTier || "CASH";

    let discount = Number(cached?.discount ?? visit.discount ?? 0);
    let insurerShare = Number(cached?.insurerShare ?? visit.insurerShare ?? 0);

    if (
      !cached &&
      discount === 0 &&
      insurerShare === 0 &&
      netPayable < baseFee
    ) {
      const diff = Math.max(0, baseFee - netPayable);
      if (tier === "INSURANCE") {
        insurerShare = diff;
      } else {
        discount = diff;
      }
    }

    const tierLabel = BILLING_TIER_LABELS[tier] || tier;

    if (dom.billingModalSubtitle) {
      dom.billingModalSubtitle.textContent = `Visit #${visit.id} · ${visit.patientName}`;
    }
    if (dom.billingDetailTier) {
      dom.billingDetailTier.textContent = tierLabel;
    }
    if (dom.billingDetailBase) {
      dom.billingDetailBase.textContent = `${formatMoney(baseFee)} EGP`;
    }
    if (dom.billingDetailDiscount) {
      dom.billingDetailDiscount.textContent =
        discount > 0 ? `-${formatMoney(discount)} EGP` : "0.00 EGP";
    }
    if (dom.billingDetailInsurer) {
      dom.billingDetailInsurer.textContent =
        insurerShare > 0 ? `-${formatMoney(insurerShare)} EGP` : "0.00 EGP";
    }
    if (dom.billingDetailNet) {
      dom.billingDetailNet.textContent = `${formatMoney(netPayable)} EGP`;
    }

    dom.billingModalBackdrop.hidden = false;
    dom.billingModal.hidden = false;
  }

  function closeBillingModal() {
    if (!dom.billingModal || !dom.billingModalBackdrop) return;
    dom.billingModal.hidden = true;
    dom.billingModalBackdrop.hidden = true;
  }

  async function handleIntakeSubmit(event) {
    event.preventDefault();
    setIntakeFeedback("");

    const patientName = dom.patientNameInput.value.trim();
    const nationalId = dom.nationalIdInput.value.trim();
    const visitType = dom.visitTypeSelect.value;
    const severity = Number(dom.triageSeveritySelect.value || 2);
    const billingTier = dom.billingTierSelect.value;
    const doctorId = Number(dom.doctorSelect.value || 1);
    const baseFee = Number(dom.baseFeeInput.value || 400);

    if (!patientName || !nationalId) {
      const msg = "Patient full name and National ID are required.";
      setIntakeFeedback(msg, true);
      showToast(msg, "error");
      return;
    }

    dom.submitIntakeBtn.disabled = true;
    dom.submitIntakeBtn.textContent = "Registering...";

    try {
      const { visit } = await global.ClinicAPI.createVisit({
        patientName,
        nationalId,
        visitType,
        severity,
        billingTier,
        doctorId,
        baseFee,
      });

      dom.intakeForm.reset();
      dom.triageSeveritySelect.value = "2";
      dom.baseFeeInput.value = "400";
      renderDoctorOptions();

      const createdName = visit?.patientName || patientName;
      const createdStatus = visit?.status || "";
      const successMsg = `Registered ${createdName}${createdStatus ? ` (${createdStatus})` : ""}.`;
      setIntakeFeedback(successMsg, false);
      showToast(successMsg, "info");

      await refreshAll(state.activeStrategy);
    } catch (error) {
      const msg = error.message || "Failed to register patient visit.";
      setIntakeFeedback(msg, true);
      showToast(msg, "error");
    } finally {
      dom.submitIntakeBtn.disabled = false;
      dom.submitIntakeBtn.textContent = "Register Patient Visit";
    }
  }

  async function handleCardActionClick(event) {
    // Handle section header expand/collapse toggle
    const groupHeaderBtn = event.target.closest("[data-toggle-group]");
    if (groupHeaderBtn) {
      const groupKey = groupHeaderBtn.dataset.toggleGroup;
      if (
        groupKey &&
        Object.prototype.hasOwnProperty.call(state.collapsedGroups, groupKey)
      ) {
        state.collapsedGroups[groupKey] = !state.collapsedGroups[groupKey];
        renderQueueCards();
      }
      return;
    }

    const actionBtn = event.target.closest("[data-action]");
    if (!actionBtn) return;

    const action = actionBtn.dataset.action;
    const visitId = Number(actionBtn.dataset.visitId);
    const visit = state.visits.find((v) => Number(v.id) === visitId);

    if (action === "billing") {
      if (visit) openBillingModal(visit);
      return;
    }

    if (action === "transition") {
      const transitionAction = actionBtn.dataset.transitionAction || "ADVANCE";
      const isCompleting = actionBtn.dataset.completing === "true";
      actionBtn.disabled = true;

      try {
        const result = await global.ClinicAPI.transitionVisit(
          visitId,
          transitionAction,
        );
        const updatedVisit = result.visit || visit;

        if (result.billing && updatedVisit) {
          state.billingReceiptsByVisitId.set(
            Number(updatedVisit.id),
            result.billing,
          );
        }

        await refreshAll(state.activeStrategy);

        if (
          isCompleting ||
          (updatedVisit && updatedVisit.status === "COMPLETED")
        ) {
          const latestVisit =
            state.visits.find(
              (v) => Number(v.id) === Number(updatedVisit.id),
            ) || updatedVisit;
          openBillingModal(latestVisit, result.billing);
          showToast(
            `Visit #${latestVisit.id} completed and billing receipt generated.`,
            "info",
          );
        } else {
          showToast(
            `Visit #${visitId} transitioned to ${updatedVisit?.status || transitionAction}.`,
            "info",
          );
        }
      } catch (error) {
        actionBtn.disabled = false;
        showToast(
          error.message || `Illegal state transition (${transitionAction}).`,
          "error",
        );
      }
    }
  }

  async function handleStrategyChange(event) {
    const selectedStrategy = event.target.value;
    dom.strategySelector.disabled = true;

    try {
      const result = await global.ClinicAPI.switchStrategy(selectedStrategy);
      const active = result.activeStrategy || selectedStrategy;
      state.activeStrategy = active;

      await refreshAll(active);

      showToast(`Queue strategy switched to ${state.activeStrategy}.`, "info");
    } catch (error) {
      renderStrategyControls();
      showToast(error.message || "Unable to switch queue strategy.", "error");
    } finally {
      dom.strategySelector.disabled = false;
    }
  }

  async function handleResetDemo() {
    dom.resetDemoBtn.disabled = true;
    dom.resetDemoBtn.textContent = "Resetting...";

    try {
      const result = await global.ClinicAPI.resetDemo();
      state.billingReceiptsByVisitId.clear();
      state.currentFilter = "ALL";
      state.collapsedGroups = {
        WAITING: false,
        IN_CONSULTATION: false,
        HISTORY: false,
      };

      if (dom.queueFilters) {
        dom.queueFilters.querySelectorAll(".filter-tab").forEach((tab) => {
          tab.classList.toggle("active", tab.dataset.filter === "ALL");
        });
      }

      await refreshAll();
      showToast(`${result.message} (${result.count} visits restored).`, "info");
    } catch (error) {
      showToast(error.message || "Failed to reset demo database.", "error");
    } finally {
      dom.resetDemoBtn.disabled = false;
      dom.resetDemoBtn.textContent = "Reset Demo";
    }
  }

  function handleFilterTabClick(event) {
    const tab = event.target.closest(".filter-tab");
    if (!tab) return;

    state.currentFilter = tab.dataset.filter || "ALL";
    dom.queueFilters.querySelectorAll(".filter-tab").forEach((btn) => {
      btn.classList.toggle("active", btn === tab);
    });
    renderQueueCards();
  }

  function bindEvents() {
    if (dom.intakeForm) {
      dom.intakeForm.addEventListener("submit", handleIntakeSubmit);
    }

    if (dom.visitTypeSelect && dom.triageSeveritySelect) {
      dom.visitTypeSelect.addEventListener("change", () => {
        if (dom.visitTypeSelect.value === "EMERGENCY") {
          dom.triageSeveritySelect.value = "5";
        }
      });
    }

    if (dom.queueCardsGrid) {
      dom.queueCardsGrid.addEventListener("click", handleCardActionClick);
    }

    if (dom.queueFilters) {
      dom.queueFilters.addEventListener("click", handleFilterTabClick);
    }

    if (dom.strategySelector) {
      dom.strategySelector.addEventListener("change", handleStrategyChange);
    }

    if (dom.resetDemoBtn) {
      dom.resetDemoBtn.addEventListener("click", handleResetDemo);
    }

    if (dom.toggleAuditBtn) {
      dom.toggleAuditBtn.addEventListener("click", openAuditDrawer);
    }

    if (dom.closeAuditBtn) {
      dom.closeAuditBtn.addEventListener("click", closeAuditDrawer);
    }

    if (dom.auditDrawerBackdrop) {
      dom.auditDrawerBackdrop.addEventListener("click", closeAuditDrawer);
    }

    if (dom.closeBillingBtn) {
      dom.closeBillingBtn.addEventListener("click", closeBillingModal);
    }

    if (dom.confirmBillingCloseBtn) {
      dom.confirmBillingCloseBtn.addEventListener("click", closeBillingModal);
    }

    if (dom.billingModalBackdrop) {
      dom.billingModalBackdrop.addEventListener("click", closeBillingModal);
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeBillingModal();
        closeAuditDrawer();
      }
    });
  }

  async function bootstrap() {
    cacheDom();
    bindEvents();

    try {
      await refreshAll();
    } catch (error) {
      showToast(
        error.message || "Unable to connect to ClinicFlow API.",
        "error",
      );
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})(window);
