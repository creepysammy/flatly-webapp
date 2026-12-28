// js/chores.js - Controller di faccende.html (Settimana 5)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { avviaPolling } from "./polling.js";
import { inizializzaNav, aggiornaBadgeNav } from "./nav.js";
import { ricaricaNotifiche, fermaNotifiche } from "./notifications.js";

const RICORRENZE_LABEL = {
  giornaliera: "Giornaliera",
  settimanale: "Settimanale",
  mensile: "Mensile",
};

const SOGLIA_IN_SCADENZA_MS = 24 * 60 * 60 * 1000;

// Riferimenti DOM
const salutoUtente = document.getElementById("saluto-utente");
const btnLogout = document.getElementById("btn-logout");
const msgFeedback = document.getElementById("msg-feedback");
const ultimoAggiornamento = document.getElementById("ultimo-aggiornamento");

const tabAttive = document.getElementById("tab-attive");
const tabStorico = document.getElementById("tab-storico");
const badgeScadute = document.getElementById("badge-scadute");
const barraFiltri = document.getElementById("barra-filtri-faccende");
const titoloLista = document.getElementById("titolo-lista-faccende");
const conteggioFaccende = document.getElementById("conteggio-faccende");
const listaFaccende = document.getElementById("lista-faccende");
const statoVuoto = document.getElementById("stato-vuoto");

const btnApriFaccenda = document.getElementById("btn-apri-faccenda");
const modalFaccenda = document.getElementById("modal-faccenda");
const btnChiudiFaccenda = document.getElementById("btn-chiudi-faccenda");
const formFaccenda = document.getElementById("form-faccenda");
const inputNome = document.getElementById("input-nome-faccenda");
const inputDescrizione = document.getElementById("input-descrizione-faccenda");
const selectRicorrenza = document.getElementById("select-ricorrenza");
const erroreFaccenda = document.getElementById("errore-faccenda");
const btnAnnullaFaccenda = document.getElementById("btn-annulla-faccenda");
const btnSalvaFaccenda = document.getElementById("btn-salva-faccenda");

// Stato
let mioUid = null;
let tabAttiva = "attive"; // "attive" | "storico"
let filtroAttivo = "tutte"; // "tutte" | "mie" | "scadute"
let faccendeCache = [];
let storicoCache = [];
let pollingController = null;
let feedbackTimer = null;

// Chiavi anti-duplicato per il completamento (RNF3.2)
const chiaviCompletamento = new Map();
const completamentiInCorso = new Set();

function mostraFeedback(testo, tipo = "success") {
  msgFeedback.className = tipo === "error" ? "msg-error" : "msg-success";
  msgFeedback.textContent = testo;
  msgFeedback.style.display = "block";
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    msgFeedback.style.display = "none";
  }, 5000);
}

function mostraErroreModale(testo) {
  erroreFaccenda.textContent = testo;
  erroreFaccenda.style.display = "block";
}

function nascondiErroreModale() {
  erroreFaccenda.textContent = "";
  erroreFaccenda.style.display = "none";
}

function formattaOra(date = new Date()) {
  return date.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formattaDataOra(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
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

function aggiornaControlliVista() {
  const isAttive = tabAttiva === "attive";
  tabAttive.classList.toggle("attiva", isAttive);
  tabAttive.setAttribute("aria-selected", String(isAttive));
  tabStorico.classList.toggle("attiva", !isAttive);
  tabStorico.setAttribute("aria-selected", String(!isAttive));

  barraFiltri.style.display = isAttive ? "flex" : "none";
  titoloLista.textContent = isAttive ? "Turni della casa" : "Ultimi completamenti";

  barraFiltri.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.classList.toggle("attiva", chip.dataset.filtro === filtroAttivo);
  });
}

function aggiornaContatoreBadge() {
  const urgenzeMie = faccendeCache.filter(
    (f) => f.assegnatario_uid === mioUid && (f.scaduta || isInScadenza(f))
  ).length;
  const scaduteTotali = faccendeCache.filter((f) => f.scaduta).length;

  badgeScadute.textContent = String(scaduteTotali);
  badgeScadute.classList.toggle("non-zero", scaduteTotali > 0);
  aggiornaBadgeNav({ faccende: urgenzeMie });
}

