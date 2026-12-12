import * as api from "./api.js";
import { CONFIG } from "../config.js";
import { photoTile } from "./admin-photo.js";
import { starterPhotoCard } from "./free-photos.js";
import { pickupTime } from "./pickup.js";
import { formatMoney, maxPayment, paymentBalance, readPaymentAmount, toPaise } from "./payment.js";
import { isStay, stayPlace, stayHotel, stayCheckIn, insertBeforeStay } from "./stay.js";
import { readCoordinates } from "./place-helpers.js";
import { s, VEHICLES } from "./strings.js";
import { categories, categoryInfo, categoryLabel, categorySelect } from "./categories.js";
import { categoryChips, matchesPlace, openPlacePicker, placeIdentity } from "./place-picker.js";
import { el, button, link, brand, message, setup, whatsapp, tripURL, sorted, dayCount, dateLabel, imageURL,
  notify, sheet, confirmAction, field, select } from "./utils.js";

const app = document.getElementById("app");
const reads = JSON.parse(localStorage.getItem("gr-tour-reads") || "{}");
const tripFields = ["id","title","customer_name","customer_phone","start_date","travelers","vehicle",
  "welcome_note","cover_image","allow_customer_edit","is_active","pickup_time","pickup_place"];
const stopFields = ["id","day","title","category","description","time_label","image_url","lat","lng","note","added_by"];
const pick = (object,keys) => Object.fromEntries(keys.filter(key => object[key] !== undefined).map(key => [key,object[key]]));
const edited = trip => Boolean(trip.last_customer_edit_at && +new Date(trip.last_customer_edit_at) > (reads[trip.id] ?? 0));
const time = value => value ? new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)) : s.never;
const input = (value,change,attrs = {}) => el("input",{value,oninput:event => change(event.target.value),...attrs});
const textarea = (value,change) => el("textarea",{rows:3,oninput:event => change(event.target.value)},value ?? "");
const normalizePlaceName = value => value.trim().replace(/[.\s]+$/u,"");
const defaultTrip = () => ({title:"",customer_name:"",customer_phone:"",start_date:null,travelers:1,
  vehicle:VEHICLES[0],welcome_note:"",cover_image:null,allow_customer_edit:false,is_active:true});
let verified = false, trips = [], places = [], editor, route = "", routeEpoch = 0, unsubscribe;
let tripFilter = "all", tripQuery = "", placeQuery = "", placeCategory = "", withoutPhoto = false, pendingUploads = 0, busy = false;
const switchesInFlight = new Set();
let starterView, highlightedPlace;
const regions=["Uttara Kannada","Udupi","Dakshina Kannada","Shivamogga","Chikkamagaluru","Hassan","Goa"];
const pickupPlaces=["Murdeshwar","Bhatkal","Udupi","Kundapura","Mangaluru Airport","Mangaluru Railway Station","Goa Airport","Hubballi Airport"];
const stayPlaces=["Murdeshwar","Gokarna","Honnavar","Kumta","Udupi","Kollur","Kundapura","Mangaluru","Dharmasthala","Kukke Subramanya","Sringeri","Horanadu","Sakleshpur","Sirsi"];
const photoPending = pending => { pendingUploads += pending ? 1 : -1; };
function ownPhotoPath(value) {
  const source = imageURL(value);
  if (!source) return "";
  const url = new URL(source,location.origin);
  if (url.username || url.password) return "";
  if (url.origin === location.origin) return source;
  return url.origin === new URL(CONFIG.SUPABASE_URL).origin &&
    url.pathname.startsWith("/storage/v1/object/public/trip-images/") ? source : "";
}

async function boot() {
  if (!api.configured) { app.replaceChildren(setup()); return; }
  login();
  try {
    if (await api.session()) await authenticate();
  } catch { login(s.loadFailed); }
}
function login(errorText = "") {
  app.replaceChildren(el("main",{class:"login"},el("div",{class:"login-brand"},brand()),
    el("form",{class:"login-form",onsubmit:async event => {
      event.preventDefault();
      submit.disabled = true;
      alert.textContent = "";
      try {
        await api.signIn(email.value.trim(),password.value);
        password.value = "";
        await authenticate();
      } catch { alert.textContent = s.invalidLogin; }
      finally { submit.disabled = false; }
    }},el("h1",{},s.signIn),el("p",{class:"muted"},s.admin),
    field(s.email,el("input",{id:"email",type:"email",required:true,autocomplete:"username"})),
    field(s.password,el("input",{id:"password",type:"password",required:true,autocomplete:"current-password"})),
    el("p",{class:"error",id:"login-error",role:"status"},errorText),
    el("button",{id:"sign-in",class:"primary"},s.signIn))));
  const [email,password,alert,submit] = ["email","password","login-error","sign-in"].map(id => document.getElementById(id));
}
async function authenticate() {
  if (!await api.isAdmin()) {
    await api.signOut();
    login(s.denied);
    return;
  }
  verified = true;
  await navigate(location.hash.slice(1) || "trips",true);
  unsubscribe ??= await api.subscribe(onActivity,onTrip);
}
function leaveWarning(event) {
  if (dirty() || pendingUploads) event.preventDefault();
}
function dirty() { return Boolean(editor?.dirty); }
async function mayLeave() {
  if (busy || pendingUploads) return false;
  return !dirty() || await confirmAction(s.leave,s.discard);
}
async function navigate(next,forced = false) {
  if (!verified) return;
  if (next === route && !forced) return;
  if (!forced && !await mayLeave()) {
    history.replaceState(null,"","#"+route);
    return;
  }
  const epoch = ++routeEpoch;
  const [tab,id] = next.split("/");
  route = next;
  history.replaceState(null,"","#"+route);
  editor = null;
  shell(el("p",{role:"status"},s.loading));
  try {
    if (tab === "places") { places = await api.listPlaces(); if (epoch === routeEpoch) renderPlaces(); }
    else if (tab === "account") renderAccount();
    else {
      trips = await api.listTrips();
      if (epoch !== routeEpoch) return;
      if (tab === "trip" && id) {
        const trip = trips.find(item => item.id === id);
        if (trip) {
          const [stops,activity,reusable] = await Promise.all([api.listStops(id),api.listActivity(id),api.listPlaces()]);
          if (epoch !== routeEpoch) return;
          places = reusable;
          recordRead(id,true);
          editor = makeEditor(trip,stops,activity);
          renderEditor();
        } else await navigate("trips",true);
      } else renderTrips();
    }
  } catch {
    if (epoch === routeEpoch) shell(message(s.loadFailed,"",button(s.retry,() => navigate(next,true),"primary")));
  }
}
window.addEventListener("beforeunload",leaveWarning);
window.addEventListener("hashchange",() => navigate(location.hash.slice(1) || "trips"));

