const NS = "http://www.w3.org/2000/svg";
export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS,tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  node.append(...children);
  return node;
}

const art = {
  temple: '<circle class="scene-glow" cx="125" cy="54" r="24" fill="#ffd98a"/><path fill="#122948" d="M0 127Q78 103 150 125T320 122V180H0Z"/><path fill="#0b1f44" d="M99 159v-26h15V99h13V78h15V60h14V46h8v14h14v18h15v21h13v34h15v26Z"/><path stroke="#f5a400" stroke-width="2" d="M142 64h36m-50 19h64m-75 21h86m-87 13h88m-105 23h122"/><path fill="#f5a400" d="M154 159v-19a6 6 0 0 1 12 0v19Z"/>',
  beach: '<circle cx="238" cy="52" r="23" fill="#ffd082"/><path fill="#0f666f" d="M0 86h320v94H0z"/><path class="wave" fill="#1b8a8f" d="M-30 105Q37 87 101 105T233 105T350 103v77H-30Z"/><path class="wave wave-late" fill="#64b4ae" d="M-30 134q55-18 110 0t110 0t110 0t50 0v46H-30Z"/><path fill="#efd0a0" d="M0 162q92-34 187-6t133-4v28H0Z"/><path fill="#0b1f44" d="M38 161q8-39 25-62L51 96q18-7 31-3q-11-14-26-19q21-3 29 14q6-22 25-26q-15 13-17 27q19-8 32 7q-19-6-31 1q13 7 15 17q-12-9-22-12q-16 23-22 59Z"/>',
  waterfall: '<path fill="#174b58" d="M0 41 88 14l68 26 71-18 93 34v124H0Z"/><path fill="#266a67" d="m0 78 129-28 31 38-13 92H0Zm320-6-125-29-28 43 21 94h132Z"/><path fill="#8bcace" d="m141 29 42 2 4 94 41 34H105l32-33Z"/><path class="fall" stroke="#def6ed" stroke-width="3" stroke-dasharray="15 15" d="M152 41v90m17-90v90"/><ellipse class="scene-glow" cx="163" cy="155" rx="80" ry="15" fill="#d3e9d9"/>',
  hills: '<circle cx="242" cy="54" r="21" fill="#ffd082"/><path class="cloud" fill="#fff0d8" d="M61 48h66q-6-10-20-9q-10-18-26-8q-5 5-6 10q-10-2-14 7Z"/><path fill="#589688" d="m0 114 75-61 58 54 61-41 126 58v56H0Z"/><path fill="#236b62" d="M0 122q55-26 111 0t124 4t85 4v50H0Z"/><path fill="#133d47" d="M0 157q90 18 164-17t156 1v39H0Z"/>',
  island: '<circle cx="64" cy="53" r="18" fill="#ffd98a"/><path fill="#14747a" d="M0 92h320v88H0z"/><path fill="#12575f" d="M125 97q52-43 111-31t84 26v23H125Z"/><path class="wave" fill="#469d9a" d="M-24 131q55-15 110 0t110 0t110 0t40 0v8q-55 15-110 0t-110 0t-110 0l-40 4Z"/><g class="boat"><path fill="#f5a400" d="M113 133h63l-13 12h-39Z"/><path fill="#fff0d8" d="M146 102v29h-19Z"/></g>',
  town: '<circle cx="253" cy="45" r="21" fill="#f0c27e"/><path fill="#224862" d="M0 128h24V75h40v32h24V67h47v45h13V82h35v21h29V63h46v40h24V86h38v94H0Z"/><path class="scene-glow" fill="#ffd082" d="M36 86h12v8H36Zm63-7h12v8H99Zm13 25h12v8h-12Zm48-10h10v8h-10Zm65-21h11v9h-11Zm12 20h11v9h-11Zm56 8h12v8h-12Z"/><path fill="#0b1f44" d="M0 146h320v34H0Z"/>',
  stay: '<circle cx="245" cy="51" r="26" fill="#ffdb94"/><path fill="#276d64" d="M0 113q65-32 135-2t185 0v69H0Z"/><path fill="#214a50" d="M0 145q76-31 143 5t177-4v34H0Z"/><path fill="#c58a60" d="M105 92h111v61H105Z"/><path fill="#122948" d="m91 98 69-51 69 51Z"/><path class="scene-glow" fill="#ffd082" d="M121 109h24v22h-24zm54 0h24v22h-24z"/><path fill="#0b1f44" d="M154 116h14v37h-14z"/>',
  food: '<ellipse cx="161" cy="141" rx="85" ry="15" fill="#246665"/><path fill="#ffd082" d="M189 90h21a16 16 0 0 1 0 33h-22v-8h21a8 8 0 0 0 0-16h-20Z"/><path fill="#fff0d8" d="M110 85h91v16q0 37-45 37t-46-37Z"/><path class="cloud" stroke="#fff0d8" fill="none" stroke-width="3" stroke-linecap="round" d="M140 72q-10-8 0-16t0-16m18 32q-10-8 0-16t0-16m18 32q-10-8 0-16t0-16"/>',
  drive: '<circle cx="245" cy="46" r="23" fill="#ffd082"/><path fill="#236b62" d="M0 96q78-55 154-3t166-10v97H0Z"/><path fill="#172e45" d="M0 111h320v48H0Z"/><path stroke="#ffe3aa" stroke-width="2" stroke-dasharray="15 10" d="M0 144h320"/><g class="drive-car"><path fill="#f5a400" d="M125 129v-9l9-6 8-12h29l12 12 11 5v10Z"/><path fill="#b7e1db" d="m142 114 5-7h21l8 7Z"/><circle cx="140" cy="130" r="6" fill="#0b1f44"/><circle cx="181" cy="130" r="6" fill="#0b1f44"/></g>'
};

