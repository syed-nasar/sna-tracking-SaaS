
const express = require("express");
const multer = require("multer");

const { requireAuth } = require("../middleware/auth.middleware");
const { authorize } = require("../middleware/authorize.middleware");

const vehicleRepository = require("../repositories/vehicle.repository");

const imageService = require("../services/vehicle-image.service");
const actions = require("../services/vehicle-image-actions");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: imageService.MAX_IMAGE_SIZE,
    files: 1,
  },
});

const MAX_ID = 9223372036854775807n;

function parsePositiveId(value) {
  if (!/^[1-9]\d*$/.test(String(value))) {
    return null;
  }

  try {
    const id = BigInt(value);

    return id <= MAX_ID ? String(id) : null;
  } catch {
    return null;
  }
}

async function loadVehicle(req, res, next) {
  const vehicleId = parsePositiveId(req.params.id);

  if (!vehicleId) {
    return res.status(400).json({
      message: "Invalid vehicle ID",
    });
  }

  try {
    const vehicle = await vehicleRepository.getVehicleById(
      req.auth.tenantId,
      vehicleId
    );

    if (!vehicle) {
      return res.status(404).json({
        message: "Vehicle not found",
      });
    }

    req.vehicleRecord = vehicle;

    next();
  } catch (error) {
    next(error);
  }
}

router.use(requireAuth, authorize("vehicles:read"));

const uploadSingle = (req, res, next) => {
  upload.single("image")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") return res.status(413).json({ message: "Image must be 5 MB or smaller" });
      return res.status(400).json({ message: "Invalid image upload" });
    }
    if (error) return next(error);
    next();
  });
};

// GET /api/vehicles/:id/image
router.get("/:id/image", loadVehicle, async (req, res, next) => {
  try { return await actions.sendImage(res, req.auth.tenantId, req.vehicleRecord); } catch (error) { next(error); }
});

// POST /api/vehicles/:id/image
router.post("/:id/image", authorize("vehicles:write"), loadVehicle, uploadSingle, async (req, res, next) => {
  try {
    const { status, body } = await actions.replaceImage(req.auth.tenantId, req.vehicleRecord, req.file, req.body?.imageType);
    return res.status(status).json(body);
  } catch (error) { next(error); }
});

// DELETE /api/vehicles/:id/image
router.delete("/:id/image", authorize("vehicles:write"), loadVehicle, async (req, res, next) => {
  try {
    const { status, body } = await actions.removeImage(req.auth.tenantId, req.vehicleRecord);
    return res.status(status).json(body);
  } catch (error) { next(error); }
});

module.exports = router;
module.exports.upload = upload;
module.exports.uploadSingle = uploadSingle;
