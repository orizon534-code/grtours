import { categories, categoryIcon, categoryInfo, categoryLabel } from "./categories.js";
import { s } from "./strings.js";
import { el, button, field, imageURL, notify, photo, sheet } from "./utils.js";

export function categoryChips(selected,onChange) {
  const group=el("div",{class:"category-chips",role:"group","aria-label":s.category});
  for (const {code,label} of [{code:"",label:s.all},...categories]) {
    const chip=button(label,() => {
      for (const item of group.children) item.setAttribute("aria-pressed",String(item===chip));
      onChange(code);
    },"secondary",{"aria-pressed":String(selected===code)});
    group.append(chip);
  }
  return group;
}

export function matchesPlace(place,query,code) {
  const category=categoryInfo(place.category);
  return (!code || category.code===code) &&
    [place.name,place.region,category.label].some(value => value?.toLowerCase().includes(query));
}

export function placeIdentity(place,source=imageURL) {
  const thumb=el("span",{class:"place-thumb","aria-hidden":"true"},categoryIcon(place.category));
  if (source(place.image_url)) {
    const picture=photo(source(place.image_url),"",96,96);
    picture.addEventListener("error",() => picture.remove(),{once:true});
    thumb.append(picture);
  }
  return el("div",{class:"place-identity"},thumb,el("div",{class:"place-copy"},
    el("strong",{},place.name),el("small",{class:"muted"},categoryLabel(place.category),
      place.region && el("span",{},place.region))));
}

export function openPlacePicker({title,getPlaces,add,create,source,newPlace,customStop}) {
  let filter="", count=0, creating=false;
  const added=new Set();
  const query=el("input",{type:"search",maxlength:120,oninput:draw});
  const counter=el("span",{role:"status",class:"picker-count"},"0 added");
  const results=el("div",{class:"picker-results"});
  const chips=categoryChips(filter,code => { filter=code; draw(); });
  const modal=sheet(title,el("div",{class:"picker"},
    el("div",{class:"picker-search"},field(s.findPlace,query),counter),chips,results,
    (newPlace || customStop) && el("div",{class:"actions"},
      newPlace && button(s.newPlace,() => { modal.close(); newPlace(); },"secondary"),
      customStop && button(s.customStop,() => { modal.close(); customStop(); },"secondary"))));
  modal.classList.add("sheet-picker");
  draw();
  return modal;

  function record(place,control) {
    if (!add(place)) return;
    added.add(place.id ?? place.name);
    counter.textContent=`${++count} added`;
    if (control) control.textContent="Added ✓";
  }
  function draw() {
    const name=query.value.trim();
    const matches=getPlaces().filter(place => matchesPlace(place,name.toLowerCase(),filter));
    results.replaceChildren(...matches.map(place => {
      const key=place.id ?? place.name;
      const control=button(added.has(key) ? "Added ✓" : "+ Add",() => record(place,control),"primary picker-add");
      return el("div",{class:"picker-row"},placeIdentity(place,source),control);
    }));
    if (!matches.length) {
      results.append(el("p",{class:"muted"},s.noPlaces));
      if (name && create) results.append(button(`Add "${name}" as a new place`,async event => {
        if (creating) return;
        const control=event.currentTarget;
        creating=true;
        control.disabled=true;
        try {
          const place=await create(name);
          if (place) record(place);
          if (modal.open) draw();
        } catch { notify(s.viewError); }
        finally { creating=false; control.disabled=false; }
      },"primary picker-create"));
    }
  }
}
