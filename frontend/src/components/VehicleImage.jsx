import { useEffect, useState } from "react";
import { CarFront } from "lucide-react";
import { tenantApi } from "../services/api";

// Images require Bearer authentication.
// Fetch the image as a Blob instead of using
// the database imageUrl directly in an img tag.
export default function VehicleImage({
  vehicleId,
  imageUrl,
  className = "",
}) {
  const [source, setSource] = useState(null);
  const [failedSource, setFailedSource] = useState(null);

  useEffect(() => {
    if (!vehicleId || !imageUrl) {
      return undefined;
    }

    const controller = new AbortController();
    let objectUrl = null;

    async function loadImage() {
      try {
        const response = await tenantApi.get(
          `/vehicles/${vehicleId}/image`,
          {
            responseType: "blob", signal:controller.signal,
          }
        );

        if (controller.signal.aborted) {
          return;
        }

        objectUrl = URL.createObjectURL(response.data);
        setSource({ url:objectUrl, vehicleId, imageUrl });
      } catch {
        if (!controller.signal.aborted) {
          setSource(null);
        }
      }
    }

    loadImage();

    return () => {
      controller.abort();

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [vehicleId, imageUrl]);

  const url = source?.vehicleId === vehicleId && source?.imageUrl === imageUrl ? source?.url : null;
  if (!url || failedSource === url) {
    return (
      <div
        className={`customer-vehicle-fallback ${className}`}
        aria-hidden="true"
      >
        <span><CarFront aria-hidden="true" strokeWidth={1.6} /></span>
      </div>
    );
  }

  return (
    <img
      src={url}
      onError={() => setFailedSource(url)}
      alt=""
      className={`customer-vehicle-photo object-cover ${className}`}
    />
  );
}
