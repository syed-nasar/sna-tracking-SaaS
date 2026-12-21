// GPS-TRACE-01 mock diagnostic provider. Everything it returns is SYNTHETIC: representative GT06-style
// binary traffic (login, location, heartbeat and server acknowledgements), connection events and decoding
// errors, generated deterministically from the capture. It never reads a tracker, Traccar or a network
// socket, and its positions are synthetic points, not the customer's vehicle location.
// Device identifier bytes are masked ("XX" in HEX, "*" in ASCII) before anything leaves this module.

const BASE = { latitude: 24.8607, longitude: 67.0011 }; // Synthetic reference point (Karachi), not a vehicle fix.
const CYCLE = ["connection", "login", "login-ack", "location", "location", "heartbeat", "heartbeat-ack", "location"];

// CRC-ITU (CRC-16/X-25) as used by GT06-family framing.
function crcItu(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
  }
  return (~crc) & 0xffff;
}

// Frames body = [protocol, ...content, serialHi, serialLo] as 78 78 len body crc 0D 0A.
function frame(protocol, content, serial) {
  const body = [protocol, ...content, (serial >> 8) & 0xff, serial & 0xff];
  const length = body.length + 2;
  const crc = crcItu([length, ...body]);
  return [0x78, 0x78, length, ...body, (crc >> 8) & 0xff, crc & 0xff, 0x0d, 0x0a];
}

// masked: indexes of identifier bytes, rendered as XX / * and never emitted in clear.
function render(bytes, masked = new Set()) {
  return {
    payloadHex: bytes.map((byte, index) => masked.has(index) ? "XX" : byte.toString(16).padStart(2, "0").toUpperCase()).join(" "),
    payloadAscii: bytes.map((byte, index) => masked.has(index) ? "*" : byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : ".").join(""),
  };
}

function timeBytes(date) {
  return [date.getUTCFullYear() % 100, date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()];
}

function syntheticFix(seed, seq) {
  const step = seq + (seed % 97);
  return {
    latitude: Number((BASE.latitude + Math.sin(step / 9) * 0.004).toFixed(6)),
    longitude: Number((BASE.longitude + step * 0.00035).toFixed(6)),
    speedKmh: 20 + ((seed + seq * 7) % 35),
    course: (seed * 13 + seq * 11) % 360,
    satellites: 7 + ((seed + seq) % 5),
  };
}

function u32(value) { return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]; }

// One synthetic record for sequence number `seq` (1-based) of capture `capture`.
function record(capture, seq, occurredAt) {
  const seed = Number(capture.id) || 1;
  const cycle = Math.floor((seq - 1) / CYCLE.length);
  const step = CYCLE[(seq - 1) % CYCLE.length];
  const serial = seq & 0xffff;
  const remote = `203.0.113.${(seed % 200) + 10}`; // RFC 5737 documentation range.
  const base = { occurredAt, direction: "none", kind: "connection", payloadHex: null, payloadAscii: null, decoded: null, error: null };
  if (step === "connection") {
    return { ...base, summary: cycle === 0 ? `Synthetic TCP connection opened from ${remote}` : `Synthetic TCP connection re-established from ${remote}`,
      decoded: { remoteAddress: remote, transport: "tcp", event: cycle === 0 ? "opened" : "reconnected" } };
  }
  if (step === "login") {
    const bytes = frame(0x01, [0, 0, 0, 0, 0, 0, 0, 0], serial);
    const masked = new Set([4, 5, 6, 7, 8, 9, 10, 11]);
    return { ...base, direction: "inbound", kind: "packet", summary: "Login packet (0x01) with device identifier (masked)",
      ...render(bytes, masked), decoded: { protocolNumber: "0x01", type: "login", identifier: "masked", serial } };
  }
  if (step === "login-ack" || step === "heartbeat-ack") {
    const protocol = step === "login-ack" ? 0x01 : 0x13;
    return { ...base, direction: "outbound", kind: "packet", summary: `Server acknowledgement (0x${protocol.toString(16).padStart(2, "0")})`,
      ...render(frame(protocol, [], serial)), decoded: { protocolNumber: `0x${protocol.toString(16).padStart(2, "0")}`, type: "acknowledgement", serial } };
  }
  if (step === "heartbeat") {
    const bytes = frame(0x13, [0x46, 0x04, 0x03, 0x00, 0x01], serial);
    return { ...base, direction: "inbound", kind: "packet", summary: "Heartbeat / status packet (0x13)", ...render(bytes),
      decoded: { protocolNumber: "0x13", type: "status", ignition: true, gpsTracking: true, voltageLevel: 4, gsmSignal: 3, serial } };
  }
  // Location packet (0x12). Every fifth cycle's last location arrives corrupted to exercise error handling.
  const fix = syntheticFix(seed, seq);
  const date = new Date(occurredAt);
  const courseStatus = 0x1400 | (fix.course & 0x03ff); // GPS real-time + positioned bits, east/north.
  const content = [...timeBytes(date), 0xc0 | Math.min(fix.satellites, 15), ...u32(Math.round(fix.latitude * 1800000)),
    ...u32(Math.round(fix.longitude * 1800000)), fix.speedKmh, (courseStatus >> 8) & 0xff, courseStatus & 0xff];
  const bytes = frame(0x12, content, serial);
  if (cycle % 5 === 4 && (seq - 1) % CYCLE.length === CYCLE.length - 1) {
    bytes[bytes.length - 3] ^= 0x5a; // Corrupt the CRC.
    return { ...base, direction: "inbound", kind: "error", summary: "Location packet discarded: CRC mismatch", ...render(bytes),
      error: "CRC-ITU check failed; the packet was not decoded.", decoded: { protocolNumber: "0x12", type: "location" } };
  }
  return { ...base, direction: "inbound", kind: "packet", summary: `Location packet (0x12): ${fix.speedKmh} km/h, course ${fix.course}°`,
    ...render(bytes), decoded: { protocolNumber: "0x12", type: "location", synthetic: true, fixTime: date.toISOString(), valid: true, ...fix, serial } };
}

