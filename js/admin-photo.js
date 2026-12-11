import { openFreePhoto } from "./free-photos.js";
import { photoLink } from "./photo-link.js";
import { s } from "./strings.js";
import { button, el, imageURL, photo } from "./utils.js";

export function photoTile({label,current,onChange,placeName,upload,onPending,uploadOptions,storedPath,heading=true}) {
  const status=el("small",{class:"photo-status muted",role:"status","aria-live":"polite"});
  const menu=el("div",{class:"photo-menu",hidden:true});
  const file=el("input",{type:"file",accept:"image/*",hidden:true,onchange:uploadFile});
  const tile=button("Add photo",toggleMenu,"photo-tile",{"aria-expanded":"false","aria-label":`Add ${label.toLowerCase()}`});
  const change=button("Change",toggleMenu,"secondary photo-text",{"aria-label":`Change ${label.toLowerCase()}`});
  const remove=button("Remove",() => update(null),"secondary photo-text",{"aria-label":`Remove ${label.toLowerCase()}`});
  const controls=el("div",{class:"actions photo-tile-actions"},change,remove);
  const fromPhone=button("From phone",() => file.click(),"secondary");
  const paste=photoLink(upload,saved,setPending,{label:"Paste link",storedPath});
  const free=button(s.freePhoto,() => {
    showMenu(false);
    openFreePhoto(placeName(),upload,saved,setPending);
  },"secondary");
  menu.append(fromPhone,paste.toggle,free);
  draw(current);
  return el("div",{class:"photo-field full"},heading && el("strong",{},label),tile,controls,
    menu,paste.box,file,status);

  function showMenu(open) {
    menu.hidden=!open;
    tile.setAttribute("aria-expanded",String(open));
    change.setAttribute("aria-expanded",String(open));
    if (!open) { paste.box.hidden=true; paste.toggle.setAttribute("aria-expanded","false"); }
  }
  function toggleMenu() {
    showMenu(menu.hidden);
    if (!menu.hidden) menu.scrollIntoView({block:"nearest",behavior:"instant"});
  }
  function draw(value) {
    const src=imageURL(value);
    tile.classList.toggle("has-photo",Boolean(src));
    tile.setAttribute("aria-label",`${src ? "Change" : "Add"} ${label.toLowerCase()}`);
    controls.hidden=!src;
    tile.replaceChildren(...(src ? [photo(src,label,320,200,true)] : ["+ Add photo"]));
  }
  function update(value) {
    draw(value);
    showMenu(false);
    status.textContent="";
    onChange(value);
  }
  function saved(value) {
    update(value);
    status.textContent=s.saved;
  }
  function setPending(pending) {
    for (const control of [tile,change,remove,file,fromPhone,free]) control.disabled=pending;
    paste.setDisabled(pending);
    if (pending || status.textContent===s.photoWorking) status.textContent=pending ? s.photoWorking : "";
    onPending(pending);
  }
  async function uploadFile() {
    const image=file.files[0];
    if (!image) return;
    let error="";
    setPending(true);
    try { saved(await upload(image,uploadOptions)); }
    catch { error=s.photoFailed; }
    finally {
      file.value="";
      setPending(false);
      status.textContent=error || s.saved;
    }
  }
}
