const axios = require("axios");

const traccarApi = axios.create({
  baseURL: process.env.TRACCAR_BASE_URL,
  timeout: 10000,
  auth: {
    username: process.env.TRACCAR_EMAIL,
    password: process.env.TRACCAR_PASSWORD,
  },
});

async function getDevices() {
  const response = await traccarApi.get("/api/devices");
  return response.data;
}

async function getPositions() {
  const response = await traccarApi.get("/api/positions");
  return response.data;
}

// Create a GPS device in Traccar.
// The uniqueId must match the identifier used by the GPS tracker.
const provisioningOptions = {
  maxRedirects: 0, maxContentLength: 8 * 1024 * 1024,
  headers: { Accept: "application/json" },
};

async function provisioningDevices(includeAttributes = false) {
  // In 6.17 filtered lookups are permission-scoped, and all=true is global only for admins.
  const email = process.env.TRACCAR_EMAIL;
  if (!email || !process.env.TRACCAR_PASSWORD || !process.env.TRACCAR_BASE_URL) return null;
  const { data: users } = await traccarApi.get("/api/users", {
    ...provisioningOptions, params: { keyword: email },
  });
  if (!Array.isArray(users) || !users.some((user) =>
    user?.email?.toLowerCase() === email.toLowerCase() && user.administrator === true)) return null;
  const { data } = await traccarApi.get("/api/devices", {
    ...provisioningOptions, params: { all: true, excludeAttributes: !includeAttributes },
  });
  return data;
}

async function createDevice({ name, uniqueId, attributes }) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof uniqueId !== "string" ||
    !uniqueId.trim()
  ) {
    throw new Error("Device name and unique ID are required");
  }

  const response = await traccarApi.post("/api/devices", {
    name: name.trim(),
    uniqueId: uniqueId.trim(),
    ...(attributes && {attributes}),
  }, provisioningOptions);

  return response.data;
}

// MIG-03: one provider device record, read-only. Returns null when the provider has no such device.
async function getDevice(id) {
  const { data } = await traccarApi.get("/api/devices", { ...provisioningOptions, params: { id } });
  return Array.isArray(data) ? data.find((device) => String(device?.id) === String(id)) ?? null : null;
}

module.exports = {
  getDevices,
  getDevice,
  getPositions,
  // MIG-03: the provider's latest position for one device (Traccar returns the latest when no period is given).
  async getLatestPosition(deviceId) {
    const { data } = await traccarApi.get("/api/positions", { ...provisioningOptions, params: { deviceId } });
    return Array.isArray(data) ? data.filter((position) => String(position?.deviceId) === String(deviceId)) : [];
  },
  async healthProbe() {
    if (!process.env.TRACCAR_BASE_URL) return {status:"not_configured",reachable:false,authenticated:false};
    const options={...provisioningOptions,timeout:1150,maxContentLength:1024*1024};
    const start=Date.now();
    await traccarApi.get("/api/server",{...options,auth:null,signal:AbortSignal.timeout(1200)});
    const connectivityMs=Date.now()-start;
    if (!process.env.TRACCAR_EMAIL || !process.env.TRACCAR_PASSWORD) {
      return {status:"not_configured",reachable:true,authenticated:false,connectivityMs};
    }
    try {
      const {data}=await traccarApi.get("/api/devices",{...options,params:{limit:1},
        signal:AbortSignal.timeout(1200)});
      if (!Array.isArray(data)) return {status:"degraded",reachable:true,authenticated:false,connectivityMs};
      return {reachable:true,authenticated:true,connectivityMs};
    } catch {
      return {status:"degraded",reachable:true,authenticated:false,connectivityMs};
    }
  },
  async getReport(kind, params, signal) {
    const response = await traccarApi.get(`/api/reports/${kind}`, {
      params, signal, maxContentLength: 16 * 1024 * 1024,
      maxRedirects: 0, headers: { Accept: "application/json" },
    });
    return response.data;
  },
  createDevice,
  provisioningDevices,
  async geofenceRequest(method,path,data,params) {
    return (await traccarApi.request({method,url:`/api/${path}`,data,params})).data;
  },
};
