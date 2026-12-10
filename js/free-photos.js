import { s } from "./strings.js";
import { el, button, field, link, sheet, confirmAction } from "./utils.js";
import { fetchPhoto, maxPhotoBytes, uploadRemotePhoto } from "./photo-link.js";
import { starterPhotos } from "./starter-photos.js";

const commons = "https://commons.wikimedia.org";
const commonsHosts = ["commons.wikimedia.org","upload.wikimedia.org","thumb.wikimedia.org"];
const photoTypes = ["image/jpeg","image/png","image/webp"];
const commonsTitle = entry => entry.startsWith("commons:") ? "File:"+entry.slice(8).trim() : "";
const hasPhoto = place => Boolean(place.image_url?.trim());

function commonsImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && commonsHosts.includes(url.hostname) &&
      !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function noCredit(info) {
  const meta = info.extmetadata;
  const license = String(meta?.LicenseShortName?.value ?? "").trim();
  const credit = String(meta?.AttributionRequired?.value ?? "").trim();
  return /^(?:CC0(?: |$)|Public domain)/i.test(license) && !/^true$/i.test(credit);
}

async function requestCommons(params, width, signal = AbortSignal.timeout(20000)) {
  const query = new URLSearchParams({action:"query",format:"json",origin:"*",prop:"imageinfo",
    iiprop:"url|size|mime|extmetadata",iiurlwidth:String(width),...params});
  let response;
  try { response = await fetch(commons+"/w/api.php?"+query,{signal,credentials:"omit"}); }
  catch { throw new Error(s.photoLinkBlocked); }
  if (!response.ok) throw new Error(response.status === 403 ? s.photoLinkBlocked : s.photoUnavailable);
  const body = await response.json().catch(() => { throw new Error(s.photoUnavailable); });
  if (body.error) throw new Error(s.photoUnavailable);
  return Object.values(body.query?.pages ?? {});
}

function addresses(info) {
  return {
    thumb:commonsImage(info.thumburl),
    full:info.size > 0 && info.size <= maxPhotoBytes ? commonsImage(info.url) : ""
  };
}
function imageInfo(page) {
  const info = page?.imageinfo?.[0];
  return info && photoTypes.includes(info.mime) ? info : null;
}
async function lookup(title,width) {
  const [page] = await requestCommons({titles:title},width);
  const info = imageInfo(page);
  if (!info) throw new Error(s.photoUnavailable);
  if (!noCredit(info)) throw new Error(s.photoNotFree);
  const {thumb,full} = addresses(info);
  if (!thumb && !full) throw new Error(s.photoUnusable);
  return {thumb,full};
}
function starterURL(entry) {
  const url = new URL(entry);
  if (url.hostname === "images.unsplash.com") url.search = "?w=1600&q=80&fm=jpg";
  return url.href;
}
async function download(entry) {
  const title = commonsTitle(entry);
  if (!title) return fetchPhoto(starterURL(entry));
  const {thumb,full} = await lookup(title,1280);
  try { return await fetchPhoto(thumb || full); }
  catch (error) {
    if (thumb && full && thumb !== full) {
      try { return await fetchPhoto(full); }
      catch (fallbackError) {
        if (error.message === s.photoLinkBlocked) throw error;
        throw fallbackError;
      }
    }
    throw error;
  }
}

function photoPreview(src, cls) {
  return el("img",{src,alt:"",width:400,height:300,decoding:"async",
    loading:"lazy",class:cls,referrerpolicy:"no-referrer"});
}

