import { el } from "./utils.js";

const entries = [
  ["temple","Pilgrimage","M3 21h18M6 21v-7h12v7M8 14v-4h8v4m-6-4V7h4v3m-2-3V3"],
  ["landmark","Iconic Landmark","M3 21h18M7 21v-5h10v5m-8-5 2-11h2l2 11M8 10h8"],
  ["heritage","Cultural Heritage","M3 8h18L12 3Zm1 13h16M6 11v7m4-7v7m4-7v7m4-7v7"],
  ["fort","Historic Fort","M4 21V5h4v4h3V5h3v4h3V5h3v16Zm6 0v-5a2 2 0 0 1 4 0v5"],
  ["beach","Coastal Beach","M3 16q3-3 6 0t6 0t6 0M3 20q3-3 6 0t6 0t6 0M8 11a4 4 0 1 1 8 0"],
  ["waterway","Tranquil Waterways","M4 20c0-4 7-4 7-7s-5-3-5-6V4m14 16c0-4-7-4-7-7s5-3 5-6V4"],
  ["boating","Eco Boating","M3 14h18l-4 6H7ZM12 14V4l6 7h-6M3 23h18"],
  ["waterfall","Waterfall","M3 4h12v5h6M7 7v10m4-8v9m4-6v6M3 21h18"],
  ["hills","Hills & Ghats","M3 20 10 6l4 8 3-4 4 10Z"],
  ["island","Island","M3 17h18l-3 4H6Zm9-2V4l-6 10Zm3-9 4 8h-4"],
  ["town","Town","M3 21V9h7v12m0 0V4h6v17m0-10h5v10Z"],
  ["drive","Pickup & Drop","m3 16 2-6h14l2 6v3H3Zm3 3v2m12-2v2M5 14h14","Travel"],
  ["stay","Stay","m3 11 9-8 9 8m-16-2v12h14V9m-9 12v-7h4v7","Travel"],
  ["food","Food stop","M4 10h13v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Zm13 1h2a2 2 0 0 1 0 4h-2M8 7V4m4 3V4M3 22h17","Travel"]
];
export const categories = entries.map(([code,label,path,group="Places"]) => ({code,label,path,group}));
const byCode = new Map(categories.map(category => [category.code,category]));
export const categoryInfo = code => byCode.get(code) ?? byCode.get("town");

export function categorySelect(value,attrs) {
  const control=el("select",attrs,["Places","Travel"].map(group => el("optgroup",{label:group},
    categories.filter(category => category.group===group).map(({code,label}) => el("option",{value:code},label)))));
  control.value=categoryInfo(value).code;
  return control;
}
export function categoryIcon(code) {
  const ns="http://www.w3.org/2000/svg";
  const icon=document.createElementNS(ns,"svg");
  for (const [name,value] of Object.entries({viewBox:"0 0 24 24",width:22,height:22,"aria-hidden":"true"})) {
    icon.setAttribute(name,value);
  }
  const path=document.createElementNS(ns,"path");
  for (const [name,value] of Object.entries({d:categoryInfo(code).path,fill:"none",stroke:"currentColor",
    "stroke-width":1.6,"stroke-linecap":"round","stroke-linejoin":"round"})) {
    path.setAttribute(name,value);
  }
  icon.append(path);
  return icon;
}
export const categoryLabel = code => el("span",{class:"category-label"},categoryIcon(code),categoryInfo(code).label);
