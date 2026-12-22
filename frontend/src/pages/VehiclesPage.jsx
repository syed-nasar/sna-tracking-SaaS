import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import CustomerVehicleCard from "../components/CustomerVehicleCard";
import { formatCount } from "../components/design-system-format";
import CustomerPageHeader from "../components/CustomerPageHeader";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";

import {
  Check,
  CircleAlert,
  ImagePlus,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";

import TenantLayout from "../components/TenantLayout";
import FleetGroupFilter from "../components/FleetGroupFilter";
import VehicleImage from "../components/VehicleImage";
import VehicleIconBadge from "../components/VehicleIconBadge";
import { useMapIcons } from "../components/vehicle-icons";
import VehicleOperations from "../components/VehicleOperations";
import VehicleGpsInstallation from "../components/VehicleGpsInstallation";
import { Pagination } from "../components/EnterpriseUi";
import { Button, Modal, RefreshButton, SearchField, StatusBadge } from "../components/WorkspaceUi";
import { useAuth } from "../context/auth-context";
import { useBrand } from "../context/brand";
import { tenantApi } from "../services/api";
import { VEHICLE_ICONS } from "../components/vehicle-icon-catalog";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const EMPTY_FORM = {
  name: "",
  registrationNumber: "",
  make: "",
  model: "",
  traccarDeviceId: "",
  status: "active",
  // UVW-13 single-window onboarding (new vehicles only).
  gpsMode: "none",
  uniqueId: "",
  gpsName: "",
  manufacturer: "",
  gpsModel: "",
  iconCategory: "",
  simLabel: "",
  simNotes: "",
};
const ONBOARDING_DEFAULTS = { canRegister: false, canEditSim: false, iconCatalog: [] };
const titleCase = value => value.charAt(0).toUpperCase() + value.slice(1);

const inputClass = "field-control";

function getErrorMessage(error, fallback) {
  return (
    error.response?.data?.message ||
    error.message ||
    fallback
  );
}

function FormField({
  label,
  required = false,
  children,
}) {
  return (
    <label className="ds-field">
      <span>
        {label}
        {required && (
          <span className="ml-1 text-negative">*</span>
        )}
      </span>
      {children}
    </label>
  );
}

const VehicleWorkspace = lazy(() => import("./VehicleWorkspace"));

// AUTODEV-02: directory filtering and ordering over fields the vehicle list already returns. A vehicle without an
// installed tracker is "Not installed"; otherwise its reported connectivity is used as-is (online, offline, unknown).
const GPS_ORDER = { online: 0, offline: 1, unknown: 2, none: 3 };
const gpsKey = vehicle => vehicle.traccarDeviceId == null ? "none" : (vehicle.gpsStatus in GPS_ORDER ? vehicle.gpsStatus : "unknown");
const byName = (a, b) => (a.name ?? "").localeCompare(b.name ?? "") || String(a.id).localeCompare(String(b.id));
const updatedAt = vehicle => { const at = Date.parse(vehicle.lastUpdate ?? ""); return Number.isFinite(at) ? at : -Infinity; };
const VEHICLE_SORTS = {
  name: byName,
  status: (a, b) => GPS_ORDER[gpsKey(a)] - GPS_ORDER[gpsKey(b)] || byName(a, b),
  updated: (a, b) => updatedAt(b) - updatedAt(a) || byName(a, b),
  registration: (a, b) => (a.registrationNumber ? 0 : 1) - (b.registrationNumber ? 0 : 1)
    || (a.registrationNumber ?? "").localeCompare(b.registrationNumber ?? "") || byName(a, b),
};

export default function VehiclesPage() {
  const [location, setLocation] = useSearchParams();
  const workspaceId = location.get("vehicle");
  const archived = location.get("archive")==="1";
  const brand = useBrand();
  const supportName = brand?.display_name || "SNA Technologies";
  const { session } = useAuth();

  const profile = session?.profile;
  const role = profile?.role;
  const isPersonal = profile?.customerType === "personal";
  const isBusiness = profile?.customerType === "business";
  const labels = isPersonal
    ? {
        layoutTitle: "My Vehicles",
        eyebrow: "Personal Vehicle Tracking",
        heading: "My Vehicles",
        description: "View and manage your vehicles, GPS trackers, and vehicle photos.",
        directoryTitle: "My Vehicle Directory",
        searchPlaceholder: "Search my vehicles...",
        emptyMessage: `You haven't added any vehicles yet. Contact ${supportName} to register your first vehicle and start tracking.`,
        noDevicesMessage: `No unused GPS devices are allocated to your account. Contact ${supportName}.`,
      }
    : {
        layoutTitle: "Vehicle Management",
        eyebrow: "Fleet Operations",
        heading: "Fleet Vehicles",
        description: "View vehicles, manage GPS tracker associations, and upload vehicle photos.",
        directoryTitle: "Vehicle Directory",
        searchPlaceholder: "Search fleet vehicles...",
        emptyMessage: "No vehicles registered for your company yet.",
        noDevicesMessage: `No unused GPS devices are allocated to your company. Contact ${brand?.display_name || "your platform administrator"}.`,
      };

  const canManage =
    role === "tenant_admin" ||
    role === "manager";

  const [vehicles, setVehicles] = useState([]);
  const mapIcons = useMapIcons(vehicles.length);
  const [availableDevices, setAvailableDevices] =
    useState([]);

  const [loading, setLoading] = useState(true);
  const [onboardingOptions, setOnboardingOptions] = useState(ONBOARDING_DEFAULTS);
  const [devicesLoading, setDevicesLoading] =
    useState(false);
  const [saving, setSaving] = useState(false);
  const [removingImage, setRemovingImage] =
    useState(false);

  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const imagePicker = useRef(null);
  const vehicleSubmission = useRef(false);
  const [success, setSuccess] = useState("");
  // UVW-13: after a vehicle is created, offer the guided setup for its tracker, SIM and icon.
  const [createdVehicleId, setCreatedVehicleId] = useState(null);

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
  const [gpsFilter, setGpsFilter] = useState("");
  const [vehiclePage, setVehiclePage] = useState(0);
  const [groupFilter, setGroupFilter] = useState("");
  const [operationsId, setOperationsId] = useState(null);
  const [installationVehicle, setInstallationVehicle] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] =
    useState(null);

  const [form, setForm] = useState({
    ...EMPTY_FORM,
  });

  const [selectedImage, setSelectedImage] =
    useState(null);
  const [imageType, setImageType] =
    useState("photo");
  const [previewUrl, setPreviewUrl] =
    useState(null);

  const loadVehicles = useCallback(async (signal) => {
    try {
      const response = await tenantApi.get(
        "/vehicles", { signal,params:archived ? {archive:"1"} : undefined }
      );

      if (!Array.isArray(response.data)) {
        throw new Error(
          "Unexpected vehicles API response"
        );
      }

      if (signal?.aborted) return;
      setError("");
      setVehicles(response.data);
    } catch (err) {
      if (signal?.aborted) return;
      setError(
        getErrorMessage(
          err,
          "Unable to load vehicles"
        )
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [archived]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void loadVehicles(controller.signal);
    });
    return () => controller.abort();
  }, [loadVehicles]);

  function refreshVehicles() {
    setLoading(true);
    setError("");
    return loadVehicles();
  }

  useEffect(() => {
    if (previewUrl) return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const activeGroup = isBusiness && (groupFilter === "ungrouped" ||
    vehicles.some((vehicle) => vehicle.groupId === groupFilter)) ? groupFilter : "";
  const operationsVehicle = vehicles.find((vehicle) => vehicle.id === operationsId);

  const filteredVehicles = useMemo(() => {
    const query = search.trim().toLowerCase();

    const matches = vehicles.filter((vehicle) =>
      Boolean(vehicle.archivedAt) === archived &&
      (!activeGroup || (vehicle.groupId ?? "ungrouped") === activeGroup) &&
      (!gpsFilter || archived || gpsKey(vehicle) === gpsFilter) &&
      (!query || [
        vehicle.name,
        vehicle.registrationNumber,
        vehicle.make,
        vehicle.model,
        vehicle.traccarDeviceId,
        vehicle.id,
        vehicle.fleetNumber,
        vehicle.groupName,
        vehicle.driverName,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(query)
      ))
    );
    if (VEHICLE_SORTS[sort]) matches.sort(VEHICLE_SORTS[sort]);
    return matches;
  }, [vehicles, search, activeGroup, sort, archived, gpsFilter]);
  const [pageSize, setPageSize] = useState(10);
  const currentPage = Math.min(vehiclePage, Math.max(0, Math.ceil(filteredVehicles.length / pageSize) - 1));
  const displayedVehicles = filteredVehicles.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const loadAvailableDevices = async () => {
    setDevicesLoading(true);
    setFormError("");

    try {
      // UVW-13: one request returns the customer's verified trackers and what this user may do.
      const response = await tenantApi.get(
        "/vehicles/onboarding/options"
      );

      if (!Array.isArray(response.data?.trackers)) {
        throw new Error(
          "Unexpected GPS devices API response"
        );
      }

      setAvailableDevices(response.data.trackers.map(tracker => ({
        traccarDeviceId: tracker.traccarDeviceId, deviceName: tracker.name, uniqueId: tracker.identifier, hasSim: tracker.hasSim,
      })));
      setOnboardingOptions({ canRegister: Boolean(response.data.canRegister), canEditSim: Boolean(response.data.canEditSim),
        iconCatalog: Array.isArray(response.data.iconCatalog) ? response.data.iconCatalog : [] });
    } catch (err) {
      setAvailableDevices([]);
      setOnboardingOptions(ONBOARDING_DEFAULTS);

      setFormError(
        getErrorMessage(
          err,
          "Unable to load available GPS devices"
        )
      );
    } finally {
      setDevicesLoading(false);
    }
  };

  const resetImageSelection = () => {
    setSelectedImage(null);
    setPreviewUrl(null);
    setImageType("photo");
  };

  const openAddModal = () => {
    if (!canManage) return;

    setEditingVehicle(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
    setSuccess("");
    setAvailableDevices([]);
    resetImageSelection();
    setModalOpen(true);

    loadAvailableDevices();
  };

  const openEditModal = (vehicle) => {
    if (!canManage) return;

    setEditingVehicle(vehicle);

    setForm({
      name: vehicle.name || "",
      registrationNumber:
        vehicle.registrationNumber || "",
      make: vehicle.make || "",
      model: vehicle.model || "",
      traccarDeviceId: String(
        vehicle.traccarDeviceId || ""
      ),
      status: vehicle.status || "active",
    });

    setImageType(
      vehicle.imageType || "photo"
    );

    setSelectedImage(null);
    setPreviewUrl(null);
    setFormError("");
    setSuccess("");
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving || removingImage) return;

    setModalOpen(false);
    setEditingVehicle(null);
    setFormError("");
    resetImageSelection();
  };

  const updateField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleImageSelection = (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setFormError(
        "Please select a JPG, PNG, or WebP image."
      );
      event.target.value = "";
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setFormError(
        "Vehicle image must be 5 MB or smaller."
      );
      event.target.value = "";
      return;
    }

    setSelectedImage(file);
    setPreviewUrl(URL.createObjectURL(file));
    setFormError("");
    event.target.value = "";
  };

  const uploadVehicleImage = async (
    vehicleId,
    file
  ) => {
    const data = new FormData();

    data.append("image", file);
    data.append("imageType", imageType);

    await tenantApi.post(
      `/vehicles/${vehicleId}/image`,
      data,
      {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      }
    );
  };

  const handleRemoveImage = async () => {
    if (
      !editingVehicle ||
      !editingVehicle.imageUrl ||
      removingImage ||
      saving
    ) {
      return;
    }

    setRemovingImage(true);
    setFormError("");

    try {
      await tenantApi.delete(
        `/vehicles/${editingVehicle.id}/image`
      );

      setEditingVehicle((current) => ({
        ...current,
        imageUrl: null,
        imageType: null,
      }));

      setVehicles((current) =>
        current.map((vehicle) =>
          String(vehicle.id) ===
          String(editingVehicle.id)
            ? {
                ...vehicle,
                imageUrl: null,
                imageType: null,
              }
            : vehicle
        )
      );

      resetImageSelection();
      setSuccess(
        "Vehicle image removed successfully."
      );
    } catch (err) {
      setFormError(
        getErrorMessage(
          err,
          "Unable to remove vehicle image"
        )
      );
    } finally {
      setRemovingImage(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!canManage || saving || vehicleSubmission.current) return;
    vehicleSubmission.current = true;

    setSaving(true);
    setFormError("");
    setSuccess("");

    try {
      let savedVehicleId;
      if (editingVehicle) {
        const response = await tenantApi.patch(
          `/vehicles/${editingVehicle.id}`,
          {
            name: form.name.trim(),
            registrationNumber:
              form.registrationNumber.trim() ||
              null,
            make: form.make.trim() || null,
            model: form.model.trim() || null,
            status: form.status,
          }
        );

        savedVehicleId = response.data.id;
      } else {
        // UVW-13: vehicle, tracker, map icon and SIM details in one all-or-nothing submission.
        const gps = form.gpsMode === "existing" ? { mode: "existing", traccarDeviceId: form.traccarDeviceId }
          : form.gpsMode === "register" ? { mode: "register", uniqueId: form.uniqueId.trim(), name: form.gpsName.trim(),
            manufacturer: form.manufacturer.trim() || null, model: form.gpsModel.trim() || null } : { mode: "none" };
        const simDetails = form.gpsMode === "existing" && (form.simLabel.trim() || form.simNotes.trim())
          ? { ...(form.simLabel.trim() ? { customerLabel: form.simLabel.trim() } : {}), ...(form.simNotes.trim() ? { customerNotes: form.simNotes.trim() } : {}) }
          : null;
        const response = await tenantApi.post(
          "/vehicles/onboarding",
          {
            vehicle: {
              name: form.name.trim(),
              registrationNumber:
                form.registrationNumber.trim() ||
                null,
              make: form.make.trim() || null,
              model: form.model.trim() || null,
            },
            gps,
            ...(form.iconCategory ? { mapIcon: { category: form.iconCategory } } : {}),
            ...(simDetails ? { sim: simDetails } : {}),
          }
        );

        savedVehicleId = response.data.vehicle.id;
      }

      if (selectedImage) {
        try {
          await uploadVehicleImage(
            savedVehicleId,
            selectedImage
          );
        } catch (uploadError) {
          setFormError(
            `Vehicle details were saved, but image upload failed: ${getErrorMessage(
              uploadError,
              "Unknown upload error"
            )}`
          );

          await loadVehicles();
          return;
        }
      }

      setSuccess(
        editingVehicle
          ? "Vehicle updated successfully."
          : "Vehicle created successfully."
      );
      setCreatedVehicleId(editingVehicle ? null : String(savedVehicleId));

      setModalOpen(false);
      setEditingVehicle(null);
      resetImageSelection();

      await loadVehicles();
    } catch (err) {
      setFormError(
        getErrorMessage(
          err,
          "Unable to save vehicle"
        )
      );
    } finally {
      vehicleSubmission.current = false;
      setSaving(false);
    }
  };

  const directoryVehicles = vehicles.filter(vehicle => Boolean(vehicle.archivedAt)===archived);
  const workspaceVehicle = directoryVehicles.find(vehicle => String(vehicle.id) === workspaceId);
  const vehicleActions = vehicle => <div className="flex flex-wrap gap-2">
    {workspaceId !== String(vehicle.id) && <Link className="ds-button" to={`/vehicles?vehicle=${vehicle.id}${archived?"&archive=1":""}`}>Open Workspace</Link>}
    {!archived && canManage && <Button onClick={() => setInstallationVehicle(vehicle)} aria-label={`GPS device for ${vehicle.name}`}>GPS Device</Button>}
    {!archived && isBusiness && <Button onClick={() => setOperationsId(vehicle.id)} aria-label={`Operations for ${vehicle.name}`}>Operations</Button>}
    {!archived && canManage ? <Button onClick={() => openEditModal(vehicle)} aria-label={`Edit ${vehicle.name}`}>
      <Pencil size={14} aria-hidden="true" /> Edit
    </Button> : !isBusiness && <span className="text-xs text-muted">View Only</span>}
  </div>;

  return (
    <TenantLayout title={labels.layoutTitle}>
      <main className="mx-auto max-w-screen-2xl px-4 py-5 sm:px-7 sm:py-7">
        {!workspaceVehicle && <CustomerPageHeader title={archived?"Archived Vehicles":labels.heading} description={archived?"Review retained vehicle records.":labels.description}>
          <div className="flex flex-wrap items-center gap-2">
            <RefreshButton busy={loading} onRefresh={() => void refreshVehicles()} />
            <Link to={archived?"/vehicles":"/vehicles?archive=1"} className="ds-button">{archived?"Active Vehicles":"Archived Vehicles"}</Link>
            {!archived && <Link to="/devices" className="ds-button">
              Device Connectivity
            </Link>}

            {canManage && !archived && (
              <Button
                type="button"
                onClick={openAddModal}
                variant="primary"
              >
                <Plus size={18} />
                Add Vehicle
              </Button>
            )}
          </div>
        </CustomerPageHeader>}

        {success && (
          <div
            role="status"
            className="mb-6 flex items-center gap-3 rounded-xl border border-positive-line bg-positive-soft p-4 text-sm text-positive"
          >
            <Check size={18} />
            {success}
            {createdVehicleId && success === "Vehicle created successfully." &&
              <Link className="font-semibold underline" to={`/vehicles?vehicle=${createdVehicleId}&setup=1`}
                onClick={() => setSuccess("")}>Set up this vehicle</Link>}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-center gap-3 rounded-xl border border-negative-line bg-negative-soft p-4 text-sm text-negative"
          >
            <CircleAlert size={18} />
            {error}
          </div>
        )}

        {workspaceId && !loading && !error && (workspaceVehicle ?
          <Suspense fallback={<p role="status">Loading vehicle workspace…</p>}>
            <VehicleWorkspace key={workspaceId} vehicle={workspaceVehicle} location={location} setLocation={setLocation}
              actions={vehicleActions(workspaceVehicle)} onAdd={canManage && !archived ? openAddModal : undefined}
              onSaved={loadVehicles} />
          </Suspense> :
          <p role="status">This vehicle is unavailable. Choose a vehicle from the directory.</p>)}
        <section hidden={Boolean(workspaceVehicle && !loading && !error)} className="overflow-hidden rounded-panel border border-line bg-panel shadow-panel">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-6">
            <div>
              <h3 className="text-lg font-bold">
                {labels.directoryTitle}
              </h3>

              <p className="mt-1 text-sm text-subtle">
                {formatCount(vehicles.length, "registered vehicle")}
              </p>
            </div>

            {isBusiness && (
              <div className="w-full sm:w-52">
                <FleetGroupFilter vehicles={vehicles} value={activeGroup} onChange={(value) => { setGroupFilter(value); setVehiclePage(0); }} />
              </div>
            )}
            <label className="ds-field w-full sm:w-40">
              <span className="sr-only">Sort vehicles</span>
              <select className="field-control" value={sort} onChange={(event) => { setSort(event.target.value); setVehiclePage(0); }}>
                <option value="default">Default Order</option><option value="name">Name A–Z</option><option value="status">GPS Status</option>
                <option value="updated">Recently Updated</option><option value="registration">Registration A–Z</option>
              </select>
            </label>
            {!archived && <label className="ds-field w-full sm:w-40">
              <span className="sr-only">Filter by GPS status</span>
              <select className="field-control" aria-label="Filter by GPS status" value={gpsFilter} onChange={(event) => { setGpsFilter(event.target.value); setVehiclePage(0); }}>
                <option value="">All GPS Statuses</option><option value="online">Online</option><option value="offline">Offline</option>
                <option value="unknown">Unknown</option><option value="none">Not Installed</option>
              </select>
            </label>}
            {(search || activeGroup || sort !== "default" || gpsFilter) && <Button onClick={() => {
              setSearch(""); setGroupFilter(""); setSort("default"); setGpsFilter(""); setVehiclePage(0);
            }}>Clear Filters</Button>}
            <div className="w-full sm:w-72">
              <SearchField label="Search vehicles" value={search} placeholder={labels.searchPlaceholder}
                onChange={value => { setSearch(value); setVehiclePage(0); }} />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-3 py-20 text-muted">
              <LoaderCircle
                size={22}
                className="animate-spin"
              />
              Loading vehicles...
            </div>
          ) : error ? (
            <div className="py-20 text-center text-sm text-subtle">
              Unable to display vehicles.
              Try refreshing.
            </div>
          ) : filteredVehicles.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-20 text-center">
              <Truck
                size={35}
                className="text-subtle"
              />

              <p className="text-sm text-muted">
                {activeGroup || (gpsFilter && !archived)
                  ? "No vehicles match your filters."
                  : search ? "No vehicles match your search." : labels.emptyMessage}
              </p>
            </div>
          ) : !isBusiness ? (
            <ul className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {displayedVehicles.map(vehicle => <CustomerVehicleCard key={vehicle.id} vehicle={vehicle} iconKey={mapIcons.get(String(vehicle.id))}>
                {vehicleActions(vehicle)}
              </CustomerVehicleCard>)}
            </ul>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Fleet Vehicles Table">
              <table className="ds-table w-full min-w-[900px] text-left">
                <thead className="bg-hover text-xs text-subtle">
                  <tr>
                    {[
                      "Vehicle",
                      "Registration",
                      "GPS Device",
                      "GPS Status",
                      "Vehicle Status",
                      "Actions",
                    ].map((heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="px-6 py-4 font-semibold"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {displayedVehicles.map((vehicle) => (
                    <tr
                      key={vehicle.id}
                      className="border-t border-line hover:bg-hover"
                    >
                      <th scope="row" className="px-4 py-3 font-normal">
                        <div className="flex items-center gap-3">
                          <VehicleImage
                            vehicleId={vehicle.id}
                            imageUrl={vehicle.imageUrl}
                            iconKey={mapIcons.get(String(vehicle.id))}
                            className="h-14 w-20 shrink-0 rounded-xl"
                          />

                          <div>
                            <p className="flex items-center gap-2 font-semibold text-ink">
                              <VehicleIconBadge iconKey={mapIcons.get(String(vehicle.id))} />
                              {/* UVW-14: the name opens the vehicle workspace. */}
                              <Link className="hover:text-accent hover:underline" to={`/vehicles?vehicle=${vehicle.id}${archived?"&archive=1":""}`}>
                                {vehicle.name ||
                                  `Vehicle ${vehicle.id}`}
                              </Link>
                            </p>
                            {isBusiness && (vehicle.groupName || vehicle.driverName) && (
                              <p className="mt-1 text-xs text-muted">
                                {[vehicle.groupName, vehicle.driverName].filter(Boolean).join(" · ")}
                              </p>
                            )}

                            <p className="mt-1 text-xs text-subtle">
                              {[
                                vehicle.make,
                                vehicle.model,
                              ]
                                .filter(Boolean)
                                .join(" ") ||
                                "No model specified"}
                            </p>
                          </div>
                        </div>
                      </th>

                      <td className="px-4 py-3 text-sm text-muted">
                        {/* WC-03: the registration also opens the vehicle workspace. */}
                        {vehicle.registrationNumber
                          ? <Link className="hover:text-accent hover:underline" to={`/vehicles?vehicle=${vehicle.id}${archived?"&archive=1":""}`}>{vehicle.registrationNumber}</Link>
                          : "—"}
                      </td>

                      <td className="px-4 py-3 text-sm text-muted">
                        {vehicle.traccarDeviceId ? `#${vehicle.traccarDeviceId}` : "Not installed"}
                      </td>

                      <td className="px-4 py-3">
                        <StatusBadge
                          domain="connectivity" status={vehicle.gpsStatus}
                        />
                      </td>

                      <td className="px-4 py-3">
                        <StatusBadge
                          domain="lifecycle" status={vehicle.status}
                        />
                      </td>

                      <td className="px-4 py-3">
                        {vehicleActions(vehicle)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!loading && !error && <div className="border-t border-line px-4 py-3">
            <Pagination label="Vehicle Directory Pagination"
              pageData={{ offset: currentPage * pageSize, limit: pageSize, total: filteredVehicles.length }}
              onOffsetChange={offset => setVehiclePage(offset / pageSize)}
              onPageSizeChange={size => { setPageSize(size); setVehiclePage(0); }} />
          </div>}
        </section>
      </main>

      {modalOpen && (
        <Modal labelId="vehicle-modal-title" descriptionId={formError ? "vehicle-form-error" : undefined} onClose={closeModal} busy={saving || removingImage}>
            <div className="flex items-center justify-between border-b border-line p-6">
              <div>
                <h3
                  id="vehicle-modal-title"
                  className="text-xl font-bold"
                >
                  {editingVehicle
                    ? "Edit Vehicle"
                    : "Add Vehicle"}
                </h3>

                <p className="mt-1 text-sm text-subtle">
                  {editingVehicle
                    ? "Update vehicle information and image."
                    : "Register a vehicle using an allocated GPS device."}
                </p>
              </div>

              <Button
                type="button"
                onClick={closeModal}
                disabled={saving || removingImage}
                aria-label="Close form"
                variant="ghost" className="aspect-square"
              >
                <X size={22} />
              </Button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="max-h-[75vh] space-y-5 overflow-y-auto p-6"
            >
              {formError && (
                <div
                  id="vehicle-form-error" role="alert"
                  className="rounded-xl border border-negative-line bg-negative-soft p-3 text-sm text-negative"
                >
                  {formError}
                </div>
              )}

              <FormField
                label="Vehicle Name"
                required
              >
                <input
                  className={inputClass}
                  value={form.name}
                  onChange={(event) =>
                    updateField(
                      "name",
                      event.target.value
                    )
                  }
                  placeholder="e.g. Toyota Corolla"
                  maxLength={150}
                  required
                />
              </FormField>

              <FormField label="Registration Number">
                <input
                  className={inputClass}
                  value={form.registrationNumber}
                  onChange={(event) =>
                    updateField(
                      "registrationNumber",
                      event.target.value
                    )
                  }
                  placeholder="e.g. ABC-123"
                  maxLength={50}
                />
              </FormField>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Make">
                  <input
                    className={inputClass}
                    value={form.make}
                    onChange={(event) =>
                      updateField(
                        "make",
                        event.target.value
                      )
                    }
                    placeholder="Toyota"
                    maxLength={100}
                  />
                </FormField>

                <FormField label="Model">
                  <input
                    className={inputClass}
                    value={form.model}
                    onChange={(event) =>
                      updateField(
                        "model",
                        event.target.value
                      )
                    }
                    placeholder="Corolla"
                    maxLength={100}
                  />
                </FormField>
              </div>

              {editingVehicle ? (
                <>
                  <FormField label="GPS Device">
                    <input
                      className={`${inputClass} cursor-not-allowed opacity-60`}
                      value={form.traccarDeviceId ? `Device #${form.traccarDeviceId}` : "Not installed"}
                      disabled
                    />
                  </FormField>

                  <FormField label="Vehicle Status">
                    <select
                      className={inputClass}
                      value={form.status}
                      onChange={(event) =>
                        updateField(
                          "status",
                          event.target.value
                        )
                      }
                    >
                      <option value="active">
                        Active
                      </option>
                      <option value="inactive">
                        Inactive
                      </option>
                    </select>
                  </FormField>
                </>
              ) : (
                <div className="space-y-4" data-onboarding="gps">
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-semibold">GPS Tracker</legend>
                    {[["none", "No tracker yet", "Add the vehicle now and install a tracker later."],
                      ["existing", "Install a verified tracker", "Choose a tracker already allocated to you."],
                      ...(onboardingOptions.canRegister ? [["register", "Register a new tracker", "The tracker is verified with the tracking service and then installed on this vehicle."]] : [])]
                      .map(([mode, title, hint]) => <label key={mode} className="flex items-start gap-2 text-sm">
                        <input type="radio" name="gpsMode" value={mode} className="mt-1" checked={form.gpsMode === mode}
                          disabled={mode === "existing" && !devicesLoading && availableDevices.length === 0}
                          onChange={() => updateField("gpsMode", mode)} />
                        <span><span className="font-medium">{title}</span><span className="block text-xs text-muted">{hint}</span></span>
                      </label>)}
                  </fieldset>
                  {form.gpsMode === "existing" && <FormField label="Verified GPS Tracker" required>
                    <select
                      className={inputClass}
                      value={form.traccarDeviceId}
                      onChange={(event) => updateField("traccarDeviceId", event.target.value)}
                      disabled={devicesLoading || availableDevices.length === 0}
                      required
                    >
                      <option value="">{devicesLoading ? "Loading GPS devices..." : "Choose a tracker"}</option>
                      {availableDevices.map((device) => (
                        <option key={device.traccarDeviceId} value={device.traccarDeviceId}>
                          {device.deviceName} — {device.uniqueId} (#{device.traccarDeviceId}){device.hasSim ? " · SIM fitted" : ""}
                        </option>
                      ))}
                    </select>
                  </FormField>}
                  {!devicesLoading && !formError && availableDevices.length === 0 && (
                    <p className="text-xs text-caution">{labels.noDevicesMessage}</p>
                  )}
                  {form.gpsMode === "register" && <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Tracker IMEI or Identifier" required>
                      <input className={inputClass} value={form.uniqueId} onChange={(event) => updateField("uniqueId", event.target.value)}
                        maxLength={100} pattern="[A-Za-z0-9][A-Za-z0-9._:\-]{0,99}" required />
                    </FormField>
                    <FormField label="Tracker Name" required>
                      <input className={inputClass} value={form.gpsName} onChange={(event) => updateField("gpsName", event.target.value)} maxLength={150} required />
                    </FormField>
                    <FormField label="Manufacturer">
                      <input className={inputClass} value={form.manufacturer} onChange={(event) => updateField("manufacturer", event.target.value)} maxLength={100} />
                    </FormField>
                    <FormField label="Tracker Model">
                      <input className={inputClass} value={form.gpsModel} onChange={(event) => updateField("gpsModel", event.target.value)} maxLength={100} />
                    </FormField>
                  </div>}
                  {form.gpsMode === "existing" && onboardingOptions.canEditSim &&
                    availableDevices.find(device => String(device.traccarDeviceId) === String(form.traccarDeviceId))?.hasSim &&
                    <div className="grid gap-4 sm:grid-cols-2" data-onboarding="sim">
                      <FormField label="SIM Label (optional)">
                        <input className={inputClass} value={form.simLabel} onChange={(event) => updateField("simLabel", event.target.value)} maxLength={150} />
                      </FormField>
                      <FormField label="SIM Notes (optional)">
                        <input className={inputClass} value={form.simNotes} onChange={(event) => updateField("simNotes", event.target.value)} maxLength={1000} />
                      </FormField>
                    </div>}
                  {onboardingOptions.iconCatalog.length > 0 && <FormField label="Vehicle Category (optional)">
                    <select className={inputClass} value={form.iconCategory} onChange={(event) => updateField("iconCategory", event.target.value)}>
                      <option value="">Suggest from make and model</option>
                      {onboardingOptions.iconCatalog.map(icon => <option key={icon} value={icon}>{VEHICLE_ICONS[icon]?.label ?? titleCase(icon)}</option>)}
                    </select>
                  </FormField>}
                  <p className="text-xs text-muted">Installing a tracker does not start billing. Tracking service is activated separately by your service provider.</p>
                </div>
              )}

              {/* Vehicle Image Section */}
              <div className="rounded-panel border border-line bg-field p-4">
                <div className="mb-4 flex items-center gap-2">
                  <ImagePlus
                    size={19}
                    className="text-accent"
                  />

                  <h4 className="text-sm font-semibold">
                    Vehicle Image
                  </h4>
                </div>

                <div className="mb-4 overflow-hidden rounded-xl border border-line">
                  <VehicleImage vehicleId={editingVehicle?.id} imageUrl={editingVehicle?.imageUrl}
                    previewUrl={previewUrl} fit="contain" className="h-44 w-full" />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="ds-field">
                    <label>
                      Image Type
                    </label>

                    <select
                      value={imageType}
                      onChange={(event) =>
                        setImageType(
                          event.target.value
                        )
                      }
                      disabled={saving || removingImage}
                      className={inputClass}
                    >
                      <option value="photo">
                        Real Photo
                      </option>

                      <option value="illustration">
                        Illustration
                      </option>
                    </select>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-medium text-muted">Upload Image</p>
                    <Button onClick={() => imagePicker.current?.click()} disabled={saving || removingImage}>
                      <Upload size={17} aria-hidden="true" /> Choose File
                    </Button>
                    <input ref={imagePicker} type="file" hidden aria-label="Vehicle Image"
                      accept="image/jpeg,image/png,image/webp" disabled={saving || removingImage}
                      onChange={event => { handleImageSelection(event); event.target.value = ""; }} />

                  </div>
                </div>

                {selectedImage && (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-hover px-3 py-2">
                    <p className="truncate text-xs text-secondary">
                      {selectedImage.name}
                    </p>

                    <Button
                      type="button"
                      onClick={() => { setSelectedImage(null); setPreviewUrl(null); }}
                      disabled={saving}
                      aria-label="Clear selected image"
                      variant="ghost" className="aspect-square"
                    >
                      <X size={16} />
                    </Button>
                  </div>
                )}

                {editingVehicle?.imageUrl &&
                  !selectedImage && (
                    <Button
                      type="button"
                      onClick={handleRemoveImage}
                      disabled={
                        saving || removingImage
                      }
                      variant="danger" className="mt-3"
                    >
                      {removingImage ? (
                        <LoaderCircle
                          size={15}
                          className="animate-spin"
                        />
                      ) : (
                        <Trash2 size={15} />
                      )}

                      Remove Current Image
                    </Button>
                  )}

                <p className="mt-3 text-xs text-subtle">
                  JPG, PNG, or WebP. Maximum 5 MB.
                  Images are accessible only through
                  authenticated vehicle APIs.
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-5">
                <Button
                  type="button"
                  onClick={closeModal}
                  disabled={saving || removingImage}

                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  disabled={
                    saving || removingImage
                  }
                  variant="primary"
                >
                  {saving && (
                    <LoaderCircle
                      size={17}
                      className="animate-spin"
                    />
                  )}

                  {saving
                    ? "Saving..."
                    : editingVehicle
                      ? "Save Changes"
                      : "Create Vehicle"}
                </Button>
              </div>
            </form>
        </Modal>
      )}
      {isBusiness && operationsVehicle && (
        <VehicleOperations key={operationsVehicle.id} vehicle={operationsVehicle} canManage={canManage}
          onClose={() => setOperationsId(null)} onSaved={loadVehicles} />
      )}
      {canManage && installationVehicle && (
        <VehicleGpsInstallation vehicle={installationVehicle}
          onClose={() => setInstallationVehicle(null)} onSaved={removed => {
            setSuccess(removed ? "GPS device removed successfully." : "GPS device installed successfully.");
            void loadVehicles();
          }} />
      )}
    </TenantLayout>
  );
}
