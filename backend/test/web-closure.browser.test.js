// WEB-CLOSURE-01 browser verification and visual evidence.
// Runs against a disposable Vite build (WC_BROWSER_DIST) with every API mocked in-process. Nothing reaches a database,
// Traccar, AWS, an email provider or a tracker. Map tiles are the public OpenStreetMap/Esri tiles already used by the
// application, cached in a persistent browser profile (WC_BROWSER_PROFILE) so repeated runs do not refetch them.
// Screenshots and motion frame sequences are written to WC_EVIDENCE when it is set.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const express = require("express");

const dist = process.env.WC_BROWSER_DIST;
const evidence = process.env.WC_EVIDENCE;
const only = new Set((process.env.WC_SCENARIOS || "").split(",").map(value => value.trim()).filter(Boolean));
const runs = name => !only.size || only.has(name);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Simulated fleet around Karachi. Vehicle 1 drives a loop with turns (east, north, west) so heading-up and marker
// rotation can be observed; vehicles 2-14 form dense groups for clustering; two are far away.
function simulatedFleet(tick) {
  const route = [[24.8605, 67.0010], [24.8605, 67.0150], [24.8720, 67.0150], [24.8720, 67.0010], [24.8605, 67.0010]];
  const legs = route.slice(1).map((point, index) => [route[index], point]);
  const step = (tick % 40) / 10; // 0..4 legs
  const legIndex = Math.min(3, Math.floor(step));
  const [[aLat, aLng], [bLat, bLng]] = legs[legIndex];
  const ratio = step - legIndex;
  const lead = { latitude: aLat + (bLat - aLat) * ratio, longitude: aLng + (bLng - aLng) * ratio };
  const course = [90, 0, 270, 180][legIndex];
  const vehicles = [{ id: "1", name: "Courier Van 07", registrationNumber: "KHI-0707", icon: "van", ...lead, course, speed: 24 }];
  for (let i = 0; i < 13; i++) {
    const group = i % 3;
    const base = [[24.8460, 67.0300], [24.9010, 67.0820], [24.8250, 67.0650]][group];
    vehicles.push({
      id: String(i + 2), name: ["Delivery Truck", "Sales Car", "Service Pickup"][group] + " " + (i + 2),
      registrationNumber: "KHI-" + String(1000 + i), icon: ["truck", "car", "pickup"][group],
      latitude: base[0] + (i % 4) * 0.0009 + Math.sin(tick / 3 + i) * 0.0003,
      longitude: base[1] + Math.floor(i / 4) * 0.0011 + Math.cos(tick / 3 + i) * 0.0003,
      course: (i * 47 + tick * 9) % 360, speed: i % 4 === 0 ? 0 : 12 + i, offline: i === 5,
    });
  }
  vehicles.push({ id: "20", name: "Hyderabad Bus 20", registrationNumber: "HYD-2020", icon: "bus", latitude: 25.3960, longitude: 68.3578, course: 45, speed: 30 });
  vehicles.push({ id: "21", name: "Port Tractor 21", registrationNumber: "KHI-2121", icon: "tractor", latitude: 24.8040, longitude: 66.9750, course: 0, speed: 0 });
  return vehicles;
}

