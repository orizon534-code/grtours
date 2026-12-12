import * as api from "./customer-api.js";
import { CONFIG, CONTACT_PHONE_DISPLAY } from "../config.js";
import { s } from "./strings.js";
import { el, button, link, whatsapp, call, tripURL, sorted, grouped, dateLabel,
  message, setup, notify, sheet, field, select, photo, hasCoords } from "./utils.js";
import { svg } from "./scenes.js";
import { categoryIcon, categoryInfo, categoryLabel } from "./categories.js";
import { isStay, stayHotel, stayPlace, insertBeforeStay } from "./stay.js";
import { pickupTime } from "./pickup.js";
import { formatMoney, paymentBalance, paymentKeys } from "./payment.js";
import { openPlacePicker } from "./place-picker.js";
import { kannadaName } from "./kn-names.js";
import { customerPhoto, mapsURL, directions } from "./journey.js";

const app = document.getElementById("app");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const preview = new URLSearchParams(location.search).get("preview") === "1";
const tracked = new Set();
let state, pollTimer, saveTimer;
let revealObserver, dayObserver, tabsResize;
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
  revealObserver?.disconnect();
  dayObserver?.disconnect();
  tabsResize?.disconnect();
}
function inactive() {
  cleanPage();
  app.classList.remove("trip-open");
  app.replaceChildren(message(s.unavailable,s.unavailableText,link(s.whatsapp,whatsapp(),"button primary",true)));
}
async function openTrip() {
  clearTimeout(pollTimer);
  clearTimeout(saveTimer);
  clearTimeout(undoTimer);
  undoItem = null;
  notify("");
  cleanPage();
  const request = {token:currentToken(), snapshot:null, draft:[], editing:false, revision:0, persisted:0, failures:0, revealed:new Set(), activeDay:1};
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
    a?.trip.pickup_place === b.trip.pickup_place && paymentKeys.every(key=>a?.trip[key]===b.trip[key]) &&
    JSON.stringify(a?.stops) === JSON.stringify(b.stops);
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

function hero(trip, first, days) {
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
  const sources=[...new Set([customerPhoto(trip.cover_image),customerPhoto(first?.image_url)].filter(Boolean))];
  const hero=el("section",{class:"trip-hero"},
    el("header",{class:"pill-header wrap"},logo,chat(s.book,"button secondary")),
    el("div",{class:"hero-content wrap"},el("div",{class:"hero-card glass"},el("p",{class:"greeting"},s.hello(trip.customer_name)),
      el("h1",{},headline),el("p",{class:"hero-facts"},facts.join(" · ")),
      trip.welcome_note && el("p",{class:"welcome"},trip.welcome_note),chat())));
  if (sources.length) {
    const image=photo(sources[0],"",1200,750,true);
    image.className="hero-photo";
    image.setAttribute("fetchpriority","high");
    image.addEventListener("error",() => {
      sources.shift();
      if (sources.length) image.src=sources[0];
      else { image.remove(); hero.classList.remove("hero-with-photo"); }
    });
    hero.prepend(image);
    hero.classList.add("hero-with-photo");
  }
  return hero;
}

function stopKey(stop) { return stop.localKey ?? stop.id; }
function jump(target) {
  target?.scrollIntoView({block:"start",behavior:motion.matches ? "auto" : "smooth"});
}

function decorate(stop,places) {
  if (stop.image_url && stop.region) return stop;
  const place=places.find(value=>value.name===stop.title);
  return {...stop,region:stop.region || place?.region || state.regions?.get(stop.title),
    image_url:stop.image_url || (stop.added_by==="customer" ? place?.image_url : "")};
}

function render({first=false}={}) {
  const previousScroll=app.querySelector(".trip-scroll")?.scrollTop ?? 0;
  const previousFocus=document.activeElement?.dataset.focus;
  const selection=previousFocus && document.activeElement instanceof HTMLTextAreaElement ?
    [document.activeElement.selectionStart,document.activeElement.selectionEnd] : null;
  const {snapshot,draft,editing}=state;
  const {trip}=snapshot;
  const days=grouped(draft);
  const count=Math.max(days.length,editing ? state.visibleDays ?? 1 : 1);
  const ordered=days.flat();
  cleanPage();
  const status=el("div",{id:"save-status",class:"save-status",role:"status","aria-live":"polite"});
  const banner=editing && el("div",{class:"edit-banner glass"},el("strong",{},s.canChange),
    button(s.viewPlan,()=>{state.editing=false;render();},"secondary"),status);
  const daySections=Array.from({length:count},(_,i)=>dayList(i+1,days[i] ?? [],trip,editing,count));
  const dayTabs=count>1 && el("nav",{class:"day-tabs","aria-label":s.days},daySections.map((day,i)=>
    button(s.day(i+1),()=>jump(day),"secondary",{"aria-controls":day.id})));
  const itinerary=el("section",{class:"itinerary wrap",id:"itinerary"},
    el("div",{class:"itinerary-heading"},el("h2",{},s.itinerary),trip.can_edit && !editing &&
      button(s.customize,toggleEdit,"secondary",{"data-focus":"itinerary-edit"})),
    banner,dayTabs,daySections,ordered.length && link(s.routeLink,directions(ordered),"button secondary",true));
  const planner=el("section",{class:"planner glass wrap"},el("h2",{},s.planner),
    el("p",{},s.tagline),el("div",{class:"actions"},chat(),link(s.call,call(),"button secondary"),
      button(s.shareTrip,shareTrip,"secondary"),trip.can_edit && button(s.customize,toggleEdit,"secondary",{"data-focus":"planner-edit"})));
  const floating=el("nav",{class:"floating-contact","aria-label":s.contact},
    el("a",{href:call(),class:"button secondary floating","aria-label":`${s.call} ${CONTACT_PHONE_DISPLAY}`},contactIcon(false)),
    chat(contactIcon(true),"button whatsapp floating"));
  floating.lastElementChild.setAttribute("aria-label",s.whatsapp);
  const scroll=el("main",{class:"trip-scroll",id:"trip-content",tabindex:0,"aria-label":s.itinerary},
    el("div",{class:"trip-main"},hero(trip,ordered[0] && decorate(ordered[0],snapshot.places),count),itinerary,paymentCard(trip),planner));
  app.classList.add("trip-open");
  app.replaceChildren(scroll,floating);
  if (!first) {
    scroll.scrollTop=previousScroll;
    const focus=previousFocus && [...app.querySelectorAll("[data-focus]")].find(node=>node.dataset.focus===previousFocus);
    focus?.focus({preventScroll:true});
    if (selection && focus instanceof HTMLTextAreaElement) focus.setSelectionRange(...selection);
  }
  observeDays(scroll,dayTabs,daySections);
  observeStops(scroll);
  updateStatus();
}

function paymentCard(trip) {
  const balance=paymentBalance(trip);
  if (!balance) return null;
  const row=(label,value,cls) => el("div",{class:cls},el("dt",{},label),el("dd",{},value));
  return el("section",{class:"trip-payment wrap","aria-labelledby":"payment-heading"},
    el("h2",{id:"payment-heading"},"Payment"),
    el("dl",{},row("Total",formatMoney(balance.total)),row("Received",formatMoney(balance.received)),
      row("Pending",balance.pending ? formatMoney(balance.pending) : "Paid in full ✓",
        balance.pending ? "payment-pending" : "payment-paid")),
    trip.payment_note && el("small",{class:"muted"},trip.payment_note));
}

function observeDays(scroll,tabs,days) {
  if (!tabs) return;
  function activate(index) {
    state.activeDay=index+1;
    Array.from(tabs.children).forEach((tab,i)=>{
      if (i===index) tab.setAttribute("aria-current","true");
      else tab.removeAttribute("aria-current");
    });
    const tab=tabs.children[index];
    if (tab.offsetLeft<tabs.scrollLeft || tab.offsetLeft+tab.offsetWidth>tabs.scrollLeft+tabs.clientWidth) {
      tabs.scrollLeft=tab.offsetLeft-8;
    }
  }
  activate(Math.min(state.activeDay-1,days.length-1));
  function watch() {
    dayObserver?.disconnect();
    const visible=new Set();
    const top=tabs.offsetHeight+(parseFloat(getComputedStyle(tabs).top) || 0);
    dayObserver=new IntersectionObserver(entries=>{
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      const index=days.findIndex(day=>visible.has(day));
      if (index!==-1) activate(index);
    },{root:scroll,rootMargin:`-${top}px 0px -16px 0px`});
    days.forEach(day=>dayObserver.observe(day));
  }
  if (typeof ResizeObserver==="function") {
    tabsResize=new ResizeObserver(watch);
    tabsResize.observe(scroll);
  } else watch();
}

function observeStops(scroll) {
  if (motion.matches) return;
  const revealed=state.revealed;
  revealObserver=new IntersectionObserver((entries,observer)=>{
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const card=entry.target;
      revealed.add(card.id);
      card.classList.add("stop-revealed");
      observer.unobserve(card);
    }
  },{root:scroll});
  scroll.querySelectorAll(".itinerary-stop").forEach(card=>{
    if (!revealed.has(card.id)) revealObserver.observe(card);
  });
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
      trip.start_date && el("span",{class:"muted"},dateLabel(trip.start_date,day-1)),
      route && link(s.dayRoute,route,"day-route",true)),
    pickup,
    stops.length ? stops.map((stop,i)=>[stopCard(stop,i,stops,editing,count),editing && add(stop)]) :
      [el("p",{class:"muted"},s.free),editing && add(null)]);
}

