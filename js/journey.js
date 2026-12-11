import { CONFIG } from "../config.js";
import { s } from "./strings.js";
import { el, button, link, photo, hasCoords } from "./utils.js";
import { categoryIcon, categoryLabel } from "./categories.js";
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
  const fallback=() => {
    tile.classList.remove("has-photo");
    tile.classList.add("media-fallback");
    tile.replaceChildren(...(plain ? [] : [categoryIcon(stop?.category)]));
  };
  if (!source) fallback();
  else {
    tile.classList.add("has-photo");
    const img=photo(source,plain ? "" : stop.title ?? stop.name ?? "",900,675,priority);
    if (priority && plain) img.fetchPriority="high";
    img.addEventListener("error",fallback,{once:true});
    tile.append(img);
  }
  return tile;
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

function bullets(description) {
  return (description?.trim().match(/[^.!?]+(?:[.!?]+|$)/g) ?? []).map(part => part.trim()).filter(Boolean).slice(0,3);
}
function info(stop,day,done) {
  const local=kannadaName(stop?.title);
  if (!stop) return el("article",{class:"journey-info glass"},el("h3",{},s.free));
  return el("article",{class:"journey-info glass"},
    el("div",{class:"journey-title"},el("h3",{},stop.title),local && el("span",{class:"kn",lang:"kn"},local)),
    el("div",{class:"stop-subtitle"},categoryLabel(stop.category),stop.time_label && el("span",{class:"gold-chip"},stop.time_label)),
    el("ul",{class:"journey-bullets"},bullets(stop.description).map(line => el("li",{},line))),
    el("div",{class:"journey-actions"},link(s.maps,mapsURL(stop),"button secondary",true),
      done && el("span",{class:"gold-chip end-day"},s.dayDone(day))));
}

