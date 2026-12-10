import { s } from "./strings.js";
import { el, link, hasCoords } from "./utils.js";
import { svg, car } from "./scenes.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const coord = stop => `${stop.lat},${stop.lng}`;
const clip = (value, max) => value.length > max ? value.slice(0,max - 1) + "…" : value;
export function routeMap(stops, goTo) {
  const mapped = stops.filter(hasCoords);
  if (mapped.length < 2) return null;
  const meanLat = mapped.reduce((sum,stop) => sum + Number(stop.lat),0) / mapped.length;
  const correction = Math.cos(meanLat * Math.PI / 180);
  const xs = mapped.map(stop => Number(stop.lng) * correction);
  const ys = mapped.map(stop => -Number(stop.lat));
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const width = Math.max(...xs) - minX, height = Math.max(...ys) - minY;
  const scale = Math.min(236 / (width || 1e-7), 158 / (height || 1e-7));
  const points = mapped.map((stop,i) => ({
    x:180 + (xs[i] - minX - width / 2) * scale,
    y:113 + (ys[i] - minY - height / 2) * scale, stop
  }));
  const d = points.reduce((path,p,i) => {
    if (!i) return `M ${p.x} ${p.y}`;
    const a = points[i-1], b = points[i+1] ?? p, prev = points[i-2] ?? a;
    return `${path} C ${a.x+(p.x-prev.x)/6} ${a.y+(p.y-prev.y)/6} ${p.x-(b.x-a.x)/6} ${p.y-(b.y-a.y)/6} ${p.x} ${p.y}`;
  },"");
  const path = svg("path",{d, class:"map-dashes",fill:"none"});
  const reveal = svg("path",{d,fill:"none",stroke:"white","stroke-width":14});
  const maskId = "route-reveal-" + Math.random().toString(36).slice(2);
  const mask = svg("mask",{id:maskId,maskUnits:"userSpaceOnUse",x:0,y:0,width:360,height:225},reveal);
  const marker = svg("g",{class:"map-car"},car());
  marker.firstChild.setAttribute("x",-18);
  marker.firstChild.setAttribute("y",-18);
  marker.firstChild.setAttribute("width",36);
  marker.firstChild.setAttribute("height",22);
  const labels = [];
  const nodes = points.map(({x,y,stop},i) => {
    const pin = svg("g",{tabindex:0,role:"button","aria-label":stop.title,class:"map-pin"},
      svg("circle",{cx:x,cy:y,r:16,class:"map-hit"}),
      svg("circle",{cx:x,cy:y,r:10}),
      svg("text",{x,y:y+3.6,"text-anchor":"middle"},String(i+1)));
    const anchor = x < 180 ? "start" : "end";
    const tx = x + (x < 180 ? 14 : -14), ty = y - 9;
    const title = clip(stop.title,20);
    const extent = [anchor === "start" ? tx : tx - title.length*5, anchor === "start" ? tx + title.length*5 : tx];
    const overlaps = labels.some(label => Math.abs(label.y - ty) < 14 && label.left < extent[1] && extent[0] < label.right);
    if (!overlaps && extent[0] > 5 && extent[1] < 355) {
      labels.push({y:ty,left:extent[0],right:extent[1]});
      pin.append(svg("text",{x:tx,y:ty,"text-anchor":anchor,class:"map-label"},title));
    }
    pin.addEventListener("click",() => goTo(stop));
    pin.addEventListener("keydown",event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); goTo(stop); }
    });
    return pin;
  });
  const graphic = svg("svg",{viewBox:"0 0 360 225",class:"route-graphic",role:"group","aria-label":s.route},
    svg("defs",{},mask),svg("path",{d,class:"map-underlay",fill:"none"}),svg("g",{mask:`url(#${maskId})`},path),...nodes,marker);
  const map = new URL("https://www.google.com/maps/dir/");
  map.search = new URLSearchParams({api:"1",origin:coord(mapped[0]),destination:coord(mapped.at(-1))});
  if (mapped.length > 2) map.searchParams.set("waypoints",mapped.slice(1,-1).slice(0,9).map(coord).join("|"));
  const section = el("section",{class:"route-overview wrap"},el("h2",{},s.route),graphic,link(s.routeLink,map.href,"text-link",true));
  let frame, observer;
  const staticPath = () => { marker.style.opacity = "0"; reveal.style.strokeDashoffset = "0"; };
  if (reduce.matches) staticPath();
  else {
    reveal.style.opacity = "0";
    observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      const length = path.getTotalLength();
      reveal.style.strokeDasharray = String(length || 1);
      reveal.style.strokeDashoffset = String(length);
      reveal.style.opacity = "1";
      const start = performance.now();
      const animate = now => {
        if (!section.isConnected || reduce.matches) { staticPath(); return; }
        const progress = Math.min(1,(now-start)/1450);
        const point = path.getPointAtLength(length*progress);
        reveal.style.strokeDashoffset = String(length*(1-progress));
        marker.style.transform = `translate(${point.x}px,${point.y}px)`;
        marker.style.opacity = progress < 1 ? "1" : "0";
        if (progress < 1) frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    },{threshold:.3});
    observer.observe(section);
  }
  return {section, dispose() { observer?.disconnect(); cancelAnimationFrame(frame); }};
}
