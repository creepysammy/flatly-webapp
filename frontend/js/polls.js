// js/polls.js - Controller di sondaggi.html (Settimana 4)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { avviaPolling } from "./polling.js";
import { inizializzaNav } from "./nav.js";

const MAX_OPZIONI = 10;

// Riferimenti DOM
const salutoUtente = document.getElementById("saluto-utente");
const btnLogout = document.getElementById("btn-logout");
const msgFeedback = document.getElementById("msg-feedback");
const ultimoAggiornamento = document.getElementById("ultimo-aggiornamento");

const tabAttivi = document.getElementById("tab-attivi");
const tabChiusi = document.getElementById("tab-chiusi");
const titoloLista = document.getElementById("titolo-lista-sondaggi");
const conteggioSondaggi = document.getElementById("conteggio-sondaggi");
const listaSondaggi = document.getElementById("lista-sondaggi");
const statoVuoto = document.getElementById("stato-vuoto");

const btnApriSondaggio = document.getElementById("btn-apri-sondaggio");
const modalSondaggio = document.getElementById("modal-sondaggio");
const btnChiudiSondaggio = document.getElementById("btn-chiudi-sondaggio");
const formSondaggio = document.getElementById("form-sondaggio");
const inputDomanda = document.getElementById("input-domanda");
const contenitoreOpzioni = document.getElementById("contenitore-opzioni");
const btnAggiungiOpzione = document.getElementById("btn-aggiungi-opzione");
const inputScadenza = document.getElementById("input-scadenza");
const erroreSondaggio = document.getElementById("errore-sondaggio");
const btnAnnullaSondaggio = document.getElementById("btn-annulla-sondaggio");
const btnSalvaSondaggio = document.getElementById("btn-salva-sondaggio");

const modalDettaglio = document.getElementById("modal-dettaglio");
const btnChiudiDettaglio = document.getElementById("btn-chiudi-dettaglio");
const btnChiudiDettaglioFooter = document.getElementById("btn-chiudi-dettaglio-footer");
const btnAggiornaDettaglio = document.getElementById("btn-aggiorna-dettaglio");
const contenutoDettaglio = document.getElementById("contenuto-dettaglio");

// Stato
let filtroStato = "attivo"; // "attivo" | "chiuso"
let dettaglioSondaggioId = null;
let pollingController = null;
let feedbackTimer = null;

// Conserva selezioni radio e chiavi anti-duplicato tra un polling e l'altro
const selezioniRadio = new Map(); // sondaggioId -> opzioneId
const chiaviVoto = new Map(); // `${sondaggioId}:${opzioneId}` -> uuid
const votiInCorso = new Set();

function mostraFeedback(testo, tipo = "success") {
  msgFeedback.className = tipo === "error" ? "msg-error" : "msg-success";
  msgFeedback.textContent = testo;
  msgFeedback.style.display = "block";
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    msgFeedback.style.display = "none";
  }, 5500);
}

function mostraErroreModale(testo) {
  erroreSondaggio.textContent = testo;
  erroreSondaggio.style.display = "block";
}

