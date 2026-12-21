import { useEffect, useState } from "react";
import { CarFront } from "lucide-react";
import { tenantApi } from "../services/api";
import { vehicleIconKey } from "./vehicle-icon-catalog";
import { vehicleIllustrationSvg } from "./vehicle-illustrations";

// Images require Bearer authentication.
// Fetch the image as a Blob instead of using
// the database imageUrl directly in an img tag.
// IMG-CATALOG-01: without an authorized upload, the vehicle's category illustration (original SNA artwork,
// recorded in the image catalog; WC-06 side-view artwork, not the enlarged map icon) is shown when its map icon is known, and the generic symbol otherwise.
export default function VehicleImage({
  vehicleId,
  imageUrl,
  className = "",
  previewUrl,
  fit = "cover",
  iconKey = null,
}) {
  const [source, setSource] = useState(null);
  const [failedSource, setFailedSource] = useState(null);
  const [loadedSource, setLoadedSource] = useState(null);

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
          setSource({ url:null, vehicleId, imageUrl });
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

  const current = source?.vehicleId === vehicleId && source?.imageUrl === imageUrl ? source : null;
  const url = previewUrl ?? current?.url;
  const failed = url ? failedSource === url : Boolean(current);
  const loaded = Boolean(url && !failed && loadedSource === url);
  const state = loaded ? "loaded" : failed ? "failed" : previewUrl || (vehicleId && imageUrl) ? "loading" : "missing";
  return (
    <div className={`customer-vehicle-image ${className}`} data-image-state={state}>
      {!loaded && <div className="customer-vehicle-fallback" aria-hidden="true" data-fallback={iconKey ? "category" : "generic"}>
        {iconKey
          ? <span data-vehicle-illustration={vehicleIconKey(iconKey)} dangerouslySetInnerHTML={{ __html: vehicleIllustrationSvg(vehicleIconKey(iconKey)) }} />
          : <span><CarFront aria-hidden="true" strokeWidth={1.6} /></span>}
      </div>}
      {url && !failed && <img
        src={url}
        onLoad={() => setLoadedSource(url)}
        onError={() => setFailedSource(url)}
        alt={previewUrl ? "Selected vehicle preview" : ""}
        className={`customer-vehicle-photo ${fit === "contain" ? "object-contain" : "object-cover"}`}
        data-loaded={loaded}
      />}
    </div>
  );
}
