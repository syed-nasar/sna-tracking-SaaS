// Vehicle photograph actions shared by the customer route (/api/vehicles/:id/image) and the Platform and Reseller
// operator workspace (WC-03 / WC-D05). The caller has already proved access to `vehicle` within `tenantId`.
// Uploads are content-sniffed (JPG, PNG, WebP), stored under a generated name, and swapped with an optimistic check on
// the previous reference; a file is deleted only when no vehicle still references it. No URL is ever accepted from
// the client (Step 33.9.8 remains deferred for the general create/update APIs; this path never takes a URL).
const vehicleRepository = require("../repositories/vehicle.repository");
const imageService = require("./vehicle-image.service");

async function sendImage(res, tenantId, vehicle) {
  if (!vehicle.image_url || await vehicleRepository.imageReferenceExists(vehicle.image_url, tenantId)) {
    return res.status(404).json({ message: "Vehicle image not found" });
  }
  const imageBuffer = await imageService.readImage(vehicle.image_url);
  if (!imageBuffer) return res.status(404).json({ message: "Vehicle image file not found" });
  const format = imageService.detectImageFormat(imageBuffer);
  if (!format) return res.status(500).json({ message: "Invalid stored vehicle image" });
  res.setHeader("Content-Type", imageService.IMAGE_FORMATS[format].mimeType);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(imageBuffer);
}

async function cleanup(imageUrl, label) {
  try {
    if (!await vehicleRepository.imageReferenceExists(imageUrl)) await imageService.deleteImage(imageUrl);
  } catch (cleanupError) {
    console.error(label, cleanupError.message);
  }
}

// Returns { status, body }.
async function replaceImage(tenantId, current, file, imageType) {
  if (!file) return { status: 400, body: { message: "Image file is required" } };
  if (!["photo", "illustration"].includes(imageType)) return { status: 400, body: { message: "Image type must be photo or illustration" } };
  const format = imageService.detectImageFormat(file.buffer);
  if (!format) return { status: 400, body: { message: "Only valid JPG, PNG, or WebP images are allowed" } };
  let savedImage = null;
  try {
    savedImage = await imageService.saveImage(file.buffer, format);
    const updated = await vehicleRepository.updateVehicleImage(tenantId, current.id,
      { previousUrl: current.image_url, imageUrl: savedImage.imageUrl, imageType });
    if (!updated) {
      await imageService.deleteImage(savedImage.imageUrl);
      return { status: 409, body: { message: "Vehicle or image changed. Refresh and try again." } };
    }
    // Remove the previous file only after the database update.
    if (current.image_url && current.image_url !== savedImage.imageUrl) await cleanup(current.image_url, "Old vehicle image cleanup failed:");
    return { status: 200, body: { vehicleId: updated.id, imageUrl: updated.image_url, imageType: updated.image_type,
      message: "Vehicle image uploaded successfully" } };
  } catch (error) {
    if (savedImage) {
      try { await imageService.deleteImage(savedImage.imageUrl); } catch (cleanupError) { console.error("Uploaded image cleanup failed:", cleanupError.message); }
    }
    throw error;
  }
}

async function removeImage(tenantId, current) {
  if (!current.image_url) return { status: 404, body: { message: "Vehicle image not found" } };
  const updated = await vehicleRepository.updateVehicleImage(tenantId, current.id,
    { previousUrl: current.image_url, imageUrl: null, imageType: null });
  if (!updated) return { status: 409, body: { message: "Vehicle or image changed. Refresh and try again." } };
  await cleanup(current.image_url, "Vehicle image cleanup failed:");
  return { status: 200, body: { vehicleId: updated.id, imageUrl: null, imageType: null, message: "Vehicle image removed successfully" } };
}

module.exports = { sendImage, replaceImage, removeImage };
