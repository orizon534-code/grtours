import { CONFIG } from "../config.js";
import { hasCoords } from "./utils.js";

export function customerPhoto(value) {
  if (!value?.trim()) return "";
  try {
    const url=new URL(value,location.origin);
    if (url.username || url.password) return "";
    if (url.origin===location.origin) return url.href;
    const storage=new URL(CONFIG.SUPABASE_URL);
    return url.origin===storage.origin && url.pathname.startsWith("/storage/v1/object/public/trip-images/") ? url.href : "";
  } catch { return ""; }
}

export function directions(stops,{pinsOnly=false}={}) {
  const points=stops.map(stop => hasCoords(stop) ? `${stop.lat},${stop.lng}` :
    !pinsOnly && stop.title ? `${stop.title}, Karnataka` : "").filter(Boolean);
  if (!points.length || (pinsOnly && points.length<2)) return "";
  if (points.length===1) return mapsURL(stops[0]);
  const url=new URL("https://www.google.com/maps/dir/");
  url.search=new URLSearchParams({api:"1",origin:points[0],destination:points.at(-1)});
  if (points.length>2) url.searchParams.set("waypoints",points.slice(1,-1).slice(0,9).join("|"));
  return url.href;
}

const mapQuery = stop => hasCoords(stop) ? `${stop.lat},${stop.lng}` :
  [stop.title,stop.region,"India"].filter(Boolean).join(", ");
export const mapsURL = stop => "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(mapQuery(stop));
