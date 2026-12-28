// js/dashboard.js - Controller aggregato di dashboard.html (Settimana 5 - RNF2.1 / RNF1.2)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { avviaPolling } from "./polling.js";
import { inizializzaNav, aggiornaBadgeNav } from "./nav.js";
import { aggiornaCampanella, fermaNotifiche } from "./notifications.js";

const RICORRENZE_LABEL = {
  giornaliera: "Giornaliera",
  settimanale: "Settimanale",
  mensile: "Mensile",
};

const SOGLIA_IN_SCADENZA_MS = 24 * 60 * 60 * 1000;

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

const listaTuoiTurni = document.getElementById("lista-tuoi-turni");
const tuoiTurniVuoto = document.getElementById("tuoi-turni-vuoto");

const badgeNotificheHome = document.getElementById("badge-notifiche-home");
const listaNotificheHome = document.getElementById("lista-notifiche-home");
const notificheHomeVuote = document.getElementById("notifiche-home-vuote");

const kpiSaldo = document.getElementById("kpi-saldo");
const kpiSaldoDettaglio = document.getElementById("kpi-saldo-dettaglio");
const kpiTurniCount = document.getElementById("kpi-turni-count");
const kpiTurniDettaglio = document.getElementById("kpi-turni-dettaglio");
const kpiSondaggi = document.getElementById("kpi-sondaggi");
const kpiSondaggiDettaglio = document.getElementById("kpi-sondaggi-dettaglio");
const kpiInventarioCount = document.getElementById("kpi-inventario-count");
const kpiInventarioLista = document.getElementById("kpi-inventario-lista");

let codiceAttuale = "";
let pollingController = null;
let feedbackTimer = null;

// Chiavi anti-duplicato per il completamento diretto dalla Home (RNF3.2)
const chiaviCompletamento = new Map();
const completamentiInCorso = new Set();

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

function formattaTempoRelativo(isoScadenza, scaduta) {
  const diffMs = new Date(isoScadenza).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return "";

  const absMin = Math.max(1, Math.floor(Math.abs(diffMs) / 60000));
  const ore = Math.floor(absMin / 60);
  const giorni = Math.floor(ore / 24);

  let durata = `${absMin}m`;
  if (giorni > 0) durata = `${giorni}g ${ore % 24}h`;
  else if (ore > 0) durata = `${ore}h ${absMin % 60}m`;

  return scaduta || diffMs <= 0 ? `Scaduta da ${durata}` : `Scade tra ${durata}`;
}

function isInScadenza(faccenda) {
  if (faccenda.scaduta) return false;
  const diffMs = new Date(faccenda.data_scadenza).getTime() - Date.now();
  return !Number.isNaN(diffMs) && diffMs > 0 && diffMs <= SOGLIA_IN_SCADENZA_MS;
}

