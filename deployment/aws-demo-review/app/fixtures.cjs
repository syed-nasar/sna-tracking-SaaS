'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:3000/api';
const cohorts = [
  { slug: 'sna-demo-direct', count: 8, type: 'business', brand: null },
  { slug: 'sna-demo-tracknova', count: 6, type: 'business', brand: 'tracknova' },
  { slug: 'sna-demo-personal', count: 1, type: 'personal', brand: null },
];
const id = value => {
  assert(/^[1-9][0-9]{0,17}$/.test(String(value)), 'Invalid numeric identifier');
  return String(value);
};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const same = (a, b) => String(a) === String(b);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function readPrivate(file) {
  const stat = fs.lstatSync(file);
  assert(stat.isFile() && stat.uid === 0 && !(stat.mode & 0o077), 'Expected a private root-owned input');
  return fs.readFileSync(file);
}

async function request(token, method, route, body, accepted = [200]) {
  assert(/^[A-Za-z0-9_.-]+$/.test(token), 'Invalid private token input');
  const headers = { Authorization: `Bearer ${token}` };
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const response = await fetch(base + route, {
    method, headers, body, redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  assert(accepted.includes(response.status), `Fixture operation returned HTTP ${response.status}; reconcile before retry`);
  return response;
}

async function read(token, route) {
  return (await request(token, 'GET', route)).json();
}

function unique(rows, predicate) {
  const found = rows.filter(predicate);
  assert(found.length <= 1, 'Duplicate fixture identity; manual review needed');
  return found[0];
}

async function asset(token, readPath, writePath, method, field, input) {
  assert(/^\/var\/lib\/sna-demo\/fixtures\/[A-Za-z0-9_-]+\.png$/.test(input.file) &&
    fs.realpathSync(input.file) === input.file, 'Unexpected asset location');
  const data = readPrivate(input.file);
  assert(digest(data) === input.sha256, 'Asset differs from approved digest');
  const storedDigest = field === 'asset' ? input.storedSha256 : input.sha256;
  assert(/^[0-9a-f]{64}$/.test(storedDigest), 'Expected an approved stored asset digest');
  const check = async () => {
    const response = await request(token, 'GET', readPath, undefined, [200, 404]);
    return response.status === 404 ? null : digest(Buffer.from(await response.arrayBuffer()));
  };
  const existing = await check();
  if (existing === null) {
    const form = new FormData();
    form.append(field, new Blob([data], { type: 'image/png' }), 'synthetic.png');
    await request(token, method, writePath, form, [200, 201, 204]);
  }
  assert(await check() === storedDigest, 'Stored asset differs; existing content preserved');
}

async function reconcile(input) {
  const platform = input.platformToken;
  const reseller = input.resellerToken;
  const baseInventory = '/platform/devices/inventory';
  const resellers = await read(platform, '/platform/resellers?q=tracknova');
  const partner = unique(resellers.items, row => row.slug === 'tracknova');
  assert(partner && same(partner.id, input.resellerId) && partner.status === 'active', 'TrackNova ownership not established');
  const resellerId = id(partner.id);
  const partnerUser = await read(reseller, '/reseller/auth/me');
  assert(partnerUser.slug === 'tracknova' && same(partnerUser.reseller_id, resellerId),
    'Reseller credential is outside the approved fixture scope');
  const accountTokens = [];
  // Validate all tenant tokens before the first mutation.
  for (const cohort of cohorts) {
    const approved = input.tenants[cohort.slug];
    const token = approved.token;
    const tenantId = id(approved.id);
    const me = await read(token, '/users/me');
    const tenant = await read(platform, `/platform/tenants/${tenantId}`);
    assert(me.tenantSlug === cohort.slug && me.role === 'tenant_admin' &&
      me.customerType === cohort.type && me.resellerSlug === cohort.brand &&
      tenant.slug === cohort.slug && tenant.customer_type === cohort.type &&
      (cohort.brand ? same(tenant.reseller_id, resellerId) : tenant.reseller_id == null),
    'Tenant, role or brand differs from fixture approval');
    accountTokens.push({ cohort, token, tenantId });
  }
  for (const kind of ['logo', 'dark-logo', 'favicon']) {
    await asset(platform, `/brands/tracknova/assets/${kind}`,
      `/platform/resellers/${resellerId}/branding/assets/${kind}`, 'PUT', 'asset', input.brandAssets[kind]);
  }
  for (const { cohort, token, tenantId } of accountTokens) {
    const slug = cohort.slug.slice('sna-demo-'.length);
    const ids = [];
    for (let n = 1; n <= cohort.count; n++) {
      const key = `sna-demo-${slug}-${String(n).padStart(2, '0')}`;
      const lookup = async () => {
        const page = await read(platform, `${baseInventory}?q=${key}&limit=100`);
        assert(!page.pagination.hasMore, 'Fixture inventory search was truncated');
        return unique(page.data, row => row.uniqueId === key);
      };
      let device = await lookup();
      if (!device) {
        await request(platform, 'POST', baseInventory, { uniqueId: key, deviceName: key, notes: key }, [201]);
        device = await lookup();
      }
      assert(device && device.deviceName === key && device.notes === key, 'Inventory ownership marker mismatch');
      const deviceRoute = `${baseInventory}/${id(device.id)}`;
      for (let attempt = 0; !device.allocationReady && attempt < 20; attempt++) {
        assert(['pending', 'processing', 'retry'].includes(device.provisioningStatus), 'Provisioning requires explicit recovery');
        await wait(1500);
        device = await read(platform, deviceRoute);
      }
      assert(device.allocationReady, 'Provisioning did not settle within the fixture window');
      assert((device.tenantId == null || same(device.tenantId, tenantId)) &&
        (cohort.brand ? device.resellerName == null || device.resellerName === partner.display_name : device.resellerName == null),
      'Conflicting inventory ownership');
      if (device.tenantId == null) {
        if (cohort.brand) {
          if (device.resellerName == null) {
            await request(platform, 'PUT', `/platform/resellers/${resellerId}/inventory/${id(device.id)}`, { assign: true }, [204]);
          }
          const stock = await read(reseller, `/reseller/inventory?q=${key}`);
          assert(unique(stock.items, row => same(row.id, device.id) && row.unique_identifier === key),
            'Tracker is not visible in the approved reseller inventory');
          await request(reseller, 'POST', `/reseller/inventory/${id(device.id)}/allocation`, { tenantId }, [204]);
        } else {
          await request(platform, 'PATCH', `${deviceRoute}/allocation`, { action: 'allocate', tenantId });
        }
      }
      const vehicles = async () => {
        const rows = await read(token, '/vehicles');
        return unique(rows, row => row.registrationNumber === key || row.name === key);
      };
      let vehicle = await vehicles();
      if (!vehicle) {
        await request(token, 'POST', '/vehicles',
          { name: key, registrationNumber: key, traccarDeviceId: id(device.traccarDeviceId) }, [201]);
        vehicle = await vehicles();
      }
      device = await read(platform, deviceRoute);
      if (cohort.brand) {
        const stock = await read(reseller, `/reseller/inventory?q=${key}`);
        assert(unique(stock.items, row => same(row.id, device.id) && same(row.tenant_id, tenantId)),
          'Installed tracker is not scoped to the approved reseller customer');
      }
      assert(vehicle && vehicle.name === key && vehicle.registrationNumber === key &&
        same(vehicle.tenantId, tenantId) && same(vehicle.traccarDeviceId, device.traccarDeviceId) &&
        same(device.tenantId, tenantId) && same(device.vehicleId, vehicle.id) &&
        device.lifecycleStatus === 'installed' && Number.isFinite(Date.parse(device.installedAt)),
      'Vehicle, tracker or trusted installation differs from approval');
      const vehicleId = id(vehicle.id);
      await asset(token, `/vehicles/${vehicleId}/image`, `/vehicles/${vehicleId}/image`, 'POST', 'image', input.vehicleImage);
      ids.push(vehicleId);
      console.log(`Verified ${key} installed at ${new Date(device.installedAt).toISOString()}`);
    }
    const fence = { name: `sna-demo-${slug}-fence`, enabled: true,
      description: 'Synthetic demo only', geometry: { type: 'circle', center: [24.873, 67.070], radius: 120 }, vehicles: ids };
    const rule = { name: `sna-demo-${slug}-entry`, type: 'entry', severity: 'info', enabled: true,
      inApp: true, email: false, cooldown: 0, threshold: 1, description: 'Synthetic demo only' };
    const settings = () => read(token, '/alerts/settings');
    for (const [collection, wanted, matches] of [
      ['fences', fence, row => row.enabled && row.description === fence.description &&
        row.geometry.type === 'circle' && row.geometry.radius === 120 &&
        String(row.geometry.center) === String(fence.geometry.center) &&
        row.vehicles.map(String).sort().join() === [...ids].sort().join()],
      ['rules', rule, row => row.enabled && row.type === 'entry' && row.severity === 'info' &&
        row.in_app && !row.email && row.cooldown === 0 && row.threshold === 1 &&
        row.vehicle_id == null && row.group_id == null && row.description === rule.description],
    ]) {
      assert((await settings())[collection].length < 500, 'Settings listing may be truncated');
      let existing = unique((await settings())[collection], row => row.name === wanted.name);
      if (!existing) {
        await request(token, 'POST', `/alerts/${collection === 'fences' ? 'geofences' : 'rules'}`, wanted, [201]);
        existing = unique((await settings())[collection], row => row.name === wanted.name);
      }
      assert(existing && matches(existing), 'Existing alert policy differs; no overwrite attempted');
    }
  }
}

if (process.argv.length === 3 && process.argv[2] === '--help') {
  console.log('Fixture runner is invoked through the approved deploy.sh initialize-fixtures stage.');
} else {
  (async () => {
    assert(process.platform === 'linux' && process.getuid() === 0 && process.env.SNA_APPROVED_FIXTURE_STAGE === '1',
      'Run only through the approved fixture stage');
    await reconcile(JSON.parse(readPrivate('/etc/sna-demo/fixtures.json')));
  })().catch(() => {
    // API response bodies, manifest values and token-bearing errors stay private.
    console.error('Fixture reconciliation stopped. Read back identified resources before retrying.');
    process.exitCode = 1;
  });
}
