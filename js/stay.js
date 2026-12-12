export const isStay = stop => stop?.category === "stay";
export const stayPlace = stop => (stop?.title ?? "").trim().replace(/^(?:overnight\s+)?stay\s+in\s+/i,"").replace(/\s+stay$/i,"");
export const stayHotel = stop => /^Hotel:\s*(.+)$/i.exec(stop?.description?.trim() ?? "")?.[1] ?? "";

export function stayCheckIn(stop) {
  const match=/^Check-in (1[0-2]|[1-9]):([0-5]\d) (AM|PM)$/i.exec(stop?.time_label?.trim() ?? "");
  if (!match) return "";
  const hour=Number(match[1])%12+(match[3].toUpperCase()==="PM" ? 12 : 0);
  return `${String(hour).padStart(2,"0")}:${match[2]}`;
}

export function insertBeforeStay(stops,stop,index=stops.length) {
  const stay=stops.findIndex(item => item.day===stop.day && isStay(item));
  stops.splice(!isStay(stop) && stay!==-1 ? Math.min(index,stay) : index,0,stop);
}
