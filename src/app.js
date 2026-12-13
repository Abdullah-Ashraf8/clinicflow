const path = require("path");
const express = require("express");
const visitController = require("./controllers/visitController");

const app = express();

// Core middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "..", "public")));

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

// ClinicFlow REST API endpoints
app.get("/api/queue", visitController.getQueue);
app.post("/api/visits", visitController.createVisit);
app.patch("/api/visits/:id/transition", visitController.transitionVisit);
app.put("/api/config/strategy", visitController.switchStrategy);
app.get("/api/audit", visitController.getAuditLogs);
app.get("/api/metrics", visitController.getMetrics);
app.post("/api/admin/reset", visitController.resetDemo);

// Handle unknown API routes with structured JSON
app.use("/api", (req, res) => {
  res
    .status(404)
    .json({ error: `Endpoint not found: ${req.method} ${req.originalUrl}` });
});

// Centralized error-handling middleware
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({ error: "Invalid JSON payload" });
  }

  if (
    err.name === "DomainTransitionError" ||
    err.name === "DomainValidationError" ||
    err.name === "ValidationError"
  ) {
    return res.status(err.statusCode || 400).json({
      error: err.message || "Invalid domain operation",
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const message = err.message || "Internal server error";

  return res.status(statusCode).json({ error: message });
});

module.exports = app;
