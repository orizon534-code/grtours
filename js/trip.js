import * as api from "./api.js";
import { CONFIG } from "../config.js";
import { s } from "./strings.js";
import { el, button, link, brand, whatsapp, call, tripURL, sorted, grouped, dateLabel, hasCoords,
  imageURL, photo, message, setup, notify, sheet, field, select, category } from "./utils.js";
import { scene, releaseScenes, icon, car, svg } from "./scenes.js";
import { routeMap } from "./route-map.js";

const app = document.getElementById("app");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const preview = new URLSearchParams(location.search).get("preview") === "1";
const tracked = new Set();
let state, pollTimer, saveTimer, frame, map, chips, road, carNode, markers = [];
let undoItem, undoTimer, previousMarker;

function currentToken() {
  try { return decodeURIComponent(location.hash.slice(1)) || new URLSearchParams(location.search).get("t") || ""; }
  catch { return ""; }
}
function loading() {
  app.replaceChildren(el("div",{class:"wrap skeleton","aria-label":s.loading,"aria-busy":"true"},
    el("div"),el("div"),el("div")));
}
function normalize(result) {
  return {...result,stops:sorted(result.stops ?? []),places:result.places ?? []};
}
function cleanPage() {
  map?.dispose();
  map = null;
  releaseScenes(app);
  road = null;
  markers = [];
  previousMarker = null;
}
function inactive() {
  cleanPage();
  app.replaceChildren(message(s.unavailable,s.unavailableText,link(s.whatsapp,whatsapp(),"button primary",true)));
}
async function openTrip() {
  clearTimeout(pollTimer);
  clearTimeout(saveTimer);
  clearTimeout(undoTimer);
  undoItem = null;
  notify("");
  cleanPage();
  const request = {token:currentToken(), snapshot:null, draft:[], editing:false, revision:0, persisted:0, failures:0};
  state = request;
  if (!request.token) { inactive(); return; }
  loading();
  try { await refresh(request,true); }
  catch {
    if (request !== state) return;
    app.replaceChildren(message(s.loadFailed,"",button(s.retry,openTrip,"primary"),link(s.whatsapp,whatsapp(),"button secondary",true)));
  }
}
function samePlan(a,b) {
  return a?.trip.updated_at === b.trip.updated_at &&
    a?.trip.can_edit === b.trip.can_edit && JSON.stringify(a?.stops) === JSON.stringify(b.stops);
}
async function refresh(request, initial = false, force = false) {
  if (request !== state || request.fetching) return;
  const revision = request.revision;
  request.fetching = true;
  try {
    const data = await api.getTrip(request.token);
    if (request !== state) return;
    request.failures = 0;
    if (!force && (request.revision !== revision || request.saving || dirty(request))) return;
    if (!data?.trip) {
      request.snapshot = null;
      request.editing = false;
      inactive();
      return;
    }
    const next = normalize(data);
    if (!preview && !tracked.has(request.token)) {
      tracked.add(request.token);
      api.trackView(request.token).catch(() => {});
    }
    if (!force && samePlan(request.snapshot,next)) {
      request.snapshot.places = next.places;
      return;
    }
    const before = request.snapshot;
    const changed = new Set();
    const oldStops = new Map(before?.stops.map(stop => [stop.id,JSON.stringify(stop)]));
    for (const stop of next.stops) if (oldStops.get(stop.id) !== JSON.stringify(stop)) changed.add(stop.id);
    request.snapshot = next;
    request.draft = next.stops.map(stop => ({...stop}));
    if (!next.trip.can_edit) request.editing = false;
    render({first:!before,changed:before ? changed : new Set()});
    if (before && !force) notify(before.trip.can_edit && !next.trip.can_edit ? s.editOff : s.updated);
  } catch (error) {
    request.failures++;
    if (initial || force) throw error;
  } finally {
    request.fetching = false;
    if (request === state) schedulePoll();
  }
}
function dirty(request = state) { return request.revision !== request.persisted; }
function schedulePoll(immediate = false) {
  clearTimeout(pollTimer);
  if (!state?.token || document.hidden) return;
  const request = state;
  pollTimer = setTimeout(() => {
    if (request !== state) return;
    if (dirty() || request.saving || undoItem || document.querySelector("dialog[open]")) schedulePoll();
    else refresh(request);
  },immediate ? 0 : request.failures >= 3 ? 30000 : 5000);
}