// Unknown identifiers: connections the provider could not match to a registered device. Platform scope only.
function unknownDevices(now = Date.now()) {
  return [
    { identifier: "••••4821", protocol: "gt06", remoteAddress: "203.0.113.41", attempts: 14, lastSeen: new Date(now - 4 * 60000).toISOString() },
    { identifier: "••••0937", protocol: "teltonika", remoteAddress: "203.0.113.77", attempts: 3, lastSeen: new Date(now - 52 * 60000).toISOString() },
    { identifier: "••••7710", protocol: "h02", remoteAddress: "203.0.113.120", attempts: 1, lastSeen: new Date(now - 6 * 3600000).toISOString() },
  ];
}

// WC-04: retained communication history (SYNTHETIC). One slot every 30 seconds; the synthetic tracker goes silent for
// 20 minutes every 6 hours (a closed connection, then a reconnection), and every fifth packet cycle carries a CRC error.
// The caller supplies the retention boundaries: payloads exist only inside the raw packet window, and connection and
// error events only inside the event window. Newest records come first; `before` pages to older records.
const HISTORY_STEP_MS = 30000;
const SILENT_PERIOD = 720; // slots (6 hours)
const SILENT_SLOTS = 40;   // slots (20 minutes)
const MAX_SCAN = 200000;
function history({ seed, from, to, before, kinds, direction, limit, rawFrom, eventFrom }) {
  const records = [];
  const lower = Math.max(from, eventFrom);
  let t = Math.floor((Math.min(to, before ?? Infinity) - 1) / HISTORY_STEP_MS) * HISTORY_STEP_MS;
  for (let scanned = 0; t >= lower && records.length < limit && scanned < MAX_SCAN; t -= HISTORY_STEP_MS, scanned++) {
    const slot = Math.round(t / HISTORY_STEP_MS);
    const phase = ((slot % SILENT_PERIOD) + SILENT_PERIOD) % SILENT_PERIOD;
    const occurredAt = new Date(t).toISOString();
    let item;
    if (phase === 0) {
      item = { occurredAt, direction: "none", kind: "connection", summary: "Synthetic TCP connection closed: no data for 20 minutes",
        payloadHex: null, payloadAscii: null, decoded: { event: "closed", transport: "tcp", reason: "idle" }, error: null };
    } else if (phase < SILENT_SLOTS) continue;
    else {
      item = record({ id: seed }, phase - SILENT_SLOTS + 1, occurredAt);
      // A connection stays open between silent periods: only the reconnection after one is a connection event.
      if (item.kind === "connection" && phase !== SILENT_SLOTS) continue;
    }
    if (item.kind === "packet" && t < rawFrom) continue; // Raw packets are no longer retained.
    if (kinds && !kinds.includes(item.kind)) continue;
    if (direction && item.direction !== direction) continue;
    const raw = t >= rawFrom;
    records.push({ ...item, id: "h" + slot, retention: raw ? "raw" : "event",
      ...(raw ? {} : { payloadHex: null, payloadAscii: null, payloadNotice: "Payload no longer retained (raw packets are kept for a limited period)." }) });
  }
  return { records, nextBefore: records.length === limit ? Date.parse(records.at(-1).occurredAt) : null };
}

module.exports = { name: "mock", protocol: "gt06", record, history, unknownDevices, crcItu, frame, HISTORY_STEP_MS };
