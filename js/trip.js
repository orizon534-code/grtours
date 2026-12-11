import * as api from "./customer-api.js";
import { CONFIG, CONTACT_PHONE_DISPLAY } from "../config.js";
import { s } from "./strings.js";
import { el, button, link, whatsapp, call, tripURL, sorted, grouped, dateLabel,
  message, setup, notify, sheet, field, select, hasCoords } from "./utils.js";
import { svg } from "./scenes.js";
import { categoryIcon, categoryInfo, categoryLabel } from "./categories.js";
import { pickupTime } from "./pickup.js";
import { openPlacePicker } from "./place-picker.js";
import { customerPhoto, media, makeJourney, mapsURL, directions } from "./journey.js";

const app = document.getElementById("app");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const preview = new URLSearchParams(location.search).get("preview") === "1";
const tracked = new Set();
let state, pollTimer, saveTimer, frame, journey;
let revealObserver;
let undoItem, undoTimer;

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
  journey?.dispose?.();
  journey=null;
  revealObserver?.disconnect();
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
  const request = {token:currentToken(), snapshot:null, draft:[], editing:false, revision:0, persisted:0, failures:0, introSeen:false};
  state = request;
  if (!request.token) { inactive(); return; }
  loading();
  try { await refresh(request,true); }
  catch {
    if (request !== state) return;
    app.replaceChildren(message(s.offline,s.offlineHelp,button(s.retry,openTrip,"primary"),link(s.whatsapp,whatsapp(),"button whatsapp",true)));
  }
}
function samePlan(a,b) {
  return a?.trip.updated_at === b.trip.updated_at &&
    a?.trip.can_edit === b.trip.can_edit && a?.trip.pickup_time === b.trip.pickup_time &&
    a?.trip.pickup_place === b.trip.pickup_place && JSON.stringify(a?.stops) === JSON.stringify(b.stops);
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
    if (!force && samePlan(request.snapshot,next) && JSON.stringify(request.snapshot?.places)===JSON.stringify(next.places)) return;
    const before = request.snapshot;
    request.snapshot = next;
    request.draft = next.stops.map(stop => ({...stop}));
    if (!next.trip.can_edit) request.editing = false;
    render({first:!before});
    loadPlaceRegions(request);
    if (before && !force) notify(before.trip.can_edit && !next.trip.can_edit ? s.editOff : s.updated);
  } catch (error) {
    request.failures++;
    if (initial || force) throw error;
  } finally {
    request.fetching = false;
    if (request === state) schedulePoll();
  }
}
async function loadPlaceRegions(request) {
  if (request.regionsLoading || request.regions ||
      !request.draft.some(stop => !hasCoords(stop) && !decorate(stop,request.snapshot.places).region)) return;
  request.regionsLoading=true;
  try {
    const places=await api.listPlaceRegions();
    if (request!==state || !request.snapshot) return;
    request.regions=new Map(places.map(place => [place.name,place.region]));
    render();
  } catch { /* A Maps name search still works without a saved region. */ }
  finally { request.regionsLoading=false; }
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

function chat(label=s.whatsapp,cls="button whatsapp") {
  const anchor=link(label,confirmURL(),cls,true);
  anchor.addEventListener("click",() => { anchor.href=confirmURL(); });
  return anchor;
}

function hero(trip, first, days, animate) {
  const time=pickupTime(trip.pickup_time);
  const pickup=trip.pickup_place?.trim();
  const facts=[time ? `Pickup ${time}` : pickup && "Pickup",pickup,s.duration(days),trip.vehicle].filter(Boolean);
  const title=trip.title || s.itinerary;
  const split=title.lastIndexOf(" ",Math.floor(title.length*.47));
  const boundary=split>0 ? split : title.indexOf(" ");
  const route=title.match(/^(.+?)(\s+(?:to|via)\s+)(.+)$/i);
  const headline=route ? [el("strong",{},route[1]),route[2],el("strong",{},route[3])] :
    boundary>0 ? [title.slice(0,boundary)," ",el("strong",{},title.slice(boundary+1))] : el("strong",{},title);
  const logo=el("a",{class:"trip-logo",href:CONFIG.BUSINESS.mainSite,"aria-label":s.brand},
    el("span",{class:"gr-wordmark","aria-hidden":"true"},"G",el("i",{},"R")),el("span",{},"Tours & Travels"));
  const backdrop=media(first,"hero-photo",true,true);
  const artwork=el("div",{class:"hero-art","aria-hidden":"true"},
    el("span",{class:"hero-cloud cloud-left"}),el("span",{class:"hero-cloud cloud-right"}));
  return el("section",{class:"trip-hero"},
    backdrop,
    el("header",{class:"glass pill-header"},logo,chat(s.book,"button secondary")),
    artwork,
    el("div",{class:`hero-content wrap ${animate ? "hero-enter" : ""}`},
      el("div",{class:"hero-card glass"},el("p",{class:"greeting"},s.hello(trip.customer_name)),
        el("h1",{},headline),
        el("p",{class:"hero-facts"},facts.join(" · ")),
        trip.welcome_note && el("p",{class:"welcome"},trip.welcome_note),chat()),
      button([s.scroll," ↓"],() => jump(document.getElementById("journey") ?? document.getElementById("itinerary")),"scroll-hint")));
}

function stopKey(stop) { return stop.localKey ?? stop.id; }
function jump(target) {
  target?.scrollIntoView({block:"start",behavior:motion.matches ? "instant" : "smooth"});
}

function decorate(stop,places) {
  if (stop.image_url && stop.region) return stop;
  const place=places.find(value=>value.name===stop.title);
  return {...stop,region:stop.region || place?.region || state.regions?.get(stop.title),
    image_url:stop.image_url || (stop.added_by==="customer" ? place?.image_url : "")};
}

function render({first=false}={}) {
  const y=scrollY;
  const oldItinerary=document.getElementById("itinerary");
  const itineraryTop=oldItinerary?.getBoundingClientRect().top;
  const previousFocus=document.activeElement?.dataset.focus;
  const selection=previousFocus && document.activeElement instanceof HTMLTextAreaElement ?
    [document.activeElement.selectionStart,document.activeElement.selectionEnd] : null;
  const {snapshot,draft,editing}=state;
  const {trip}=snapshot;
  const days=grouped(draft);
  const count=Math.max(days.length,editing ? state.visibleDays ?? 1 : 1);
  const ordered=days.flat();
  const journeyDays=days.map(stops=>stops.map(stop=>decorate(stop,snapshot.places)));
  cleanPage();
  journey=makeJourney(journeyDays,motion.matches);
  const status=el("div",{id:"save-status",class:"save-status",role:"status","aria-live":"polite"});
  const banner=editing && el("div",{class:"edit-banner glass"},el("strong",{},s.canChange),
    button(s.viewPlan,()=>{state.editing=false;render();},"secondary"));
  const itinerary=el("section",{class:"itinerary wrap",id:"itinerary"},
    el("div",{class:"itinerary-heading"},el("h2",{},s.itinerary),trip.can_edit && !editing &&
      button(s.customize,toggleEdit,"secondary",{"data-focus":"itinerary-edit"})),
    banner,status,Array.from({length:count},(_,i)=>dayList(i+1,days[i] ?? [],trip,editing,count)),
    ordered.length && link(s.routeLink,directions(ordered),"button secondary",true));
  const closing=ordered.length && el("section",{class:"journey-end glass wrap"},
    el("h2",{},s.journeyEnd),el("div",{class:"actions"},chat(),link(s.call,call(),"button secondary")));
  const planner=el("section",{class:"planner glass wrap"},el("h2",{},s.planner),
    el("p",{},s.tagline),el("div",{class:"actions"},chat(),link(s.call,call(),"button secondary"),
      button(s.shareTrip,shareTrip,"secondary"),trip.can_edit && button(s.customize,toggleEdit,"secondary",{"data-focus":"planner-edit"})));
  const floating=el("nav",{class:"floating-contact","aria-label":s.contact},
    el("a",{href:call(),class:"button secondary floating","aria-label":`${s.call} ${CONTACT_PHONE_DISPLAY}`},contactIcon(false)),
    chat(contactIcon(true),"button whatsapp floating"));
  floating.lastElementChild.setAttribute("aria-label",s.whatsapp);
  app.replaceChildren(el("main",{class:"trip-main"},hero(trip,journeyDays.flat()[0],count,!state.introSeen),
    motion.matches || !ordered.length ? null : journey.root,closing,itinerary,planner),floating);
  state.introSeen=true;
  if (!first) {
    const nextTop=itinerary.getBoundingClientRect().top+scrollY;
    const target=itineraryTop!=null && itineraryTop<=72 ? nextTop-itineraryTop : y;
    window.scrollTo({top:Math.max(0,target),behavior:"instant"});
    const focus=previousFocus && [...app.querySelectorAll("[data-focus]")].find(node=>node.dataset.focus===previousFocus);
    focus?.focus({preventScroll:true});
    if (selection && focus instanceof HTMLTextAreaElement) focus.setSelectionRange(...selection);
  }
  revealObserver=new IntersectionObserver(entries=>{
    for (const entry of entries) if (entry.isIntersecting) {
      entry.target.classList.add("seen");
      revealObserver.unobserve(entry.target);
    }
  });
  if (!motion.matches) revealObserver.observe(planner);
  updateStatus();
  scrollFrame();
}

function contactIcon(chatIcon) {
  return svg("svg",{viewBox:"0 0 24 24",width:23,height:23,"aria-hidden":"true"},
    svg("path",{d:chatIcon ?
      "M20.5 11.6a8.4 8.4 0 0 1-12.1 7.5L4 20l1-4.2a8.4 8.4 0 1 1 15.5-4.2ZM9 8.5c-1.5 2 3 6.5 5 5.3l1-.7" :
      "M7.1 3.9l3 4.8-2.1 2.1c.9 2 2.4 3.5 4.5 4.5l2.1-2.1 4.8 3c.6.4.7 1.1.4 1.7-1 1.8-2.5 2.5-4.2 2.1C10.2 18.7 5.4 13.9 4 8.4c-.4-1.7.3-3.2 2.1-4.2.4-.3.8-.4 1-.3Z",
      fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linejoin":"round","stroke-linecap":"round"}));
}

async function shareTrip() {
  const url=tripURL(state.token);
  try {
    if (navigator.share) { await navigator.share({title:state.snapshot.trip.title,url}); return; }
  } catch (error) { if (error.name==="AbortError") return; }
  try { await navigator.clipboard.writeText(url); notify(s.copied); }
  catch { sheet(s.shareTrip,field(s.tripLink,el("input",{value:url,readonly:true}))); }
}

function dayList(day,stops,trip,editing,count) {
  const add=(after) => button(s.addBetween,()=>addPlace(day,after),"secondary add-between",
    {"data-focus":"add-"+(after ? stopKey(after) : day)});
  const route=directions(stops,{pinsOnly:true});
  const pickup=day===1 && pickupRow(trip);
  return el("section",{class:"itinerary-day",id:`day-${day}`},
    el("header",{class:"itinerary-day-head"},el("h3",{},s.day(day)),
      trip.start_date && el("span",{class:"muted"},dateLabel(trip.start_date,day-1))),
    pickup,
    stops.length ? stops.map((stop,i)=>[stopCard(stop,i,stops,editing,count),editing && add(stop)]) :
      [el("p",{class:"muted"},s.free),editing && add(null)],
    route && link(s.dayRoute,route,"button secondary day-route",true));
}

function pickupRow(trip) {
  const time=pickupTime(trip.pickup_time);
  const place=trip.pickup_place?.trim();
  if (!time && !place) return null;
  return el("div",{class:"pickup-row glass"},el("span",{class:"pickup-icon"},categoryIcon("drive")),
    el("div",{},el("strong",{},"Pickup"),el("p",{},[time,place].filter(Boolean).join(" · "))));
}

function stopCard(stop,index,stops,editing,count) {
  const key=stopKey(stop);
  const photoStop=decorate(stop,state.snapshot.places);
  return el("article",{class:"itinerary-stop glass",id:"stop-"+key},
    el("div",{class:"itinerary-summary"},media(photoStop,"stop-thumb"),
      el("div",{class:"stop-copy"},stop.time_label && el("span",{class:"stop-time"},stop.time_label),
        el("h4",{},stop.title),el("small",{class:"muted"},categoryLabel(stop.category)))),
    stop.description && el("p",{},stop.description),
    stop.note && !editing && el("p",{class:"stop-note"},s.yourNote(stop.note)),
    link(s.maps,mapsURL(photoStop),"button secondary",true),
    editing && el("div",{class:"stop-edit"},
      el("div",{class:"actions"},
        button(s.up,()=>move(stop,stops[index-1]),"secondary",{disabled:index===0,"data-focus":"up-"+key}),
        button(s.down,()=>move(stop,stops[index+1]),"secondary",{disabled:index===stops.length-1,"data-focus":"down-"+key}),
        button(s.remove,()=>remove(stop),"secondary remove",{"data-focus":"remove-"+key})),
      count>1 && field(s.moveDay,select(String(stop.day),Array.from({length:count},(_,i)=>[String(i+1),s.day(i+1)]),
        {onchange:event=>{stop.day=Number(event.target.value);change(true);}})),
      field(s.addNote,el("textarea",{maxlength:400,rows:2,"data-focus":"note-"+key,
        oninput:event=>{stop.note=event.target.value;change();}},stop.note || ""))));
}
function confirmURL() {
  const {trip} = state.snapshot;
  const pickup=[pickupTime(trip.pickup_time),trip.pickup_place?.trim()].filter(Boolean);
  const base=[s.confirmText(trip.customer_name ?? "",trip.title,tripURL(state.token)),
    pickup.length && `Pickup: ${pickup.join(" · ")}`].filter(Boolean).join("\n");
  if (!state.customerChanged && !state.draft.some(stop => stop.added_by === "customer" || stop.note)) return whatsapp(base);
  const plan = grouped(state.draft).map((stops,i) => `${s.day(i+1)}: ${stops.map(stop => stop.title).join(", ") || s.free}`);
  return whatsapp([base,...plan].join("\n"));
}
function toggleEdit() {
  if (!state.snapshot.trip.can_edit) return;
  state.editing=true;
  state.visibleDays=grouped(state.draft).length;
  render();
  jump(document.getElementById("itinerary"));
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
  }),5000);
  undoTimer = setTimeout(() => { undoItem = null; queueSave(0); },5000);
}
function addPlace(day,after) {
  const request=state;
  if (request.draft.length >= 80) { notify(s.limit); return; }
  const picker=openPlacePicker({title:s.addPlace,getPlaces:() => request.snapshot.places,
    source:customerPhoto,add,create:name => ({name,category:"town"})});
  let anchor=after;
  function add(place) {
    if (state!==request || !request.editing) { picker.close(); return false; }
    if (request.draft.length >= 80) { notify(s.limit); return false; }
    const index=anchor && request.draft.includes(anchor) ? request.draft.indexOf(anchor)+1 : request.draft.length;
    anchor={localKey:crypto.randomUUID(),day,title:place.name,category:categoryInfo(place.category).code,
      description:place.description ?? "",lat:place.lat ?? null,lng:place.lng ?? null,note:"",added_by:"customer"};
    request.draft.splice(index,0,anchor);
    change(true);
    return true;
  }
}
function updateStatus() {
  const target = document.getElementById("save-status");
  if (!target) return;
  target.replaceChildren(...(state.status ? [el("span",{class:"status-chip"},state.status)] : []));
  if (state.status === s.saveError) target.append(button(s.retrySave,() => queueSave(0),"secondary"));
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
  if (!journey || frame || document.hidden) return;
  frame=requestAnimationFrame(()=>{
    frame=null;
    journey?.update();
    const upper=document.querySelector(".journey-end") || document.querySelector(".itinerary");
    app.classList.toggle("itinerary-in-view",Boolean(upper && upper.getBoundingClientRect().top<innerHeight*.55));
  });
}
if (!api.configured) app.replaceChildren(setup());
else {
  addEventListener("hashchange",openTrip);
  addEventListener("scroll",scrollFrame,{passive:true});
  addEventListener("resize",scrollFrame,{passive:true});
  motion.addEventListener("change",()=>{if(state?.snapshot) render();});
  document.addEventListener("visibilitychange",()=>{
    document.documentElement.classList.toggle("paused",document.hidden);
    if (document.hidden) clearTimeout(pollTimer);
    else { scrollFrame(); schedulePoll(true); }
  });
  addEventListener("beforeunload",event => { if (state && dirty()) event.preventDefault(); });
  openTrip();
}