export function makeJourney(days, reduce) {
  let stopNumber=0;
  const items=days.flatMap((stops,index) => (stops.length ? stops : [null])
    .map((stop,pos) => ({stop,day:index+1,last:pos===stops.length-1,number:stop ? ++stopNumber : 0})));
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
      if (flowing) {
        flowCards[index].scrollIntoView({behavior:"smooth",block:"start"});
        return;
      }
      window.scrollTo({top:track.getBoundingClientRect().top+scrollY+index*stepHeight(),behavior:"smooth"});
    },"secondary",{"data-focus":`day-tab-${i+1}`});
    tabButtons.push(tab);
    return tab;
  }));
  const infoSlot=el("div",{class:"journey-info-slot"});
  const imageSlot=el("div",{class:"journey-image-slot"});
  const progressLabel=el("div",{class:"journey-progress-label"});
  const progressFill=el("span",{class:"journey-progress-fill"});
  const progressView=(label,fill) => el("div",{class:"journey-progress"},label,
    el("div",{class:"journey-progress-track","aria-hidden":"true"},fill));
  const stepLabel=({day,number}) => number ? `${s.day(day)} · Stop ${number} of ${stopNumber}` : s.day(day);
  const setProgress=(fill,value) => { fill.style.transform=`scaleX(${value})`; };
  stage.append(...[nav,el("div",{class:"journey-info-stack"},infoSlot,progressView(progressLabel,progressFill)),
    imageSlot].filter(Boolean));
  const track=el("div",{class:`journey-track ${n===1 ? "single-stop" : ""}`},stage);
  track.style.setProperty("--stops",n);
  const probe=el("div",{class:"journey-probe","aria-hidden":"true"});
  const measureSlot=el("div",{class:"journey-measure-cards",inert:true},
    items.map(item => el("div",{},info(item.stop,item.day,item.last),
      progressView(el("div",{class:"journey-progress-label"},stepLabel(item)),el("span")))));
  const budget=el("div",{class:"journey-budget"});
  probe.append(measureSlot,budget);
  root.append(track,probe);

  const flow=el("div",{class:"journey-flow",hidden:true});
  const flowCards=[];
  let displayed=-1, preloaded=-1, cachedPhoto=null, previousDay=0, active=false;
  let flowing=false, progress=0, engaged=false, needsMeasure=true, measureFrame=0;
  let layoutWidth=0, layoutHeight=0, flowOffset=0;
  const stepHeight=() => (track.offsetHeight-stage.offsetHeight)/n || 1;

  function buildFlow() {
    if (flowCards.length) return;
    items.forEach((item,index)=>{
      const {stop,day,last}=item;
      const fill=el("span",{class:"journey-progress-fill"});
      setProgress(fill,n===1 ? 1 : index/(n-1));
      const card=el("section",{class:"flow-stop glass"},info(stop,day,last),
        progressView(el("div",{class:"journey-progress-label"},stepLabel(item)),fill),media(stop,"flow-photo",index===0));
      flowCards.push(card);
      flow.append(card);
    });
    track.append(flow);
  }

  function layout() {
    needsMeasure=false;
    if (!root.isConnected) return;
    layoutWidth=probe.clientWidth;
    layoutHeight=budget.offsetHeight;
    const sideBySide=getComputedStyle(probe).getPropertyValue("--columns").trim()==="2";
    const card=measureSlot.offsetHeight;
    const slots=sideBySide ? Math.max(card,120) : card+120;
    const tabs=nav ? nav.offsetHeight+8 : 0;
    const shouldFlow=slots+tabs+(sideBySide ? 24 : 32)>budget.offsetHeight;
    const wasFlowing=flowing;
    const changed=wasFlowing!==shouldFlow;
    const restore=engaged && n>1;
    const index=Math.min(n-1,Math.floor(progress+.46));
    if (changed) {
      flowing=shouldFlow;
      track.classList.toggle("flowing",flowing);
      if (flowing) {
        buildFlow();
        if (nav) flow.prepend(nav);
        flow.hidden=false;
        stage.hidden=true;
      } else {
        if (nav) stage.prepend(nav);
        flow.hidden=true;
        stage.hidden=false;
      }
    }
    if (restore) {
      let target=track.getBoundingClientRect().top+scrollY+progress*stepHeight();
      if (flowing) {
        const card=flowCards[index];
        const offset=wasFlowing ? Math.min(flowOffset,card.offsetHeight-24) : 0;
        target=card.getBoundingClientRect().top+scrollY-(nav?.offsetHeight || 0)-4+offset;
      }
      window.scrollTo({top:Math.max(0,target),behavior:"instant"});
    }
  }

  function queueLayout() {
    needsMeasure=true;
    if (!measureFrame) measureFrame=requestAnimationFrame(()=>{
      measureFrame=0;
      if (needsMeasure) layout();
      update();
    });
  }

  const resize=typeof ResizeObserver==="function" ? new ResizeObserver(queueLayout) : null;
  resize?.observe(budget);
  resize?.observe(measureSlot);
  window.addEventListener("resize",queueLayout);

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
    progressLabel.textContent=stepLabel(items[index]);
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
  setProgress(progressFill,n===1 ? 1 : 0);
  function update() {
    if (document.hidden || !root.isConnected) return;
    if (needsMeasure || probe.clientWidth!==layoutWidth || budget.offsetHeight!==layoutHeight) layout();
    const bounds=track.getBoundingClientRect();
    engaged=bounds.top<=4 && bounds.bottom>Math.min(innerHeight,stage.offsetHeight || 120);
    if (flowing) {
      if (bounds.top>innerHeight || bounds.bottom<0) return;
      let index=0;
      const guide=(nav?.offsetHeight || 0)+34;
      for (let i=1;i<flowCards.length;i++) {
        if (flowCards[i].getBoundingClientRect().top>guide) break;
        index=i;
      }
      progress=index;
      const current=flowCards[index];
      flowOffset=Math.max(0,(nav?.offsetHeight || 0)+4-current.getBoundingClientRect().top);
      setProgress(current.querySelector(".journey-progress-fill"),n===1 ? 1 :
        Math.min(1,(index+Math.min(1,flowOffset/current.offsetHeight))/(n-1)));
      show(index);
      return;
    }
    if ((!active && displayed>=0) || n===1) return;
    progress=Math.max(0,Math.min(n-1,-bounds.top/stepHeight()));
    const index=Math.min(n-1,Math.floor(progress+.46));
    show(index);
    setProgress(progressFill,progress/(n-1));
    if (preloaded!==index) {
      const source=customerPhoto(items[index+1]?.stop?.image_url);
      cachedPhoto=source ? new Image() : null;
      if (cachedPhoto) { cachedPhoto.decoding="async"; cachedPhoto.src=source; }
      preloaded=index;
    }
  }
  return {root,update,dispose:()=>{
    observer.disconnect();
    resize?.disconnect();
    window.removeEventListener("resize",queueLayout);
    cancelAnimationFrame(measureFrame);
  }};
}