async function caricaFaccende() {
  if (completamentiInCorso.size > 0) return;

  try {
    const dati = await apiFetch("/api/faccende");
    faccendeCache = Array.isArray(dati?.faccende) ? dati.faccende : [];
    storicoCache = Array.isArray(dati?.storico_completamenti)
      ? dati.storico_completamenti
      : [];

    aggiornaContatoreBadge();
    renderizzaVistaCorrente();
    ultimoAggiornamento.textContent = `Aggiornato alle ${formattaOra()} (auto ogni 20s)`;
  } catch (err) {
    mostraFeedback(
      err?.message || "Errore durante il caricamento delle faccende.",
      "error"
    );
  }
}

function renderizzaVistaCorrente() {
  if (tabAttiva === "storico") {
    renderizzaStorico();
  } else {
    renderizzaTurni();
  }
}

function renderizzaTurni() {
  listaFaccende.innerHTML = "";

  const filtrate = faccendeCache.filter((f) => {
    if (filtroAttivo === "mie") return f.assegnatario_uid === mioUid;
    if (filtroAttivo === "scadute") return Boolean(f.scaduta);
    return true;
  });

  const n = filtrate.length;
  conteggioFaccende.textContent = n === 1 ? "1 faccenda" : `${n} faccende`;

  if (n === 0) {
    statoVuoto.style.display = "block";
    if (filtroAttivo === "mie") {
      statoVuoto.textContent = "Nessuna faccenda assegnata a te al momento.";
    } else if (filtroAttivo === "scadute") {
      statoVuoto.textContent = "Ottimo! Nessuna faccenda scaduta.";
    } else {
      statoVuoto.textContent = "Nessuna faccenda presente. Tocca + per aggiungerne una.";
    }
    return;
  }

  statoVuoto.style.display = "none";

  filtrate.forEach((f) => {
    const li = document.createElement("li");
    li.className = "voce-card";
    if (f.scaduta) li.classList.add("voce-scaduta");

    const top = document.createElement("div");
    top.className = "voce-top";

    const infoTitolo = document.createElement("div");
    const titolo = document.createElement("div");
    titolo.className = "voce-titolo";
    titolo.textContent = f.nome;
    infoTitolo.appendChild(titolo);

    const ricorrenza = document.createElement("span");
    ricorrenza.className = "ricorrenza-badge";
    ricorrenza.textContent = RICORRENZE_LABEL[f.ricorrenza] || f.ricorrenza;
    infoTitolo.appendChild(ricorrenza);

    const pill = document.createElement("span");
    if (f.scaduta) {
      pill.className = "status-pill status-esaurito";
      pill.textContent = "Scaduta";
    } else if (isInScadenza(f)) {
      pill.className = "status-pill status-in_esaurimento";
      pill.textContent = "In scadenza";
    } else {
      pill.className = "status-pill status-disponibile";
      pill.textContent = "In regola";
    }

    top.appendChild(infoTitolo);
    top.appendChild(pill);
    li.appendChild(top);

    if (f.descrizione && f.descrizione.trim()) {
      const desc = document.createElement("p");
      desc.className = "voce-descrizione";
      desc.textContent = f.descrizione.trim();
      li.appendChild(desc);
    }

    // Persona di turno oggi evidenziata in grande
    const assegnatario = [f.assegnatario_nome, f.assegnatario_cognome]
      .filter(Boolean)
      .join(" ")
      .trim();
    const isMioTurno = f.assegnatario_uid === mioUid;

    const turnoBox = document.createElement("div");
    turnoBox.className = "turno-highlight";
    if (f.scaduta) {
      turnoBox.classList.add("turno-scaduto");
    } else if (isMioTurno) {
      turnoBox.classList.add("turno-mio");
    }

    const turnoLabel = document.createElement("span");
    turnoLabel.className = "turno-highlight-label";
    turnoLabel.textContent = isMioTurno ? "Di turno oggi (tocca a te)" : "Di turno oggi";

    const turnoNome = document.createElement("strong");
    turnoNome.className = "turno-highlight-nome";
    turnoNome.textContent = assegnatario || "Coinquilino";

    turnoBox.appendChild(turnoLabel);
    turnoBox.appendChild(turnoNome);
    li.appendChild(turnoBox);

    const meta = document.createElement("div");
    meta.className = "voce-meta";
    meta.textContent = `${formattaTempoRelativo(f.data_scadenza, f.scaduta)} · Scadenza: ${formattaDataOra(
      f.data_scadenza
    )}`;
    li.appendChild(meta);

    if (f.ultimo_completamento_il) {
      const chiUltimo = [
        f.ultimo_completato_da_nome,
        f.ultimo_completato_da_cognome,
      ]
        .filter(Boolean)
        .join(" ")
        .trim();
      const metaUltimo = document.createElement("div");
      metaUltimo.className = "voce-meta";
      metaUltimo.textContent = `Ultimo completamento: ${
        chiUltimo || "coinquilino"
      } il ${formattaDataOra(f.ultimo_completamento_il)}`;
      li.appendChild(metaUltimo);
    }

    const footer = document.createElement("div");
    footer.className = "voce-footer voce-footer-wrap";

    const btnCompleta = document.createElement("button");
    btnCompleta.type = "button";
    btnCompleta.className = "btn btn-small";
    if (f.puo_completare) {
      btnCompleta.textContent = "Contrassegna come Completato";
      btnCompleta.addEventListener("click", () => completaFaccenda(f, btnCompleta));
    } else {
      btnCompleta.textContent = "Non è il tuo turno";
      btnCompleta.disabled = true;
    }

    const btnElimina = document.createElement("button");
    btnElimina.type = "button";
    btnElimina.className = "btn btn-small btn-danger";
    btnElimina.textContent = "Elimina";
    btnElimina.addEventListener("click", () => eliminaFaccenda(f, btnElimina));

    footer.appendChild(btnCompleta);
    footer.appendChild(btnElimina);
    li.appendChild(footer);

    listaFaccende.appendChild(li);
  });
}

