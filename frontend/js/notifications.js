// js/notifications.js - Campanella notifiche in-app con polling ogni 20s (Settimana 5)

import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { avviaPolling } from "./polling.js";

const LINK_CONSENTITI = new Set([
  "dashboard.html",
  "spese.html",
  "inventario.html",
  "faccende.html",
  "sondaggi.html",
  "profilo.html",
]);

let wrapperEl = null;
let btnBellEl = null;
let dotEl = null;
let dropdownEl = null;
let listEl = null;
let emptyEl = null;
let pollingController = null;
let callbackConteggi = null;
let inizializzato = false;

let notificheCache = [];
let ultimaFirma = "";

function chiaveStorage() {
  const uid = auth.currentUser?.uid || "anon";
  return `flatly_notifiche_viste_${uid}`;
}

function leggiFirmaVista() {
  try {
    return localStorage.getItem(chiaveStorage()) || "";
  } catch {
    return "";
  }
}

function salvaFirmaVista(firma) {
  try {
    if (firma) {
      localStorage.setItem(chiaveStorage(), firma);
    } else {
      localStorage.removeItem(chiaveStorage());
    }
  } catch {
    // Storage non disponibile o bloccato: ignora silenziosamente
  }
}

function calcolaFirma(notifiche) {
  if (!Array.isArray(notifiche) || notifiche.length === 0) return "";
  return notifiche
    .map((n) => `${n.tipo || ""}:${n.riferimento_id ?? n.titolo ?? ""}:${n.urgente ? 1 : 0}`)
    .sort()
    .join("|");
}

function normalizzaLink(notifica) {
  if (typeof notifica?.link === "string") {
    const pulito = notifica.link.replace(/^\/+/, "");
    if (LINK_CONSENTITI.has(pulito)) return pulito;
  }
  if (notifica?.tipo === "prodotto_esaurito") return "inventario.html";
  if (notifica?.tipo === "faccenda_scaduta" || notifica?.tipo === "faccenda_in_scadenza") {
    return "faccende.html";
  }
  return "";
}

function impostaPallino(visibile, numero = 0) {
  if (!dotEl || !btnBellEl) return;
  dotEl.style.display = visibile ? "block" : "none";
  if (visibile && numero > 0) {
    btnBellEl.setAttribute("aria-label", `Notifiche (${numero} nuove)`);
  } else {
    btnBellEl.setAttribute("aria-label", "Notifiche");
  }
}

function posizionaDropdown() {
  if (!btnBellEl || !dropdownEl) return;
  if (window.innerWidth < 768) {
    const rect = btnBellEl.getBoundingClientRect();
    dropdownEl.style.setProperty("--bell-top", `${Math.round(rect.bottom + 8)}px`);
  } else {
    dropdownEl.style.removeProperty("--bell-top");
  }
}

function chiudiDropdown() {
  if (!dropdownEl || !btnBellEl) return;
  dropdownEl.classList.remove("aperto");
  btnBellEl.setAttribute("aria-expanded", "false");
}

function apriDropdown() {
  if (!dropdownEl || !btnBellEl) return;
  posizionaDropdown();
  dropdownEl.classList.add("aperto");
  btnBellEl.setAttribute("aria-expanded", "true");
  // Spegne il pallino rosso quando l'utente apre il dropdown
  if (ultimaFirma) {
    salvaFirmaVista(ultimaFirma);
  }
  impostaPallino(false);
}

function renderizzaDropdown() {
  if (!listEl || !emptyEl) return;
  listEl.innerHTML = "";

  if (notificheCache.length === 0) {
    emptyEl.style.display = "block";
    return;
  }
  emptyEl.style.display = "none";

  notificheCache.forEach((n) => {
    const li = document.createElement("li");
    const linkValido = normalizzaLink(n);
    const classe = n.urgente
      ? "bell-item-urgente"
      : n.tipo === "faccenda_in_scadenza"
      ? "bell-item-warning"
      : "bell-item-info";
    li.className = `bell-dropdown-item ${classe}`;

    const nodo = linkValido ? document.createElement("a") : document.createElement("div");
    if (linkValido) {
      nodo.href = linkValido;
      nodo.addEventListener("click", chiudiDropdown);
    }
    nodo.className = "bell-item-link";

    const rigaTitolo = document.createElement("div");
    rigaTitolo.className = "bell-item-head";

    const titolo = document.createElement("strong");
    titolo.textContent = n.titolo || "Avviso";
    rigaTitolo.appendChild(titolo);

    if (n.urgente) {
      const tag = document.createElement("span");
      tag.className = "bell-item-urgente-tag";
      tag.textContent = "Urgente";
      rigaTitolo.appendChild(tag);
    }

    const msg = document.createElement("span");
    msg.className = "bell-item-msg";
    msg.textContent = n.messaggio || "";

    nodo.appendChild(rigaTitolo);
    nodo.appendChild(msg);
    li.appendChild(nodo);
    listEl.appendChild(li);
  });
}