function pickupRow(trip) {
  const time=pickupTime(trip.pickup_time);
  const place=trip.pickup_place?.trim();
  if (!time && !place) return null;
  return el("div",{class:"pickup-row glass"},el("span",{class:"pickup-icon"},categoryIcon("drive")),
    el("div",{},el("strong",{},time ? `Pickup ${time}` : "Pickup"),place && el("p",{},place)));
}

function stopCard(stop,index,stops,editing,count) {
  const key=stopKey(stop);
  const stay=isStay(stop);
  const hotel=stay && stayHotel(stop);
  const hotelMap=hotel && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([hotel,stayPlace(stop)].filter(Boolean).join(", "))}`;
  const photoStop=decorate(stop,state.snapshot.places);
  const source=customerPhoto(photoStop.image_url);
  const icon=el("span",{class:"stop-icon","aria-hidden":"true"},categoryIcon(stop.category));
  const local=kannadaName(stop.title);
  const summary=el("header",{class:"itinerary-summary"},!source && icon,
    el("div",{class:"stop-copy"},stop.time_label && el("span",{class:"stop-time"},stop.time_label),
      el("h4",{},stop.title),local && el("span",{class:"stop-local",lang:"kn"},local),
      el("small",{class:"muted"},categoryLabel(stop.category))));
  const image=source && photo(source,"",960,600);
  if (image) {
    image.className="stop-photo";
    image.addEventListener("error",()=>{ image.remove(); summary.prepend(icon); },{once:true});
  }
  return el("article",{class:"itinerary-stop",id:"stop-"+key},image,summary,
    stop.description && el("p",{},stop.description),
    stop.note && !editing && el("p",{class:"stop-note"},s.yourNote(stop.note)),
    (!stay || hotelMap) && link(s.maps,stay ? hotelMap : mapsURL(photoStop),"button secondary",true),
    editing && el("div",{class:"stop-edit"},
      !stay && el("div",{class:"actions"},
        button(s.up,()=>move(stop,stops[index-1]),"secondary",{disabled:index===0 || isStay(stops[index-1]),"data-focus":"up-"+key}),
        button(s.down,()=>move(stop,stops[index+1]),"secondary",{disabled:index===stops.length-1 || isStay(stops[index+1]),"data-focus":"down-"+key}),
        button(s.remove,()=>remove(stop),"secondary remove",{"data-focus":"remove-"+key})),
      !stay && count>1 && field(s.moveDay,select(String(stop.day),Array.from({length:count},(_,i)=>[String(i+1),s.day(i+1)]),
        {onchange:event=>moveToDay(stop,Number(event.target.value))})),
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
  document.getElementById("itinerary")?.scrollIntoView({block:"start"});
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
  if (!neighbor || isStay(neighbor) || isStay(stop)) return;
  const i = state.draft.indexOf(stop), j = state.draft.indexOf(neighbor);
  [state.draft[i],state.draft[j]] = [state.draft[j],state.draft[i]];
  change(true);
}
function moveToDay(stop,day) {
  if (isStay(stop) || stop.day===day) return;
  state.draft.splice(state.draft.indexOf(stop),1);
  stop.day=day;
  insertBeforeStay(state.draft,stop);
  change(true);
}
function remove(stop) {
  if (isStay(stop)) return;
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
  const picker=openPlacePicker({title:s.addPlace,getPlaces:() => request.snapshot.places.filter(place => !isStay(place)),
    source:customerPhoto,add,remove,create:name => ({name,category:"town"})});
  const inserted=[];
  function add(place) {
    if (state!==request || !request.editing) { picker.close(); return false; }
    if (request.draft.length >= 80) { notify(s.limit); return false; }
    if (isStay(place)) return null;
    const anchor=inserted.at(-1) ?? after;
    const index=anchor && request.draft.includes(anchor) ? request.draft.indexOf(anchor)+1 : request.draft.length;
    const stop={localKey:crypto.randomUUID(),day,title:place.name,category:categoryInfo(place.category).code,
      description:place.description ?? "",lat:place.lat ?? null,lng:place.lng ?? null,note:"",added_by:"customer"};
    insertBeforeStay(request.draft,stop,index);
    inserted.push(stop);
    change(true);
    return stop;
  }
  function remove(stop) {
    if (state!==request || !request.editing) return;
    const index=request.draft.indexOf(stop);
    if (index<0) return;
    request.draft.splice(index,1);
    inserted.splice(inserted.indexOf(stop),1);
    change(true);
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
if (!api.configured) app.replaceChildren(setup());
else {
  addEventListener("hashchange",openTrip);
  document.addEventListener("visibilitychange",()=>{
    if (document.hidden) clearTimeout(pollTimer);
    else schedulePoll(true);
  });
  addEventListener("beforeunload",event => { if (state && dirty()) event.preventDefault(); });
  openTrip();
}