function renderizzaStorico() {
  listaFaccende.innerHTML = "";
  const n = storicoCache.length;
  conteggioFaccende.textContent = n === 1 ? "1 voce" : `${n} voci`;

  if (n === 0) {
    statoVuoto.style.display = "block";
    statoVuoto.textContent = "Nessun completamento registrato finora.";
    return;
  }

  statoVuoto.style.display = "none";

  storicoCache.forEach((item) => {
    const li = document.createElement("li");
    li.className = "voce-card storico-item";

    const top = document.createElement("div");
    top.className = "voce-top";

    const titolo = document.createElement("div");
    titolo.className = "voce-titolo";
    titolo.textContent = item.faccenda_nome;

    const data = document.createElement("span");
    data.className = "meta-text";
    data.style.whiteSpace = "nowrap";
    data.textContent = formattaDataOra(item.completato_il);

    top.appendChild(titolo);
    top.appendChild(data);

    const chi = [item.nome, item.cognome].filter(Boolean).join(" ").trim();
    const meta = document.createElement("div");
    meta.className = "voce-meta";
    meta.textContent = `Completata da ${chi || "coinquilino"}${
      item.utente_uid === mioUid ? " (tu)" : ""
    }`;

    li.appendChild(top);
    li.appendChild(meta);
    listaFaccende.appendChild(li);
  });
}

async function completaFaccenda(faccenda, bottone) {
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
      mostraFeedback(`"${faccenda.nome}" completata con successo!`, "success");
    }
  } catch (err) {
    bottone.disabled = false;
    bottone.textContent = testoOriginale;
    if (err?.status === 403) {
      mostraFeedback(
        "Non puoi completare questa faccenda: tocca a chi è di turno o all'amministratore.",
        "error"
      );
    } else {
      mostraFeedback(
        err?.message || "Errore durante il completamento della faccenda.",
        "error"
      );
    }
  } finally {
    completamentiInCorso.delete(faccenda.id);
    await caricaFaccende();
    ricaricaNotifiche();
  }
}

