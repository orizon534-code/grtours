import { CONFIG } from "../config.js";
import { s } from "./strings.js";
import { message, link, whatsapp } from "./utils.js";

document.getElementById("app").replaceChildren(message(s.homeTitle, s.homeText,
  link(s.whatsapp, whatsapp(), "button primary", true),
  link(s.website, CONFIG.BUSINESS.mainSite, "button secondary"),
  link(s.tours, CONFIG.BUSINESS.toursPage, "button secondary")));
