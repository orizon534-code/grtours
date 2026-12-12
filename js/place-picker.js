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

export function placeIdentity(place,source=imageURL,addedLabel) {
  const thumb=el("span",{class:"place-thumb","aria-hidden":"true"},categoryIcon(place.category));
  if (source(place.image_url)) {
    const picture=photo(source(place.image_url),"",96,96);
    picture.addEventListener("error",() => picture.remove(),{once:true});
    thumb.append(picture);
  }
  return el("div",{class:"place-identity"},thumb,el("div",{class:"place-copy"},
    el("strong",{},place.name),el("small",{class:"muted"},categoryLabel(place.category),
      addedLabel,place.region && el("span",{},place.region))));
}

export function openPlacePicker({title,getPlaces,add,remove,create,source,newPlace,customStop}) {
  let filter="", creating=false;
  const added=new Map(), customPlaces=new Map();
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

  function record(place) {
    const key=place.id ?? place.name;
    if (added.has(key)) return;
    const handle=add(place);
    if (!handle) return;
    added.set(key,handle);
  }

  function updateCount() {
    counter.textContent=`${added.size} added`;
  }

  function renderRow(place) {
    const key=place.id ?? place.name;
    const addedLabel=el("span",{class:"picker-added-label"},"✓ Added");
    const control=button("+ Add",toggle,"primary picker-add");
    const row=el("div",{class:"picker-row"},placeIdentity(place,source,addedLabel),control);
    sync();
    return row;

    function sync() {
      const selected=added.has(key);
      row.classList.toggle("picker-row-added",selected);
      addedLabel.hidden=!selected;
      control.textContent=selected ? s.remove : "+ Add";
      control.setAttribute("aria-pressed",String(selected));
      control.setAttribute("aria-label",`${selected ? s.remove : "Add"} ${place.name}`);
    }

    function toggle() {
      if (added.has(key)) {
        remove(added.get(key));
        added.delete(key);
      } else record(place);
      sync();
      updateCount();
    }
  }
  function draw() {
    const name=query.value.trim();
    const places=new Map(getPlaces().map(place => [place.id ?? place.name,place]));
    for (const [key,place] of customPlaces) if (!places.has(key)) places.set(key,place);
    const matches=[...places.values()].filter(place => matchesPlace(place,name.toLowerCase(),filter));
    updateCount();
    results.replaceChildren(...matches.map(renderRow));
    if (!matches.length) {
      results.append(el("p",{class:"muted"},s.noPlaces));
      if (name && create) results.append(button(`Add "${name}" as a new place`,async event => {
        if (creating) return;
        const control=event.currentTarget;
        creating=true;
        control.disabled=true;
        try {
          const place=await create(name);
          if (place && modal.open) {
            if (!matchesPlace(place,name.toLowerCase(),filter)) chips.firstElementChild.click();
            customPlaces.set(place.id ?? place.name,place);
            record(place);
            draw();
          }
        } catch { notify(s.viewError); }
        finally { creating=false; control.disabled=false; }
      },"primary picker-create"));
    }
  }
}
