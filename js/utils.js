import { CONFIG } from "../config.js";
import { s } from "./strings.js";

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

export const button = (label, click, cls = "", attrs = {}) =>
  el("button", { type: "button", class: cls, onclick: click, ...attrs }, label);
export const link = (label, href, cls = "", external = false) =>
  el("a", { href, class: cls, target: external ? "_blank" : null, rel: external ? "noopener noreferrer" : null }, label);
export const brand = () => link(s.brand, CONFIG.BUSINESS.mainSite, "brand");
export const whatsapp = (message = "", phone = CONFIG.BUSINESS.whatsapp) =>
  `https://wa.me/${phone}${message ? "?text=" + encodeURIComponent(message) : ""}`;
export const call = () => `tel:+91${CONFIG.BUSINESS.phone}`;
export const tripURL = (token, preview = false) =>
  `${(CONFIG.PUBLIC_URL || location.origin).replace(/\/$/, "")}/t/${preview ? "?preview=1" : ""}#${encodeURIComponent(token)}`;
export const sorted = stops => [...stops].sort((a, b) => Number(a.day) - Number(b.day) || (a.position ?? 0) - (b.position ?? 0));
export const dayCount = stops => Math.max(1, ...stops.map(stop => Number(stop.day) || 1));
export const grouped = stops => Array.from({ length: dayCount(stops) }, (_, i) => stops.filter(stop => Number(stop.day) === i + 1));
export const hasCoords = ({lat,lng}) => lat != null && lng != null && lat !== "" && lng !== "" &&
  Number.isFinite(Number(lat)) && Math.abs(Number(lat)) <= 90 && Number.isFinite(Number(lng)) && Math.abs(Number(lng)) <= 180;
export function dateLabel(start, offset = 0) {
  if (!start) return "";
  const date = new Date(start + "T00:00:00Z");
  if (Number.isNaN(+date)) return "";
  date.setUTCDate(date.getUTCDate() + offset);
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}
export function imageURL(value) {
  if (!value) return "";
  const path = String(value).trim();
  if (path.startsWith("/") && !path.startsWith("//") && !path.includes("\\")) return path;
  try {
    const url = new URL(path);
    return url.protocol === "https:" || (url.protocol === "http:" && location.protocol === "http:") ? url.href : "";
  } catch { return ""; }
}
export function photo(url, alt, width = 1200, height = 675, eager = false) {
  return el("img", { src: imageURL(url), alt, width, height, loading: eager ? "eager" : "lazy", decoding: "async", referrerpolicy: "no-referrer" });
}

export function message(title, body, ...actions) {
  return el("main", { class: "message" }, brand(), el("div", { class:"message-body" },
    el("h1", {}, title), el("p", {}, body), el("div", { class:"actions" }, actions)));
}
export function setup() { return message(s.setup, s.setupText); }
let noticeTimer;
export function notify(messageText, action, duration = 4500) {
  const target = document.getElementById("notice");
  clearTimeout(noticeTimer);
  target.replaceChildren(...(messageText ? [el("div", {class:"toast"}, messageText, action)] : []));
  if (messageText) noticeTimer = setTimeout(() => target.replaceChildren(), duration);
}
export function sheet(title, content) {
  const dialog = el("dialog", {class:"sheet", "aria-label":title}, el("div", {class:"sheet-head"},
    el("h2", {}, title), button(s.close, () => dialog.close(), "secondary")), content);
  const viewport=window.visualViewport;
  const fit=() => {
    if (!viewport) return;
    dialog.style.setProperty("--sheet-viewport", Math.round(viewport.height)+"px");
    dialog.style.setProperty("--sheet-keyboard", Math.max(0,innerHeight-viewport.height-viewport.offsetTop)+"px");
  };
  dialog.addEventListener("close", () => {
    viewport?.removeEventListener("resize",fit);
    viewport?.removeEventListener("scroll",fit);
    dialog.remove();
    if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("sheet-open");
  });
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
  document.documentElement.classList.add("sheet-open");
  fit();
  viewport?.addEventListener("resize",fit);
  viewport?.addEventListener("scroll",fit);
  return dialog;
}
export function confirmAction(title, label) {
  return new Promise(resolve => {
    const dialog = sheet(title, el("div", {class:"actions"},
      button(s.cancel, () => dialog.close()), button(label, () => dialog.close("confirm"), "danger")));
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), {once:true});
  });
}
export function field(label, control, className = "") {
  return el("label", { class: `field ${className}` }, el("span", {}, label), control);
}
export function select(value, choices, attrs = {}) {
  const control = el("select", attrs, choices.map(([id, text]) => el("option", {value:id}, text)));
  control.value = value;
  return control;
}
export const category = value => s.categoryNames[value] ?? s.categoryNames.drive;