export function starterPhotoCard({getPlaces,upload,save,setPending}) {
  const report = el("p",{class:"muted",role:"status","aria-live":"polite"});
  const failures = el("div",{class:"starter-failures"});
  const bulk = button(s.addStarterPhotos,runBulk,"primary");
  const rows = [];
  let running = false;

  const card = el("section",{class:"form-panel starter-photos"},el("h2",{},s.starterPhotos),bulk,report,failures,
    starterPhotos.map(([name,entries]) => {
      const status = el("div",{class:"starter-status",role:"status","aria-live":"polite"});
      const row = {name,entries,status,actions:[],previews:new Map()};
      rows.push(row);
      const place = getPlaces().find(item => item.name === name);
      if (!place) status.textContent = s.placeNotFound;
      else if (hasPhoto(place)) status.textContent = s.photoAlreadyPresent;
      return el("article",{class:"starter-row"},el("h3",{},name),status,
        el("div",{class:"starter-grid"},entries.map(entry => {
          const img = photoPreview(null,"starter-preview");
          const preview = el("div",{class:"starter-media"},img,
            el("span",{class:"muted",hidden:true},s.photoFailedToLoad));
          const action = button(s.useForPlace(name),() => runSingle(row,entry),"secondary");
          row.actions.push(action);
          img.addEventListener("error",() => showMissingPreview(img,preview));
          const title = commonsTitle(entry);
          if (!title) img.src = starterURL(entry);
          else row.previews.set(img,{preview,title});
          return el("div",{class:"starter-option"},preview,action);
        })));
    }));
  const pendingPreviews = new Map(rows.flatMap(row => [...row.previews]));
  const observer = new IntersectionObserver(entries => {
    for (const {isIntersecting,target} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      const {preview,title} = pendingPreviews.get(target);
      pendingPreviews.delete(target);
      lookup(title,400).then(({thumb,full}) => { if (card.isConnected) target.src = thumb || full; },
        () => showMissingPreview(target,preview));
    }
    if (!pendingPreviews.size) observer.disconnect();
  },{rootMargin:"120px"});
  for (const img of pendingPreviews.keys()) observer.observe(img);
  // Stop observing detached rows when the administrator leaves Places.
  return {card,dispose:() => observer.disconnect()};

  function showMissingPreview(img,preview) {
    img.hidden = true;
    preview.lastElementChild.hidden = false;
  }

  function controls(disabled) {
    running = disabled;
    setPending(disabled);
    bulk.disabled = disabled;
    for (const row of rows) for (const action of row.actions) action.disabled = disabled;
  }

  async function assign(row,entry,replace) {
    const place = getPlaces().find(item => item.name === row.name);
    row.status.classList.remove("error");
    if (!place) {
      row.status.textContent = s.placeNotFound;
      row.status.classList.add("error");
      return s.placeNotFound;
    }
    if (hasPhoto(place)) {
      if (!replace) { if (!row.done) row.status.textContent = s.photoAlreadyPresent; return ""; }
      if (!await confirmAction(s.replacePhoto,s.replacePhotoAction)) return "";
    }
    row.status.textContent = s.photoWorking;
    try {
      const uploaded = await uploadRemotePhoto(await download(entry),upload);
      await save(place,uploaded);
      row.done = true;
      row.status.textContent = s.saved;
      return "";
    } catch (error) {
      const blocked = error.message === s.photoLinkBlocked;
      const reason = blocked ? s.starterPhotoBlocked : error.message || s.photoFailed;
      row.status.classList.add("error");
      row.status.textContent = reason;
      const title = commonsTitle(entry);
      if (blocked) row.status.append(" ",link(s.openPhoto,title ?
        commons+"/wiki/Special:FilePath/"+encodeURIComponent(title.slice(5)) : starterURL(entry),"button secondary",true));
      return reason;
    }
  }

  async function runSingle(row,entry) {
    if (running) return;
    controls(true);
    try { await assign(row,entry,true); }
    finally { controls(false); }
  }

  async function runBulk() {
    if (running) return;
    controls(true);
    failures.replaceChildren();
    const problems = [];
    report.textContent = s.photoProgress(0,rows.length);
    try {
      for (const [index,row] of rows.entries()) {
        const failure = await assign(row,row.entries[0],false);
        if (failure) problems.push(el("li",{},el("strong",{},row.name)," — ",failure));
        report.textContent = s.photoProgress(index+1,rows.length);
      }
      if (problems.length) failures.append(el("h3",{},s.photosFailed),el("ul",{},problems));
    } finally { controls(false); }
  }
}

