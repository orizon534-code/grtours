import { CONFIG } from "../config.js";
import { s } from "./strings.js";
import { el, button, link, photo, category, hasCoords } from "./utils.js";
import { icon } from "./scenes.js";
import { kannadaName } from "./kn-names.js";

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

export function media(stop,cls,priority=false,plain=false) {
  const source=customerPhoto(stop?.image_url);
  const tile=el("div",{class:`trip-media ${cls}`});
  const fallback=() => tile.replaceChildren(...(plain ? [] : [icon(stop?.category ?? "drive")]));
  if (!source) fallback();
  else {
    const img=photo(source,plain ? "" : stop.title ?? stop.name ?? "",900,675,priority);
    if (priority && plain) img.fetchPriority="high";
    img.addEventListener("error",fallback,{once:true});
    tile.append(img);
  }
  return tile;
}

export function directions(stops) {
  const points=stops.map(stop => hasCoords(stop) ? `${stop.lat},${stop.lng}` :
    stop.title ? `${stop.title}, Karnataka` : "").filter(Boolean);
  if (!points.length) return "";
  if (points.length===1) return mapsURL(stops[0]);
  const url=new URL("https://www.google.com/maps/dir/");
  url.search=new URLSearchParams({api:"1",origin:points[0],destination:points.at(-1)});
  if (points.length>2) url.searchParams.set("waypoints",points.slice(1,-1).slice(0,9).join("|"));
  return url.href;
}

export const mapsURL = stop => "https://www.google.com/maps/search/?api=1&query="+
  encodeURIComponent(hasCoords(stop) ? `${stop.lat},${stop.lng}` : `${stop.title}, Karnataka`);

function artwork(file,width,height,cls) {
  return el("img",{src:`../assets/journey/${file}`,width,height,alt:"",decoding:"async",class:cls});
}
function bullets(description) {
  return (description?.trim().match(/[^.!?]+(?:[.!?]+|$)/g) ?? []).map(part => part.trim()).filter(Boolean).slice(0,3);
}
function info(stop,day,done) {
  const local=kannadaName(stop?.title);
  if (!stop) return el("article",{class:"journey-info glass"},el("h3",{},s.free));
  return el("article",{class:"journey-info glass"},
    el("div",{class:"journey-title"},el("h3",{},stop.title),local && el("span",{class:"kn",lang:"kn"},local)),
    el("div",{class:"stop-subtitle"},el("span",{class:"red-dot","aria-hidden":"true"}),
      stop.region || category(stop.category),stop.time_label && el("span",{class:"gold-chip"},stop.time_label)),
    el("ul",{class:"journey-bullets"},bullets(stop.description).map(line => el("li",{},line))),
    el("div",{class:"journey-actions"},link(s.maps,mapsURL(stop),"button secondary",true),
      done && el("span",{class:"gold-chip end-day"},s.dayDone(day))));
}

