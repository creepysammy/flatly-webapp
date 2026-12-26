// js/dashboard.js - Controller aggregato di dashboard.html (Settimana 5 - RNF2.1)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { avviaPolling } from "./polling.js";
import { inizializzaNav, aggiornaBadgeNav } from "./nav.js";

// Riferimenti DOM
const titoloCasa = document.getElementById("titolo-casa");
const salutoUtente = document.getElementById("saluto-utente");
const btnLogout = document.getElementById("btn-logout");
const msgFeedback = document.getElementById("msg-feedback");
const ultimoAggiornamento = document.getElementById("ultimo-aggiornamento");
const sezioneDashboard = document.getElementById("sezione-dashboard");

const infoCodiceInvito = document.getElementById("info-codice-invito");
const btnCopiaCodice = document.getElementById("btn-copia-codice");
const infoRuolo = document.getElementById("info-ruolo");
const infoNumeroMembri = document.getElementById("info-numero-membri");

const badgeNotificheHome = document.getElementById("badge-notifiche-home");
const listaNotificheHome = document.getElementById("lista-notifiche-home");
const notificheHomeVuote = document.getElementById("notifiche-home-vuote");

const kpiSaldo = document.getElementById("kpi-saldo");
const kpiSaldoDettaglio = document.getElementById("kpi-saldo-dettaglio");
const kpiSondaggi = document.getElementById("kpi-sondaggi");
const kpiSondaggiDettaglio = document.getElementById("kpi-sondaggi-dettaglio");
const kpiFaccendeLista = document.getElementById("kpi-faccende-lista");
const kpiFaccendeVuoto = document.getElementById("kpi-faccende-vuoto");
const kpiInventarioCount = document.getElementById("kpi-inventario-count");
const kpiInventarioLista = document.getElementById("kpi-inventario-lista");

let codiceAttuale = "";
let pollingController = null;
let feedbackTimer = null;

function mostraFeedback(testo, tipo = "success") {
  msgFeedback.className = tipo === "error" ? "msg-error" : "msg-success";
  msgFeedback.textContent = testo;
  msgFeedback.style.display = "block";
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    msgFeedback.style.display = "none";
  }, 4500);
}

function formattaEuro(centesimi, mostraSegno = false) {
  const num = Number(centesimi ?? 0);
  const abs = (Math.abs(num) / 100).toFixed(2).replace(".", ",");
  if (num < 0) return `-${abs} €`;
  if (num > 0 && mostraSegno) return `+${abs} €`;
  return `${abs} €`;
}

