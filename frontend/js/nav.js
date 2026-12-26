// js/nav.js - Barra di navigazione inferiore condivisa (Settimana 5 - completa)

import { apiFetch } from "./api.js";

const VOCI_NAV = [
  {
    id: "dashboard",
    label: "Home",
    href: "dashboard.html",
    pronta: true,
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/></svg>`,
  },
  {
    id: "spese",
    label: "Spese",
    href: "spese.html",
    pronta: true,
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`,
  },
  {
    id: "inventario",
    label: "Inventario",
    href: "inventario.html",
    pronta: true,
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
  },
  {
    id: "faccende",
    label: "Faccende",
    href: "faccende.html",
    pronta: true,
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
  },
  {
    id: "sondaggi",
    label: "Sondaggi",
    href: "sondaggi.html",
    pronta: true,
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  },
  {
    id: "profilo",
    label: "Profilo",
    href: "profilo.html",
    pronta: true,
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  },
];

let toastTimer = null;

function mostraToastNav(testo) {
  let toast = document.getElementById("nav-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "nav-toast";
    toast.className = "nav-toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  }
  toast.textContent = testo;
  toast.classList.add("visibile");

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("visibile");
  }, 2600);
}

function impostaSingoloBadge(idVoce, valore) {
  const badge = document.getElementById(`nav-badge-${idVoce}`);
  if (!badge) return;
  const num = Number(valore ?? 0);
  if (num > 0) {
    badge.textContent = num > 9 ? "9+" : String(num);
    badge.style.display = "inline-flex";
  } else {
    badge.textContent = "";
    badge.style.display = "none";
  }
}

export function aggiornaBadgeNav(conteggi = {}) {
  if ("faccende" in conteggi) {
    impostaSingoloBadge("faccende", conteggi.faccende);
  }
  if ("prodotti_esauriti" in conteggi) {
    impostaSingoloBadge("inventario", conteggi.prodotti_esauriti);
  }
}

async function caricaBadgeSilenzioso() {
  try {
    const dati = await apiFetch("/api/notifiche");
    if (dati?.conteggi) {
      aggiornaBadgeNav(dati.conteggi);
    }
  } catch {
    // Non blocca mai la navigazione in caso di errore temporaneo
  }
}

export function inizializzaNav(paginaAttiva = "", opzioni = {}) {
  const { fetchBadge = true } = opzioni;

  if (!document.getElementById("bottom-nav")) {
    const nav = document.createElement("nav");
    nav.id = "bottom-nav";
    nav.className = "bottom-nav";
    nav.setAttribute("aria-label", "Navigazione principale");

    const lista = document.createElement("div");
    lista.className = "bottom-nav-inner";

    VOCI_NAV.forEach((voce) => {
      const link = document.createElement("a");
      link.href = voce.pronta ? voce.href : "#";
      link.className = "bottom-nav-item";
      if (voce.id === paginaAttiva) {
        link.classList.add("attiva");
        link.setAttribute("aria-current", "page");
      }
      if (!voce.pronta) {
        link.classList.add("disattivata");
        link.addEventListener("click", (e) => {
          e.preventDefault();
          mostraToastNav(`"${voce.label}" sarà disponibile nelle prossime settimane.`);
        });
      }

      const icona = document.createElement("span");
      icona.className = "bottom-nav-icon";
      icona.innerHTML = voce.icon; // SVG statico interno

      if (voce.id === "faccende" || voce.id === "inventario") {
        const badge = document.createElement("span");
        badge.id = `nav-badge-${voce.id}`;
        badge.className = "nav-badge";
        badge.style.display = "none";
        icona.appendChild(badge);
      }

      const etichetta = document.createElement("span");
      etichetta.className = "bottom-nav-label";
      etichetta.textContent = voce.label;

      link.appendChild(icona);
      link.appendChild(etichetta);
      lista.appendChild(link);
    });

    nav.appendChild(lista);
    document.body.appendChild(nav);
    document.body.classList.add("has-bottom-nav");
  }

  if (fetchBadge) {
    caricaBadgeSilenzioso();
  }
}