function shell(content) {
  starterView?.dispose();
  starterView = null;
  const [tab] = route.split("/");
  const tabs = [["trips",s.trips],["places",s.places],["account",s.account]];
  const nav = el("nav",{class:"admin-nav","aria-label":s.admin},tabs.map(([key,name]) => button(name,
    () => navigate(key),"nav-link",{"aria-current":key === tab || (tab === "trip" && key === "trips") ? "page" : null})));
  app.replaceChildren(el("div",{class:"admin-shell"},
    el("header",{class:"admin-header"},brand(),el("span",{},s.admin)),
    nav,el("main",{class:"admin-main"},content)));
}
function renderTrips() {
  const panel = el("div",{id:"trip-results"});
  const metrics = el("dl",{id:"metrics",class:"metrics"});
  const filters = [["all",s.all],["active",s.active],["edit",s.allow],["changed",s.changed]];
  shell([el("div",{class:"page-heading"},el("h1",{},s.trips),button(s.newTrip,newTrip,"primary")),
    metrics,el("div",{class:"filters"},field(s.searchTrips,input(tripQuery,value => {tripQuery=value;drawTrips();},{type:"search"})),
      field(s.filterTrips,select(tripFilter,filters,{onchange:event => {tripFilter=event.target.value;drawTrips();}}))),
    panel]);
  drawTrips();
}
function drawTrips() {
  const target = document.getElementById("trip-results");
  if (!target) return;
  document.getElementById("metrics").replaceChildren(...[[s.countTrips,trips.length],
    [s.active,trips.filter(trip => trip.is_active).length],
    [s.allow,trips.filter(trip => trip.allow_customer_edit).length]].map(([label,count]) =>
      el("div",{},el("dt",{},label),el("dd",{},String(count)))));
  const needle = tripQuery.trim().toLowerCase();
  const activeFilter = {all:() => true,active:trip => trip.is_active,edit:trip => trip.allow_customer_edit,changed:edited};
  const rows = trips.filter(trip => activeFilter[tripFilter](trip) &&
    [trip.title,trip.customer_name,trip.customer_phone].some(value => String(value ?? "").toLowerCase().includes(needle)));
  target.replaceChildren(...(rows.length ? rows.map(tripRow) : [el("p",{class:"empty"},trips.length ? s.noTrips : s.emptyTrips)]));
}
function tripRow(trip) {
  const balance=paymentBalance(trip);
  return el("article",{class:"trip-row"},
    el("div",{class:"trip-summary"},button(trip.customer_name || trip.title,() => navigate("trip/"+trip.id),"row-title"),
      trip.customer_name && el("p",{},trip.title),
      el("p",{class:"row-meta muted"},[dateLabel(trip.start_date) || s.pending,`${s.views} ${trip.views ?? 0}`,
        `${s.lastOpened} ${time(trip.last_viewed_at)}`].join(" · ")),
      edited(trip) && el("span",{class:"badge"},s.changed),
      balance && el("span",{class:`badge payment-badge ${balance.pending ? "payment-pending" : "payment-paid"}`},
        balance.pending ? `Pending ${formatMoney(balance.pending)}` : "Paid ✓")),
    el("div",{class:"row-tools"},switches(trip),
      el("div",{class:"actions"},
        trip.token && link(s.open,tripURL(trip.token,true),"button secondary",true),
        trip.token && button(s.copy,() => copyLink(trip),"secondary"),
        trip.token && shareLink(trip),
        button(s.duplicate,() => duplicate(trip),"secondary"),
        button(s.delete,() => removeTrip(trip),"secondary destructive"))));
}
function switches(trip,change = null) {
  return el("div",{class:"switches"},[["allow_customer_edit",s.allow],["is_active",s.active]].map(([key,label]) => {
    const control = el("input",{type:"checkbox",role:"switch",checked:trip[key],
      disabled:switchesInFlight.has(trip.id+key),onchange:async event => {
        const value = event.target.checked;
        if (change) { change(key,value); return; }
        const marker = trip.id+key;
        switchesInFlight.add(marker);
        control.disabled = true;
        try {
          const row = await api.updateTrip(trip.id,{[key]:value});
          updateRow(row);
          if (editor?.trip.id === row.id) {
            editor.trip[key] = row[key];
          }
          notify(s.saved);
        } catch { control.checked = trip[key]; notify(s.viewError); }
        finally { switchesInFlight.delete(marker); control.disabled = false; drawTrips(); }
      }});
    return el("label",{class:"switch"},control,el("span",{},label));
  }));
}
function shareLink(trip,cls="button secondary") {
  const digits = String(trip.customer_phone ?? "").replace(/\D/g,"");
  const phone = digits.length === 10 ? "91"+digits : digits;
  return link(s.share,whatsapp(s.shareText(trip.customer_name,trip.title,tripURL(trip.token)),phone),cls,true);
}
async function copyLink(trip) {
  const value = tripURL(trip.token);
  try { await navigator.clipboard.writeText(value); notify(s.copied); }
  catch {
    const fieldNode = el("input",{value,readonly:true});
    sheet(s.copyFailed,field(s.tripLink,fieldNode));
    fieldNode.select();
  }
}
async function duplicate(trip) {
  try {
    const stops = await api.listStops(trip.id);
    const row = pick(trip,tripFields);
    delete row.id;
    row.title = s.copyTitle(row.title);
    row.allow_customer_edit = false;
    row.is_active = true;
    const result = await api.saveTrip(row,sorted(stops).map(stop => pick(stop,stopFields.filter(key => key !== "id"))));
    await navigate("trip/"+result.trip.id,true);
    notify(s.saved);
  } catch { notify(s.viewError); }
}
async function removeTrip(trip) {
  if (!await confirmAction(s.confirmTripDelete,s.delete)) return;
  try { await api.deleteTrip(trip.id); trips = trips.filter(row => row.id !== trip.id); drawTrips(); }
  catch { notify(s.viewError); }
}
async function newTrip() {
  try {
    const [templates,reusable] = await Promise.all([api.listTemplates(),api.listPlaces()]);
    if (route !== "trips") return;
    places = reusable;
    const modal = sheet(s.chooseTemplate,el("div",{class:"stack"},
      ...templates.map(template => button(el("span",{},template.name,
        template.summary && el("small",{},template.summary)),() => begin(template),"secondary template")),
      button(s.blank,() => begin(),"primary")));
    function begin(template) {
      modal.close();
      const trip = defaultTrip();
      if (template) trip.title = template.name;
      editor = makeEditor(trip,(template?.stops ?? []).map(({id,...stop}) => stop),[],template?.days);
      editor.dirty = Boolean(template);
      route = "trip/new";
      history.replaceState(null,"","#"+route);
      renderEditor();
    }
  } catch { notify(s.loadFailed); }
}
function makeEditor(trip,stops,activity,days) {
  return {trip:{...trip},stops:sorted(stops).map(stop => ({...stop})),
    days:Math.max(dayCount(stops),Number(days) || 1),activity,mode:"details",open:new Set(),paymentEdits:new Set(),dirty:false,conflict:false};
}
function mark() {
  editor.dirty = true;
  const status = document.getElementById("editor-status");
  if (status) status.textContent = s.unsaved;
  const save=document.querySelector(".savebar button");
  if (save && !editor.conflict && !busy) { save.disabled=false; save.textContent=s.save; }
}
function renderEditor() {
  const back = window.scrollY;
  const {trip,mode} = editor;
  const header = el("div",{class:"page-heading"},el("h1",{},trip.title || s.newTrip),
    trip.token && link(s.preview,tripURL(trip.token,true),"button secondary",true));
  const links = trip.token && el("section",{class:"link-panel"},
    field(s.tripLink,el("input",{readonly:true,value:tripURL(trip.token),onfocus:event => event.target.select()})),
    el("div",{class:"actions trip-share"},shareLink(trip,"button share-primary"),button(s.copy,() => copyLink(trip),"secondary")),
    switches(trip));
  const tabs = trip.id && el("div",{class:"actions editor-tabs"},
    ...["details","activity"].map(key => button(s[key],async () => {
      editor.mode=key;
      if (key === "activity") await loadActivity(editor);
      if (editor) renderEditor();
    },mode === key ? "primary" : "secondary",{"aria-pressed":String(mode === key)})));
  shell([header,links,tabs,mode === "activity" ? activityList() : editorForm()]);
  window.scrollTo({top:back,behavior:"instant"});
}
function optionChips(choices,current,onSelect,label) {
  const strip=el("div",{class:"admin-chips",role:"group","aria-label":label});
  for (const [value,caption] of choices) {
    const chip=button(caption,() => {
      for (const item of strip.children) item.setAttribute("aria-pressed",String(item===chip));
      onSelect(value);
    },"secondary",{"aria-pressed":String(value===current)});
    strip.append(chip);
  }
  return strip;
}
const textChips=choices => choices.map(value => [value,value]);