function formattaOra(date = new Date()) {
  return date.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formattaDataBreve(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
}

function normalizzaLinkInterno(link) {
  if (typeof link !== "string") return "";
  const pulito = link.replace(/^\/+/, "");
  const consentiti = new Set([
    "dashboard.html",
    "spese.html",
    "inventario.html",
    "faccende.html",
    "sondaggi.html",
    "profilo.html",
  ]);
  return consentiti.has(pulito) ? pulito : "";
}

function renderizzaNotifiche(notifiche, conteggioTotale) {
  const tot = Number(conteggioTotale ?? notifiche.length);
  badgeNotificheHome.textContent = String(tot);
  badgeNotificheHome.classList.toggle("non-zero", tot > 0);

  listaNotificheHome.innerHTML = "";
  if (notifiche.length === 0) {
    notificheHomeVuote.style.display = "block";
    return;
  }

  notificheHomeVuote.style.display = "none";

  notifiche.forEach((n) => {
    const li = document.createElement("li");
    const linkValido = normalizzaLinkInterno(n.link);
    const classeTipo = n.urgente
      ? "notifica-urgente"
      : n.tipo === "faccenda_in_scadenza"
      ? "notifica-warning"
      : "notifica-info";
    li.className = `notifica-item ${classeTipo}`;

    const contenitore = linkValido ? document.createElement("a") : document.createElement("div");
    if (linkValido) contenitore.href = linkValido;
    contenitore.className = "notifica-body";

    const head = document.createElement("div");
    head.className = "notifica-header";

    const titolo = document.createElement("strong");
    titolo.textContent = n.titolo || "Avviso";
    head.appendChild(titolo);

    if (n.urgente) {
      const urg = document.createElement("span");
      urg.className = "status-pill status-esaurito";
      urg.textContent = "Urgente";
      head.appendChild(urg);
    }

    const msg = document.createElement("span");
    msg.className = "notifica-msg";
    msg.textContent = n.messaggio || "";

    contenitore.appendChild(head);
    contenitore.appendChild(msg);
    li.appendChild(contenitore);
    listaNotificheHome.appendChild(li);
  });
}

function renderizzaDashboard(dati) {
  const app = dati?.appartamento || {};
  titoloCasa.textContent = app.nome || "Dashboard";
  codiceAttuale = app.codice_invito || "";
  infoCodiceInvito.textContent = codiceAttuale;
  infoRuolo.textContent = app.mio_ruolo === "admin" ? "Amministratore" : "Membro";
  infoNumeroMembri.textContent = String(app.numero_membri ?? 0);

  // Finanze
  const finanze = dati?.finanze || {};
  const saldo = Number(finanze.saldo_centesimi ?? 0);
  kpiSaldo.textContent = formattaEuro(saldo, true);
  kpiSaldo.className = "kpi-value";
  if (saldo > 0) kpiSaldo.classList.add("kpi-positive");
  else if (saldo < 0) kpiSaldo.classList.add("kpi-negative");
  else kpiSaldo.classList.add("kpi-neutral");
  kpiSaldoDettaglio.textContent = `Pagato: ${formattaEuro(
    finanze.totale_pagato_centesimi
  )} · Quote: ${formattaEuro(finanze.totale_dovuto_centesimi)}`;

  // Sondaggi
  const sondaggi = dati?.sondaggi || {};
  const attiviCount = Number(sondaggi.attivi_count ?? 0);
  const daVotareCount = Number(sondaggi.da_votare_count ?? 0);
  kpiSondaggi.textContent = String(attiviCount);
  kpiSondaggiDettaglio.textContent =
    daVotareCount > 0
      ? `${daVotareCount} da votare`
      : attiviCount > 0
      ? "Hai votato a tutti"
      : "Nessun sondaggio aperto";

  // Faccende
  const faccende = dati?.faccende || {};
  const mieProssime = Array.isArray(faccende.mie_prossime)
    ? faccende.mie_prossime
    : [];
  kpiFaccendeLista.innerHTML = "";
  if (mieProssime.length === 0) {
    kpiFaccendeVuoto.style.display = "block";
  } else {
    kpiFaccendeVuoto.style.display = "none";
    mieProssime.slice(0, 3).forEach((f) => {
      const li = document.createElement("li");
      li.textContent = `${f.nome} (${f.scaduta ? "scaduta" : formattaDataBreve(f.data_scadenza)})`;
      if (f.scaduta) li.classList.add("text-danger-inline");
      kpiFaccendeLista.appendChild(li);
    });
  }

  // Inventario
  const inv = dati?.inventario || {};
  const daComprareCount = Number(inv.da_comprare_count ?? 0);
  const daComprare = Array.isArray(inv.da_comprare) ? inv.da_comprare : [];
  kpiInventarioCount.textContent = String(daComprareCount);
  kpiInventarioLista.innerHTML = "";
  daComprare.slice(0, 3).forEach((p) => {
    const li = document.createElement("li");
    li.textContent = p.nome_prodotto;
    kpiInventarioLista.appendChild(li);
  });

  // Aggiorna badge sulla bottom nav senza chiamate extra
  aggiornaBadgeNav({
    faccende: Number(faccende.in_scadenza_o_scadute_count ?? 0),
    prodotti_esauriti: daComprareCount,
  });

  sezioneDashboard.style.display = "block";
}

async function caricaDashboard() {
  try {
    const dati = await apiFetch("/api/dashboard");
    renderizzaDashboard(dati);

    let notifiche = Array.isArray(dati?.notifiche) ? dati.notifiche : [];
    const count = Number(dati?.notifiche_count ?? notifiche.length);

    // Fallback nel caso l'array notifiche in /api/dashboard arrivi vuoto ma il count sia > 0
    if (count > 0 && notifiche.length === 0) {
      try {
        const resNot = await apiFetch("/api/notifiche");
        notifiche = Array.isArray(resNot?.notifiche) ? resNot.notifiche : [];
      } catch {
        // Ignora errori secondari sul fallback notifiche
      }
    }

    renderizzaNotifiche(notifiche, count);
    ultimoAggiornamento.textContent = `Aggiornato alle ${formattaOra()} (auto ogni 20s)`;
  } catch (err) {
    mostraFeedback(
      err?.message || "Errore durante il caricamento della dashboard.",
      "error"
    );
  }
}

async function copiaCodice() {
  if (!codiceAttuale) return;
  try {
    await navigator.clipboard.writeText(codiceAttuale);
    mostraFeedback("Codice invito copiato!", "success");
  } catch {
    mostraFeedback(`Codice invito: ${codiceAttuale}`, "error");
  }
}

async function init() {
  const sessione = await verificaAccesso({ richiediCasa: true });
  if (!sessione) return;

  inizializzaNav("dashboard", { fetchBadge: false });

  const utente = sessione.profilo || sessione.utente || sessione;
  const nome =
    [utente?.nome, utente?.cognome].filter(Boolean).join(" ").trim() ||
    utente?.email ||
    "coinquilino";
  salutoUtente.textContent = `Ciao, ${nome}`;

  btnCopiaCodice.addEventListener("click", copiaCodice);
  btnLogout.addEventListener("click", async () => {
    try {
      pollingController?.stop();
      await signOut(auth);
      window.location.replace("index.html");
    } catch {
      mostraFeedback("Errore durante il logout. Riprova.", "error");
    }
  });

  await caricaDashboard();
  pollingController = avviaPolling(caricaDashboard, 20000);
}

init();