function hero(trip, first) {
  const source = imageURL(trip.cover_image) || CONFIG.BUSINESS.mainSite + "/img/murdeshwar-photo.webp";
  const fallback = scene("beach");
  fallback.setAttribute("preserveAspectRatio","xMidYMid slice");
  const image = photo(source,"",1600,900,true);
  image.className = "hero-photo";
  image.addEventListener("error",() => image.remove(),{once:true});
  const trail = svg("svg",{viewBox:"0 0 1000 88",preserveAspectRatio:"none",class:"hero-trail","aria-hidden":"true"},
    svg("path",{d:"M-20 70 Q210 90 383 48 T725 53 T1030 25",fill:"none",stroke:"#f5a400","stroke-width":2,"stroke-dasharray":"7 9"}));
  return el("section",{class:`hero ${first ? "hero-enter" : ""}`},fallback,image,
    el("div",{class:"hero-shade"}),el("div",{class:"hero-content wrap"},
      el("p",{class:"greeting"},s.hello(trip.customer_name)),
      el("h1",{},trip.title),trip.welcome_note && el("p",{class:"welcome"},trip.welcome_note)),
    el("div",{class:"hero-route"},trail,el("span",{class:"hero-car"},car())));
}
function facts(trip, days) {
  const start = dateLabel(trip.start_date), end = dateLabel(trip.start_date,days-1);
  return el("dl",{class:"facts wrap"},[
    [s.dates,start ? [start,days > 1 ? " – " + end : ""].join("") : s.pending],
    [s.days,String(days)], [s.people,String(trip.travelers ?? s.pending)], [s.vehicle,trip.vehicle || s.pending]
  ].map(([label,value]) => el("div",{},el("dt",{},label),el("dd",{},value))));
}
function stopKey(stop) { return stop.localKey ?? stop.id; }
function jump(target) {
  target?.scrollIntoView({block:"start",behavior:motion.matches ? "instant" : "smooth"});
}
function render({first = false,changed = new Set()} = {}) {
  const y = window.scrollY;
  const previousFocus = document.activeElement?.dataset.focus;
  const {snapshot,draft,editing} = state;
  const {trip} = snapshot;
  const days = grouped(draft);
  const count = Math.max(days.length,state.editing ? state.visibleDays ?? 1 : 1);
  cleanPage();
  chips = el("nav",{class:"day-chips wrap","aria-label":s.itinerary},
    Array.from({length:count},(_,i) => button(s.day(i+1),() => jump(document.getElementById(`day-${i+1}`)),"chip",{"data-day":i+1})));
  const header = el("header",{class:"trip-header"},el("div",{class:"wrap"},brand()),chips);
  map = routeMap(draft,stop => jump(document.getElementById("stop-"+stopKey(stop))));
  const status = el("div",{id:"save-status",class:"save-status wrap",role:"status","aria-live":"polite"});
  carNode = el("div",{class:"road-car","aria-hidden":"true"},car());
  road = el("div",{class:"road"},carNode,
    Array.from({length:count},(_,i) => daySection(i+1,days[i] ?? [],trip,editing,count,changed)));
  const confirm = link(s.confirmTrip,confirmURL(),"button primary",true);
  confirm.addEventListener("click",() => { confirm.href = confirmURL(); });
  const closing = el("section",{class:"closing"},el("div",{class:"wrap"},
    el("h2",{},s.closing),trip.vehicle && el("p",{},trip.vehicle),
    el("div",{class:"actions"},confirm,link(s.call,call(),"button secondary"))));
  const footer = el("footer",{class:"footer wrap"},brand(),el("p",{},s.tagline),
    el("div",{class:"actions"},link(CONFIG.BUSINESS.phoneDisplay,call()),
      link(CONFIG.BUSINESS.whatsappDisplay,whatsapp(),"",true),link(s.tours,CONFIG.BUSINESS.toursPage)));
  const controls = el("div",{class:"mobile-actions"}, link(s.whatsapp,whatsapp(),"button primary",true),
    link(s.call,call(),"button secondary"),trip.can_edit && button(editing ? s.viewPlan : s.customize,toggleEdit,"secondary",{"data-focus":"mobile-edit"}));
  const desktopEdit = trip.can_edit && el("div",{class:"wrap desktop-edit"},
    button(editing ? s.viewPlan : s.customize,toggleEdit,"primary",{"data-focus":"desktop-edit"}));
  app.replaceChildren(header,el("main",{},hero(trip,first),facts(trip,count),map?.section,desktopEdit,status,
    el("section",{class:"journey wrap","aria-label":s.itinerary},el("h2",{},s.itinerary),road),closing),footer,controls);
  markers = [...road.querySelectorAll(".stop-marker")];
  if (previousFocus && !first) {
    [...app.querySelectorAll("[data-focus]")].find(node => node.dataset.focus === previousFocus)?.focus({preventScroll:true});
  }
  if (!first) window.scrollTo({top:y,behavior:"instant"});
  updateStatus();
  scrollFrame();
}
function daySection(day,stops,trip,editing,count,changed) {
  return el("section",{class:"day",id:`day-${day}`},
    el("header",{class:"milestone"},el("h3",{},s.day(day)),trip.start_date && el("p",{},dateLabel(trip.start_date,day-1))),
    stops.length ? stops.map((stop,i) => stopCard(stop,i,stops,editing,count,changed)) : el("p",{class:"free-day"},s.free),
    editing && button(s.addPlace,() => addPlace(day),"secondary add-place",{"data-focus":`add-${day}`}));
}
function stopCard(stop,index,stops,editing,count,changed) {
  const key = stopKey(stop);
  const fallback = () => scene(stop.category);
  let picture;
  if (imageURL(stop.image_url)) {
    picture = photo(stop.image_url,stop.title);
    picture.addEventListener("error",() => picture.replaceWith(fallback()),{once:true});
  }
  const maps = "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(hasCoords(stop) ? `${stop.lat},${stop.lng}` : `${stop.title}, Karnataka`);
  return el("article",{id:"stop-"+key,class:`stop ${changed.has(stop.id) ? "stop-changed" : ""}`},
    el("span",{class:"stop-marker","aria-hidden":"true"}),
    el("div",{class:"stop-inner"},el("div",{class:"stop-content"},
      el("div",{class:"stop-meta"},icon(stop.category),category(stop.category),stop.time_label && el("span",{},stop.time_label)),
      el("h3",{},stop.title),stop.description && el("p",{},stop.description),
      stop.added_by === "customer" && el("span",{class:"added-tag"},s.added),
      stop.note && !editing && el("p",{class:"stop-note"},s.yourNote(stop.note))),
    el("div",{class:"stop-media"},picture ?? fallback()),el("div",{class:"stop-content"},link(s.maps,maps,"text-link",true),
      editing && el("div",{class:"stop-edit"},
        el("div",{class:"actions"},
          button(s.up,() => move(stop,stops[index-1]),"secondary",{disabled:index===0,"data-focus":"up-"+key}),
          button(s.down,() => move(stop,stops[index+1]),"secondary",{disabled:index===stops.length-1,"data-focus":"down-"+key}),
          button(s.remove,() => remove(stop),"secondary remove",{"data-focus":"remove-"+key})),
        field(s.moveDay,select(String(stop.day),Array.from({length:count},(_,i) => [String(i+1),s.day(i+1)]),
          {onchange:event => { stop.day=Number(event.target.value); change(true); }})),
        field(s.addNote,el("textarea",{maxlength:400,rows:2,oninput:event => {stop.note=event.target.value; change();}},stop.note || ""))))));
}