function editorForm() {
  const trip=editor.trip;
  const update=(key,value) => { trip[key]=value; mark(); };
  const textField=(label,key,attrs) => field(label,input(trip[key],value => update(key,value),attrs));
  const count=input(trip.travelers,value => update("travelers",value ? Number(value) : null),
    {type:"number",min:1,max:999,required:true,inputmode:"numeric","aria-label":s.people});
  const adjust=amount => {
    count.value=Math.min(999,Math.max(1,(Number(count.value) || 1)+amount));
    update("travelers",Number(count.value));
  };
  const travelers=el("div",{class:"stack compact"},el("strong",{},s.people),
    el("div",{class:"traveler-stepper"},button("−",() => adjust(-1),"secondary",{"aria-label":"Fewer travellers"}),
      count,button("+",() => adjust(1),"secondary",{"aria-label":"More travellers"})));
  const options=[...new Set([...VEHICLES,trip.vehicle].filter(Boolean))];
  const vehicle=el("div",{class:"stack compact full"},el("strong",{},s.vehicle),
    optionChips(textChips(options),trip.vehicle,value => update("vehicle",value),s.vehicle));
  const pickupPlace=input(trip.pickup_place,value => update("pickup_place",value),{maxlength:120});
  const suggestions=optionChips(textChips(pickupPlaces),trip.pickup_place,value => {
    pickupPlace.value=value;
    update("pickup_place",value);
  },"Pickup suggestions");
  pickupPlace.addEventListener("input",() => {
    for (const item of suggestions.children) item.setAttribute("aria-pressed",String(item.textContent===pickupPlace.value));
  });
  const clean=Boolean(trip.id) && !editor.dirty;
  return el("form",{class:"editor-form",onsubmit:saveEditor},
    editor.conflict && el("p",{class:"error"},s.planConflict),
    el("section",{class:"form-panel"},el("h2",{},"Customer"),el("div",{class:"form-grid"},
      textField(s.name,"customer_name",{maxlength:120}),textField(s.phone,"customer_phone",{type:"tel"}))),
    el("section",{class:"form-panel"},el("h2",{},"Trip"),
      !trip.id && switches(trip,(key,value) => update(key,value)),
      el("div",{class:"form-grid"},textField(s.title,"title",{required:true,maxlength:150}),
        textField(s.start,"start_date",{type:"date"}),travelers,vehicle)),
    el("section",{class:"form-panel"},el("h2",{},"Pickup"),
      el("div",{class:"form-grid"},textField("Pickup time","pickup_time",{type:"time",step:900}),
        field("Pickup place",pickupPlace),el("div",{class:"full"},suggestions))),
    el("section",{class:"form-panel"},el("h2",{},s.cover),
      photoField(s.cover,trip.cover_image,value => update("cover_image",value),() => trip.title,false)),
    el("details",{class:"form-panel optional-field",open:Boolean(trip.welcome_note)},
      el("summary",{},s.welcome),field(s.welcome,textarea(trip.welcome_note,value => update("welcome_note",value)))),
    el("section",{class:"day-editor"},
      Array.from({length:editor.days},(_,i) => editDay(i+1)),
      button(s.addDay,() => { editor.days++; mark(); renderEditor(); },"secondary",{disabled:editor.days >= 60})),
    paymentForm(editor),
    el("div",{class:"savebar"},el("span",{id:"editor-status",role:"status","aria-live":"polite"},editor.dirty ? s.unsaved : ""),
      el("button",{class:"primary",type:"submit",disabled:editor.conflict || clean},clean ? "Saved ✓" : s.save)));
}
function paymentForm(model) {
  const {trip}=model;
  const result=el("p",{class:"payment-result full","aria-live":"polite"});
  const amountText=amount => amount==null || amount==="" ? "" : formatMoney(amount).replace("₹","");
  const total=amountField("total_amount");
  const received=amountField("amount_received");
  const installment=el("input",{type:"text",inputmode:"decimal",oninput:updateInstallment});
  const add=button("Add",addInstallment,"primary",{disabled:true});
  installment.addEventListener("keydown",event => {
    if (event.key!=="Enter") return;
    event.preventDefault();
    if (!add.disabled) addInstallment();
  });
  showBalance();
  return el("section",{class:"form-panel admin-payment"},el("h2",{},"Payment"),
    el("div",{class:"form-grid"},
      field("Total amount (₹)",total),
      el("div",{class:"stack compact"},field("Received so far (₹)",received),
        el("details",{class:"optional-field payment-installment"},el("summary",{},"+ Add payment"),
          el("div",{class:"payment-installment-entry"},field("Payment amount (₹)",installment),add))),
      result,
      field("Payment note (optional)",input(trip.payment_note,value=>update("payment_note",value),
        {maxlength:300,placeholder:"Advance ₹3,000 by UPI on 10 Dec"}),"full")));

  function amountField(key) {
    return el("input",{type:"text",inputmode:"decimal",value:amountText(trip[key]),onblur:event => {
      const amount=readPaymentAmount(event.target.value);
      if (amount!==null) event.target.value=amountText(amount);
    },oninput:event => {
      const amount=readPaymentAmount(event.target.value);
      event.target.setCustomValidity(amount===null ? `Enter an amount up to ${formatMoney(maxPayment)} with up to two decimal places.` : "");
      if (amount!==null) update(key,amount);
      updateInstallment();
    }});
  }
  function update(key,value) {
    trip[key]=value;
    model.paymentEdits.add(key);
    mark();
    showBalance();
  }
  function showBalance() {
    const balance=paymentBalance(trip);
    result.hidden=!balance;
    result.classList.toggle("payment-pending",Boolean(balance?.pending));
    result.classList.toggle("payment-paid",Boolean(balance && !balance.pending));
    result.textContent=balance ? balance.pending ? `Pending ${formatMoney(balance.pending)}` : "Paid in full ✓" : "";
  }
  function nextReceived() {
    const amount=readPaymentAmount(installment.value);
    const current=readPaymentAmount(received.value);
    if (!(amount>0) || current===null) return null;
    const next=(toPaise(current)+toPaise(amount))/100;
    return next<=maxPayment ? next : null;
  }
  function updateInstallment() {
    add.disabled=nextReceived()===null;
  }
  function addInstallment() {
    const next=nextReceived();
    if (next===null) return;
    received.value=amountText(next);
    installment.value="";
    update("amount_received",next);
    updateInstallment();
    installment.focus();
  }
}
function photoField(label,current,onChange,placeName,allowStoredPath=true) {
  return photoTile({label,current,onChange,placeName,upload:api.uploadPhoto,onPending:photoPending,
    storedPath:allowStoredPath ? ownPhotoPath : undefined,heading:allowStoredPath});
}
function editDay(day) {
  const stops = editor.stops.filter(stop => Number(stop.day) === day);
  const stay=stops.find(isStay);
  return el("section",{class:"form-panel editor-day"},
    el("div",{class:"page-heading"},el("h2",{},s.day(day)),editor.days > 1 &&
      button(s.removeDay,async () => {
        if (stops.length && !await confirmAction(s.confirmRemoveDay,s.removeDay)) return;
        editor.stops = editor.stops.filter(stop => Number(stop.day) !== day);
        editor.stops.forEach(stop => { if (stop.day > day) stop.day--; });
        editor.days--;
        mark();
        renderEditor();
      },"secondary destructive")),
    stops.length ? stops.map((stop,i) => editStop(stop,stops,i)) : el("p",{class:"muted"},s.free),
    el("div",{class:"actions day-add-actions"},button("+ Add stop",() => choosePlace(day),"secondary"),
      button(stay ? "Edit stay" : "+ Add stay",() => editStay(day,stay),"secondary")));
}
function editStay(day,stay) {
  const model=editor;
  const place=el("input",{value:stayPlace(stay) || model.trip.pickup_place || "",required:true,maxlength:115,autofocus:true});
  const hotel=el("input",{value:stayHotel(stay),maxlength:1493});
  const checkIn=el("input",{type:"time",step:900,value:stayCheckIn(stay)});
  const suggestions=optionChips(textChips(stayPlaces),place.value,value => { place.value=value; },"Stay suggestions");
  place.addEventListener("input",() => {
    for (const chip of suggestions.children) chip.setAttribute("aria-pressed",String(chip.textContent===place.value));
  });
  const form=el("form",{class:"place-form",onsubmit:event => {
    event.preventDefault();
    if (editor!==model || !place.value.trim()) return;
    if (!stay && model.stops.some(stop => stop.day===day && isStay(stop))) return;
    if (!stay && model.stops.length>=80) { notify(s.limit); return; }
    const stop=stay ?? {};
    const hotelName=hotel.value.trim();
    const checkInLabel=pickupTime(checkIn.value);
    Object.assign(stop,{day,title:`${place.value.trim()} stay`,category:"stay",
      description:hotelName ? `Hotel: ${hotelName}` : "",time_label:checkInLabel ? `Check-in ${checkInLabel}` : "",
      image_url:null,lat:null,lng:null,added_by:"admin"});
    if (stay) model.stops.splice(model.stops.indexOf(stay),1);
    model.stops.push(stop);
    modal.close();
    mark();
    renderEditor();
  }},field("Stay in",place),suggestions,field("Hotel name",hotel),field("Check-in time",checkIn),
    el("div",{class:"actions"},el("button",{class:"primary",type:"submit"},"Save stay"),
      stay && button("Remove stay",() => { modal.close(); removeEditorStop(stay); },"secondary destructive")));
  const modal=sheet(stay ? "Edit stay" : "Add stay",form);
  modal.classList.add("place-sheet");
}