function montaCampanella() {
  if (document.getElementById("bell-wrapper")) return true;

  const target =
    document.querySelector(".page-header .header-actions") ||
    document.querySelector(".page-header");
  if (!target) return false;

  wrapperEl = document.createElement("div");
  wrapperEl.id = "bell-wrapper";
  wrapperEl.className = "bell-wrapper";

  btnBellEl = document.createElement("button");
  btnBellEl.type = "button";
  btnBellEl.id = "btn-notifiche";
  btnBellEl.className = "bell-btn";
  btnBellEl.setAttribute("aria-label", "Notifiche");
  btnBellEl.setAttribute("aria-haspopup", "true");
  btnBellEl.setAttribute("aria-expanded", "false");
  btnBellEl.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;

  dotEl = document.createElement("span");
  dotEl.id = "bell-dot";
  dotEl.className = "bell-dot";
  dotEl.style.display = "none";
  btnBellEl.appendChild(dotEl);

  dropdownEl = document.createElement("div");
  dropdownEl.id = "bell-dropdown";
  dropdownEl.className = "bell-dropdown";
  dropdownEl.setAttribute("role", "menu");

  const header = document.createElement("div");
  header.className = "bell-dropdown-header";
  const titoloDrop = document.createElement("span");
  titoloDrop.textContent = "Notifiche";
  const linkTutti = document.createElement("a");
  linkTutti.href = "profilo.html";
  linkTutti.textContent = "Vedi tutte";
  linkTutti.addEventListener("click", chiudiDropdown);
  header.appendChild(titoloDrop);
  header.appendChild(linkTutti);

  listEl = document.createElement("ul");
  listEl.className = "bell-dropdown-list";

  emptyEl = document.createElement("p");
  emptyEl.className = "bell-dropdown-empty";
  emptyEl.textContent = "Nessun avviso al momento.";

  dropdownEl.appendChild(header);
  dropdownEl.appendChild(listEl);
  dropdownEl.appendChild(emptyEl);

  wrapperEl.appendChild(btnBellEl);
  wrapperEl.appendChild(dropdownEl);

  if (target.classList.contains("header-actions")) {
    target.prepend(wrapperEl);
  } else {
    target.appendChild(wrapperEl);
  }

  btnBellEl.addEventListener("click", (e) => {
    e.stopPropagation();
    if (dropdownEl.classList.contains("aperto")) {
      chiudiDropdown();
    } else {
      apriDropdown();
    }
  });

  document.addEventListener("click", (e) => {
    if (wrapperEl && !wrapperEl.contains(e.target)) {
      chiudiDropdown();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      chiudiDropdown();
    }
  });

  window.addEventListener("resize", () => {
    if (dropdownEl?.classList.contains("aperto")) {
      posizionaDropdown();
    }
  });

  return true;
}

export function aggiornaCampanella(notifiche = [], conteggi = null) {
  notificheCache = Array.isArray(notifiche) ? notifiche : [];
  ultimaFirma = calcolaFirma(notificheCache);

  if (conteggi && typeof callbackConteggi === "function") {
    callbackConteggi(conteggi);
  }

  renderizzaDropdown();

  const isAperto = dropdownEl?.classList.contains("aperto");
  if (notificheCache.length === 0) {
    salvaFirmaVista("");
    impostaPallino(false);
  } else if (isAperto) {
    salvaFirmaVista(ultimaFirma);
    impostaPallino(false);
  } else {
    const haNuove = ultimaFirma !== leggiFirmaVista();
    impostaPallino(haNuove, notificheCache.length);
  }
}

export async function ricaricaNotifiche() {
  if (!auth.currentUser) {
    fermaNotifiche();
    return;
  }
  try {
    const dati = await apiFetch("/api/notifiche");
    aggiornaCampanella(dati?.notifiche || [], dati?.conteggi || null);
  } catch {
    // Errori temporanei non devono bloccare la pagina
  }
}

export function fermaNotifiche() {
  pollingController?.stop();
  pollingController = null;
}

export function inizializzaNotifiche(opzioni = {}) {
  const { onUpdate = null, fetchIniziale = true } = opzioni;
  if (typeof onUpdate === "function") {
    callbackConteggi = onUpdate;
  }

  const montata = montaCampanella();
  if (!montata || inizializzato) return;
  inizializzato = true;

  if (fetchIniziale) {
    ricaricaNotifiche();
  }
  pollingController = avviaPolling(ricaricaNotifiche, 20000);
}