export function openFreePhoto(place,upload,onSaved,setPending) {
  const query = el("input",{type:"search",value:place});
  const searchButton = el("button",{type:"submit",class:"primary"},s.searchAction);
  const form = el("form",{class:"free-photo-form",onsubmit:event => {event.preventDefault();search();}},
    field(s.searchPhotos,query),searchButton);
  const status = el("p",{class:"muted",role:"status","aria-live":"polite"});
  const results = el("div",{class:"free-photo-grid","aria-label":s.photoResults});
  const detail = el("div",{class:"free-photo-detail",hidden:true});
  const modal = sheet(s.freePhoto,el("div",{class:"free-photo-picker"},form,status,results,detail));
  modal.classList.add("free-photo-sheet");
  const close = modal.querySelector(".sheet-head button");
  let generation = 0, selection = 0, importing = false;
  modal.addEventListener("close",() => { generation++; selection++; });
  modal.addEventListener("cancel",event => { if (importing) event.preventDefault(); });
  modal.addEventListener("click",event => {
    if (importing && event.target === modal) event.stopImmediatePropagation();
  },true);
  if (query.value.trim()) search();
  else query.focus();

  async function search() {
    const term = query.value.trim();
    const next = ++generation;
    selection++;
    results.replaceChildren();
    detail.hidden = true;
    results.hidden = false;
    if (!term) { status.textContent = s.noFreePhotos; return; }
    status.textContent = s.loading;
    try {
      const pages = await requestCommons({generator:"search",gsrnamespace:"6",gsrlimit:"50",gsrsearch:term},400);
      if (next !== generation || !modal.open) return;
      const options = pages.sort((a,b) => (a.index ?? 0)-(b.index ?? 0)).flatMap(page => {
        const info = imageInfo(page);
        if (!info || !(info.width >= 1000) || !noCredit(info)) return [];
        const src = commonsImage(info.thumburl);
        if (!src) return [];
        return [{title:page.title,src,size:`${info.width} × ${info.height}`}];
      });
      status.textContent = options.length ? "" : s.noFreePhotos;
      results.replaceChildren(...options.map(option => {
        const item = button([photoPreview(option.src,"free-thumbnail"),el("span",{},option.size)],
          () => enlarge(option,item),"secondary free-photo-result");
        return item;
      }));
    } catch {
      if (next === generation && modal.open) status.textContent = s.photoSearchFailed;
    }
  }

  function enlarge(option,trigger) {
    const selected = ++selection;
    const preview = photoPreview(option.src,"free-large-photo");
    const back = button(s.backToPhotos,() => {
      selection++;
      detail.hidden = true;
      detail.replaceChildren();
      results.hidden = false;
      form.hidden = false;
      status.textContent = "";
      trigger.focus();
    },"secondary");
    const use = button(s.usePhotoLink,async () => {
      importing = true;
      close.disabled = back.disabled = use.disabled = true;
      setPending(true);
      status.textContent = s.photoWorking;
      try {
        const saved = await uploadRemotePhoto(await download("commons:"+option.title.slice(5)),upload);
        onSaved(saved);
        modal.close();
      } catch (error) { status.textContent = error.message === s.photoLinkBlocked ? s.starterPhotoBlocked : error.message; }
      finally {
        importing = false;
        setPending(false);
        close.disabled = back.disabled = use.disabled = false;
      }
    },"primary");
    results.hidden = true;
    form.hidden = true;
    detail.hidden = false;
    detail.replaceChildren(preview,el("p",{class:"muted"},option.size),el("div",{class:"actions"},back,use));
    back.focus();
    lookup(option.title,1280).then(({thumb,full}) => {
      if (selected === selection && modal.open) preview.src = thumb || full;
    },() => {}); // Retain the thumbnail if the enlarged preview is unavailable.
  }
}