function ottieniChiaveCompletamento(faccendaId) {
  if (!chiaviCompletamento.has(faccendaId)) {
    chiaviCompletamento.set(faccendaId, crypto.randomUUID());
  }
  return chiaviCompletamento.get(faccendaId);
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

async function completaTurnoHome(faccenda, bottone) {
  const chiave = ottieniChiaveCompletamento(faccenda.id);
  completamentiInCorso.add(faccenda.id);
  const testoOriginale = bottone.textContent;
  bottone.disabled = true;
  bottone.textContent = "Un attimo...";

  try {
    const ris = await apiFetch(`/api/faccende/${faccenda.id}/completa`, {
      method: "POST",
      body: JSON.stringify({ chiave_richiesta: chiave }),
    });

    chiaviCompletamento.delete(faccenda.id);

    const aggiornata = ris?.faccenda;
    const prossimo = [
      aggiornata?.assegnatario_nome,
      aggiornata?.assegnatario_cognome,
    ]
      .filter(Boolean)
      .join(" ")
      .trim();

    if (prossimo) {
      mostraFeedback(
        `"${faccenda.nome}" completata! Turno passato a ${prossimo}.`,
        "success"
      );
    } else {
      mostraFeedback(`"${faccenda.nome}" completata!`, "success");
    }
  } catch (err) {
    bottone.disabled = false;
    bottone.textContent = testoOriginale;
    mostraFeedback(
      err?.message || "Errore durante il completamento del turno.",
      "error"
    );
  } finally {
    completamentiInCorso.delete(faccenda.id);
    await caricaDashboard();
  }
}

function renderizzaTuoiTurni(mieProssime) {
  listaTuoiTurni.innerHTML = "";

  if (mieProssime.length === 0) {
    tuoiTurniVuoto.style.display = "block";
    return;
  }

  tuoiTurniVuoto.style.display = "none";

  mieProssime.forEach((f) => {
    const li = document.createElement("li");
    li.className = "turni-home-item";
    if (f.scaduta) li.classList.add("voce-scaduta");

    const info = document.createElement("div");
    info.className = "turni-home-info";

    const rigaTop = document.createElement("div");
    rigaTop.className = "turni-home-top";

    const nome = document.createElement("strong");
    nome.className = "turni-home-nome";
    nome.textContent = f.nome;
    rigaTop.appendChild(nome);

    const pill = document.createElement("span");
    if (f.scaduta) {
      pill.className = "status-pill status-esaurito";
      pill.textContent = "Scaduta";
    } else if (isInScadenza(f)) {
      pill.className = "status-pill status-in_esaurimento";
      pill.textContent = "In scadenza";
    } else {
      pill.className = "status-pill status-disponibile";
      pill.textContent = RICORRENZE_LABEL[f.ricorrenza] || f.ricorrenza;
    }
    rigaTop.appendChild(pill);

    const meta = document.createElement("span");
    meta.className = "meta-text";
    meta.textContent = formattaTempoRelativo(f.data_scadenza, f.scaduta);

    info.appendChild(rigaTop);
    info.appendChild(meta);

    const btnCompleta = document.createElement("button");
    btnCompleta.type = "button";
    btnCompleta.className = "btn btn-auto btn-small";
    btnCompleta.textContent = "Completato";
    btnCompleta.addEventListener("click", () => completaTurnoHome(f, btnCompleta));

    li.appendChild(info);
    li.appendChild(btnCompleta);
    listaTuoiTurni.appendChild(li);
  });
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

  // Faccende (sezione "I tuoi turni" + card KPI)
  const faccende = dati?.faccende || {};
  const mieProssime = Array.isArray(faccende.mie_prossime)
    ? faccende.mie_prossime
    : [];
  const urgenzeFaccende = Number(faccende.in_scadenza_o_scadute_count ?? 0);
  renderizzaTuoiTurni(mieProssime);

  kpiTurniCount.textContent = String(mieProssime.length);
  kpiTurniDettaglio.textContent =
    urgenzeFaccende > 0
      ? `${urgenzeFaccende} scaduti o in scadenza`
      : mieProssime.length > 0
      ? "Tutti in regola"
      : "Nessun turno assegnato";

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

  aggiornaBadgeNav({
    faccende: urgenzeFaccende,
    prodotti_esauriti: daComprareCount,
  });

  sezioneDashboard.style.display = "block";
}

async function caricaDashboard() {
  if (completamentiInCorso.size > 0) return;

  try {
    const dati = await apiFetch("/api/dashboard");
    renderizzaDashboard(dati);

    let notifiche = Array.isArray(dati?.notifiche) ? dati.notifiche : [];
    const count = Number(dati?.notifiche_count ?? notifiche.length);

    if (count > 0 && notifiche.length === 0) {
      try {
        const resNot = await apiFetch("/api/notifiche");
        notifiche = Array.isArray(resNot?.notifiche) ? resNot.notifiche : [];
      } catch {
        // Ignora errori secondari sul fallback notifiche
      }
    }

    renderizzaNotifiche(notifiche, count);
    aggiornaCampanella(notifiche, {
      faccende: Number(dati?.faccende?.in_scadenza_o_scadute_count ?? 0),
      prodotti_esauriti: Number(dati?.inventario?.da_comprare_count ?? 0),
      totale: count,
    });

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
      fermaNotifiche();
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