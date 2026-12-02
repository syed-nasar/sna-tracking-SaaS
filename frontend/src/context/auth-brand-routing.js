import { matchPath } from "react-router-dom";

const brandedPaths = ["/r/:slug/login", "/r/:slug/reseller/login", "/r/:slug/accept-invitation", "/r/:slug/activate-admin"];
const publicPaths = ["/", "/login", "/reseller/login", "/accept-invitation", "/platform/login"];

export function authBrandContext(pathname, hostname) {
  const branded = brandedPaths.map(path => matchPath(path, pathname)).find(Boolean);
  const platform = Boolean(matchPath("/platform/login", pathname));
  const publicRoute = Boolean(branded || publicPaths.some(path => matchPath(path, pathname)));
  const slug = branded?.params.slug;
  const invalid = Boolean(branded && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug ?? "")) || (slug?.length ?? 0) > 80;
  const host = publicRoute && !platform && hostname.includes(".") && /[a-z]/i.test(hostname)
    ? hostname : null;
  return { publicRoute, slug, invalid, host, platform };
}

export const resellerBrandLogin = slug => slug ? `/r/${slug}/reseller/login` : "/reseller/login";