function confirmURL() {
  const {trip} = state.snapshot;
  const base = s.confirmText(trip.customer_name ?? "",trip.title,tripURL(state.token));
  if (!state.customerChanged && !state.draft.some(stop => stop.added_by === "customer" || stop.note)) return whatsapp(base);
  const plan = grouped(state.draft).map((stops,i) => `${s.day(i+1)}: ${stops.map(stop => stop.title).join(", ") || s.free}`);
  return whatsapp([base,...plan].join("\n"));
}
function toggleEdit() {
  state.editing = !state.editing;
  if (state.editing) state.visibleDays = grouped(state.draft).length;
  render();
}
function change(rerender = false) {
  state.revision++;
  state.status = s.unsaved;
  state.customerChanged = true;
  if (rerender) render();
  else updateStatus();
  queueSave();
}
function move(stop,neighbor) {
  if (!neighbor) return;
  const i = state.draft.indexOf(stop), j = state.draft.indexOf(neighbor);
  [state.draft[i],state.draft[j]] = [state.draft[j],state.draft[i]];
  change(true);
}
function remove(stop) {
  clearTimeout(undoTimer);
  const index = state.draft.indexOf(stop);
  undoItem = {stop,index};
  state.draft.splice(index,1);
  change(true);
  notify(s.removed,button(s.undo,() => {
    if (!undoItem) return;
    clearTimeout(undoTimer);
    state.draft.splice(undoItem.index,0,undoItem.stop);
    undoItem = null;
    notify("");
    change(true);
  }),6000);
  undoTimer = setTimeout(() => { undoItem = null; queueSave(0); },6000);
}
function addPlace(day) {
  if (state.draft.length >= 80) { notify(s.limit); return; }
  const results = el("div",{class:"picker-results"});
  const query = el("input",{type:"search",oninput:renderResults});
  const custom = el("input",{required:true,maxlength:120});
  const form = el("form",{class:"stack",onsubmit:event => {
    event.preventDefault();
    if (custom.value.trim()) add({name:custom.value.trim(),category:"town"});
  }},field(s.customPlace,custom),el("button",{class:"primary"},s.add));
  const modal = sheet(s.addPlace,el("div",{class:"picker"},field(s.findPlace,query),results,form));
  function renderResults() {
    const needle = query.value.trim().toLowerCase();
    const places = state.snapshot.places.filter(place => [place.name,place.region].some(value => value?.toLowerCase().includes(needle)));
    results.replaceChildren(...(places.length ? places.map(place => button(place.name,() => add(place),"secondary")) : [el("p",{},s.noPlaces)]));
  }
  function add(place) {
    state.draft.push({localKey:crypto.randomUUID(),day,title:place.name,category:place.category,
      description:place.description ?? "",lat:place.lat ?? null,lng:place.lng ?? null,note:"",added_by:"customer"});
    modal.close();
    change(true);
  }
  renderResults();
  query.focus();
}
function updateStatus() {
  const target = document.getElementById("save-status");
  if (!target) return;
  target.replaceChildren(...(state.status ? [el("span",{class:"status-chip"},state.status)] : []));
  if (state.status === s.saveError) target.append(button(s.retry,() => queueSave(0),"secondary"));
}
function queueSave(delay = 1200) {
  clearTimeout(saveTimer);
  if (!undoItem) saveTimer = setTimeout(() => save(state),delay);
}
async function save(request) {
  if (request !== state || !dirty(request) || request.saving || undoItem) return;
  const revision = request.revision;
  const submitted = grouped(request.draft).flat();
  const payload = submitted.map(stop => stop.id ?
    {id:stop.id,day:stop.day,note:stop.note ?? ""} :
    {title:stop.title,category:stop.category,description:stop.description ?? "",day:stop.day,note:stop.note,lat:stop.lat,lng:stop.lng});
  request.saving = true;
  request.status = s.saving;
  updateStatus();
  let followUp = false;
  try {
    const saved = sorted(await api.customerSave(request.token,payload));
    if (request !== state) return;
    request.persisted = revision;
    request.snapshot.stops = saved;
    if (revision === request.revision) {
      submitted.forEach((stop,i) => { if (saved[i]) Object.assign(stop,saved[i]); });
      request.status = s.saved;
      updateStatus();
    } else {
      submitted.forEach((stop,i) => { if (!stop.id && saved[i]?.id) stop.id = saved[i].id; });
      followUp = true;
    }
  } catch (error) {
    if (request !== state) return;
    const reason = String(error?.message);
    if (reason.includes("EDIT_NOT_ALLOWED") || reason.includes("TRIP_NOT_FOUND")) {
      request.editing = false;
      request.persisted = request.revision;
      request.status = "";
      request.draft = request.snapshot.stops.map(stop => ({...stop}));
      render();
      if (!reason.includes("TRIP_NOT_FOUND")) notify(s.editOff);
      try { await refresh(request,false,true); }
      catch { notify(s.loadFailed); }
    } else {
      request.status = s.saveError;
      updateStatus();
      if (reason.includes("TOO_MANY_STOPS")) notify(s.limit);
    }
  } finally {
    request.saving = false;
    if (request === state && followUp) queueSave(0);
  }
}
function scrollFrame() {
  if (!road || !chips || frame) return;
  frame = requestAnimationFrame(() => {
    frame = null;
    if (!road || !chips) return;
    const pointer = innerHeight * .43;
    const sections = [...road.querySelectorAll(".day")];
    const day = sections.findLastIndex(section => section.getBoundingClientRect().top <= pointer) + 1 || 1;
    const chip = chips.children[day-1];
    if (chip?.getAttribute("aria-current") !== "true") {
      chips.querySelector("[aria-current]")?.removeAttribute("aria-current");
      chip?.setAttribute("aria-current","true");
      if (chip && chips.scrollWidth > chips.clientWidth) chips.scrollLeft = chip.offsetLeft - chips.offsetLeft - 12;
    }
    if (motion.matches) return;
    const bounds = road.getBoundingClientRect();
    carNode.style.transform = `translateY(${Math.max(0,Math.min(bounds.height-24,pointer-bounds.top))}px)`;
    const arrived = markers.findLast(marker => marker.getBoundingClientRect().top <= pointer);
    if (arrived && arrived !== previousMarker) {
      previousMarker = arrived;
      arrived.classList.add("arrived");
    }
  });
}
if (!api.configured) app.replaceChildren(setup());
else {
  addEventListener("hashchange",openTrip);
  addEventListener("scroll",scrollFrame,{passive:true});
  addEventListener("resize",scrollFrame,{passive:true});
  document.addEventListener("visibilitychange",() => document.hidden ? clearTimeout(pollTimer) : schedulePoll(true));
  addEventListener("beforeunload",event => { if (state && dirty()) event.preventDefault(); });
  openTrip();
}