function nascondiErroreModale() {
  erroreSondaggio.textContent = "";
  erroreSondaggio.style.display = "none";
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

function formattaDatetimeLocal(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function formattaTempoRimanente(isoScadenza) {
  const diffMs = new Date(isoScadenza).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return "";
  if (diffMs <= 0) return "Scaduto";

  const minuti = Math.floor(diffMs / 60000);
  const ore = Math.floor(minuti / 60);
  const giorni = Math.floor(ore / 24);
  if (giorni > 0) return `Scade tra ${giorni}g ${ore % 24}h`;
  if (ore > 0) return `Scade tra ${ore}h ${minuti % 60}m`;
  return `Scade tra ${Math.max(1, minuti)}m`;
}

function descriviEsito(esito) {
  if (!esito) return "";
  const vincenti = Array.isArray(esito.opzioni_vincenti) ? esito.opzioni_vincenti : [];
  if (esito.tipo === "nessun_voto") {
    return "Nessun voto registrato.";
  }
  if (esito.tipo === "parita") {
    const nomi = vincenti.map((o) => o.testo).join(", ");
    const v = esito.max_voti ?? 0;
    return `Parità: ${nomi} (${v} ${v === 1 ? "voto" : "voti"} ciascuno).`;
  }
  const vincente = vincenti[0];
  if (!vincente) return "";
  const v = esito.max_voti ?? vincente.voti ?? 0;
  return `Vincitore: ${vincente.testo} (${v} ${v === 1 ? "voto" : "voti"}).`;
}

function ottieniChiaveVoto(sondaggioId, opzioneId) {
  const k = `${sondaggioId}:${opzioneId}`;
  if (!chiaviVoto.has(k)) {
    chiaviVoto.set(k, crypto.randomUUID());
  }
  return chiaviVoto.get(k);
}

function aggiornaControlliTab() {
  const isAttivi = filtroStato === "attivo";
  tabAttivi.classList.toggle("attiva", isAttivi);
  tabAttivi.setAttribute("aria-selected", String(isAttivi));
  tabChiusi.classList.toggle("attiva", !isAttivi);
  tabChiusi.setAttribute("aria-selected", String(!isAttivi));
  titoloLista.textContent = isAttivi ? "Sondaggi attivi" : "Storico sondaggi";
}

async function caricaSondaggi() {
  // Evita di sovrascrivere la DOM mentre un voto è appena partito
  if (votiInCorso.size > 0) return;

  try {
    const dati = await apiFetch(`/api/sondaggi?stato=${encodeURIComponent(filtroStato)}`);
    const sondaggi = Array.isArray(dati?.sondaggi) ? dati.sondaggi : [];
    renderizzaSondaggi(sondaggi);
    ultimoAggiornamento.textContent = `Aggiornato alle ${formattaOra()} (auto ogni 20s)`;
  } catch (err) {
    mostraFeedback(
      err?.message || "Errore durante il caricamento dei sondaggi.",
      "error"
    );
  }
}

function creaBloccoEsito(esito) {
  const box = document.createElement("div");
  box.className = `esito-banner esito-${esito.tipo || "nessun_voto"}`;
  box.textContent = descriviEsito(esito);
  return box;
}

function creaBarraRisultati(sondaggio) {
  const wrap = document.createElement("div");
  wrap.className = "poll-results";

  const totale = Number(sondaggio.totale_voti ?? 0);
  const opzioni = Array.isArray(sondaggio.opzioni) ? sondaggio.opzioni : [];
  const mioVotoId = sondaggio.mio_voto?.opzione_id ?? null;
  const vincentiIds = new Set(
    (sondaggio.esito?.opzioni_vincenti || []).map((o) => o.id)
  );

  opzioni.forEach((opz) => {
    const voti = Number(opz.voti ?? 0);
    const perc = totale > 0 ? Math.round((voti / totale) * 100) : 0;

    const item = document.createElement("div");
    item.className = "poll-bar-item";
    if (sondaggio.stato === "chiuso" && vincentiIds.has(opz.id)) {
      item.classList.add(
        sondaggio.esito?.tipo === "parita" ? "is-parita" : "is-vincente"
      );
    }

    const head = document.createElement("div");
    head.className = "poll-bar-head";

    const label = document.createElement("span");
    label.className = "poll-bar-label";
    label.textContent = opz.testo;
    if (mioVotoId === opz.id) {
      const tuoBadge = document.createElement("span");
      tuoBadge.className = "badge";
      tuoBadge.style.marginLeft = "6px";
      tuoBadge.textContent = "Il tuo voto";
      label.appendChild(tuoBadge);
    }

    const stats = document.createElement("span");
    stats.className = "poll-bar-stats";
    stats.textContent = `${voti} ${voti === 1 ? "voto" : "voti"} (${perc}%)`;

    head.appendChild(label);
    head.appendChild(stats);

    const track = document.createElement("div");
    track.className = "poll-bar-track";
    const fill = document.createElement("div");
    fill.className = "poll-bar-fill";
    fill.style.width = `${perc}%`;
    track.appendChild(fill);

    item.appendChild(head);
    item.appendChild(track);
    wrap.appendChild(item);
  });

  return wrap;
}

function renderizzaSondaggi(sondaggi) {
  listaSondaggi.innerHTML = "";
  const n = sondaggi.length;
  conteggioSondaggi.textContent = n === 1 ? "1 sondaggio" : `${n} sondaggi`;

  if (n === 0) {
    statoVuoto.style.display = "block";
    statoVuoto.textContent =
      filtroStato === "attivo"
        ? "Nessun sondaggio attivo al momento. Tocca + per crearne uno."
        : "Nessun sondaggio chiuso nello storico.";
    return;
  }

  statoVuoto.style.display = "none";

  sondaggi.forEach((sondaggio) => {
    const li = document.createElement("li");
    li.className = "voce-card";

    // Intestazione card
    const top = document.createElement("div");
    top.className = "voce-top";

    const titolo = document.createElement("div");
    titolo.className = "voce-titolo";
    titolo.textContent = sondaggio.domanda;

    const badgeStato = document.createElement("span");
    if (sondaggio.stato === "attivo") {
      badgeStato.className = "status-pill status-disponibile";
      badgeStato.textContent = "Attivo";
    } else {
      badgeStato.className = "status-pill status-chiuso";
      badgeStato.textContent = "Chiuso";
    }

    top.appendChild(titolo);
    top.appendChild(badgeStato);
    li.appendChild(top);

    // Metadati
    const meta = document.createElement("div");
    meta.className = "voce-meta";
    const creatore = [sondaggio.creatore_nome, sondaggio.creatore_cognome]
      .filter(Boolean)
      .join(" ")
      .trim();
    const totaleVoti = Number(sondaggio.totale_voti ?? 0);
    const labelVoti = `${totaleVoti} ${totaleVoti === 1 ? "voto" : "voti"}`;

    if (sondaggio.stato === "attivo") {
      const rem = formattaTempoRimanente(sondaggio.scade_il);
      meta.textContent = `Di ${creatore || "coinquilino"} · ${rem} (${formattaDataOra(
        sondaggio.scade_il
      )}) · ${labelVoti}`;
    } else {
      meta.textContent = `Di ${creatore || "coinquilino"} · Chiuso il ${formattaDataOra(
        sondaggio.chiuso_il || sondaggio.scade_il
      )} · ${labelVoti}`;
    }
    li.appendChild(meta);

    // Esito per sondaggi chiusi
    if (sondaggio.stato === "chiuso" && sondaggio.esito) {
      li.appendChild(creaBloccoEsito(sondaggio.esito));
    }

    // Corpo: votazione oppure barre risultati
    const puoVotare = sondaggio.stato === "attivo" && !sondaggio.mio_voto;

    if (puoVotare) {
      const boxOpzioni = document.createElement("div");
      boxOpzioni.className = "poll-options-list";

      const btnVota = document.createElement("button");
      btnVota.type = "button";
      btnVota.className = "btn btn-small";
      btnVota.textContent = "Vota";

      const selezionataIniziale = selezioniRadio.get(sondaggio.id) ?? null;
      btnVota.disabled = selezionataIniziale === null;

      (sondaggio.opzioni || []).forEach((opz) => {
        const label = document.createElement("label");
        label.className = "poll-option-item";
        if (selezionataIniziale === opz.id) {
          label.classList.add("selezionata");
        }

        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = `sondaggio-${sondaggio.id}`;
        radio.value = String(opz.id);
        radio.checked = selezionataIniziale === opz.id;
        radio.addEventListener("change", () => {
          selezioniRadio.set(sondaggio.id, opz.id);
          btnVota.disabled = false;
          boxOpzioni
            .querySelectorAll(".poll-option-item")
            .forEach((el) => el.classList.remove("selezionata"));
          label.classList.add("selezionata");
        });

        const testo = document.createElement("span");
        testo.textContent = opz.testo;

        label.appendChild(radio);
        label.appendChild(testo);
        boxOpzioni.appendChild(label);
      });

      btnVota.addEventListener("click", () => inviaVoto(sondaggio, btnVota));
      li.appendChild(boxOpzioni);

      const footer = document.createElement("div");
      footer.className = "voce-footer";

      const btnDettaglio = document.createElement("button");
      btnDettaglio.type = "button";
      btnDettaglio.className = "btn btn-small btn-secondary";
      btnDettaglio.textContent = "Dettaglio";
      btnDettaglio.addEventListener("click", () => apriDettaglio(sondaggio.id));

      footer.appendChild(btnDettaglio);
      footer.appendChild(btnVota);
      li.appendChild(footer);
    } else {
      if (sondaggio.stato === "attivo" && sondaggio.mio_voto) {
        const infoAttesa = document.createElement("p");
        infoAttesa.className = "meta-text";
        infoAttesa.style.marginTop = "8px";
        infoAttesa.textContent =
          "Hai già espresso il tuo voto. Il sondaggio si chiuderà quando avranno votato tutti o alla scadenza.";
        li.appendChild(infoAttesa);
      }

      li.appendChild(creaBarraRisultati(sondaggio));

      const footer = document.createElement("div");
      footer.className = "voce-footer";
      const spacer = document.createElement("span");
      const btnDettaglio = document.createElement("button");
      btnDettaglio.type = "button";
      btnDettaglio.className = "btn btn-small btn-secondary";
      btnDettaglio.textContent = "Dettaglio";
      btnDettaglio.addEventListener("click", () => apriDettaglio(sondaggio.id));
      footer.appendChild(spacer);
      footer.appendChild(btnDettaglio);
      li.appendChild(footer);
    }

    listaSondaggi.appendChild(li);
  });
}

async function inviaVoto(sondaggio, btnVota) {
  const opzioneId = selezioniRadio.get(sondaggio.id);
  if (!opzioneId) return;

  const chiave = ottieniChiaveVoto(sondaggio.id, opzioneId);
  votiInCorso.add(sondaggio.id);
  btnVota.disabled = true;
  btnVota.textContent = "Invio voto...";

  try {
    const aggiornato = await apiFetch(`/api/sondaggi/${sondaggio.id}/vota`, {
      method: "POST",
      body: JSON.stringify({
        opzione_id: opzioneId,
        chiave_richiesta: chiave,
      }),
    });

    selezioniRadio.delete(sondaggio.id);
    chiaviVoto.delete(`${sondaggio.id}:${opzioneId}`);

    if (aggiornato?.stato === "chiuso") {
      mostraFeedback(
        `Voto registrato! Il sondaggio si è chiuso. ${descriviEsito(aggiornato.esito)}`,
        "success"
      );
    } else {
      mostraFeedback("Voto registrato con successo!", "success");
    }
  } catch (err) {
    btnVota.disabled = false;
    btnVota.textContent = "Vota";
    if (err?.status === 409) {
      mostraFeedback("Hai già votato a questo sondaggio.", "error");
    } else {
      mostraFeedback(err?.message || "Errore durante l'invio del voto.", "error");
    }
  } finally {
    votiInCorso.delete(sondaggio.id);
    await caricaSondaggi();
  }
}

/* ---------- Modale Dettaglio (GET /api/sondaggi/:id) ---------- */

async function caricaDettaglio(sondaggioId) {
  contenutoDettaglio.innerHTML = "";
  const loading = document.createElement("p");
  loading.className = "meta-text";
  loading.textContent = "Caricamento dettaglio...";
  contenutoDettaglio.appendChild(loading);

  try {
    const s = await apiFetch(`/api/sondaggi/${sondaggioId}`);
    contenutoDettaglio.innerHTML = "";

    const q = document.createElement("h3");
    q.style.marginBottom = "6px";
    q.textContent = s.domanda;
    contenutoDettaglio.appendChild(q);

    const meta = document.createElement("p");
    meta.className = "meta-text";
    meta.style.marginBottom = "12px";
    const creatore = [s.creatore_nome, s.creatore_cognome].filter(Boolean).join(" ").trim();
    meta.textContent = `Creato da ${creatore || "coinquilino"} il ${formattaDataOra(
      s.creato_il
    )} · Scadenza: ${formattaDataOra(s.scade_il)} · Stato: ${
      s.stato === "attivo" ? "Attivo" : "Chiuso"
    }`;
    contenutoDettaglio.appendChild(meta);

    if (s.stato === "chiuso" && s.esito) {
      contenutoDettaglio.appendChild(creaBloccoEsito(s.esito));
    }

    contenutoDettaglio.appendChild(creaBarraRisultati(s));

    const tot = document.createElement("p");
    tot.className = "meta-text";
    tot.style.marginTop = "12px";
    const nv = Number(s.totale_voti ?? 0);
    tot.textContent = `Totale voti: ${nv}${
      s.mio_voto ? ` · La tua scelta: "${s.mio_voto.testo}"` : " · Non hai ancora votato"
    }`;
    contenutoDettaglio.appendChild(tot);

    await caricaSondaggi();
  } catch (err) {
    contenutoDettaglio.innerHTML = "";
    const p = document.createElement("p");
    p.className = "msg-error";
    p.style.display = "block";
    p.textContent = err?.message || "Errore nel recupero del dettaglio.";
    contenutoDettaglio.appendChild(p);
  }
}

function apriDettaglio(sondaggioId) {
  dettaglioSondaggioId = sondaggioId;
  modalDettaglio.classList.add("aperto");
  document.body.classList.add("modal-open");
  caricaDettaglio(sondaggioId);
}

function chiudiDettaglio() {
  modalDettaglio.classList.remove("aperto");
  document.body.classList.remove("modal-open");
  dettaglioSondaggioId = null;
}

/* ---------- Modale Crea sondaggio (POST /api/sondaggi) ---------- */

function aggiornaBottoniRimuoviOpzione() {
  const righe = contenitoreOpzioni.querySelectorAll(".opzione-input-row");
  righe.forEach((riga, idx) => {
    const input = riga.querySelector("input");
    input.placeholder = `Opzione ${idx + 1}`;
    const btnRem = riga.querySelector(".btn-rimuovi-opzione");
    btnRem.style.visibility = righe.length > 2 ? "visible" : "hidden";
    btnRem.disabled = righe.length <= 2;
  });
  btnAggiungiOpzione.disabled = righe.length >= MAX_OPZIONI;
}

function aggiungiRigaOpzione(valore = "") {
  if (contenitoreOpzioni.querySelectorAll(".opzione-input-row").length >= MAX_OPZIONI) {
    return;
  }

  const row = document.createElement("div");
  row.className = "opzione-input-row";

  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 150;
  input.value = valore;
  input.className = "input-opzione-sondaggio";

  const btnRimuovi = document.createElement("button");
  btnRimuovi.type = "button";
  btnRimuovi.className = "modal-close btn-rimuovi-opzione";
  btnRimuovi.setAttribute("aria-label", "Rimuovi opzione");
  btnRimuovi.textContent = "×";
  btnRimuovi.addEventListener("click", () => {
    if (contenitoreOpzioni.querySelectorAll(".opzione-input-row").length <= 2) return;
    row.remove();
    aggiornaBottoniRimuoviOpzione();
  });

  row.appendChild(input);
  row.appendChild(btnRimuovi);
  contenitoreOpzioni.appendChild(row);
  aggiornaBottoniRimuoviOpzione();
}

function apriModaleCreazione() {
  nascondiErroreModale();
  inputDomanda.value = "";
  contenitoreOpzioni.innerHTML = "";
  aggiungiRigaOpzione();
  aggiungiRigaOpzione();

  const adesso = new Date();
  const domani = new Date(adesso.getTime() + 24 * 60 * 60 * 1000);
  domani.setSeconds(0, 0);
  inputScadenza.min = formattaDatetimeLocal(adesso);
  inputScadenza.value = formattaDatetimeLocal(domani);

  modalSondaggio.classList.add("aperto");
  document.body.classList.add("modal-open");
  inputDomanda.focus();
}

function chiudiModaleCreazione() {
  modalSondaggio.classList.remove("aperto");
  document.body.classList.remove("modal-open");
  nascondiErroreModale();
}

async function creaSondaggio(e) {
  e.preventDefault();
  nascondiErroreModale();

  const domanda = inputDomanda.value.trim();
  if (!domanda) {
    mostraErroreModale("Inserisci la domanda del sondaggio.");
    return;
  }

  const valoriRaw = Array.from(
    contenitoreOpzioni.querySelectorAll(".input-opzione-sondaggio")
  ).map((inp) => inp.value.trim());

  const opzioni = valoriRaw.filter((v) => v.length > 0);
  if (opzioni.length < 2) {
    mostraErroreModale("Inserisci almeno 2 opzioni valide.");
    return;
  }

  const uniche = new Set(opzioni.map((o) => o.toLowerCase()));
  if (uniche.size !== opzioni.length) {
    mostraErroreModale("Le opzioni devono essere tutte diverse tra loro.");
    return;
  }

  if (!inputScadenza.value) {
    mostraErroreModale("Seleziona la data e ora di chiusura.");
    return;
  }
  const dataScadenza = new Date(inputScadenza.value);
  if (Number.isNaN(dataScadenza.getTime()) || dataScadenza.getTime() <= Date.now()) {
    mostraErroreModale("La data di chiusura deve essere nel futuro.");
    return;
  }

  btnSalvaSondaggio.disabled = true;
  btnSalvaSondaggio.textContent = "Creazione...";

  try {
    await apiFetch("/api/sondaggi", {
      method: "POST",
      body: JSON.stringify({
        domanda,
        opzioni,
        scade_il: dataScadenza.toISOString(),
      }),
    });

    chiudiModaleCreazione();
    filtroStato = "attivo";
    aggiornaControlliTab();
    mostraFeedback("Sondaggio creato con successo!", "success");
    await caricaSondaggi();
  } catch (err) {
    mostraErroreModale(err?.message || "Errore durante la creazione del sondaggio.");
  } finally {
    btnSalvaSondaggio.disabled = false;
    btnSalvaSondaggio.textContent = "Crea sondaggio";
  }
}

function collegaEventi() {
  tabAttivi.addEventListener("click", () => {
    if (filtroStato === "attivo") return;
    filtroStato = "attivo";
    aggiornaControlliTab();
    caricaSondaggi();
  });

  tabChiusi.addEventListener("click", () => {
    if (filtroStato === "chiuso") return;
    filtroStato = "chiuso";
    aggiornaControlliTab();
    caricaSondaggi();
  });

  btnApriSondaggio.addEventListener("click", apriModaleCreazione);
  btnChiudiSondaggio.addEventListener("click", chiudiModaleCreazione);
  btnAnnullaSondaggio.addEventListener("click", chiudiModaleCreazione);
  btnAggiungiOpzione.addEventListener("click", () => aggiungiRigaOpzione());
  formSondaggio.addEventListener("submit", creaSondaggio);

  btnChiudiDettaglio.addEventListener("click", chiudiDettaglio);
  btnChiudiDettaglioFooter.addEventListener("click", chiudiDettaglio);
  btnAggiornaDettaglio.addEventListener("click", () => {
    if (dettaglioSondaggioId !== null) caricaDettaglio(dettaglioSondaggioId);
  });

  modalSondaggio.addEventListener("click", (e) => {
    if (e.target === modalSondaggio) chiudiModaleCreazione();
  });
  modalDettaglio.addEventListener("click", (e) => {
    if (e.target === modalDettaglio) chiudiDettaglio();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (modalSondaggio.classList.contains("aperto")) chiudiModaleCreazione();
      if (modalDettaglio.classList.contains("aperto")) chiudiDettaglio();
    }
  });

  btnLogout.addEventListener("click", async () => {
    try {
      pollingController?.stop();
      await signOut(auth);
      window.location.replace("index.html");
    } catch (err) {
      mostraFeedback("Errore durante il logout. Riprova.", "error");
    }
  });
}

async function init() {
  const sessione = await verificaAccesso({ richiediCasa: true });
  if (!sessione) return;

  inizializzaNav("sondaggi");

  const utente = sessione.profilo || sessione.utente || sessione;
  const nome = [utente?.nome, utente?.cognome].filter(Boolean).join(" ").trim()
    || utente?.email
    || "coinquilino";
  salutoUtente.textContent = `Ciao, ${nome}`;

  collegaEventi();
  aggiornaControlliTab();
  await caricaSondaggi();

  pollingController = avviaPolling(caricaSondaggi, 20000);
}

init();