test("WEB-CLOSURE-01 browser verification", { skip: !dist && "Requires WC_BROWSER_DIST (a disposable Vite build) and Chrome" }, async () => {
  const storageKey = "sna-fleet.auth";
  const token = () => ["fixture", Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url"), "fixture"].join(".");
  let profile = { id: "2", fullName: "Fixture Fleet Admin", customerType: "business", role: "tenant_admin", resellerSlug: null };
  let tick = 0;
  let frozen = false;
  const app = express();
  app.use(express.json());
  app.get("/api/users/me", (_req, res) => res.json(profile));
  app.get("/api/vehicles", (_req, res) => res.json(simulatedFleet(tick).map(vehicle => ({
    id: vehicle.id, name: vehicle.name, registrationNumber: vehicle.registrationNumber, make: "Fixture", model: "Simulated",
    status: "active", traccarDeviceId: String(500 + Number(vehicle.id)), gpsInstalledAt: "2026-12-01T00:00:00.000Z",
    gpsStatus: vehicle.offline ? "offline" : "online", groupId: null, groupName: null,
  }))));
  app.get("/api/vehicles/positions", (_req, res) => {
    if (!frozen) tick++;
    const now = Date.now();
    res.json(simulatedFleet(tick).map(vehicle => ({ vehicleId: vehicle.id, gpsInstalledAt: "2026-12-01T00:00:00.000Z", position: {
      deviceId: String(500 + Number(vehicle.id)), valid: true, latitude: vehicle.latitude, longitude: vehicle.longitude,
      speed: vehicle.offline ? 0 : vehicle.speed / 1.852, course: vehicle.course, fixTime: new Date(now - (vehicle.offline ? 3600000 : 0)).toISOString(),
      attributes: { motion: !vehicle.offline && vehicle.speed > 0, ignition: !vehicle.offline,
        ...(vehicle.id === "1" && { rssi: 21, batteryLevel: 92, battery: 4.06, power: 12.64, charge: true, sat: 10 }) },
      ...(vehicle.id === "1" && { altitude: 12.4 }),
    } })));
  });
  app.get("/api/vehicles/map-icons", (_req, res) => res.json({ catalog: [], limited: false,
    vehicles: simulatedFleet(tick).map(vehicle => ({ vehicleId: vehicle.id, category: null, override: null, suggested: vehicle.icon, icon: vehicle.icon })) }));
  app.get("/api/reports/vehicles/:id/recent-route", (_req, res) => res.json({ installation: "2026-12-01T00:00:00.000Z", points: [] }));
  // WC-02 journey: 23:50 PKT to 00:40 PKT (crosses the Karachi day boundary), fixes every 10 s, two stops of 3 and 6
  // minutes, and a 4-minute GPS gap recorded as a new segment.
  const journey = (() => {
    const start = Date.parse("2026-12-20T18:50:00.000Z");
    const points = [];
    let lat = 24.8605, lng = 67.0010, t = start, segment = 0;
    const drive = (seconds, dLat, dLng, course) => { for (let i = 0; i < seconds / 10; i++) { lat += dLat; lng += dLng; t += 10000; points.push({ latitude: +lat.toFixed(6), longitude: +lng.toFixed(6), time: new Date(t).toISOString(), speed: 14, course, segment }); } };
    const stop = seconds => { for (let i = 0; i < seconds / 30; i++) { t += 30000; points.push({ latitude: +lat.toFixed(6), longitude: +lng.toFixed(6), time: new Date(t).toISOString(), speed: 0, segment }); } };
    points.push({ latitude: lat, longitude: lng, time: new Date(t).toISOString(), speed: 0, segment });
    drive(600, 0, 0.00025, 90); stop(180); drive(480, 0.00025, 0, 0); t += 240000; segment = 1; drive(420, 0.0002, 0.0002, 45); stop(360); drive(600, 0, -0.00025, 270);
    return { start, end: t, points };
  })();
  // WC-09: stored monthly summaries (12 months); the customer may only pass from, to and vehicle ids.
  const summaryRequests = [];
  app.get("/api/reports/history-summary", (req, res) => { summaryRequests.push(req.query); res.json({
    rows: [{ vehicleId: "1", vehicle: "Courier Van 07", registration: "KHI-0707", month: "2026-12", trips: 42, distance: 612.4, partial: false,
      moving: 81000, stopped: 140000, maxSpeed: 88 },
    { vehicleId: "1", vehicle: "Courier Van 07", registration: "KHI-0707", month: "2026-02", trips: 1, distance: null, partial: true,
      moving: 3600, stopped: 900, maxSpeed: null }],
    range: { from: req.query.from, to: req.query.to, timezone: "Asia/Karachi" },
    retention: { detailDays: 30, summaryMonths: 12, earliestSummaryDay: "2025-12-21" } }); });
  app.get("/api/reports/vehicles", (_req, res) => res.json({ vehicles: [{ id: "1", name: "Courier Van 07", registration: "KHI-0707", historyAvailable: true }] }));
  app.get("/api/reports/trips/wc-trip", (_req, res) => res.json({
    trip: { id: "wc-trip", vehicleId: "1", vehicle: "Courier Van 07", gaps: 1, distance: 6.9, duration: (journey.end - journey.start) / 1000, maxSpeed: 26 },
    route: { sampled: false, pointCount: journey.points.length, points: journey.points } }));
  app.get("/api/reports/:type", (req, res) => res.json({ type: req.params.type, limit: 25, totalRows: 1, omitted: 0, zeroDurationIntervals: 0, trend: [],
    totals: { trips: 1, distance: 6.9, moving: 2100, stopped: 540, averageDistance: 6.9, averageDuration: 2640, maxSpeed: 26, activeVehicles: 1, idle: null, partialDistance: false },
    vehicles: [{ id: "1", name: "Courier Van 07", registration: "KHI-0707", historyAvailable: true }],
    rows: req.params.type === "trips" ? [{ vehicle: "Courier Van 07", vehicleId: "1", registration: "KHI-0707", historyAvailable: true, id: "wc-trip", day: "2026-12-20",
      start: new Date(journey.start).toISOString(), end: new Date(journey.end).toISOString(), startLocation: [24.8605, 67.001], endLocation: [24.87, 67.0],
      trips: 1, distance: 6.9, duration: (journey.end - journey.start) / 1000, averageSpeed: 9.4, maxSpeed: 26, gaps: 1 }] : [] }));
  // WC-03 unified operator workspace (Platform and Reseller), synthetic data only.
  const operatorProfiles = { platform: { id: "1", fullName: "Fixture Platform Admin", email: "platform@example.test", role: "super_admin" },
    reseller: { id: "3", full_name: "Fixture Dealer", display_name: "Fixture Dealer", slug: "fixture-dealer", status: "active" } };
  const operatorRequests = [];
  const historyRequests = [];
  const photo = (() => { const { PNG } = require("pngjs"); const png = new PNG({ width: 64, height: 40 });
    for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) { const i = (y * 64 + x) * 4; png.data[i] = 40 + x * 2; png.data[i + 1] = 90 + y * 2; png.data[i + 2] = 160; png.data[i + 3] = 255; }
    return PNG.sync.write(png); })();
  const workspaceTrip = { id: "a".repeat(64), vehicleId: "1", vehicle: "Courier Van 07", registration: "KHI-0707", gaps: 1, distance: 6.9,
    start: new Date(journey.start).toISOString(), end: new Date(journey.end).toISOString(), startLocation: [24.8605, 67.001], endLocation: [24.87, 67.0],
    duration: (journey.end - journey.start) / 1000, averageSpeed: 9.4, maxSpeed: 26 };
  for (const kind of ["platform", "reseller"]) {
    const base = `/api/${kind}/vehicles/:id`;
    app.get(`/api/${kind}/auth/me`, (_req, res) => res.json(operatorProfiles[kind]));
    app.use(`/api/${kind}/vehicles`, (req, _res, next) => { operatorRequests.push({ kind, method: req.method, path: req.path, auth: req.get("Authorization") ?? null }); next(); });
    app.get(base, (req, res) => res.json({ id: req.params.id, name: "Courier Van 07", registrationNumber: "KHI-0707", make: "Toyota", model: "Hiace", status: "active",
      archived: false, gpsInstalled: true, fleet: null, customer: { id: "8", name: "Fixture Logistics", customerType: "business" } }));
    app.get(base + "/image", (_req, res) => res.type("image/png").send(photo));
    app.get(base + "/position", (_req, res) => res.json({ reason: null, position: { latitude: 24.8605, longitude: 67.0150, speedKmh: 24, course: 90,
      fixTime: new Date().toISOString(), serverTime: new Date().toISOString(), altitude: 9,
      attributes: { rssi: -97, batteryLevel: 64, power: 13.1, ignition: true, sat: 8 } } }));
    app.get(base + "/map-icon", (req, res) => res.json({ vehicleId: req.params.id, category: null, override: null, suggested: "van", icon: "van" }));
    app.get(base + "/connectivity", (req, res) => res.json({ vehicleId: req.params.id, device: { id: "41", name: "Van tracker" }, sim: { simId: "7",
      maskedSimReference: "••••4821", operatorName: "Jazz", lifecycle: "active", planName: "Tracker 1 GB", expiresAt: "2027-01-15T19:00:00.000Z", daysRemaining: 25 } }));
    app.get(base + "/installation-history", (req, res) => res.json({ id: req.params.id, name: "Courier Van 07", archivedAt: null, installations: [
      { identifier: "356938035643809", installedAt: "2026-12-01T05:00:00.000Z", endedAt: null, status: "current", reason: null },
      { identifier: "356938035643700", installedAt: "2026-06-03T06:00:00.000Z", endedAt: "2026-12-01T04:30:00.000Z", status: "completed", reason: "device_replaced" }] }));
    app.get(base + "/alerts", (_req, res) => res.json({ items: [
      { id: "91", type: "overspeed", severity: "warning", message: "Courier Van 07 exceeded 80 km/h", occurredAt: "2026-12-20T19:05:00.000Z" },
      { id: "90", type: "geofence_exit", severity: "info", message: "Courier Van 07 left Depot", occurredAt: "2026-12-20T18:50:00.000Z" }] }));
    app.get(base + "/audit", (_req, res) => res.json({ items: [
      ...(kind === "platform" ? [{ source: "platform", action: "vehicle.history_viewed", at: "2026-12-21T05:10:00.000Z", actor: "Fixture Platform Admin" }] : []),
      { source: "reseller", action: "vehicle.image_replaced", at: "2026-12-21T04:00:00.000Z", actor: "Fixture Dealer" },
      { source: "gps", action: "installed", at: "2026-12-01T05:00:00.000Z", actor: "Reseller" }] }));
    app.get(base + "/history/trips/:tripId", (_req, res) => res.json({ trip: workspaceTrip, route: { sampled: false, pointCount: journey.points.length, points: journey.points } }));
    app.get(base + "/history/:type", (req, res) => res.json({ type: req.params.type, limit: 25, totalRows: 1, omitted: 0, zeroDurationIntervals: 0, trend: [], totals: {},
      vehicles: [{ id: "1", name: "Courier Van 07", registration: "KHI-0707", historyAvailable: true }],
      rows: req.params.type === "trips" ? [{ ...workspaceTrip, trips: 1, day: "2026-12-20" }]
        : [{ id: "s1", vehicleId: "1", vehicle: "Courier Van 07", start: "2026-12-20T19:00:00.000Z", end: "2026-12-20T19:03:00.000Z", duration: 180, startLocation: [24.8605, 67.016] }] }));
    app.get(base + "/gps-device", (_req, res) => res.json({ installed: { traccarDeviceId: "501", name: "Van tracker", identifier: "356938035643809", installedAt: "2026-12-01T05:00:00.000Z" },
      available: [{ traccarDeviceId: "502", name: "Spare tracker", identifier: "356938035643810" }], installedElsewhere: [] }));
    app.get(base + "/shares", (_req, res) => res.json({ items: [], canShare: true, limits: { minMinutes: 5, maxMinutes: 10080 } }));
    app.get(base + "/commands", (_req, res) => res.json({ mode: "simulated", permission: { allowed: false, reason: "customer_consent_required" }, items: [] }));
    app.get(base + "/diagnostics", (_req, res) => res.json({ provider: { name: "mock", simulated: true, available: true, label: "Simulated provider — synthetic data only" },
      device: { id: "41", identifier: "••••3809", name: "Van tracker", protocol: "gt06" }, limits: { maxDurationMinutes: 30, minRecords: 10, maxRecords: 500, retentionDays: 7 },
      retention: { rawPacketHours: 72, eventDays: 30, captureDays: 7, enforcement: "disabled", rawLogging: "disabled" }, history: { supported: true },
      captures: [], dependencies: ["A real provider integration is not implemented."] }));
    // WC-04: retained history from the real synthetic provider, with the approved windows (72 h payloads, 30 d events).
    app.get(base + "/diagnostics/history", (req, res) => {
      const syntheticProvider = require("../src/services/gps-diagnostics-mock");
      historyRequests.push({ kind, query: req.query });
      const now = Date.now(), from = Date.parse(req.query.from), to = Date.parse(req.query.to);
      const rawFrom = now - 72 * 3600000, eventFrom = now - 30 * 86400000;
      const page = syntheticProvider.history({ seed: 41, from, to, before: req.query.before ? Date.parse(req.query.before) : undefined,
        kinds: req.query.kind && req.query.kind !== "all" ? [req.query.kind] : null, direction: req.query.direction && req.query.direction !== "all" ? req.query.direction : null,
        limit: 100, rawFrom, eventFrom });
      res.json({ simulated: true, retention: { rawPacketHours: 72, eventDays: 30, captureDays: 7, enforcement: "disabled", rawLogging: "disabled" },
        availability: { provider: { name: "mock", simulated: true, available: true }, supported: true, installed: true, installedAt: "2026-11-01T00:00:00.000Z",
          requested: { from: req.query.from, to: req.query.to }, rawPackets: { hours: 72, retainedFrom: new Date(rawFrom).toISOString(), partial: from < rawFrom },
          events: { days: 30, retainedFrom: new Date(eventFrom).toISOString(), partial: from < eventFrom } },
        records: page.records, nextBefore: page.nextBefore ? new Date(page.nextBefore).toISOString() : null });
    });
  }
  // WC-07 email previews: the real template content and renderer, with a synthetic reseller brand. Nothing is sent.
  const { PREVIEWS } = require("../src/services/email-content");
  const { renderEmail } = require("../src/services/email-templates");
  const previewBrand = { name: "TrackNova Systems", primaryColor: "#184c76", supportEmail: "support@tracknova.example", supportPhone: "+92 21 0000 0000" };
  const previewRequests = [];
  app.get("/api/platform/ops/email", (_req, res) => res.json({
    status: { mode: "simulated", realDelivery: false, ready: true, rateLimitPerMinute: 30, simulatedMessages: 1, issues: [] },
    workflows: [["alert", "Alert notification", "An alert for a vehicle when the user turned email alerts on"],
      ["company_invitation", "Customer user invitation", "Platform, reseller or company administrator invites a user"],
      ["reseller_invitation", "Reseller administrator invitation", "Platform invites a reseller administrator"]].map(([key, label, trigger]) => ({ key, label, trigger,
      retries: "Up to 5 attempts with exponential back-off for temporary failures", deduplication: "One outbox row and a fixed Message-ID per notification",
      audit: key === "alert" ? "Delivery status on the outbox row" : "Queued and attempted deliveries are audited" })),
    outbox: { alert: { simulated: 1 } },
    simulated: [{ messageId: "<fixture@sna.example>", subject: "Speed alert: Courier Van 07", at: "2026-12-21T09:30:00.000Z", to: ["[redacted]"] }],
  }));
  app.get("/api/platform/resellers", (_req, res) => res.json({ items: [{ id: 8, display_name: "TrackNova Systems" }], total: 1 }));
  app.get("/api/platform/ops/email/previews/:kind", (req, res) => {
    previewRequests.push({ kind: req.params.kind, resellerId: req.query.resellerId ?? null, auth: req.get("Authorization") ?? null });
    if (!Object.hasOwn(PREVIEWS, req.params.kind)) return res.status(404).json({ message: "Unknown email template." });
    const message = PREVIEWS[req.params.kind](req.query.resellerId ? previewBrand.name : null);
    const rendered = renderEmail(message.template, req.query.resellerId ? previewBrand : {});
    res.json({ kind: req.params.kind, subject: message.subject, html: rendered.html, text: rendered.text, synthetic: true });
  });
  // Step 43.6 WC05_MIGRATION: MIG-03 redirection, MIG-05 outbound export and MIG-06 decommissioning (all mocked).
  const migrationRequests = [];
  let decommissioned = false;
  const spareDevice = () => ({ id: "31", uniqueId: "356938035640031", deviceName: "Spare tracker", manufacturer: "Concox", model: "GT06N",
    lifecycleStatus: decommissioned ? "retired" : "available", provisioningStatus: "provisioned", allocationReady: true, traccarDeviceId: "931",
    identifierVerified: true, simAssigned: false, gpsStatus: "offline", tenantId: null, tenantName: null, resellerName: null });
  const migrationFingerprint = "f".repeat(64);
  const plan = (kind, device) => ({ device: { id: device, identifier: "356938035640031", manufacturer: "Concox", model: "GT06N", lifecycleStatus: "available",
    provisioningStatus: "provisioned", providerLinked: true, customer: null }, direction: "inbound",
    destination: { kind: "sna", host: "gps.example.test", port: 5023, portSource: "sna_configuration" }, protocol: { value: "gt06", source: "observed_by_sna" },
    profile: null, method: "manual", remote: { available: false, reason: "No verified remote method exists for this model, and real device commands are not authorized." },
    steps: ["Confirm the tracker's manufacturer, model and identifier on the device label.", "Set the server address to gps.example.test and the port to 5023."],
    warnings: ["SNA has no verified profile for this model. Use the manufacturer's documentation for the exact setting or SMS syntax."], hardwareVerification: "pending" });
  app.use(["/api/platform/migration", "/api/reseller/migration", "/api/platform/devices/inventory/31"], (req, _res, next) => {
    migrationRequests.push({ path: req.baseUrl + req.path, method: req.method, query: req.query, body: req.body, auth: req.get("Authorization") ?? null }); next();
  });
  app.get("/api/platform/devices/inventory", (_req, res) => res.json({ data: [spareDevice()], pagination: { limit: 25, hasMore: false, total: 1 }, traccarAvailable: true }));
  app.get("/api/platform/devices/inventory/tenants", (_req, res) => res.json([]));
  app.get("/api/platform/devices/inventory/31", (_req, res) => res.json(spareDevice()));
  app.get("/api/platform/devices/inventory/31/provisioning", (_req, res) => res.json({ data: [] }));
  app.get("/api/platform/devices/inventory/31/history", (_req, res) => res.json({ data: [], nextCursor: null }));
  app.get("/api/platform/devices/inventory/31/immobilizer", (_req, res) => res.json({ compatibility: null }));
  app.get("/api/platform/devices/inventory/31/decommission", (_req, res) => res.json({
    device: { id: "31", identifier: "356938035640031", lifecycleStatus: decommissioned ? "retired" : "available" },
    dependencies: { vehicle: null, completedInstallations: 2, events: 9, sim: null, subscription: null, provisioningActive: false, lastProviderContact: "2026-12-01T08:00:00.000Z" },
    retained: ["Device record and identifier", "Device event history", "Completed installation intervals"], providerRecord: "The provider's device record is kept. SNA does not delete or change it.",
    decommissioned, decommission: decommissioned ? { at: "2026-12-22T10:00:00.000Z", by: "Fixture Platform Admin", reason: "Water damaged beyond repair", fromLifecycle: "available" } : null,
    canDecommission: !decommissioned, blockers: [], warnings: [], fingerprint: migrationFingerprint }));
  app.post("/api/platform/devices/inventory/31/decommission", (req, res) => {
    if (req.body?.fingerprint !== migrationFingerprint || req.body?.confirm !== true) return res.status(400).json({ message: "Preview the decommissioning first." });
    decommissioned = true; res.status(201).json({ replayed: false, deviceId: "31", lifecycleStatus: "retired" });
  });
  // D-22 tracked redirection operations (stateful mock of the revisioned lifecycle).
  const redirectOps = [];
  const opEvent = (action, status, detail) => ({ action, status, detail, at: new Date().toISOString(), by: "Fixture Dealer" });
  for (const kind of ["platform", "reseller"]) {
    app.get(`/api/${kind}/migration/devices/:id/redirection/operations`, (req, res) => res.json({ deviceId: req.params.id,
      operations: redirectOps.filter(row => row.deviceId === req.params.id).slice().reverse() }));
    app.post(`/api/${kind}/migration/devices/:id/redirection/operations`, (req, res) => {
      if (!/^[0-9a-f-]{36}$/.test(req.body?.idempotencyKey ?? "")) return res.status(400).json({ message: "A request key (UUID) is required." });
      const row = { id: String(redirectOps.length + 1), deviceId: req.params.id, direction: "inbound", method: "manual", destination: { host: "gps.example.test", port: 5023 },
        status: "pending", revision: 1, evidence: null, createdAt: new Date().toISOString(), completedAt: null, requestedBy: "Fixture Dealer", hardwareVerification: "pending",
        events: [opEvent("started", "pending", "Inbound to SNA at gps.example.test:5023")] };
      redirectOps.push(row); res.status(201).json({ replayed: false, operation: row });
    });
    app.post(`/api/${kind}/migration/redirection/operations/:op/:action`, (req, res) => {
      const row = redirectOps.find(item => item.id === req.params.op);
      if (!row) return res.status(404).json({ message: "Redirection operation not found." });
      if (req.body?.revision !== row.revision) return res.status(409).json({ message: "This operation changed. Reload it and try again." });
      if (req.params.action === "attempted" && row.status === "pending") { row.status = "attempted"; row.attemptedAt = req.body.attemptedAt; row.events.push(opEvent("attempted", "attempted", null)); }
      else if (req.params.action === "check" && row.status === "attempted") {
        row.status = "confirmed"; row.completedAt = new Date().toISOString(); row.evidence = { outcome: "confirmed_by_telemetry", checkedAt: row.completedAt };
        row.events.push(opEvent("checked", "confirmed", "confirmed_by_telemetry"), opEvent("confirmed", "confirmed", "Valid GPS telemetry received after the change."));
      } else return res.status(409).json({ message: "Not allowed in this state." });
      row.revision += 1; res.json(row);
    });
    app.get(`/api/${kind}/migration/devices/:id/redirection`, (req, res) => res.json(plan(kind, req.params.id)));
    app.get(`/api/${kind}/migration/devices/:id/redirection/evidence`, (req, res) => res.json({ deviceId: req.params.id, direction: "inbound", since: req.query.since,
      outcome: "confirmed_by_telemetry", stages: { commandAccepted: { state: "not_applicable" }, deviceAcknowledged: { state: "not_applicable" },
        serverConnection: { state: "observed", at: "2026-12-22T10:05:00.000Z" }, validTelemetry: { state: "observed", at: "2026-12-22T10:05:10.000Z" } }, note: null }));
  }
  app.get("/api/reseller/imports/jobs", (_req, res) => res.json({ catalog: { order: [], limits: { rows: 500, csvBytes: 262144, xlsxBytes: 1048576 }, entities: [] }, jobs: [] }));
  app.get("/api/reseller/customers", (_req, res) => res.json({ items: [{ id: 9, name: "Fixture Logistics", customer_type: "business", status: "active" }] }));
  app.get("/api/reseller/migration/outbound/preview", (req, res) => res.json({ customer: { id: String(req.query.tenantId), name: "Fixture Logistics" }, selection: "all",
    counts: { vehicles: 2, gps_devices: 1, sims: 0, sim_assignments: 0 },
    devices: [{ id: "41", identifier: "356938035643809", manufacturer: "Concox", model: "GT06N", vehicle: "KHI-0707", lifecycleStatus: "installed", provisioningStatus: "provisioned" }],
    excluded: [{ type: "vehicle", id: "5", label: "KHI-OLD", reason: "Archived vehicle" }, { type: "sim", id: "7", label: "Van SIM", reason: "SIM numbers stay masked for service providers (Decision 3). SNA Platform can export them." }],
    blocked: [], excludedFields: ["Passwords, invitation tokens and sessions", "Provider credentials, provider device IDs and server configuration"], files: ["vehicles", "gps_devices", "manifest"],
    sourceUnchanged: "Exporting changes nothing. Vehicles, trackers and SIMs stay allocated and active until a separate, authorized action.",
    redirection: "Redirect each tracker separately (Redirection Assistance). Exporting does not redirect anything.", fingerprint: migrationFingerprint }));
  app.get("/api/reseller/migration/outbound/export/:file", (req, res) => {
    if (req.query.fingerprint !== migrationFingerprint) return res.status(409).json({ message: "Preview again." });
    res.attachment(`outbound-fixture-${req.params.file}.csv`).type("text/csv").send("name,registration_number,make,model,gps_identifier\r\nCourier Van 07,KHI-0707,Toyota,Hiace,356938035643809\r\n");
  });
  app.use("/api", (_req, res) => res.json([]));
  app.use(express.static(dist));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profileDir = process.env.WC_BROWSER_PROFILE || fs.mkdtempSync(path.join(os.tmpdir(), "sna-wc-browser-"));
  const chrome = spawn(process.env.STEP42_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", [
    "--headless", "--no-sandbox", "--remote-debugging-port=0", "--user-data-dir=" + profileDir,
    "--no-proxy-server", "--hide-scrollbars", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  let ws;
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Chrome startup timed out")), 10000);
      chrome.stderr.on("data", buffer => {
        const match = buffer.toString().match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      chrome.on("error", reject);
    });
    const [page] = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(resolve => ws.addEventListener("open", resolve, { once: true }));
    let seq = 0;
    const pending = new Map();
    const pageErrors = [];
    ws.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.method === "Runtime.exceptionThrown") pageErrors.push(message.params.exceptionDetails?.exception?.description ?? "exception");
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    });
    const cdp = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => reject(Error(method + " timed out")), 15000);
      pending.set(id, message => { clearTimeout(timer); message.error ? reject(Error(method + ": " + message.error.message)) : resolve(message.result); });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const ev = async expression => {
      const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw Error("Evaluation failed: " + (result.exceptionDetails.exception?.description ?? expression));
      return result.result?.value;
    };
    const wait = async (label, expression, attempts = 160) => {
      for (let i = 0; i < attempts; i++) { if (await ev(expression)) return; await sleep(75); }
      throw Error(label + " timed out: " + JSON.stringify({ path: await ev("location.pathname"), body: await ev("document.body.innerText.slice(0,300)"), main: await ev("document.querySelector('main')?.innerText.slice(0,400) ?? null"), pageErrors }));
    };
    const shot = async (name, options = {}) => {
      if (!evidence) return;
      const { data } = await cdp("Page.captureScreenshot", { format: "png", ...options });
      fs.mkdirSync(evidence, { recursive: true });
      fs.writeFileSync(path.join(evidence, name + ".png"), Buffer.from(data, "base64"));
    };
    const viewport = (width, height, mobile = false) => cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    const theme = value => ev(`localStorage.setItem("sna-fleet.theme",${JSON.stringify(value)}); document.documentElement.dataset.theme=${JSON.stringify(value)}; true`);
    const go = route => cdp("Page.navigate", { url: origin + route });
    const click = selectorExpression => ev(`(()=>{const el=${selectorExpression}; if(!el) throw Error("missing element"); el.click(); return true;})()`);
    const button = text => `[...document.querySelectorAll("button")].find(b=>b.textContent.trim().startsWith(${JSON.stringify(text)}))`;
    const signIn = async (type, nextProfile) => {
      if (nextProfile) profile = nextProfile;
      await go("/login");
      await wait("login page", "!!document.querySelector('#email')");
      await ev(`sessionStorage.setItem(${JSON.stringify(storageKey)},${JSON.stringify(JSON.stringify({ type, token: token() }))}); true`);
    };
    // Records a short motion sequence with the DevTools screencast and writes the frames plus a contact sheet.
    const motion = async (name, durationMs, maxFrames = 12) => {
      if (!evidence) return 0;
      const frames = [];
      const listener = event => {
        const message = JSON.parse(event.data);
        if (message.method !== "Page.screencastFrame") return;
        frames.push(message.params.data);
        void cdp("Page.screencastFrameAck", { sessionId: message.params.sessionId }).catch(() => {});
      };
      ws.addEventListener("message", listener);
      await cdp("Page.startScreencast", { format: "png", everyNthFrame: 1 });
      await sleep(durationMs);
      await cdp("Page.stopScreencast");
      ws.removeEventListener("message", listener);
      const stepSize = Math.max(1, Math.floor(frames.length / maxFrames));
      const chosen = frames.filter((_frame, index) => index % stepSize === 0).slice(0, maxFrames);
      const dir = path.join(evidence, name + "-frames");
      fs.mkdirSync(dir, { recursive: true });
      chosen.forEach((frame, index) => fs.writeFileSync(path.join(dir, String(index).padStart(2, "0") + ".png"), Buffer.from(frame, "base64")));
      return frames.length;
    };
    await cdp("Runtime.enable");
    await cdp("Page.enable");

    if (runs("WC01_MAP")) {
      await viewport(1440, 900);
      await signIn("tenant");
      await theme("light");
      await ev(`localStorage.setItem("sna.tracking.orientation","north"); localStorage.setItem("sna.tracking.cluster","on"); true`);
      await go("/tracking");
      await wait("tracking map", "document.querySelectorAll('.leaflet-marker-icon').length>0 && !!document.querySelector('.map-compass')");
      await sleep(2500);
      // Clustering: 16 vehicles at city zoom collapse into clusters that state their size and motion mix in text.
      const clusters = await ev("[...document.querySelectorAll('.vehicle-cluster .sr-only')].map(e=>e.textContent)");
      assert.ok(clusters.length >= 1, "vehicle clusters render at city zoom");
      assert.match(clusters[0], /^\d+ vehicles: .*(moving|stopped|offline)/);
      await shot("wc01-tracking-clusters-light-1440");
      await theme("dark");
      await sleep(1500);
      const filter = await ev("getComputedStyle(document.querySelector('.enterprise-tiles-street')).filter");
      assert.match(filter, /invert/, "Dark theme recolours the street tiles");
      await shot("wc01-tracking-clusters-dark-1440");
      // Cluster expansion: clicking a cluster zooms in and reveals its vehicles.
      const zoomBefore = await ev("document.querySelector('.leaflet-container') && document.querySelectorAll('.vehicle-cluster').length");
      await click("document.querySelector('.vehicle-cluster-icon')");
      await sleep(1200);
      const individual = await ev("document.querySelectorAll('.tracking-leaflet-marker').length");
      assert.ok(individual >= 1 && zoomBefore >= 1, "cluster click reveals vehicles");
      // A marker click selects the vehicle (moving it out of the cluster layer) and keeps its popup open.
      const target = await ev("(()=>{const m=document.querySelector('.tracking-leaflet-marker[aria-pressed=false]');const l=m.getAttribute('aria-label');m.click();return l.slice(7,l.indexOf(' on map.'));})()");
      await wait("marker popup after selection", "document.querySelector('.tracking-popup strong')?.textContent===" + JSON.stringify(target) + " && !!document.querySelector('.tracking-leaflet-marker[aria-pressed=true]')");
      await ev("document.querySelectorAll('.leaflet-popup-close-button').forEach(b=>b.click()); true");
      // Select and follow the moving van in north-up, then record motion while positions refresh.
      await click(`[...document.querySelectorAll(".tracking-roster button")].find(b=>b.textContent.includes("Courier Van 07"))`);
      await sleep(800);
      // WC-12: device telemetry with units, from synthetic positions.
      await click(button("Vehicle Details"));
      await wait("telemetry", "!!document.querySelector('.tracking-vehicle-dialog[open] [aria-label=\"Device telemetry\"]')");
      const telemetry = await ev("Object.fromEntries([...document.querySelectorAll('.tracking-vehicle-dialog[open] [data-telemetry]')].map(d=>[d.dataset.telemetry,d.querySelector('dd').textContent]))");
      assert.equal(telemetry.connectivity, "Online");
      assert.match(telemetry.speed, /^\d+\.\d km\/h$/);
      assert.match(telemetry.heading, /^\d+° (N|NE|E|SE|S|SW|W|NW)$/);
      assert.equal(telemetry.ignition, "On");
      assert.equal(telemetry.gsm, "Good (-71 dBm)");
      assert.equal(telemetry.battery, "92% · 4.1 V");
      assert.equal(telemetry.power, "12.6 V, charging");
      assert.equal(telemetry.altitude, "12 m");
      assert.equal(telemetry.satellites, "10");
      assert.equal(telemetry.lastValid, undefined, "the dialog keeps its own position and fix rows");
      await shot("wc12-telemetry-dark-1440");
      await ev("document.querySelector('.tracking-vehicle-dialog[open]').close(); true");
      await sleep(300);
      // FLT-17: the floating telemetry panel repeats the same honest facts on the map and collapses to a one-line peek.
      await wait("floating telemetry", "!!document.querySelector('.tracking-telemetry-panel[data-open=true] [data-telemetry=speed]')");
      const floating = await ev("Object.fromEntries([...document.querySelectorAll('.tracking-telemetry-panel [data-telemetry]')].map(d=>[d.dataset.telemetry,d.querySelector('dd').textContent]))");
      assert.equal(floating.ignition, "On");
      assert.equal(floating.gsm, "Good (-71 dBm)");
      assert.match(floating.speed, /^\d+\.\d km\/h$/);
      assert.ok(floating.lastValid && floating.lastValid !== "Unavailable", "floating panel shows the last fix time");
      const panelBox = await ev("(()=>{const p=document.querySelector('.tracking-telemetry-panel').getBoundingClientRect(),m=document.querySelector('.tracking-map').getBoundingClientRect(),c=document.querySelector('.map-compass').getBoundingClientRect();return {inside:p.left>=m.left&&p.right<=m.right&&p.top>=m.top&&p.bottom<=m.bottom,belowCompass:p.top>=c.bottom};})()");
      assert.deepEqual(panelBox, { inside: true, belowCompass: true }, "floating telemetry stays inside the map below the compass");
      await shot("flt17-floating-telemetry-dark-1440");
      await click("document.querySelector('.tracking-telemetry-toggle')");
      await wait("telemetry collapsed", "document.querySelector('.tracking-telemetry-toggle').getAttribute('aria-expanded')==='false' && !document.querySelector('.tracking-telemetry-facts')");
      assert.match(await ev("document.querySelector('.tracking-telemetry-peek')?.textContent ?? ''"), /km\/h$/, "collapsed panel keeps the speed visible");
      await click("document.querySelector('.tracking-telemetry-toggle')");
      await click(button("Follow"));
      await wait("following", "document.body.innerText.includes('Following Vehicle')");
      await sleep(1000);
      await shot("wc01-follow-north-up-dark-1440");
      const recordRefreshes = async (name, count) => {
        const record = motion(name, count * 2600, 16);
        for (let i = 0; i < count; i++) { await click(button("Refresh")); await sleep(2500); }
        return record;
      };
      const northFrames = await recordRefreshes("wc01-follow-north-up-motion", 3);
      // Heading-up: the map turns to the van's course; the compass shows the bearing.
      // Orientation and grouping sit in the compact Map Options menu, so the toolbar stays on one line.
      await ev("document.querySelector('.tracking-map-options').open=true");
      await shot("wc01-map-options-dark-1440");
      assert.equal(await ev("document.querySelector('.tracking-toolbar').getBoundingClientRect().height<56"), true, "toolbar stays on one line at 1440");
      await click(button("Heading Up"));
      await ev("document.querySelector('.tracking-map-options').open=false");
      for (let i = 0; i < 3; i++) { await click(button("Refresh")); await sleep(1800); }
      const rotated = await ev("({rotated:!!document.querySelector('.map-frame[data-rotated]'),transform:document.querySelector('.map-frame-rotor').style.transform,compass:document.querySelector('.map-compass').getAttribute('aria-label')})");
      assert.equal(rotated.rotated, true, "heading-up rotates the map frame while following");
      assert.match(rotated.transform, /rotate\(-?\d/);
      assert.match(rotated.compass, /Map heading \d+ degrees/);
      await shot("wc01-heading-up-dark-1440");
      const headingFrames = await recordRefreshes("wc01-heading-up-motion", 4);
      // Manual interaction: dragging returns to north-up and pauses following with a Resume Follow control.
      const box = await ev("(()=>{const r=document.querySelector('.map-frame').getBoundingClientRect();return {x:r.x+r.width/2+80,y:r.y+r.height/2+60};})()");
      await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
      await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
      for (let i = 1; i <= 6; i++) await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x - i * 25, y: box.y - i * 10, button: "left", buttons: 1 });
      await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x - 150, y: box.y - 60, button: "left", clickCount: 1 });
      await sleep(900);
      const paused = await ev("({rotated:!!document.querySelector('.map-frame[data-rotated]'),resume:!!document.querySelector('.tracking-resume-follow button'),following:document.body.innerText.includes('Following Vehicle')})");
      assert.deepEqual(paused, { rotated: false, resume: true, following: false }, "manual pan pauses follow and returns north-up");
      await click(button("Refresh"));
      await sleep(1500);
      await shot("wc01-manual-pan-resume-follow-dark-1440");
      await click("document.querySelector('.tracking-resume-follow button')");
      await wait("resumed", "document.body.innerText.includes('Following Vehicle') && !!document.querySelector('.map-frame[data-rotated]')");
      await sleep(1200);
      await shot("wc01-resumed-heading-up-dark-1440");
      // Compass resets to north-up.
      await click("document.querySelector('.map-compass')");
      await wait("north", "!document.querySelector('.map-frame[data-rotated]')");
      await theme("light");
      await sleep(1200);
      await shot("wc01-follow-north-up-light-1440");
      // Tablet and mobile layouts.
      await viewport(820, 1180, true);
      await sleep(1500);
      await shot("wc01-tracking-tablet-light-820");
      await theme("dark");
      await viewport(390, 844, true);
      await sleep(1500);
      await shot("wc01-tracking-mobile-dark-390");
      assert.equal(await ev("document.querySelector('.tracking-telemetry-toggle')?.getAttribute('aria-expanded') ?? 'absent'"), "false", "FLT-17: the floating telemetry collapses on a phone-sized viewport");
      console.log("WC01 motion frames captured:", northFrames, headingFrames);
      assert.deepEqual(pageErrors, [], "no page exceptions");
    }

    if (runs("WC02_PLAYBACK")) {
      await viewport(1440, 1000);
      await signIn("tenant");
      await theme("dark");
      await go("/reports");
      await wait("report filters", "!!" + button("Apply Filters"));
      await sleep(400);
      await click(button("Apply Filters"));
      await wait("trip row", "!!" + button("View Route"));
      await click(button("View Route"));
      await wait("playback map", "!!document.querySelector('.trip-playback-icon') && !!document.querySelector('select[aria-label=\"Playback speed\"]')");
      await sleep(2000);
      const speeds = await ev("[...document.querySelectorAll('select[aria-label=\"Playback speed\"] option')].map(o=>o.value)");
      assert.deepEqual(speeds, ["1", "2", "4", "8", "16", "32", "64"]);
      const stopMarkers = await ev("document.querySelectorAll('.trip-stop-marker').length");
      assert.equal(stopMarkers, 2, "two stops of at least two minutes are marked");
      const stopLabels = await ev("[...document.querySelectorAll('.trip-stop-list button')].map(b=>b.textContent)");
      assert.match(stopLabels[0], /Stop 1 · 3 min/);
      assert.match(stopLabels[1], /Stop 2 · 6 min/);
      const arrowCount = () => ev("document.querySelectorAll('.leaflet-marker-pane svg path[stroke=\"#172554\"]').length");
      const fittedArrows = await arrowCount();
      assert.ok(fittedArrows >= 6, "densely sampled routes carry direction arrows: " + fittedArrows);
      await ev("document.querySelector('.enterprise-map-frame').scrollIntoView({block:'start'}); true");
      await sleep(500);
      await shot("wc02-playback-route-stops-dark-1440");
      for (let i = 0; i < 2; i++) { await click("document.querySelector('.leaflet-control-zoom-in')"); await sleep(700); }
      const zoomedArrows = await arrowCount();
      assert.ok(zoomedArrows > 12 && zoomedArrows > fittedArrows, `arrow density adapts to zoom beyond the former 12-arrow cap: ${fittedArrows} -> ${zoomedArrows}`);
      await click("document.querySelector('button[aria-label=\"Fit map to features\"]')");
      await sleep(800);
      // Seek into a driving interval between two fixes: the marker is interpolated (dashed) and turned east.
      const seekTo = Date.parse("2026-12-20T18:52:05.000Z");
      await ev(`(()=>{const r=document.querySelector('input[aria-label="Playback timeline"]');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(r,String(${seekTo}));r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
      await sleep(600);
      const presented = await ev("({interpolated:document.querySelector('.trip-playback-icon').dataset.interpolated,heading:document.querySelector('.trip-playback-icon').dataset.heading,text:document.querySelector('.trip-playback-readout').innerText})");
      assert.equal(presented.interpolated, "true");
      assert.equal(presented.heading, "90");
      assert.match(presented.text, /Interpolated between recorded fixes/);
      assert.match(presented.text, /12:52:05 AM|11:52:05 PM/);
      // Play at 64x and record motion; the camera follows the marker.
      await ev(`(()=>{const s=document.querySelector('select[aria-label="Playback speed"]');const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;set.call(s,'64');s.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
      await click(button("Recenter"));
      await click(button("Play"));
      await ev("document.querySelector('.enterprise-map-frame').scrollIntoView({block:'start'}); true");
      const frames = await motion("wc02-playback-64x-motion", 6000, 16);
      await click(button("Pause"));
      await ev("document.querySelector('.enterprise-map-frame').scrollIntoView({block:'start'}); true");
      await shot("wc02-playback-paused-dark-1440");
      // Jump to the second stop from the stop list.
      await click("[...document.querySelectorAll('.trip-stop-list button')][1]");
      await sleep(800);
      assert.match(await ev("document.querySelector('.trip-playback-readout').innerText"), /Stopped\s*6 min · stop 2/);
      await theme("light");
      await sleep(1000);
      await ev("document.querySelector('.enterprise-map-frame').scrollIntoView({block:'start'}); true");
      await shot("wc02-playback-stop-light-1440");
      await viewport(390, 844, true);
      await sleep(1200);
      await shot("wc02-playback-mobile-light-390", { captureBeyondViewport: true });
      // WC-09: 12-month summary from stored summaries (no raw GPS); Karachi months, partial distance flagged.
      await viewport(1440, 1000);
      await wait("history summary", "document.querySelectorAll('[aria-labelledby=\"history-summary-title\"] tbody tr').length===2");
      const summaryText = await ev("document.querySelector('[aria-labelledby=\"history-summary-title\"]').innerText");
      assert.match(summaryText, /December 2026[\s\S]*42 trips[\s\S]*612\.4 km/);
      assert.match(summaryText, /February 2026[\s\S]*Unknown[\s\S]*Partial: some trips had GPS gaps/);
      assert.match(summaryText, /kept for 12 months[\s\S]*last 30 days/);
      assert.deepEqual(Object.keys(summaryRequests.at(-1)).sort(), ["from", "to"]);
      assert.equal(summaryRequests.at(-1).from.slice(5), "01-01", "the panel asks for whole Karachi months");
      await ev("document.querySelector('[aria-labelledby=\"history-summary-title\"]').scrollIntoView({block:'start'}); true");
      await sleep(300);
      await shot("wc09-history-summary-light-1440");
      console.log("WC02 motion frames captured:", frames);
      assert.deepEqual(pageErrors, [], "no page exceptions");
    }
    if (runs("WC03_WORKSPACE")) {
      const workspace = async (kind, route, prefix) => {
        await signIn(kind);
        await go(route);
        await wait(kind + " workspace", "document.querySelector('[role=tablist][aria-label=\"Vehicle workspace sections\"]')!==null && document.body.innerText.includes('Fixture Logistics')");
        const tabs = await ev("[...document.querySelectorAll('[role=tab]')].map(tab=>tab.textContent.trim())");
        assert.deepEqual(tabs, ["Overview", "Tracking and Playback", "GPS and SIM", "Alerts and Activity", "Sharing and Security", "Diagnostics"]);
        await wait("photo", "document.querySelector('img[alt=\"Vehicle photo\"]')?.complete===true");
        assert.ok(await ev("[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Edit Vehicle')"), kind + " can edit");
        await theme("light"); await viewport(1440, 900); await sleep(400);
        await shot(prefix + "-overview-light-1440", { captureBeyondViewport: true });
        // Keyboard: arrow keys move between tabs.
        await ev("document.getElementById('vehicle-tab-overview').focus(); document.getElementById('vehicle-tab-overview').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})); true");
        await wait("arrow key tab", "document.activeElement?.id==='vehicle-tab-tracking' && location.search.includes('section=tracking')");
        await wait("trips", "document.querySelector('[aria-label=\"Trip history\"]')!==null && document.body.innerText.includes('Current Location')");
        // WC-12: whitelisted operator telemetry; connectivity is inferred from position age only.
        await wait("operator telemetry", "document.querySelector('[aria-label=\"Current vehicle location\"] [data-telemetry=\"gsm\"] dd')?.textContent==='Fair (-97 dBm)'");
        const operatorTelemetry = await ev("Object.fromEntries([...document.querySelectorAll('[aria-label=\"Current vehicle location\"] [data-telemetry]')].map(d=>[d.dataset.telemetry,d.querySelector('dd').textContent]))");
        assert.equal(operatorTelemetry.battery, "64%");
        assert.equal(operatorTelemetry.power, "13.1 V");
        assert.equal(operatorTelemetry.altitude, "9 m");
        assert.equal(operatorTelemetry.heading, "90° E");
        assert.equal(operatorTelemetry.connectivity, "Online");
        assert.equal(operatorTelemetry.speed, undefined, "speed stays in the position summary");
        await click(button("View Route"));
        await wait("playback", "document.querySelector('.trip-playback-vehicle')!==null && document.querySelectorAll('.trip-stop-marker').length===2");
        await ev("document.querySelector('.enterprise-map-frame').scrollIntoView({block:'center'}); true"); await sleep(1200);
        await shot(prefix + "-playback-light-1440");
        await click("document.getElementById('vehicle-tab-gps')");
        await wait("gps and sim", "document.body.innerText.includes('••••4821') && document.body.innerText.includes('Installation History') && document.body.innerText.includes('device replaced')");
        await theme("dark"); await sleep(300);
        await shot(prefix + "-gps-sim-dark-1440", { captureBeyondViewport: true });
        await click("document.getElementById('vehicle-tab-activity')");
        await wait("activity", "document.body.innerText.includes('exceeded 80 km/h') && document.body.innerText.includes('Image replaced') && !document.body.innerText.includes('GMT+5 GMT+5')");
        assert.equal(await ev("document.body.innerText.includes('History viewed')"), kind === "platform", "a reseller never sees Platform entries");
        await shot(prefix + "-activity-dark-1440", { captureBeyondViewport: true });
        // Step 43.6: an alert opens Trips and Playback on its day with the covering verified trip selected (customer parity).
        await click("[...document.querySelectorAll('[aria-label=\"Vehicle alerts\"] button')].find(b=>b.textContent.trim()==='View Route')");
        await wait("alert route", "location.search.includes('section=tracking') && location.search.includes('at=2026-12-20T19') && document.querySelector('.trip-playback-vehicle')!==null");
        assert.ok(await ev("[...document.querySelectorAll('select')].some(s=>s.value==='focus' && s.selectedOptions[0].textContent.startsWith('Alert day'))"), kind + " alert day period");
        assert.ok(operatorRequests.some(request => request.kind === kind && request.path.startsWith("/1/history/trips/")), kind + " covering trip opened");
        await click("document.getElementById('vehicle-tab-activity')");
        await wait("activity again", "!location.search.includes('at=') && document.body.innerText.includes('exceeded 80 km/h')");
        await click("document.getElementById('vehicle-tab-diagnostics')");
        await wait("diagnostics", "document.querySelector('[aria-label=\"GPS diagnostics\"]')!==null");
        // WC-04: retained communication is the default view; Start Capture stays available below it.
        await wait("communication history", "document.querySelectorAll('[aria-label=\"Communication records\"] > li').length===100 && document.body.innerText.includes('Raw packets: last 72 hours')");
        assert.ok(await ev("[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Start Capture')"), "Start Capture is retained");
        await click("[...document.querySelectorAll('[aria-label=\"History view\"] button')].find(b=>b.textContent==='HEX')");
        await wait("hex history", "[...document.querySelectorAll('[aria-label=\"Communication records\"] pre')].some(pre=>pre.textContent.startsWith('78 78'))");
        await ev("document.querySelector('[aria-label=\"Communication history\"]').scrollIntoView({block:'start'}); true"); await sleep(300);
        await shot(prefix + "-diagnostics-history-hex-dark-1440");
        await click(button("Load Older Records"));
        await wait("older records", "document.querySelectorAll('[aria-label=\"Communication records\"] > li').length===200");
        await ev("(()=>{const s=[...document.querySelectorAll('[aria-label=\"Communication history\"] select')][0];s.value='7d';s.dispatchEvent(new Event('change',{bubbles:true}));const k=[...document.querySelectorAll('[aria-label=\"Communication history\"] select')][1];k.value='error';k.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
        await wait("week of errors", "document.body.innerText.includes('Part of this period is older than the raw packet window') && [...document.querySelectorAll('[aria-label=\"Communication records\"] > li')].every(li=>li.dataset.kind==='error')");
        await click("[...document.querySelectorAll('[aria-label=\"History view\"] button')].find(b=>b.textContent==='ASCII')");
        await sleep(300);
        await shot(prefix + "-diagnostics-history-errors-dark-1440");
        await click("document.getElementById('vehicle-tab-sharing')");
        await wait("sharing", "document.body.innerText.includes('You are acting for this customer under your own name')");
        await theme("light"); await viewport(390, 844, true); await click("document.getElementById('vehicle-tab-overview')"); await sleep(800);
        assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth+1"), kind + " workspace fits 390 px");
        await shot(prefix + "-overview-mobile-390", { captureBeyondViewport: true });
        await viewport(1440, 900);
      };
      await workspace("platform", "/platform/vehicles/1/actions", "wc03-platform");
      await workspace("reseller", "/reseller/vehicles/1", "wc03-reseller");
      assert.ok(operatorRequests.length > 20 && operatorRequests.every(request => /^Bearer /.test(request.auth ?? "")), "every operator request is authenticated");
      assert.ok(operatorRequests.some(request => request.kind === "platform" && request.path === "/1/history/trips"));
      assert.ok(operatorRequests.some(request => request.kind === "reseller" && request.path.startsWith("/1/history/trips/")));
      assert.ok(historyRequests.some(request => request.query.kind === "error" && request.query.before === undefined));
      assert.ok(historyRequests.some(request => request.query.before), "older records page with a cursor");
      assert.deepEqual(pageErrors, [], "no page exceptions");
    }

    if (runs("WC04_PREVIEWS")) {
      // WC-07 branded email template previews on the Platform Email Delivery page (simulated mode; nothing is sent).
      await viewport(1440, 900);
      await signIn("platform");
      await go("/platform/email");
      await wait("email page", "document.body.innerText.includes('Template Previews') && document.body.innerText.includes('No real delivery')");
      await wait("default alert preview", "!!document.querySelector('iframe[title$=\" preview\"]')?.srcdoc && !!document.querySelector('[data-email-subject]')?.textContent");
      assert.ok(await ev("document.querySelector('iframe[title$=\" preview\"]').srcdoc.includes('SNA')"), "default brand in the alert preview");
      assert.ok(await ev("document.body.innerText.includes('Simulated Outbox') && document.body.innerText.includes('Speed alert: Courier Van 07')"));
      await theme("light"); await sleep(400);
      await ev("document.getElementById('email-preview-title').scrollIntoView({block:'start'}); true"); await sleep(300);
      await shot("wc07-email-alert-default-light-1440");
      const select = (index, value) => ev(`(()=>{const s=document.querySelectorAll('#email-preview-title ~ div select')[${index}];s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
      await select(0, "company_invitation");
      await select(1, "8");
      await wait("branded invitation preview", "document.querySelector('iframe[title$=\" preview\"]')?.srcdoc.includes('TrackNova Systems') && document.querySelector('iframe[title$=\" preview\"]').srcdoc.includes('#184c76')");
      assert.equal(await ev("document.querySelector('[data-email-subject]').textContent"), "Activate your TrackNova Systems account", "branded subject");
      assert.ok(await ev("!document.querySelector('iframe[title$=\" preview\"]').srcdoc.includes('SNA Fleet')"), "no SNA wording in a branded email");
      await theme("dark"); await sleep(400);
      await ev("document.getElementById('email-preview-title').scrollIntoView({block:'start'}); true"); await sleep(300);
      await shot("wc07-email-invitation-tracknova-dark-1440");
      await click("[...document.querySelectorAll('[aria-label=\"Preview format\"] button')].find(b=>b.textContent==='Plain Text')");
      await wait("plain text", "document.querySelector('pre[aria-label=\"Plain text email\"]')?.textContent.includes('TrackNova Systems')");
      assert.ok(await ev("!/<[a-z]/i.test(document.querySelector('pre[aria-label=\"Plain text email\"]').textContent)"), "plain text contains no markup");
      await shot("wc07-email-invitation-plain-text-dark-1440");
      await select(0, "reseller_invitation");
      await click("[...document.querySelectorAll('[aria-label=\"Preview format\"] button')].find(b=>b.textContent==='HTML')");
      await wait("reseller invitation preview", "document.querySelector('iframe[title$=\" preview\"]')?.srcdoc.includes('TrackNova Systems')");
      await theme("light"); await viewport(390, 844, true); await sleep(800);
      assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth+1"), "email page fits 390 px");
      const frameBox = await ev("(()=>{const f=document.querySelector('iframe[title$=\" preview\"]').getBoundingClientRect();const s=document.querySelector('[aria-labelledby=\"email-preview-title\"]').getBoundingClientRect();return {frameLeft:Math.round(f.left),frameRight:Math.round(f.right),sectionLeft:Math.round(s.left),sectionRight:Math.round(s.right),width:innerWidth};})()");
      assert.ok(frameBox.frameRight <= frameBox.sectionRight + 1 && frameBox.frameLeft >= frameBox.sectionLeft - 1, "preview frame stays inside its panel at 390 px: " + JSON.stringify(frameBox));
      await ev("document.getElementById('email-preview-title').scrollIntoView({block:'start'}); true"); await sleep(300);
      await shot("wc07-email-reseller-invitation-mobile-390");
      await viewport(1440, 900);
      assert.deepEqual([...new Set(previewRequests.map(request => request.kind))].sort(), ["alert", "company_invitation", "reseller_invitation"]);
      assert.ok(previewRequests.every(request => /^Bearer /.test(request.auth ?? "")), "every preview request is authenticated");
      assert.deepEqual(pageErrors, [], "no page exceptions");
    }
    if (runs("WC05_MIGRATION")) {
      // Step 43.6 MIG-06: decommissioning with a reason and a themed confirmation; generic retire is gone.
      await viewport(1440, 900);
      await signIn("platform"); await theme("light");
      await go("/platform/devices?deviceId=31");
      await wait("decommissioning panel", "document.querySelector('[aria-label=\"Decommissioning\"]')?.innerText.includes('Completed installations')");
      assert.equal(await ev("[...document.querySelectorAll('select[name=\"lifecycleStatus\"] option')].some(o=>o.value==='retired')"), false, "generic retire is not offered");
      assert.ok(await ev("document.querySelector('[aria-label=\"Decommissioning\"] button[data-variant=\"danger\"]').disabled"), "a reason is required");
      await ev("(()=>{const t=document.querySelector('[aria-label=\"Decommissioning\"] textarea');const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;set.call(t,'Water damaged beyond repair');t.dispatchEvent(new Event('input',{bubbles:true}));return true;})()");
      await wait("reason accepted", "document.querySelector('[aria-label=\"Decommissioning\"] button[data-variant=\"danger\"]')?.disabled===false");
      await ev("document.querySelector('[aria-label=\"Decommissioning\"]').scrollIntoView({block:'center'}); true"); await sleep(300);
      await shot("wc05-decommission-preview-light-1440");
      await click("document.querySelector('[aria-label=\"Decommissioning\"] button[data-variant=\"danger\"]')");
      await wait("confirmation dialog", "!!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').innerText.includes('Retire 356938035640031 permanently')");
      assert.equal(migrationRequests.filter(r => r.method === "POST").length, 0, "nothing is sent before confirming");
      await shot("wc05-decommission-confirm-light-1440");
      await click("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='Decommission')");
      await wait("decommissioned", "document.querySelector('[aria-label=\"Decommissioning\"]')?.innerText.includes('Reason: Water damaged beyond repair')");
      const posted = migrationRequests.find(r => r.method === "POST");
      assert.deepEqual(posted.body, { reason: "Water damaged beyond repair", fingerprint: "f".repeat(64), confirm: true });
      // MIG-03: manual plan and stage evidence.
      await click(button("Show Redirection Plan"));
      await wait("redirection plan", "document.querySelector('[aria-label=\"Redirection plan\"]')?.innerText.includes('gps.example.test') && document.body.innerText.includes('Remote configuration')");
      await click(button("Check Connection"));
      await wait("redirection evidence", "document.querySelector('[aria-label=\"Redirection evidence\"]')?.innerText.includes('Confirmed by telemetry') && document.querySelector('[aria-label=\"Redirection evidence\"]').innerText.includes('Not applicable')");
      assert.ok(migrationRequests.some(r => r.path === "/api/platform/migration/devices/31/redirection/evidence" && /T/.test(r.query.since)));
      await theme("dark"); await sleep(300);
      await ev("document.querySelector('[aria-label=\"Redirection assistance\"]').scrollIntoView({block:'start'}); true"); await sleep(300);
      await shot("wc05-redirection-dark-1440");
      // MIG-05: the reseller previews, downloads with the fingerprint and opens a tracker's plan. SIM files are not offered.
      await theme("light");
      await signIn("reseller");
      await go("/reseller/imports");
      await wait("outbound panel", "document.querySelector('[aria-label=\"Outbound export\"] select option[value=\"9\"]')!==null");
      await ev("(()=>{const s=document.querySelector('[aria-label=\"Outbound export\"] select');s.value='9';s.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
      await click(button("Preview Export"));
      await wait("outbound preview", "document.querySelector('[aria-label=\"Outbound preview\"]')?.innerText.includes('KHI-OLD: Archived vehicle')");
      const files = await ev("[...document.querySelectorAll('[aria-label=\"Outbound preview\"] button')].map(b=>b.textContent.trim()).filter(t=>t.startsWith('Download'))");
      assert.deepEqual(files, ["Download Vehicles CSV", "Download GPS Devices CSV", "Download Manifest JSON"]);
      await click(button("Download Vehicles CSV"));
      await wait("download feedback", "document.querySelector('[aria-label=\"Outbound export\"]')?.innerText.includes('Vehicles CSV downloaded.')");
      assert.ok(migrationRequests.some(r => r.path === "/api/reseller/migration/outbound/export/vehicles" && r.query.fingerprint === "f".repeat(64)));
      await click(button("Redirection Plan"));
      await wait("reseller plan form", "!!document.querySelector('[aria-label=\"Outbound preview\"] [aria-label=\"Redirection assistance\"]')");
      await click(button("Show Redirection Plan"));
      await wait("reseller plan", "document.querySelector('[aria-label=\"Redirection plan\"]')?.innerText.includes('5023')");
      await ev("document.querySelector('[aria-label=\"Outbound export\"]').scrollIntoView({block:'start'}); true"); await sleep(300);
      await shot("wc05-outbound-reseller-light-1440", { captureBeyondViewport: true });
      await viewport(390, 844, true); await sleep(600);
      assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth+1"), "outbound export fits 390 px");
      await shot("wc05-outbound-reseller-mobile-390", { captureBeyondViewport: true });
      await viewport(1440, 900);
      // D-22: a tracked operation on the reseller's tracker: start, record the applied change, check. Mocked telemetry only.
      await wait("tracked redirection", "document.querySelector('[aria-label=\"Tracked redirection\"]')?.innerText.includes('Start Tracked Redirection')");
      await click(button("Start Tracked Redirection"));
      await wait("operation pending", "document.querySelector('[aria-label=\"Open redirection operation\"]')?.innerText.includes('Awaiting the change')");
      const startPost = migrationRequests.find(r => r.method === "POST" && r.path === "/api/reseller/migration/devices/41/redirection/operations");
      assert.match(startPost.body.idempotencyKey, /^[0-9a-f-]{36}$/);
      assert.equal(startPost.body.destination, "sna");
      await click(button("Record Change Applied"));
      await wait("operation attempted", "document.querySelector('[aria-label=\"Open redirection operation\"]')?.innerText.includes('Change applied, awaiting evidence')");
      await ev("document.querySelector('[aria-label=\"Tracked redirection\"]').scrollIntoView({block:'center'}); true"); await sleep(300);
      await shot("wc05-tracked-redirection-attempted-light-1440");
      await click(button("Check and Update"));
      await wait("operation confirmed", "document.querySelector('[aria-label=\"Previous redirection operations\"]')?.innerText.includes('Confirmed')");
      assert.deepEqual(migrationRequests.filter(r => r.method === "POST" && r.path.startsWith("/api/reseller/migration/redirection/operations/1/"))
        .map(r => [r.path.split("/").pop(), r.body.revision]), [["attempted", 1], ["check", 2]], "each action sends the current revision");
      assert.ok(await ev("document.querySelector('[aria-label=\"Tracked redirection\"]').innerText.includes('Physical verification on this tracker model is pending')"));
      assert.ok(migrationRequests.every(r => /^Bearer /.test(r.auth ?? "")), "every migration request is authenticated");
      assert.ok(!migrationRequests.some(r => r.path.includes("/outbound/export/sim")), "a reseller never requests SIM files");
      assert.deepEqual(pageErrors, [], "no page exceptions");
    }
  } finally {
    ws?.close();
    chrome.kill();
    server.close();
  }
});