export function makeJourney(days, reduce) {
  const items=days.flatMap((stops,index) => (stops.length ? stops : [null])
    .map((stop,pos) => ({stop,day:index+1,last:pos===stops.length-1})));
  const n=items.length;
  const heading=el("h2",{},s.journey);
  const root=el("section",{class:"journey wrap",id:"journey","aria-label":s.journey},heading);
  if (!days.some(stops=>stops.length) || reduce) return {root,update(){}};

  const tabButtons=[];
  const stage=el("div",{class:"journey-stage glass"});
  const nav=days.length>1 && el("nav",{class:"journey-tabs","aria-label":s.days},days.map((_stop,i) => {
    const tab=button(s.day(i+1),() => {
      const index=items.findIndex(item=>item.day===i+1);
      if (index<0) return;
      window.scrollTo({top:track.getBoundingClientRect().top+scrollY+index*stepHeight(),behavior:"smooth"});
      rider?.classList.remove("entering");
      if (rider) {
        rider.getBoundingClientRect();
        rider.classList.add("entering");
      }
    },"secondary",{"data-focus":`day-tab-${i+1}`});
    tabButtons.push(tab);
    return tab;
  }));
  const infoSlot=el("div",{class:"journey-info-slot"});
  const imageSlot=el("div",{class:"journey-image-slot"});
  const markerSpace=142;
  const markers=items.map((item,i) => {
    const node=el("div",{class:"road-marker"},el("span",{},String(i+1)),el("small",{},item.stop?.title ?? s.free));
    node.style.left=`${i*markerSpace}px`;
    return node;
  });
  const fill=el("div",{class:"road-fill"});
  const line=el("div",{class:"road-line"},fill);
  line.style.width=`${n*markerSpace}px`;
  const movingTrack=el("div",{class:"road-track"},line,markers);
  const rider=n>1 && el("div",{class:"van entering","aria-hidden":"true"},
    el("span",{class:"speed-lines"}),artwork("van-empty.webp",900,497,"van-empty"),
    el("span",{class:"van-full"},artwork("van.webp",516,241,"van-body"),
      artwork("wheel-r.png",68,68,"van-wheel rear"),artwork("wheel-f.png",70,70,"van-wheel front")));
  const welcome=n>1 && el("div",{class:"road-driver","aria-hidden":"true"},artwork("driver.webp",308,600,"driver-icon"),el("span",{},s.driverGreeting));
  const road=el("div",{class:"journey-road","aria-hidden":"true"},movingTrack,rider,welcome);
  if (n===1) road.hidden=true;
  stage.append(...[nav,infoSlot,imageSlot,road].filter(Boolean));
  const track=el("div",{class:`journey-track ${n===1 ? "single-stop" : ""}`},stage);
  track.style.setProperty("--stops",n);
  root.append(track);
  let displayed=-1, preloaded=-1, cachedPhoto=null, previousDay=0, active=false;
  const stepHeight=() => (track.offsetHeight-stage.offsetHeight)/n || 1;

  function show(index) {
    if (index===displayed) return;
    const {stop,day,last}=items[index];
    const existing=imageSlot.lastElementChild;
    if (existing) existing.classList.add("departing");
    if (imageSlot.children.length>1) imageSlot.firstElementChild.remove();
    const incoming=media(stop,"journey-photo",index===0);
    // A dynamic image in the sticky viewport is visible immediately.
    if (incoming.firstElementChild?.tagName==="IMG") incoming.firstElementChild.loading="eager";
    imageSlot.append(incoming);
    infoSlot.replaceChildren(info(stop,day,last));
    if (displayed>=0) infoSlot.firstElementChild.classList.add("stop-enter");
    markers[displayed]?.classList.remove("current");
    markers[index]?.classList.add("current");
    if (previousDay!==day) {
      tabButtons[previousDay-1]?.removeAttribute("aria-current");
      tabButtons[day-1]?.setAttribute("aria-current","true");
      previousDay=day;
    }
    displayed=index;
  }

  const observer=new IntersectionObserver(([entry]) => {
    active=entry.isIntersecting;
    stage.classList.toggle("visible",active);
    if (active) update();
  },{rootMargin:"100px"});
  observer.observe(stage);
  show(0);
  function update() {
    if (document.hidden || (!active && displayed>=0) || n===1) return;
    const progress=Math.max(0,Math.min(n-1,-track.getBoundingClientRect().top/stepHeight()));
    const index=Math.min(n-1,Math.floor(progress+.46));
    show(index);
    movingTrack.style.transform=`translate3d(${-progress*markerSpace}px,0,0)`;
    fill.style.transform=`scaleX(${progress/n})`;
    rider.classList.toggle("has-passengers",progress>.55);
    rider.classList.toggle("in-motion",Math.abs(progress-Math.round(progress))>.06);
    welcome.style.opacity=String(Math.max(0,1-progress*3));
    welcome.style.transform=`translateX(${Math.min(1,progress)*42}px)`;
    if (preloaded!==index) {
      const source=customerPhoto(items[index+1]?.stop?.image_url);
      cachedPhoto=source ? new Image() : null;
      if (cachedPhoto) { cachedPhoto.decoding="async"; cachedPhoto.src=source; }
      preloaded=index;
    }
  }
  return {root,update, dispose:() => observer.disconnect()};
}
