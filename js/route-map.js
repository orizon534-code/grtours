import { s } from "./strings.js";
import { el, button, link, hasCoords } from "./utils.js";
import { svg } from "./scenes.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const W = 360, H = 258;
const shortName = title => title.replace(/\s*\([^)]*\)\s*$/,"").split(",")[0].trim() || title;
const coord = stop => `${stop.lat},${stop.lng}`;

function project(mapped) {
  const meanLat = mapped.reduce((sum,{stop}) => sum + Number(stop.lat),0) / mapped.length;
  const correction = Math.cos(meanLat * Math.PI / 180);
  const xs = mapped.map(({stop}) => Number(stop.lng) * correction);
  const ys = mapped.map(({stop}) => -Number(stop.lat));
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const width = Math.max(...xs) - minX, height = Math.max(...ys) - minY;
  const scale = Math.min(240 / (width || 1e-7), 164 / (height || 1e-7));
  return mapped.map((point,i) => ({...point,
    x: W/2 + (xs[i] - minX - width/2) * scale,
    y: H/2 + (ys[i] - minY - height/2) * scale
  }));
}

function cluster(points) {
  const groups = points.map(point => ({x:point.x,y:point.y,members:[point]}));
  const size = group => {
    const lines = [];
    for (let i=0; i<group.members.length; i+=6) {
      lines.push(group.members.slice(i,i+6).map(point => point.number).join(" · "));
    }
    return {lines,width:Math.max(42,Math.max(...lines.map(line => line.length))*6.5+16),
      height:Math.max(38,lines.length*14+12)};
  };
  // Merge markers whose touch targets would otherwise overlap.
  for (let i=0; i<groups.length; i++) {
    for (let j=i+1; j<groups.length; j++) {
      const a=groups[i], b=groups[j], as=size(a), bs=size(b);
      if (Math.abs(a.x-b.x) >= (as.width+bs.width)/2+4 || Math.abs(a.y-b.y) >= (as.height+bs.height)/2+4) continue;
      a.members.push(...b.members);
      a.members.sort((first,second) => first.number-second.number);
      a.x=a.members.reduce((sum,point) => sum+point.x,0)/a.members.length;
      a.y=a.members.reduce((sum,point) => sum+point.y,0)/a.members.length;
      groups.splice(j,1);
      i=-1;
      break;
    }
  }
  return groups.map(group => ({...group,...size(group)}));
}

function routePath(points) {
  return points.reduce((path,p,i) => {
    if (!i) return `M ${p.x} ${p.y}`;
    const a=points[i-1], b=points[i+1] ?? p, prev=points[i-2] ?? a;
    return `${path} C ${a.x+(p.x-prev.x)/6} ${a.y+(p.y-prev.y)/6} ${p.x-(b.x-a.x)/6} ${p.y-(b.y-a.y)/6} ${p.x} ${p.y}`;
  },"");
}

function mapPin(group, goTo) {
  const {members,lines,width,height} = group;
  const x=Math.max(width/2+4,Math.min(W-width/2-4,group.x));
  const y=Math.max(height/2+4,Math.min(H-height/2-4,group.y));
  const pin = svg("g",{tabindex:0,role:"button",
    "aria-label":members.map(({number,stop}) => `${number}. ${stop.title}`).join(", "),class:"map-pin"},
    svg("rect",{x:x-width/2,y:y-height/2,width,height,rx:18,class:"map-hit"}),
    svg("rect",{x:x-width/2+3,y:y-height/2+5,width:width-6,height:height-10,rx:14,class:"map-badge"}),
    ...lines.map((line,i) => svg("text",{x,y:y+(i-(lines.length-1)/2)*14+4,"text-anchor":"middle"},line)));
  let next=0;
  const activate=() => { goTo(members[next].stop); next=(next+1)%members.length; };
  pin.addEventListener("click",activate);
  pin.addEventListener("keydown",event => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); }
  });
  return pin;
}

export function routeMap(stops, goTo, seen = false, onSeen = () => {}) {
  const mapped = stops.map((stop,index) => ({stop,number:index+1})).filter(({stop}) => hasCoords(stop));
  if (!mapped.length) return null;
  const points=project(mapped);
  const d=routePath(points);
  const maskId="route-clip-"+Math.random().toString(36).slice(2);
  const curtain=svg("rect",{width:W,height:H,class:"map-curtain"});
  const graphic=svg("svg",{viewBox:`0 0 ${W} ${H}`,class:"route-graphic",role:"group","aria-label":s.route},
    svg("defs",{},svg("clipPath",{id:maskId},curtain)),
    svg("path",{class:"map-sea",d:"M0 0H65C48 47 91 54 73 96S106 148 82 183 107 233 123 258H0Z"}),
    svg("path",{d,class:"map-underlay",fill:"none"}),
    svg("path",{d,class:"map-dashes",fill:"none","clip-path":`url(#${maskId})`}),
    ...cluster(points).map(group => mapPin(group,goTo)));
  const labels=el("ol",{class:"map-labels"},mapped.map(({number,stop}) =>
    el("li",{},button([el("span",{class:"map-number","aria-hidden":"true"},String(number)),el("span",{},shortName(stop.title))],
      () => goTo(stop),"secondary map-stop",{"aria-label":`${number}. ${stop.title}` }))));
  const map = new URL(mapped.length > 1 ? "https://www.google.com/maps/dir/" : "https://www.google.com/maps/search/");
  if (mapped.length > 1) {
    map.search = new URLSearchParams({api:"1",origin:coord(mapped[0].stop),destination:coord(mapped.at(-1).stop)});
    if (mapped.length > 2) map.searchParams.set("waypoints",mapped.slice(1,-1).slice(0,9).map(({stop}) => coord(stop)).join("|"));
  } else map.search = new URLSearchParams({api:"1",query:coord(mapped[0].stop)});
  const section=el("section",{class:"route-overview wrap"},el("h2",{},s.route),
    el("div",{class:"map-layout"},graphic,labels),
    link(mapped.length > 1 ? s.routeLink : s.maps,map.href,"text-link",true));
  let observer;
  if (!seen && !reduce.matches) {
    curtain.classList.add("awaiting");
    observer=new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      curtain.classList.replace("awaiting","drawing");
      onSeen();
    },{threshold:.32});
    observer.observe(graphic);
  }
  return {section,dispose() { observer?.disconnect(); }};
}
