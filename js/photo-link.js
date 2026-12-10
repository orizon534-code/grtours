import { s } from "./strings.js";
import { el, button, field } from "./utils.js";

export const maxPhotoBytes = 15 * 1024 * 1024;
const resize = {width:1200,height:1200,quality:.8,targetBytes:140000};

export async function fetchPhoto(value) {
  let url;
  try { url = new URL(value.trim()); }
  catch { throw new Error(s.photoUnusable); }
  if (!["https:","http:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(s.photoUnusable);
  }
  if ((/^(?:www\.)?unsplash\.com$/.test(url.hostname) && url.pathname.startsWith("/photos/")) ||
      (/^(?:www\.)?pexels\.com$/.test(url.hostname) && url.pathname.startsWith("/photo/"))) {
    throw new Error(s.photoPageLink);
  }
  if (!url.search) {
    if (url.hostname === "images.unsplash.com") url.search = "?w=1600&q=80";
    if (url.hostname === "images.pexels.com") url.search = "?auto=compress&w=1600";
  }

  let response;
  try {
    response = await fetch(url,{mode:"cors",credentials:"omit",referrerPolicy:"no-referrer",
      signal:AbortSignal.timeout(25000)});
  } catch { throw new Error(s.photoLinkBlocked); }
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const length = Number(response.headers.get("content-length"));
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(response.status === 403 ? s.photoLinkBlocked : s.photoUnusable);
  }
  if (type === "text/html" || type === "application/xhtml+xml") {
    await response.body?.cancel().catch(() => {});
    throw new Error(s.photoPageLink);
  }
  if (!type.startsWith("image/") || type === "image/svg+xml" || length > maxPhotoBytes || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error(s.photoUnusable);
  }

  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      let result;
      try { result = await reader.read(); }
      catch { throw new Error(s.photoLinkBlocked); }
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > maxPhotoBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(s.photoUnusable);
      }
      chunks.push(result.value);
    }
  } finally { reader.releaseLock(); }
  if (!bytes) throw new Error(s.photoUnusable);
  return new Blob(chunks,{type});
}

export async function uploadRemotePhoto(file, upload) {
  try { return await upload(file,resize); }
  catch (failure) {
    throw new Error(failure.message === "IMAGE_ENCODING" ? s.photoUnusable : s.photoFailed);
  }
}

export function photoLink(upload, onSaved, setPending) {
  const input = el("input",{type:"text",autocomplete:"off",inputmode:"url",spellcheck:"false"});
  const error = el("small",{class:"error",role:"status","aria-live":"polite"});
  let pending = false;
  const use = button(s.usePhotoLink,apply,"primary");
  const box = el("div",{class:"photo-link-box",hidden:true},
    field(s.photoLink,input),el("small",{class:"muted"},s.photoLinkHelp),use,error);
  const toggle = button(s.pastePhotoLink,() => {
    box.hidden = !box.hidden;
    toggle.setAttribute("aria-expanded",String(!box.hidden));
    if (!box.hidden) input.focus();
  },"secondary",{"aria-expanded":"false"});
  input.addEventListener("keydown",event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    apply();
  });
  async function apply() {
    if (pending) return;
    pending = true;
    setDisabled(true);
    setPending(true);
    error.textContent = "";
    try {
      let file;
      try { file = await fetchPhoto(input.value); }
      catch (failure) { error.textContent = failure.message; return; }
      let saved;
      try { saved = await uploadRemotePhoto(file,upload); }
      catch (failure) {
        error.textContent = failure.message;
        return;
      }
      onSaved(saved);
      input.value = "";
      box.hidden = true;
      toggle.setAttribute("aria-expanded","false");
    } finally {
      setPending(false);
      setDisabled(false);
      pending = false;
      if (box.hidden) toggle.focus();
    }
  }
  function setDisabled(disabled) {
    input.disabled = use.disabled = toggle.disabled = disabled;
  }
  return {toggle,box,setDisabled};
}
