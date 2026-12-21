// C9 / GPS-TRACE-01: diagnostics provider abstraction. The diagnostics service never talks to a provider
// directly; it resolves one here. A provider is a plain object with this contract:
//   name            short identifier stored with each capture (gps_diagnostic_captures.provider)
//   protocol        protocol family it decodes (for example "gt06")
//   simulated       true when everything it returns is synthetic
//   label           text shown to operators
//   record(capture, seq, occurredAt) -> { occurredAt, direction, kind, summary, payloadHex, payloadAscii, decoded, error }
//                   the record with sequence number seq of a capture (direction: inbound, outbound or none, as
//                   migration 032 allows); identifier bytes must already be masked
//                   (the service scrubs again before storing anything)
//   unknownDevices(now) -> [{ ... }] connection attempts from unregistered identifiers, masked
//   history({ seed, from, to, before, kinds, direction, limit, rawFrom, eventFrom })   OPTIONAL (WC-04)
//                   -> { records: [{ ...record, id, retention: "raw"|"event" }], nextBefore }
//                   retained communication, newest first, never before rawFrom (payloads) or eventFrom (events);
//                   a provider without it reports retained history as unsupported
// Only the mock provider exists. A real provider (Traccar server logs, stored original messages or a
// forwarding extension) must be registered here, be verified against physical trackers, and needs the
// provider check of migration 032 widened; none of that is done, and no real capture is performed.
const mock = require("./gps-diagnostics-mock");

const CONTRACT = Object.freeze({ name: "string", protocol: "string", simulated: "boolean", label: "string", record: "function", unknownDevices: "function" });

function validate(provider) {
  if (!provider || typeof provider !== "object") throw new TypeError("A diagnostics provider must be an object.");
  for (const [key, type] of Object.entries(CONTRACT)) {
    if (typeof provider[key] !== type) throw new TypeError(`Diagnostics provider is missing ${key} (${type}).`);
  }
  if (provider.history !== undefined && typeof provider.history !== "function") throw new TypeError("Diagnostics provider history must be a function.");
  if (!/^[a-z][a-z0-9_-]{1,30}$/.test(provider.name)) throw new TypeError("Diagnostics provider names are short lowercase identifiers.");
  return provider;
}

function createRegistry(initial = []) {
  const providers = new Map();
  const registry = {
    register(provider) {
      validate(provider);
      if (providers.has(provider.name)) throw new Error(`Diagnostics provider ${provider.name} is already registered.`);
      providers.set(provider.name, Object.freeze({ ...provider }));
      return registry;
    },
    // The provider that produced a stored capture (null when it is no longer registered).
    get(name) { return providers.get(name) ?? null; },
    names() { return [...providers.keys()]; },
    // The provider for new captures. GPS_DIAGNOSTICS_PROVIDER names it; "none" or an empty value disables
    // diagnostics; when unset, the simulated provider is used outside production only. An unknown name
    // disables diagnostics rather than falling back to anything else.
    resolve(env = process.env) {
      const configured = env.GPS_DIAGNOSTICS_PROVIDER;
      if (configured === undefined) return env.NODE_ENV !== "production" ? providers.get("mock") ?? null : null;
      if (configured === "" || configured === "none") return null;
      return providers.get(configured) ?? null;
    },
  };
  for (const provider of initial) registry.register(provider);
  return registry;
}

const registry = createRegistry([{ ...mock, simulated: true, label: "Simulated provider — synthetic data only" }]);

module.exports = { CONTRACT, validate, createRegistry, registry };