const sceneObserver = new IntersectionObserver(entries => {
  for (const entry of entries) entry.target.classList.toggle("playing",entry.isIntersecting);
});
export function scene(type, name = "") {
  const node = svg("svg",{ viewBox:"0 0 320 180", class:`scene scene-${type}`, "aria-hidden":"true" });
  // All artwork comes from the fixed illustrations above.
  node.innerHTML = art[type] ?? art.drive;
  if (name) {
    let hash=0;
    for (const letter of name.toLowerCase()) hash = (Math.imul(hash,31)+letter.codePointAt(0)) >>> 0;
    const skies = ["#76b4ba,#f5c98e","#596b9a,#a68aab","#8fbab3,#f9c578","#516e93,#e5a488","#749a9c,#f4b48b"];
    node.style.background = `linear-gradient(${skies[hash%skies.length]})`;
    const orb = node.querySelector("circle");
    if (orb && !["food","drive"].includes(type)) {
      orb.setAttribute("cx",String(56+hash%211));
      orb.setAttribute("cy",String(36+(hash>>>5)%32));
      if (hash%4===1) { orb.setAttribute("fill","#f4eedb"); orb.setAttribute("r","14"); }
    }
    if (type === "temple") {
      const shrine = /shrine|hanuman|ganapati|vinayaka|ganesha/i.test(name) || hash%4===0;
      if (shrine) {
        const [tower,trim,door] = [...node.querySelectorAll("path")].slice(1);
        tower.setAttribute("d","M89 158v-31h14l56-55 57 55h15v31Z");
        trim.setAttribute("d","M106 124h108m-83-26h56");
        door.setAttribute("d","M151 158v-18a9 9 0 0 1 18 0v18Z");
      } else {
        node.querySelectorAll("path").forEach((part,i) => {
          if (i) part.setAttribute("transform",`translate(${(hash%49)-24} 0) translate(160 158) scale(${.78+(hash>>>7)%40/100} ${.72+(hash>>>4)%32/100}) translate(-160 -158)`);
        });
      }
    } else {
      const feature = node.querySelector(".boat,.fall,.cloud,.wave");
      if (feature) {
        const layer=svg("g",{transform:`translate(${(hash>>>8)%32-16} ${(hash>>>13)%9-4})`});
        feature.replaceWith(layer);
        layer.append(feature);
      }
    }
  }
  sceneObserver.observe(node);
  return node;
}
export function releaseScenes(parent) {
  parent.querySelectorAll(".scene").forEach(node => sceneObserver.unobserve(node));
}

const marks = {
  temple:"M3 21h18M6 21v-7h12v7M8 14v-4h8v4m-6-4V7h4v3m-2-3V3",
  beach:"M3 16q3-3 6 0t6 0t6 0M3 20q3-3 6 0t6 0t6 0M8 11a4 4 0 1 1 8 0",
  waterfall:"M3 4h12v5h6M7 7v10m4-8v9m4-6v6M3 21h18",
  hills:"M3 20 10 6l4 8 3-4 4 10Z",
  island:"M3 17h18l-3 4H6Zm9-2V4l-6 10Zm3-9 4 8h-4",
  town:"M3 21V9h7v12m0 0V4h6v17m0-10h5v10Z",
  stay:"m3 11 9-8 9 8m-16-2v12h14V9m-9 12v-7h4v7",
  food:"M4 10h13v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Zm13 1h2a2 2 0 0 1 0 4h-2M8 7V4m4 3V4M3 22h17",
  drive:"m3 16 2-6h14l2 6v3H3Zm3 3v2m12-2v2M5 14h14"
};
export function icon(type) {
  return svg("svg",{viewBox:"0 0 24 24",width:22,height:22,"aria-hidden":"true"},
    svg("path",{d:marks[type] ?? marks.drive,fill:"none",stroke:"currentColor","stroke-width":1.6,"stroke-linecap":"round","stroke-linejoin":"round"}));
}
export function car() {
  return svg("svg",{viewBox:"0 0 48 28",width:48,height:28,"aria-hidden":"true"},
    svg("path",{d:"M3 20v-6l7-2 6-8h15l7 8 7 3v5l-3 3H6Z",fill:"#F5A400",stroke:"#0B1F44","stroke-width":2,"stroke-linejoin":"round"}),
    svg("path",{d:"m14 12 4-5h11l5 5Z",fill:"#EAF4F3",stroke:"#0B1F44","stroke-width":1}),
    svg("path",{d:"M41 16h4v3h-4z",fill:"#fff4ce"}),svg("path",{d:"M4 15h4v3H4z",fill:"#B3261E"}),
    ...[12,35].map(cx => svg("g",{},svg("circle",{cx,cy:22,r:4.7,fill:"#0B1F44"}),
      svg("circle",{cx,cy:22,r:1.7,fill:"#EAF4F3"}))));
}
