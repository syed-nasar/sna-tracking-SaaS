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

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const EMPTY_FORM = {
  name: "",
  registrationNumber: "",
  make: "",
  model: "",
  traccarDeviceId: "",
  status: "active",
};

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
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-secondary">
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
    if (sort === "name") matches.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
    if (sort === "status") matches.sort((a, b) => (a.gpsStatus ?? "").localeCompare(b.gpsStatus ?? ""));
    return matches;
  }, [vehicles, search, activeGroup, sort, archived]);
  const [pageSize, setPageSize] = useState(10);
  const currentPage = Math.min(vehiclePage, Math.max(0, Math.ceil(filteredVehicles.length / pageSize) - 1));
  const displayedVehicles = filteredVehicles.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const loadAvailableDevices = async () => {
    setDevicesLoading(true);
    setFormError("");

    try {
      const response = await tenantApi.get(
        "/vehicles/available-devices"
      );

      if (!Array.isArray(response.data)) {
        throw new Error(
          "Unexpected GPS devices API response"
        );
      }

      setAvailableDevices(response.data);
    } catch (err) {
      setAvailableDevices([]);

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
        const response = await tenantApi.post(
          "/vehicles",
          {
            name: form.name.trim(),
            registrationNumber:
              form.registrationNumber.trim() ||
              null,
            make: form.make.trim() || null,
            model: form.model.trim() || null,
            traccarDeviceId:
              form.traccarDeviceId || null,
          }
        );

        savedVehicleId = response.data.id;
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
          <div className="flex flex-wrap items-center gap-3">
            <Link to={archived?"/vehicles":"/vehicles?archive=1"} className="ds-button">{archived?"Active Vehicles":"Archived Vehicles"}</Link>
            {!archived && <Link to="/devices" className="ds-button">
              Device Connectivity
            </Link>}
            <RefreshButton busy={loading} onRefresh={() => void refreshVehicles()} />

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
            <label className="w-full sm:w-40">
              <span className="sr-only">Sort vehicles</span>
              <select className="field-control" value={sort} onChange={(event) => { setSort(event.target.value); setVehiclePage(0); }}>
                <option value="default">Default Order</option><option value="name">Name A–Z</option><option value="status">GPS Status</option>
              </select>
            </label>
            {(search || activeGroup || sort !== "default") && <Button onClick={() => {
              setSearch(""); setGroupFilter(""); setSort("default"); setVehiclePage(0);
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
                {activeGroup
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
                              {vehicle.name ||
                                `Vehicle ${vehicle.id}`}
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
                        {vehicle.registrationNumber ||
                          "—"}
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
                <FormField label="GPS Device (optional)">
                  <select
                    className={inputClass}
                    value={form.traccarDeviceId}
                    onChange={(event) =>
                      updateField(
                        "traccarDeviceId",
                        event.target.value
                      )
                    }
                    disabled={
                      devicesLoading ||
                      availableDevices.length === 0
                    }
                  >
                    <option value="">
                      {devicesLoading
                        ? "Loading GPS devices..."
                        : "No GPS device"}
                    </option>

                    {availableDevices.map((device) => (
                      <option
                        key={device.traccarDeviceId}
                        value={device.traccarDeviceId}
                      >
                        {device.deviceName} —{" "}
                        {device.uniqueId} (#
                        {device.traccarDeviceId})
                      </option>
                    ))}
                  </select>

                  {!devicesLoading &&
                    !formError &&
                    availableDevices.length === 0 && (
                      <p className="mt-2 text-xs text-caution">
                        {labels.noDevicesMessage}
                      </p>
                    )}
                </FormField>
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
                  <div>
                    <label className="mb-2 block text-xs font-medium text-muted">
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
