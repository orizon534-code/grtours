import { CONFIG } from "../config.js";

export const configured = /^https:\/\/[^/]+/.test(CONFIG.SUPABASE_URL) &&
  !CONFIG.SUPABASE_URL.includes("YOUR-PROJECT") && Boolean(CONFIG.SUPABASE_ANON_KEY) &&
  CONFIG.SUPABASE_ANON_KEY !== "YOUR-PUBLIC-ANON-KEY";

let client;
async function connection() {
  client ??= import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm")
    .then(({createClient}) => createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY));
  return client;
}

async function data(request) {
  const {data: result, error} = await request;
  if (error) throw error;
  return result;
}
async function rpc(name, params) {
  return data((await connection()).rpc(name, params));
}
export const getTrip = token => rpc("get_trip", {p_token:token});
export const trackView = token => rpc("track_view", {p_token:token});
export const customerSave = (token, stops) => rpc("customer_save", {p_token:token,p_stops:stops});
export const isAdmin = () => rpc("is_admin");
export const saveTrip = (trip, stops) => rpc("admin_save_trip", {p_trip:trip,p_stops:stops});
export const restoreStops = id => rpc("admin_restore_stops", {p_activity_id:id});

export async function session() { return (await data((await connection()).auth.getSession())).session; }
export async function signIn(email, password) {
  return data((await connection()).auth.signInWithPassword({email,password}));
}
export async function signOut() { return data((await connection()).auth.signOut()); }
export async function changePassword(password) {
  return data((await connection()).auth.updateUser({password}));
}
export async function listTrips() {
  return data((await connection()).from("trips").select("*").order("created_at",{ascending:false}));
}
export async function updateTrip(id, changes) {
  return data((await connection()).from("trips").update(changes).eq("id",id).select().single());
}
export async function deleteTrip(id) {
  return data((await connection()).from("trips").delete().eq("id",id));
}
export async function listStops(id) {
  const table = (await connection()).from("stops").select("*");
  return data((id ? table.eq("trip_id",id) : table).order("day").order("position"));
}
export async function listPlaces() {
  return data((await connection()).from("places").select("*").order("sort").order("name"));
}
export async function savePlace(place) {
  const {id, ...values} = place;
  const table = (await connection()).from("places");
  return data((id ? table.update(values).eq("id",id) : table.insert(values)).select().single());
}
export async function deletePlace(id) {
  return data((await connection()).from("places").delete().eq("id",id));
}
export async function listTemplates() {
  return data((await connection()).from("templates").select("*").order("sort"));
}
export async function listActivity(id) {
  return data((await connection()).from("activity").select("*").eq("trip_id",id).order("created_at",{ascending:false}));
}
export async function subscribe(onActivity, onTrip) {
  const sb = await connection();
  const channel = sb.channel("gr-admin")
    .on("postgres_changes",{event:"INSERT",schema:"public",table:"activity"}, ({new: row}) => onActivity(row,true))
    .on("postgres_changes",{event:"UPDATE",schema:"public",table:"activity"}, ({new: row}) => onActivity(row,false))
    .on("postgres_changes",{event:"UPDATE",schema:"public",table:"trips"}, ({new: row}) => onTrip(row))
    .subscribe();
  return () => sb.removeChannel(channel);
}
export async function uploadPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const factor = Math.min(1,1200 / bitmap.width,1600 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1,Math.round(bitmap.width * factor));
  canvas.height = Math.max(1,Math.round(bitmap.height * factor));
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  const encode = type => new Promise(resolve => canvas.toBlob(resolve,type,.8));
  let blob = await encode("image/webp");
  if (blob?.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob || !["image/webp","image/jpeg"].includes(blob.type)) throw new Error("IMAGE_ENCODING");
  const path = `trips/${crypto.randomUUID()}.${blob.type === "image/webp" ? "webp" : "jpg"}`;
  const bucket = (await connection()).storage.from("trip-images");
  await data(bucket.upload(path,blob,{contentType:blob.type,cacheControl:"31536000",upsert:false}));
  return bucket.getPublicUrl(path).data.publicUrl;
}
