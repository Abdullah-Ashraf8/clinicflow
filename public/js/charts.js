/**
 * ClinicFlow Inline SVG Analytics Charts
 * Renders zero-dependency responsive inline SVG bar charts from REST API data.
 */
(function attachClinicCharts(global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  function createSvgElement(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([key, value]) => {
      el.setAttribute(key, String(value));
    });
    return el;
  }

  function formatEgp(amount) {
    return Number(amount || 0).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  }

  /**
   * Renders the inline SVG bar chart of revenue by billing tier (CASH, SYNDICATE, INSURANCE).
   */
  function renderRevenueByTierChart(containerEl, revenueByTier = {}) {
    if (!containerEl) return;

    const series = [
      {
        key: "CASH",
        label: "CASH",
        sublabel: "100% Standard",
        value: Number(revenueByTier.CASH || 0),
        color: "#0f766e",
      },
      {
        key: "SYNDICATE",
        label: "SYNDICATE",
        sublabel: "30% Discount",
        value: Number(revenueByTier.SYNDICATE || 0),
        color: "#4f46e5",
      },
      {
        key: "INSURANCE",
        label: "INSURANCE",
        sublabel: "20% Co-pay",
        value: Number(revenueByTier.INSURANCE || 0),
        color: "#0284c7",
      },
    ];

    const width = 460;
    const height = 210;
    const padLeft = 52;
    const padRight = 20;
    const padTop = 34;
    const padBottom = 42;
    const plotWidth = width - padLeft - padRight;
    const plotHeight = height - padTop - padBottom;

    const rawMax = Math.max(...series.map((item) => item.value), 0);
    const yMax = rawMax > 0 ? Math.ceil((rawMax * 1.15) / 100) * 100 : 1000;

    const svg = createSvgElement("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: "100%",
      height: "210",
      role: "img",
      "aria-label": "Revenue by Billing Tier Bar Chart",
    });
    svg.style.display = "block";

    const title = createSvgElement("text", {
      x: 4,
      y: 16,
      fill: "#0f172a",
      "font-size": "12",
      "font-weight": "700",
    });
    title.textContent = "Revenue by Billing Tier (EGP)";
    svg.appendChild(title);

    const ticks = 4;
    for (let i = 0; i <= ticks; i += 1) {
      const ratio = i / ticks;
      const y = padTop + plotHeight - ratio * plotHeight;
      const tickValue = Math.round(ratio * yMax);

      svg.appendChild(
        createSvgElement("line", {
          x1: padLeft,
          y1: y,
          x2: width - padRight,
          y2: y,
          stroke: i === 0 ? "#94a3b8" : "#e2e8f0",
          "stroke-width": i === 0 ? "1.5" : "1",
          "stroke-dasharray": i === 0 ? "none" : "3 3",
        }),
      );

      const label = createSvgElement("text", {
        x: padLeft - 8,
        y: y + 4,
        "text-anchor": "end",
        fill: "#64748b",
        "font-size": "10",
        "font-weight": "600",
      });
      label.textContent = formatEgp(tickValue);
      svg.appendChild(label);
    }

    const slotWidth = plotWidth / series.length;
    const barWidth = Math.min(64, slotWidth * 0.54);

    series.forEach((item, idx) => {
      const centerX = padLeft + slotWidth * idx + slotWidth / 2;
      const x = centerX - barWidth / 2;
      const computedHeight = (item.value / yMax) * plotHeight;
      const barHeight = item.value > 0 ? Math.max(computedHeight, 4) : 3;
      const y = padTop + plotHeight - barHeight;

      const rect = createSvgElement("rect", {
        x,
        y,
        width: barWidth,
        height: barHeight,
        rx: 5,
        fill: item.value > 0 ? item.color : "#cbd5e1",
      });

      const tooltip = createSvgElement("title");
      tooltip.textContent = `${item.label}: ${formatEgp(item.value)} EGP`;
      rect.appendChild(tooltip);
      svg.appendChild(rect);

      const valText = createSvgElement("text", {
        x: centerX,
        y: y - 6,
        "text-anchor": "middle",
        fill: "#0f172a",
        "font-size": "11",
        "font-weight": "700",
      });
      valText.textContent = `${formatEgp(item.value)} EGP`;
      svg.appendChild(valText);

      const tierText = createSvgElement("text", {
        x: centerX,
        y: padTop + plotHeight + 16,
        "text-anchor": "middle",
        fill: "#1e293b",
        "font-size": "10.5",
        "font-weight": "700",
      });
      tierText.textContent = item.label;
      svg.appendChild(tierText);

      const subText = createSvgElement("text", {
        x: centerX,
        y: padTop + plotHeight + 29,
        "text-anchor": "middle",
        fill: "#64748b",
        "font-size": "9.5",
      });
      subText.textContent = item.sublabel;
      svg.appendChild(subText);
    });

    containerEl.replaceChildren(svg);
  }

  /**
   * Renders an inline SVG bar chart of visit counts across lifecycle states.
   */
  function renderLifecycleChart(containerEl, visits = []) {
    if (!containerEl) return;

    const states = [
      { key: "SCHEDULED", label: "SCHED", color: "#4f46e5" },
      { key: "CHECKED_IN", label: "CHECK-IN", color: "#0284c7" },
      { key: "TRIAGED", label: "TRIAGED", color: "#d97706" },
      { key: "IN_CONSULTATION", label: "CONSULT", color: "#7e22ce" },
      { key: "COMPLETED", label: "DONE", color: "#15803d" },
      { key: "CANCELLED", label: "CANCEL", color: "#be123c" },
    ];

    const counts = states.map((s) => ({
      ...s,
      count: visits.filter((v) => v.status === s.key).length,
    }));

    const width = 460;
    const height = 210;
    const padLeft = 36;
    const padRight = 18;
    const padTop = 34;
    const padBottom = 38;
    const plotWidth = width - padLeft - padRight;
    const plotHeight = height - padTop - padBottom;

    const rawMax = Math.max(...counts.map((c) => c.count), 0);
    const yMax = Math.max(4, Math.ceil(rawMax * 1.2));

    const svg = createSvgElement("svg", {
      viewBox: `0 0 ${width} ${height}`,
      width: "100%",
      height: "210",
      role: "img",
      "aria-label": "Visit Lifecycle Distribution Bar Chart",
    });
    svg.style.display = "block";

    const title = createSvgElement("text", {
      x: 4,
      y: 16,
      fill: "#0f172a",
      "font-size": "12",
      "font-weight": "700",
    });
    title.textContent = "Visit Lifecycle Distribution";
    svg.appendChild(title);

    const ticks = 4;
    for (let i = 0; i <= ticks; i += 1) {
      const ratio = i / ticks;
      const y = padTop + plotHeight - ratio * plotHeight;
      const tickValue = Math.round(ratio * yMax);

      svg.appendChild(
        createSvgElement("line", {
          x1: padLeft,
          y1: y,
          x2: width - padRight,
          y2: y,
          stroke: i === 0 ? "#94a3b8" : "#e2e8f0",
          "stroke-width": i === 0 ? "1.5" : "1",
          "stroke-dasharray": i === 0 ? "none" : "3 3",
        }),
      );

      const label = createSvgElement("text", {
        x: padLeft - 7,
        y: y + 4,
        "text-anchor": "end",
        fill: "#64748b",
        "font-size": "10",
        "font-weight": "600",
      });
      label.textContent = String(tickValue);
      svg.appendChild(label);
    }

    const slotWidth = plotWidth / counts.length;
    const barWidth = Math.min(38, slotWidth * 0.56);

    counts.forEach((item, idx) => {
      const centerX = padLeft + slotWidth * idx + slotWidth / 2;
      const x = centerX - barWidth / 2;
      const computedHeight = (item.count / yMax) * plotHeight;
      const barHeight = item.count > 0 ? Math.max(computedHeight, 4) : 3;
      const y = padTop + plotHeight - barHeight;

      const rect = createSvgElement("rect", {
        x,
        y,
        width: barWidth,
        height: barHeight,
        rx: 4,
        fill: item.count > 0 ? item.color : "#cbd5e1",
      });

      const tooltip = createSvgElement("title");
      tooltip.textContent = `${item.key}: ${item.count}`;
      rect.appendChild(tooltip);
      svg.appendChild(rect);

      const valText = createSvgElement("text", {
        x: centerX,
        y: y - 6,
        "text-anchor": "middle",
        fill: "#0f172a",
        "font-size": "11",
        "font-weight": "700",
      });
      valText.textContent = String(item.count);
      svg.appendChild(valText);

      const stateText = createSvgElement("text", {
        x: centerX,
        y: padTop + plotHeight + 17,
        "text-anchor": "middle",
        fill: "#334155",
        "font-size": "9.5",
        "font-weight": "700",
      });
      stateText.textContent = item.label;
      svg.appendChild(stateText);
    });

    containerEl.replaceChildren(svg);
  }

  global.ClinicCharts = {
    renderRevenueByTierChart,
    renderLifecycleChart,
  };
})(window);