function editStop(stop,stops,index) {
  const update = (key,value) => { stop[key]=value; mark(); };
  const details = el("details",{class:"editor-stop",open:editor.open.has(stop)});
  const summary = el("summary",{},
    el("span",{class:"time"},stop.time_label || "—"),
    el("strong",{},stop.title || s.customStop),el("span",{class:"muted"},categoryLabel(stop.category),
      el("small",{class:"no-photo",hidden:Boolean(imageURL(stop.image_url))},s.noPhoto)));
  details.append(summary);
  details.addEventListener("toggle",() => details.open ? editor?.open.add(stop) : editor?.open.delete(stop));
  const reorder = neighbor => {
    const a = editor.stops.indexOf(stop), b = editor.stops.indexOf(neighbor);
    [editor.stops[a],editor.stops[b]] = [editor.stops[b],editor.stops[a]];
    mark(); renderEditor();
  };
  const controls = el("div",{class:"stop-quick-actions"},
    button(s.up,() => reorder(stops[index-1]),"secondary",{disabled:index === 0}),
    button(s.down,() => reorder(stops[index+1]),"secondary",{disabled:index === stops.length-1}),
    field(s.moveDay,select(String(stop.day),Array.from({length:editor.days},(_,i) => [String(i+1),s.day(i+1)]),
      {onchange:event => {
        const day=Number(event.target.value);
        if (day===stop.day) return;
        if (isStay(stop) && editor.stops.some(item => item.day===day && isStay(item))) {
          event.target.value=String(stop.day);
          notify("This day already has a stay.");
          return;
        }
        editor.stops.splice(editor.stops.indexOf(stop),1);
        update("day",day);
        insertBeforeStay(editor.stops,stop);
        renderEditor();
      }})),
    button(s.remove,() => removeEditorStop(stop),"secondary destructive"));
  details.append(el("div",{class:"form-grid stop-form"},
    field(s.stopTitle,input(stop.title,value => {update("title",value);summary.children[1].textContent=value || s.customStop;},{required:true,maxlength:120,oninvalid:() => {details.open=true;}})),
    field(s.time,input(stop.time_label,value => {update("time_label",value);summary.children[0].textContent=value || "—";},{maxlength:60})),
    field(s.category,categorySelect(stop.category,{onchange:event => {
      if (event.target.value==="stay" && editor.stops.some(item => item!==stop && item.day===stop.day && isStay(item))) {
        event.target.value=stop.category;
        notify("This day already has a stay.");
        return;
      }
      update("category",event.target.value);
      if (isStay(stop)) {
        editor.stops.splice(editor.stops.indexOf(stop),1);
        editor.stops.push(stop);
        renderEditor();
      } else summary.querySelector(".category-label").replaceWith(categoryLabel(stop.category));
    }})),
    field(s.description,textarea(stop.description,value => update("description",value)),"full"),
    coordinate(s.latitude,"lat",stop,update,90),coordinate(s.longitude,"lng",stop,update,180),
    photoField(s.photo,stop.image_url,value => {
      update("image_url",value);
      summary.querySelector(".no-photo").hidden=Boolean(imageURL(value));
    },() => stop.title),
    stop.note && field(s.customerNote,el("textarea",{readonly:true,rows:2},stop.note),"full")));
  return el("div",{class:"editable-stop"},details,controls);
}
function coordinate(label,key,row,update,max) {
  return field(label,input(row[key],value => update(key,value === "" ? null : Number(value)),{type:"number",step:"any",min:-max,max}));
}
function removeEditorStop(stop) {
  const model=editor;
  const index=model.stops.indexOf(stop);
  if (index<0) return;
  const wasOpen=model.open.delete(stop);
  model.stops.splice(index,1);
  mark();
  renderEditor();
  const expires=Date.now()+5000;
  notify("Stop removed",button(s.undo,() => {
    if (editor!==model || Date.now()>expires || model.stops.includes(stop)) return;
    if (isStay(stop) && model.stops.some(item => item.day===stop.day && isStay(item))) return;
    model.stops.splice(index,0,stop);
    if (wasOpen) model.open.add(stop);
    mark();
    renderEditor();
    notify("");
  }),5000);
}
function choosePlace(day) {
  const model=editor;
  if (model.stops.length >= 80) { notify(s.limit); return; }
  openPlacePicker({title:"+ Add stop",getPlaces:() => places,add:insert,remove,
    newPlace:() => placeForm(null,insert),customStop:() => insert(),
    async create(name) {
      if (model.stops.length >= 80) { notify(s.limit); return null; }
      const existing=places.find(place => place.name.toLowerCase()===name.toLowerCase());
      if (existing) return existing;
      const record=await api.savePlace({name,category:"town"});
      places.unshift(record);
      return record;
    }});
  function insert(place) {
    if (editor!==model) return false;
    if (model.stops.length >= 80) { notify(s.limit); return false; }
    const stop={day,title:place?.name ?? "",category:categoryInfo(place?.category).code,description:place?.description ?? "",
      time_label:"",image_url:ownPhotoPath(place?.image_url) || null,lat:place?.lat ?? null,lng:place?.lng ?? null,note:"",added_by:"admin"};
    if (isStay(stop) && model.stops.some(item => item.day===day && isStay(item))) {
      notify("This day already has a stay.");
      return null;
    }
    insertBeforeStay(model.stops,stop);
    if (!place) model.open.add(stop);
    mark();
    renderEditor();
    return stop;
  }
  function remove(stop) {
    if (editor!==model) return;
    const index=model.stops.indexOf(stop);
    if (index<0) return;
    model.stops.splice(index,1);
    model.open.delete(stop);
    mark();
    renderEditor();
  }
}
async function saveEditor(event) {
  event.preventDefault();
  if (busy || pendingUploads || editor.conflict || (editor.trip.id && !editor.dirty)) return;
  const model = editor;
  const form = event.currentTarget;
  const submit = form.querySelector(".savebar button");
  const ordered = [...model.stops].sort((a,b) => a.day-b.day);
  busy = true;
  submit.disabled = true;
  const editingControls = [...form.querySelectorAll("input,select,textarea,button")].filter(node => !node.disabled);
  editingControls.forEach(node => { node.disabled=true; });
  document.getElementById("editor-status").textContent = s.saving;
  try {
    const values = pick(model.trip,[...tripFields,...model.paymentEdits]);
    if (model.trip.id) {
      delete values.is_active;
      delete values.allow_customer_edit;
    }
    const response = await api.saveTrip(values,ordered.map(stop => pick(stop,stopFields)));
    updateRow(response.trip);
    editor = makeEditor(response.trip,response.stops,model.activity,model.days);
    route = "trip/"+response.trip.id;
    history.replaceState(null,"","#"+route);
    renderEditor();
    window.scrollTo({top:0,behavior:"instant"});
    notify(s.saved);
  } catch { document.getElementById("editor-status").textContent = s.saveError; notify(s.viewError); }
  finally {
    busy=false;
    submit.disabled=false;
    editingControls.forEach(node => { node.disabled=false; });
  }
}
function activityList() {
  const panel = editor;
  return el("section",{class:"form-panel"},el("h2",{},s.activity),
    panel.activity.length ? panel.activity.map(item => el("article",{class:"activity-row"},
      el("p",{},item.summary || s.customerActivity),el("p",{class:"muted"},time(item.created_at)),
      item.actor === "customer" && item.before && button(s.restore,() => restore(item),"secondary"))) : el("p",{class:"muted"},s.emptyActivity));
}
async function loadActivity(model) {
  if (!model.trip.id) return;
  try {
    model.activity = await api.listActivity(model.trip.id);
    if (model.activity.length) recordRead(model.trip.id);
  } catch { notify(s.loadFailed); }
}
async function restore(item) {
  if (dirty()) { notify(s.saveBeforeRestore); return; }
  if (busy || !await confirmAction(s.restoreConfirm,s.restore)) return;
  busy = true;
  const model = editor;
  try {
    const stops = await api.restoreStops(item.id);
    if (model !== editor) return;
    model.stops = sorted(stops);
    model.days = dayCount(stops);
    model.conflict = false;
    await loadActivity(model);
    model.mode = "details";
    renderEditor();
    notify(s.saved);
  } catch { notify(s.viewError); }
  finally { busy=false; }
}
function updateRow(row) {
  if (!row?.id) return;
  const index = trips.findIndex(trip => trip.id === row.id);
  if (index === -1) trips.unshift(row);
  else trips[index] = {...trips[index],...row};
}
function recordRead(id,opened = false) {
  const row = trips.find(trip => trip.id === id);
  const stamp = opened ? Date.now() : +new Date(row?.last_customer_edit_at ?? 0);
  reads[id] = Math.max(stamp,reads[id] ?? 0);
  localStorage.setItem("gr-tour-reads",JSON.stringify(reads));
}
function onTrip(row) {
  updateRow(row);
  if (editor?.trip.id === row.id) {
    Object.assign(editor.trip,{allow_customer_edit:row.allow_customer_edit,is_active:row.is_active});
    document.querySelector(".link-panel .switches")?.replaceWith(switches(editor.trip));
  }
  drawTrips();
}
async function onActivity(item) {
  if (!verified || item.actor !== "customer") return;
  const row = trips.find(trip => trip.id === item.trip_id);
  if (row) {
    updateRow({...row,last_customer_edit_at:item.created_at});
    notify(s.customerChanged(row.customer_name || s.customer,row.title),
      button(s.view,() => {
        if (editor?.trip.id === row.id && !dirty()) {
          editor.mode = "activity";
          renderEditor();
        } else navigate("trip/"+row.id);
      }));
  }
  if (editor?.trip.id === item.trip_id) {
    const model = editor;
    await loadActivity(model);
    if (model !== editor) return;
    if (model.dirty || busy) {
      model.conflict = true;
      const submit = document.querySelector(".savebar button");
      if (submit) submit.disabled = true;
      notify(s.planConflict);
      return;
    }
    try {
      const updated = await api.listStops(item.trip_id);
      if (model !== editor || model.dirty) return;
      model.stops = sorted(updated);
      model.days = dayCount(updated);
      model.open.clear();
      renderEditor();
    } catch { notify(s.loadFailed); }
  }
  drawTrips();
}
function renderPlaces() {
  const nextStarter = starterPhotoCard({getPlaces:() => places,upload:api.uploadPhoto,setPending:photoPending,
    async save(place,url) {
      let updated;
      try { updated = await api.setPlacePhoto(place,url); }
      catch { throw new Error(s.viewError); }
      if (!updated) throw new Error(s.photoPlaceChanged);
      places = places.map(item => item.id === updated.id ? updated : item);
      drawPlaces();
    }});
  shell([el("div",{class:"page-heading"},el("h1",{},s.places),
    button(s.starterPhotos,() => nextStarter.card.scrollIntoView({block:"start"}),"secondary")),
    el("div",{class:"filters"},field(s.findPlace,input(placeQuery,value => {placeQuery=value;drawPlaces();},{type:"search"})),
      el("label",{class:"missing-filter"},el("input",{type:"checkbox",checked:withoutPhoto,onchange:event=>{
        withoutPhoto=event.target.checked;
        drawPlaces();
      }}),s.withoutPhoto)),
    categoryChips(placeCategory,code => { placeCategory=code; drawPlaces(); }),
    el("div",{id:"place-results"}),nextStarter.card,
    button("+",() => placeForm(),"primary place-fab",{"aria-label":s.addReusable})]);
  starterView = nextStarter;
  drawPlaces();
}
function drawPlaces() {
  const target = document.getElementById("place-results");
  if (!target) return;
  const needle = placeQuery.trim().toLowerCase();
  const rows=places.filter(place => (!withoutPhoto || !imageURL(place.image_url)) && matchesPlace(place,needle,placeCategory));
  target.replaceChildren(...(rows.length ? rows.map(place => {
    const menu=el("details",{class:"place-menu"},el("summary",{"aria-label":`Options for ${place.name}`},"⋯"),
      el("div",{class:"place-menu-actions"},button("Edit",() => { menu.open=false; placeForm(place); },"secondary"),
        button(s.remove,() => { menu.open=false; removeSavedPlace(place); },"secondary destructive")));
    menu.addEventListener("toggle",() => {
      if (menu.open) for (const other of target.querySelectorAll(".place-menu[open]")) {
        if (other!==menu) other.open=false;
      }
    });
    return el("article",{class:`place-row${place.id===highlightedPlace ? " just-saved" : ""}`},
      el("div",{class:"place-row-copy"},placeIdentity(place),!imageURL(place.image_url) && el("small",{class:"no-photo"},s.noPhoto)),menu);
  }) : [el("p",{class:"empty"},s.noPlaces)]));
}
async function removeSavedPlace(place) {
  if (!await confirmAction(`Remove ${place.name} from saved places? Trips that already use it are not changed.`,s.remove)) return;
  try {
    await api.deletePlace(place.id);
    const index=places.findIndex(item => item.id===place.id);
    places=places.filter(item => item.id!==place.id);
    drawPlaces();
    const expires=Date.now()+5000;
    notify(s.removed,button(s.undo,async event => {
      if (Date.now()>expires) return;
      event.currentTarget.disabled=true;
      try {
        const restored=await api.restorePlace(place);
        places.splice(Math.max(0,index),0,restored);
        drawPlaces();
        notify(s.saved);
      } catch { notify(s.viewError); }
    }),5000);
  } catch { notify(s.viewError); }
}
function placeForm(current,onSaved) {
  const value=pick(current ?? {},["id","name","category","region","description","lat","lng","image_url","sort"]);
  let selectedCategory=categoryInfo(value.category).code;
  let selectedRegion=regions.includes(value.region) ? value.region : value.region ? "Other" : "";
  let uploaded=value.image_url ?? null, saving=false, photoBusy=false, modal;
  const name=el("input",{value:value.name,required:true,maxlength:120,autocomplete:"off",autofocus:true});
  const duplicate=el("div",{class:"duplicate-place",role:"status",hidden:true});
  const categoryStatus=el("small",{class:"muted"},categoryInfo(selectedCategory).label);
  const categoriesField=el("div",{class:"stack compact"},el("div",{class:"category-heading"},el("strong",{},s.category),categoryStatus),
    ["Places","Travel"].map(group => {
      const choices=categories.filter(item => item.group===group).map(({code}) => [code,categoryLabel(code)]);
      return el("div",{class:"place-category-group"},el("small",{class:"muted"},group),
        optionChips(choices,selectedCategory,code => {
          selectedCategory=code;
          categoryStatus.textContent=categoryInfo(code).label;
          for (const chip of categoriesField.querySelectorAll(".admin-chips button")) {
            chip.setAttribute("aria-pressed",String(chip.textContent===categoryInfo(code).label));
          }
        },group));
    }));
  const region=el("input",{value:selectedRegion==="Other" ? value.region : "",maxlength:120});
  const other=field("Other region",region);
  other.hidden=selectedRegion!=="Other";
  const regionChips=optionChips(textChips([...regions,"Other"]),selectedRegion,choice => {
    selectedRegion=choice;
    other.hidden=choice!=="Other";
    if (!other.hidden) region.focus();
  },s.region);
  const locationInput=el("input",{value:value.lat != null && value.lng != null ? `${value.lat}, ${value.lng}` : "",
    spellcheck:"false",inputmode:"url",placeholder:"Google Maps link or coordinates",oninput:checkCoordinates});
  const locationNote=el("small",{class:"location-note",role:"status"});
  const description=el("textarea",{rows:2,maxlength:500},value.description ?? "");
  const status=el("p",{class:"error",role:"status"});
  const save=el("button",{type:"submit",class:"primary"},"Save place");
  const photo=photoTile({label:s.photo,current:uploaded,onChange:url => { uploaded=url; },
    placeName:() => name.value,upload:api.uploadPhoto,
    uploadOptions:{width:900,height:1200,quality:.75,targetBytes:105000},
    onPending:pending => { photoBusy=pending; photoPending(pending); syncSave(); }});
  const form=el("form",{class:"place-form",onsubmit:submit},
    el("div",{class:"stack compact"},field(s.simpleName,name),duplicate),categoriesField,
    el("div",{class:"stack compact"},el("strong",{},s.region),regionChips,other),
    el("div",{class:"stack compact"},field("Paste Google Maps link",locationInput),locationNote),photo,
    el("details",{class:"optional-field",open:Boolean(value.description)},
      el("summary",{},"+ Add a short description (optional)"),field(s.description,description)),
    status,el("div",{class:"place-save"},save));
  modal=sheet(current ? s.editPlace : "Add place",form);
  modal.classList.add("place-sheet");
  modal.addEventListener("cancel",event => { if (saving || photoBusy) event.preventDefault(); });
  modal.addEventListener("click",event => {
    if ((saving || photoBusy) && event.target===modal) event.stopImmediatePropagation();
  },true);
  checkCoordinates();
  syncSave();
  name.focus({preventScroll:true});
  name.addEventListener("input",syncSave);

  function syncSave() {
    const needle=normalizePlaceName(name.value).toLowerCase();
    save.disabled=!needle || saving || photoBusy;
    modal.querySelector(".sheet-head button").disabled=saving || photoBusy;
    const existing=needle && places.find(place => place.id!==value.id && normalizePlaceName(place.name).toLowerCase()===needle);
    duplicate.hidden=!existing;
    if (existing) duplicate.replaceChildren("A place with this name already exists",
      button("Open place",() => { if (saving || photoBusy) return; modal.close(); placeForm(existing,onSaved); },"secondary"));
  }
  function checkCoordinates() {
    const text=locationInput.value.trim();
    const position=readCoordinates(text);
    locationNote.textContent=position ? "✓ Pin set" : text ? s.longLink : "";
    locationNote.classList.toggle("pin-set",Boolean(position));
    return position;
  }
  async function submit(event) {
    event.preventDefault();
    const placeName=normalizePlaceName(name.value);
    if (busy || saving || photoBusy || pendingUploads || !placeName) return;
    const location=checkCoordinates();
    const details={...value,name:placeName,category:selectedCategory,
      region:(selectedRegion==="Other" ? region.value.trim() : selectedRegion) || null,
      description:description.value.trim(),lat:location?.lat ?? null,lng:location?.lng ?? null,image_url:uploaded};
    const controls=[...form.querySelectorAll("input,textarea,button")].filter(control => !control.disabled);
    controls.forEach(control => { control.disabled=true; });
    saving=true;
    busy=true;
    syncSave();
    status.textContent="";
    save.textContent=s.saving;
    try {
      const record=await api.savePlace(details);
      if (current) places=places.map(place => place.id===record.id ? record : place);
      else {
        places.unshift(record);
        highlightedPlace=record.id;
        const results=document.getElementById("place-results");
        if (results) {
          placeQuery="";
          placeCategory="";
          withoutPhoto=false;
          document.querySelector(".filters input[type=search]").value="";
          document.querySelector(".missing-filter input").checked=false;
          results.previousElementSibling.replaceWith(categoryChips("",code => { placeCategory=code; drawPlaces(); }));
        }
      }
      modal.close();
      drawPlaces();
      if (!current) document.querySelector(".place-row.just-saved")?.scrollIntoView({block:"nearest",behavior:"instant"});
      onSaved?.(record);
      notify(s.saved);
    } catch { status.textContent=s.viewError; }
    finally {
      saving=false;
      busy=false;
      controls.forEach(control => { control.disabled=false; });
      save.textContent="Save place";
      syncSave();
    }
  }
}
function renderAccount() {
  const password = el("input",{type:"password",autocomplete:"new-password",minlength:6,required:true});
  const form = el("form",{class:"form-panel stack",onsubmit:async event => {
    event.preventDefault();
    try { await api.changePassword(password.value); password.value=""; notify(s.passwordChanged); }
    catch { notify(s.viewError); }
  }},el("h2",{},s.changePassword),field(s.newPassword,password),el("button",{class:"primary"},s.changePassword));
  shell([el("h1",{},s.account),form,el("div",{class:"actions account-actions"},
    button(s.backup,backup,"secondary"),button(s.signOut,async () => {
      try {
        await api.signOut();
        verified=false;
        unsubscribe?.();
        unsubscribe=null;
        editor=null;
        trips=[];
        places=[];
        route="";
        login();
      } catch { notify(s.viewError); }
    },"secondary"))]);
}
async function backup() {
  try {
    const [allTrips,stops,reusable] = await Promise.all([api.listTrips(),api.listStops(),api.listPlaces()]);
    const data = {version:1,exported_at:new Date().toISOString(),trips:allTrips.map(trip =>
      ({...trip,stops:stops.filter(stop => stop.trip_id === trip.id)})),places:reusable};
    const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const a = el("a",{href:url,download:`gr-tours-backup-${new Date().toISOString().slice(0,10)}.json`});
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url),3000);
    notify(s.backupReady);
  } catch { notify(s.viewError); }
}
boot();