async function eliminaFaccenda(faccenda, bottone) {
  const confermato = window.confirm(
    `Vuoi eliminare definitivamente "${faccenda.nome}" e il relativo storico?`
  );
  if (!confermato) return;

  bottone.disabled = true;
  try {
    await apiFetch(`/api/faccende/${faccenda.id}`, {
      method: "DELETE",
    });
    chiaviCompletamento.delete(faccenda.id);
    mostraFeedback(`"${faccenda.nome}" eliminata.`, "success");
    await caricaFaccende();
    ricaricaNotifiche();
  } catch (err) {
    bottone.disabled = false;
    mostraFeedback(
      err?.message || "Impossibile eliminare la faccenda.",
      "error"
    );
  }
}

function apriModale() {
  nascondiErroreModale();
  inputNome.value = "";
  inputDescrizione.value = "";
  selectRicorrenza.value = "settimanale";
  modalFaccenda.classList.add("aperto");
  document.body.classList.add("modal-open");
  inputNome.focus();
}

function chiudiModale() {
  modalFaccenda.classList.remove("aperto");
  document.body.classList.remove("modal-open");
  nascondiErroreModale();
}

async function creaFaccenda(e) {
  e.preventDefault();
  nascondiErroreModale();

  const nome = inputNome.value.trim();
  const descrizione = inputDescrizione.value.trim();
  const ricorrenza = selectRicorrenza.value;

  if (!nome) {
    mostraErroreModale("Inserisci il nome della faccenda.");
    return;
  }
  if (nome.length > 150) {
    mostraErroreModale("Il nome della faccenda non può superare i 150 caratteri.");
    return;
  }

  btnSalvaFaccenda.disabled = true;
  btnSalvaFaccenda.textContent = "Un attimo...";

  try {
    await apiFetch("/api/faccende", {
      method: "POST",
      body: JSON.stringify({ nome, descrizione, ricorrenza }),
    });
    chiudiModale();
    tabAttiva = "attive";
    aggiornaControlliVista();
    mostraFeedback(`Faccenda "${nome}" creata e assegnata a te.`, "success");
    await caricaFaccende();
    ricaricaNotifiche();
  } catch (err) {
    mostraErroreModale(
      err?.message || "Errore durante la creazione della faccenda."
    );
  } finally {
    btnSalvaFaccenda.disabled = false;
    btnSalvaFaccenda.textContent = "Crea faccenda";
  }
}

function collegaEventi() {
  tabAttive.addEventListener("click", () => {
    if (tabAttiva === "attive") return;
    tabAttiva = "attive";
    aggiornaControlliVista();
    renderizzaVistaCorrente();
  });

  tabStorico.addEventListener("click", () => {
    if (tabAttiva === "storico") return;
    tabAttiva = "storico";
    aggiornaControlliVista();
    renderizzaVistaCorrente();
  });

  barraFiltri.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      filtroAttivo = chip.dataset.filtro || "tutte";
      aggiornaControlliVista();
      renderizzaTurni();
    });
  });

  btnApriFaccenda.addEventListener("click", apriModale);
  btnChiudiFaccenda.addEventListener("click", chiudiModale);
  btnAnnullaFaccenda.addEventListener("click", chiudiModale);
  formFaccenda.addEventListener("submit", creaFaccenda);

  modalFaccenda.addEventListener("click", (e) => {
    if (e.target === modalFaccenda) chiudiModale();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalFaccenda.classList.contains("aperto")) {
      chiudiModale();
    }
  });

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
}

async function init() {
  const sessione = await verificaAccesso({ richiediCasa: true });
  if (!sessione) return;

  const utente = sessione.profilo || sessione.utente || sessione;
  mioUid = utente?.firebase_uid || auth.currentUser?.uid || null;

  inizializzaNav("faccende");

  const nome =
    [utente?.nome, utente?.cognome].filter(Boolean).join(" ").trim() ||
    utente?.email ||
    "coinquilino";
  salutoUtente.textContent = `Ciao, ${nome}`;

  collegaEventi();
  aggiornaControlliVista();
  await caricaFaccende();

  pollingController = avviaPolling(caricaFaccende, 20000);
}

init();