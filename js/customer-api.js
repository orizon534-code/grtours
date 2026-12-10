import { CONFIG } from "../config.js";

const base = CONFIG.SUPABASE_URL.replace(/\/+$/, "");
const key = CONFIG.SUPABASE_ANON_KEY;
export const configured = /^https:\/\/[^/]+/.test(base) &&
  !base.includes("YOUR-PROJECT") && Boolean(key) && key !== "YOUR-PUBLIC-ANON-KEY";

async function rpc(name, body) {
  const headers = {apikey:key, "Content-Type":"application/json"};
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  const response = await fetch(`${base}/rest/v1/rpc/${name}`,{
    method:"POST", headers, body:JSON.stringify(body)
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(result?.message || "Request failed");
  return result;
}

export const getTrip = token => rpc("get_trip",{p_token:token});
export const trackView = token => rpc("track_view",{p_token:token});
export const customerSave = (token,stops) => rpc("customer_save",{p_token:token,p_stops:stops});
