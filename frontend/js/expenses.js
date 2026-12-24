// js/expenses.js - Modulo Spese, Saldi e Rimborsi (Settimana 3, RF2.1-RF2.5, RNF2.2, RNF3.2)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { apiFetch, setLoading } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { avviaPolling } from "./polling.js";
import { inizializzaNav } from "./nav.js";

// ---------- Riferimenti DOM ----------
const salutoUtente = document.getElementById("saluto-utente");
const btnApriRimborso = document.getElementById("btn-apri-rimborso");
const btnLogout = document.getElementById("btn-logout");
const msgFeedback = document.getElementById("msg-feedback");
const statoAggiornamento = document.getElementById("stato-aggiornamento");
const contenutoSpese = document.getElementById("contenuto-spese");

const grigliaSaldi = document.getElementById("griglia-saldi");
const conteggioSpese = document.getElementById("conteggio-spese");
const listaSpese = document.getElementById("lista-spese");
const conteggioRimborsi = document.getElementById("conteggio-rimborsi");
const listaRimborsi = document.getElementById("lista-rimborsi");

const fabNuovaSpesa = document.getElementById("fab-nuova-spesa");

// Modal Spesa
const modalSpesa = document.getElementById("modal-spesa");
const btnChiudiModalSpesa = document.getElementById("btn-chiudi-modal-spesa");
const btnAnnullaSpesa = document.getElementById("btn-annulla-spesa");
const formSpesa = document.getElementById("form-spesa");
const inputSpesaTitolo = document.getElementById("spesa-titolo");
const inputSpesaImporto = document.getElementById("spesa-importo");
const inputSpesaData = document.getElementById("spesa-data");
const selectSpesaPagatore = document.getElementById("spesa-pagatore");
const contenitoreTipoDivisione = document.getElementById("spesa-tipo-divisione");
const listaBeneficiari = document.getElementById("lista-beneficiari");
const indicatoreQuote = document.getElementById("indicatore-quote");
const erroreSpesa = document.getElementById("errore-spesa");
const btnSalvaSpesa = document.getElementById("btn-salva-spesa");

// Modal Rimborso
const modalRimborso = document.getElementById("modal-rimborso");
const btnChiudiModalRimborso = document.getElementById("btn-chiudi-modal-rimborso");
const btnAnnullaRimborso = document.getElementById("btn-annulla-rimborso");
const formRimborso = document.getElementById("form-rimborso");
const selectRimborsoDa = document.getElementById("rimborso-da");
const selectRimborsoA = document.getElementById("rimborso-a");
const inputRimborsoImporto = document.getElementById("rimborso-importo");
const inputRimborsoData = document.getElementById("rimborso-data");
const erroreRimborso = document.getElementById("errore-rimborso");
const btnSalvaRimborso = document.getElementById("btn-salva-rimborso");

// ---------- Stato locale ----------
let profiloCorrente = null;
let membriCasa = [];
let chiaveRichiestaSpesa = null;
let chiaveRichiestaRimborso = null;
let pollingController = null;

// ---------- Utility ----------
function mostraFeedback(testo, tipo = "errore") {
  msgFeedback.textContent = testo;
  msgFeedback.className = tipo === "successo" ? "msg-success" : "msg-error";
  msgFeedback.style.display = "block";
}

function nascondiFeedback() {
  msgFeedback.style.display = "none";
  msgFeedback.textContent = "";
}

function mostraErroreModal(box, testo) {
  box.textContent = testo;
  box.style.display = "block";
}

function nascondiErroreModal(box) {
  box.textContent = "";
  box.style.display = "none";
}

function formattaEuro(centesimi, { conSegno = false } = {}) {
  const valore = Number(centesimi) || 0;
  const segno = valore < 0 ? "-" : conSegno && valore > 0 ? "+" : "";
  const assoluto = Math.abs(valore);
  const euro = Math.floor(assoluto / 100);
  const cent = String(assoluto % 100).padStart(2, "0");
  return `${segno}${euro},${cent} €`;
}

function centesimiPerInput(centesimi) {
  const euro = Math.floor(centesimi / 100);
  const cent = String(centesimi % 100).padStart(2, "0");
  return `${euro},${cent}`;
}

// Conversione sicura testo -> centesimi interi (evita errori IEEE-754)
function euroInCentesimi(valoreStr) {
  if (typeof valoreStr !== "string") return null;
  const pulito = valoreStr.trim().replace(/\s+/g, "").replace(",", ".");
  if (!pulito || !/^\d+(\.\d{1,2})?$/.test(pulito)) return null;

  const [euroStr, decStr = ""] = pulito.split(".");
  const centStr = decStr.padEnd(2, "0");
  const totale = Number(euroStr) * 100 + Number(centStr);
  return Number.isSafeInteger(totale) ? totale : null;
}

function dataOggiLocale() {
  const oggi = new Date();
  const anno = oggi.getFullYear();
  const mese = String(oggi.getMonth() + 1).padStart(2, "0");
  const giorno = String(oggi.getDate()).padStart(2, "0");
  return `${anno}-${mese}-${giorno}`;
}

function formattaDataIt(dataStr) {
  if (!dataStr || !/^\d{4}-\d{2}-\d{2}$/.test(dataStr)) return dataStr || "—";
  const [anno, mese, giorno] = dataStr.split("-");
  return `${giorno}/${mese}/${anno}`;
}

function generaChiaveRichiesta() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Stessa regola deterministica di backend/utils/spese.js
function calcolaAnteprimaEqua(importoCentesimi, uids) {
  const mappa = new Map();
  if (!Number.isInteger(importoCentesimi) || importoCentesimi <= 0 || uids.length === 0) {
    return mappa;
  }
  const ordinati = [...uids].sort();
  const base = Math.floor(importoCentesimi / ordinati.length);
  const resto = importoCentesimi % ordinati.length;
  ordinati.forEach((uid, indice) => {
    mappa.set(uid, base + (indice < resto ? 1 : 0));
  });
  return mappa;
}

function tipoDivisioneSelezionato() {
  const checked = formSpesa.querySelector('input[name="tipo_divisione"]:checked');
  return checked ? checked.value : "equa";
}

function aggiornaStatoBodyModal() {
  const aperto =
    modalSpesa.classList.contains("aperto") ||
    modalRimborso.classList.contains("aperto");
  document.body.classList.toggle("modal-open", aperto);
}

// ---------- Rendering principale ----------
function renderizzaSaldi(saldi) {
  grigliaSaldi.replaceChildren();

  if (saldi.length === 0) {
    const vuoto = document.createElement("p");
    vuoto.className = "empty-state";
    vuoto.textContent = "Nessun coinquilino trovato.";
    grigliaSaldi.appendChild(vuoto);
    return;
  }

  saldi.forEach((m) => {
    const card = document.createElement("article");
    card.className = "saldo-card";

    const top = document.createElement("div");
    top.className = "saldo-card-top";

    const nome = document.createElement("strong");
    const suffissoTu = m.firebase_uid === profiloCorrente?.firebase_uid ? " (tu)" : "";
    nome.textContent = `${m.nome} ${m.cognome}${suffissoTu}`;

    const saldoVal = document.createElement("span");
    saldoVal.className = "saldo-valore ";
    if (m.saldo_centesimi > 0) {
      saldoVal.className += "credito";
    } else if (m.saldo_centesimi < 0) {
      saldoVal.className += "debito";
    } else {
      saldoVal.className += "saldo-zero";
    }
    saldoVal.textContent = formattaEuro(m.saldo_centesimi, { conSegno: true });

    top.appendChild(nome);
    top.appendChild(saldoVal);

    const dettagli = document.createElement("p");
    dettagli.className = "saldo-dettagli";
    dettagli.textContent = `Pagato: ${formattaEuro(m.totale_pagato_centesimi)} · Quote: ${formattaEuro(m.totale_dovuto_centesimi)}`;

    card.appendChild(top);
    card.appendChild(dettagli);

    if (saldi.length > 1 && m.saldo_centesimi < 0) {
      const btnSalda = document.createElement("button");
      btnSalda.type = "button";
      btnSalda.className = "btn btn-secondary btn-small saldo-azione";
      btnSalda.textContent = "Registra rimborso";
      btnSalda.addEventListener("click", () => {
        const creditore = saldi.find(
          (altro) => altro.firebase_uid !== m.firebase_uid && altro.saldo_centesimi > 0
        );
        const suggerito = creditore
          ? Math.min(Math.abs(m.saldo_centesimi), creditore.saldo_centesimi)
          : Math.abs(m.saldo_centesimi);
        apriModalRimborso({
          daUid: m.firebase_uid,
          aUid: creditore ? creditore.firebase_uid : null,
          importoCentesimi: suggerito,
        });
      });
      card.appendChild(btnSalda);
    }

    grigliaSaldi.appendChild(card);
  });
}

function renderizzaSpese(spese) {
  conteggioSpese.textContent = spese.length === 1 ? "1 spesa" : `${spese.length} spese`;
  listaSpese.replaceChildren();

  if (spese.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = "Nessuna spesa registrata. Tocca '+' per aggiungere la prima!";
    listaSpese.appendChild(li);
    return;
  }

  spese.forEach((s) => {
    const li = document.createElement("li");
    li.className = "voce-card";

    const top = document.createElement("div");
    top.className = "voce-top";

    const titolo = document.createElement("span");
    titolo.className = "voce-titolo";
    titolo.textContent = s.titolo;

    const importo = document.createElement("span");
    importo.className = "voce-importo";
    importo.textContent = formattaEuro(s.importo_centesimi);

    top.appendChild(titolo);
    top.appendChild(importo);

    const meta = document.createElement("p");
    meta.className = "voce-meta";
    meta.textContent = `${formattaDataIt(s.data)} · Pagato da ${s.pagatore_nome} ${s.pagatore_cognome}`;

    li.appendChild(top);
    li.appendChild(meta);

    if (Array.isArray(s.quote) && s.quote.length > 0) {
      const boxQuote = document.createElement("div");
      boxQuote.className = "voce-quote";
      s.quote.forEach((q) => {
        const span = document.createElement("span");
        span.textContent = `${q.nome}: ${formattaEuro(q.quota_centesimi)}`;
        boxQuote.appendChild(span);
      });
      li.appendChild(boxQuote);
    }

    const footer = document.createElement("div");
    footer.className = "voce-footer";

    const badge = document.createElement("span");
    badge.className = s.tipo_divisione === "personalizzata" ? "badge badge-alt" : "badge";
    badge.textContent = s.tipo_divisione === "personalizzata" ? "Personalizzata" : "Parti uguali";
    footer.appendChild(badge);

    if (s.puo_eliminare) {
      const btnElimina = document.createElement("button");
      btnElimina.type = "button";
      btnElimina.className = "btn btn-danger btn-small";
      btnElimina.textContent = "Elimina";
      btnElimina.addEventListener("click", () => eliminaSpesa(s, btnElimina));
      footer.appendChild(btnElimina);
    }

    li.appendChild(footer);
    listaSpese.appendChild(li);
  });
}

function renderizzaRimborsi(rimborsi) {
  conteggioRimborsi.textContent =
    rimborsi.length === 1 ? "1 rimborso" : `${rimborsi.length} rimborsi`;
  listaRimborsi.replaceChildren();

  if (rimborsi.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = "Nessun rimborso registrato finora.";
    listaRimborsi.appendChild(li);
    return;
  }

  rimborsi.forEach((r) => {
    const li = document.createElement("li");
    li.className = "voce-card";

    const top = document.createElement("div");
    top.className = "voce-top";

    const descrizione = document.createElement("span");
    descrizione.className = "voce-titolo";
    descrizione.textContent = `${r.da_nome} ${r.da_cognome} → ${r.a_nome} ${r.a_cognome}`;

    const importo = document.createElement("span");
    importo.className = "voce-importo credito";
    importo.textContent = formattaEuro(r.importo_centesimi);

    top.appendChild(descrizione);
    top.appendChild(importo);

    const meta = document.createElement("p");
    meta.className = "voce-meta";
    meta.textContent = `Rimborso registrato il ${formattaDataIt(r.data)}`;

    li.appendChild(top);
    li.appendChild(meta);
    listaRimborsi.appendChild(li);
  });
}

// ---------- Caricamento API ----------
async function caricaDatiFinanziari({ silenzioso = false } = {}) {
  try {
    const [saldiRes, speseRes, rimborsiRes] = await Promise.all([
      apiFetch("/api/saldi"),
      apiFetch("/api/spese"),
      apiFetch("/api/rimborsi"),
    ]);

    membriCasa = Array.isArray(saldiRes.saldi) ? saldiRes.saldi : [];
    const spese = Array.isArray(speseRes.spese) ? speseRes.spese : [];
    const rimborsi = Array.isArray(rimborsiRes.rimborsi) ? rimborsiRes.rimborsi : [];

    renderizzaSaldi(membriCasa);
    renderizzaSpese(spese);
    renderizzaRimborsi(rimborsi);

    contenutoSpese.style.display = "block";
    const ora = new Date().toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    statoAggiornamento.textContent = `Aggiornato alle ${ora} (auto ogni 20s)`;
  } catch (err) {
    if (err.status === 403) {
      pollingController?.stop();
      window.location.replace("setup-casa.html");
      return;
    }
    if (err.status === 401) {
      pollingController?.stop();
      await signOut(auth);
      window.location.replace("index.html");
      return;
    }
    if (silenzioso) {
      statoAggiornamento.textContent = "Aggiornamento automatico non riuscito. Nuovo tentativo tra 20s.";
    } else {
      mostraFeedback(err.message || "Errore nel caricamento dei dati finanziari.");
    }
  }
}

async function eliminaSpesa(spesa, bottone) {
  const ok = window.confirm(
    `Vuoi eliminare la spesa "${spesa.titolo}" di ${formattaEuro(spesa.importo_centesimi)}?`
  );
  if (!ok) return;

  nascondiFeedback();
  setLoading(bottone, true, "Eliminazione...");

  try {
    await apiFetch(`/api/spese/${spesa.id}`, { method: "DELETE" });
    mostraFeedback(`Spesa "${spesa.titolo}" eliminata.`, "successo");
    await caricaDatiFinanziari();
  } catch (err) {
    if (err.status === 401) {
      pollingController?.stop();
      await signOut(auth);
      window.location.replace("index.html");
      return;
    }
    mostraFeedback(err.message || "Impossibile eliminare la spesa.");
  } finally {
    setLoading(bottone, false);
  }
}

// ---------- Pop-up: Inserisci Spesa ----------
function popolaSelectMembri(selectEl, uidSelezionato) {
  selectEl.replaceChildren();
  membriCasa.forEach((m) => {
    const opt = document.createElement("option");
    opt.value = m.firebase_uid;
    opt.textContent = `${m.nome} ${m.cognome}`;
    if (m.firebase_uid === uidSelezionato) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

function renderizzaBeneficiari() {
  listaBeneficiari.replaceChildren();

  membriCasa.forEach((m) => {
    const riga = document.createElement("div");
    riga.className = "beneficiario-riga";

    const labelCheck = document.createElement("label");
    labelCheck.className = "beneficiario-check";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "beneficiario-checkbox";
    checkbox.dataset.uid = m.firebase_uid;
    checkbox.checked = true;
    checkbox.addEventListener("change", () => {
      const inputQuota = riga.querySelector(".quota-input");
      if (inputQuota) {
        inputQuota.disabled = !checkbox.checked;
        if (!checkbox.checked) inputQuota.value = "";
      }
      aggiornaIndicatoreQuote();
    });

    const nomeSpan = document.createElement("span");
    nomeSpan.textContent = `${m.nome} ${m.cognome}`;

    labelCheck.appendChild(checkbox);
    labelCheck.appendChild(nomeSpan);

    const previewEqua = document.createElement("span");
    previewEqua.className = "quota-equa-preview";
    previewEqua.dataset.uid = m.firebase_uid;

    const wrapQuota = document.createElement("div");
    wrapQuota.className = "quota-personalizzata-wrap";
    wrapQuota.style.display = "none";

    const inputQuota = document.createElement("input");
    inputQuota.type = "text";
    inputQuota.inputMode = "decimal";
    inputQuota.className = "quota-input";
    inputQuota.dataset.uid = m.firebase_uid;
    inputQuota.placeholder = "0,00";
    inputQuota.addEventListener("input", aggiornaIndicatoreQuote);

    const euroLabel = document.createElement("span");
    euroLabel.textContent = "€";

    wrapQuota.appendChild(inputQuota);
    wrapQuota.appendChild(euroLabel);

    riga.appendChild(labelCheck);
    riga.appendChild(previewEqua);
    riga.appendChild(wrapQuota);
    listaBeneficiari.appendChild(riga);
  });
}

function aggiornaInterfacciaDivisione({ precompilaPersonalizzata = false } = {}) {
  const tipo = tipoDivisioneSelezionato();
  const isPersonalizzata = tipo === "personalizzata";

  const checkboxes = Array.from(listaBeneficiari.querySelectorAll(".beneficiario-checkbox"));
  const uidsSelezionati = checkboxes.filter((cb) => cb.checked).map((cb) => cb.dataset.uid);
  const importoCent = euroInCentesimi(inputSpesaImporto.value);
  const quoteEque = calcolaAnteprimaEqua(importoCent, uidsSelezionati);

  listaBeneficiari.querySelectorAll(".quota-equa-preview").forEach((el) => {
    el.style.display = isPersonalizzata ? "none" : "inline";
  });

  listaBeneficiari.querySelectorAll(".quota-personalizzata-wrap").forEach((el) => {
    el.style.display = isPersonalizzata ? "flex" : "none";
  });

  // Se l'utente passa a "Personalizzata" e i campi sono tutti vuoti, suggerisce la divisione equa
  if (isPersonalizzata && precompilaPersonalizzata && importoCent && importoCent > 0) {
    const inputs = Array.from(listaBeneficiari.querySelectorAll(".quota-input"));
    const tuttiVuoti = inputs.every((inp) => !inp.value.trim());
    if (tuttiVuoti) {
      inputs.forEach((inp) => {
        if (!inp.disabled && quoteEque.has(inp.dataset.uid)) {
          inp.value = centesimiPerInput(quoteEque.get(inp.dataset.uid));
        }
      });
    }
  }

  aggiornaIndicatoreQuote();
}

function aggiornaIndicatoreQuote() {
  const tipo = tipoDivisioneSelezionato();
  const importoCent = euroInCentesimi(inputSpesaImporto.value);
  const checkboxes = Array.from(listaBeneficiari.querySelectorAll(".beneficiario-checkbox"));
  const uidsSelezionati = checkboxes.filter((cb) => cb.checked).map((cb) => cb.dataset.uid);

  if (tipo === "equa") {
    const anteprima = calcolaAnteprimaEqua(importoCent, uidsSelezionati);
    listaBeneficiari.querySelectorAll(".quota-equa-preview").forEach((el) => {
      const uid = el.dataset.uid;
      el.textContent = anteprima.has(uid) ? formattaEuro(anteprima.get(uid)) : "—";
    });
    indicatoreQuote.style.display = "none";
    btnSalvaSpesa.disabled = false;
    return;
  }

  // Modalità personalizzata (RF2.3)
  indicatoreQuote.style.display = "block";

  if (!importoCent || importoCent <= 0) {
    indicatoreQuote.className = "indicatore-quote indicatore-errore";
    indicatoreQuote.textContent = "Inserisci prima un importo totale maggiore di zero.";
    btnSalvaSpesa.disabled = true;
    return;
  }

  if (uidsSelezionati.length === 0) {
    indicatoreQuote.className = "indicatore-quote indicatore-errore";
    indicatoreQuote.textContent = "Seleziona almeno un beneficiario.";
    btnSalvaSpesa.disabled = true;
    return;
  }

  let somma = 0;
  let formatoInvalido = false;

  for (const uid of uidsSelezionati) {
    const inp = listaBeneficiari.querySelector(`.quota-input[data-uid="${uid}"]`);
    const testo = inp ? inp.value.trim() : "";
    if (!testo) continue; // campo vuoto = 0 €
    const cent = euroInCentesimi(testo);
    if (cent === null) {
      formatoInvalido = true;
      break;
    }
    somma += cent;
  }

  if (formatoInvalido) {
    indicatoreQuote.className = "indicatore-quote indicatore-errore";
    indicatoreQuote.textContent = "Formato quota non valido (usa es. 12,50).";
    btnSalvaSpesa.disabled = true;
    return;
  }

  const diff = importoCent - somma;
  if (diff > 0) {
    indicatoreQuote.className = "indicatore-quote indicatore-errore";
    indicatoreQuote.textContent = `Mancano ${formattaEuro(diff)}`;
    btnSalvaSpesa.disabled = true;
  } else if (diff < 0) {
    indicatoreQuote.className = "indicatore-quote indicatore-errore";
    indicatoreQuote.textContent = `Eccedono ${formattaEuro(Math.abs(diff))}`;
    btnSalvaSpesa.disabled = true;
  } else {
    indicatoreQuote.className = "indicatore-quote indicatore-ok";
    indicatoreQuote.textContent = `Totale corretto: ${formattaEuro(somma)}`;
    btnSalvaSpesa.disabled = false;
  }
}

function apriModalSpesa({ titoloPrecompilato = "" } = {}) {
  if (membriCasa.length === 0) {
    mostraFeedback("Attendi il caricamento dei coinquilini prima di inserire una spesa.");
    return;
  }

  nascondiErroreModal(erroreSpesa);
  formSpesa.reset();

  // Nuova chiave univoca generata SOLO all'apertura del pop-up (RNF3.2)
  chiaveRichiestaSpesa = generaChiaveRichiesta();

  inputSpesaTitolo.value = titoloPrecompilato;
  inputSpesaImporto.value = "";
  inputSpesaData.value = dataOggiLocale();
  popolaSelectMembri(selectSpesaPagatore, profiloCorrente?.firebase_uid);
  renderizzaBeneficiari();
  aggiornaInterfacciaDivisione();

  modalSpesa.classList.add("aperto");
  aggiornaStatoBodyModal();
  (titoloPrecompilato ? inputSpesaImporto : inputSpesaTitolo).focus();
}

function chiudiModalSpesa() {
  modalSpesa.classList.remove("aperto");
  chiaveRichiestaSpesa = null;
  nascondiErroreModal(erroreSpesa);
  aggiornaStatoBodyModal();
}

formSpesa.addEventListener("submit", async (e) => {
  e.preventDefault();
  nascondiErroreModal(erroreSpesa);

  const titolo = inputSpesaTitolo.value.trim();
  const importoCentesimi = euroInCentesimi(inputSpesaImporto.value);
  const data = inputSpesaData.value;
  const pagatoreUid = selectSpesaPagatore.value;
  const tipoDivisione = tipoDivisioneSelezionato();

  if (!titolo) {
    mostraErroreModal(erroreSpesa, "Inserisci il titolo della spesa.");
    return;
  }
  if (!importoCentesimi || importoCentesimi <= 0) {
    mostraErroreModal(erroreSpesa, "Inserisci un importo valido maggiore di zero (es. 12,50).");
    return;
  }
  if (!data) {
    mostraErroreModal(erroreSpesa, "Seleziona una data valida.");
    return;
  }
  if (!pagatoreUid) {
    mostraErroreModal(erroreSpesa, "Seleziona chi ha pagato.");
    return;
  }

  const uidsSelezionati = Array.from(
    listaBeneficiari.querySelectorAll(".beneficiario-checkbox:checked")
  ).map((cb) => cb.dataset.uid);

  if (uidsSelezionati.length === 0) {
    mostraErroreModal(erroreSpesa, "Seleziona almeno un beneficiario.");
    return;
  }

  if (!chiaveRichiestaSpesa) {
    chiaveRichiestaSpesa = generaChiaveRichiesta();
  }

  const payload = {
    titolo,
    importo_centesimi: importoCentesimi,
    data,
    pagatore_uid: pagatoreUid,
    tipo_divisione: tipoDivisione,
    chiave_richiesta: chiaveRichiestaSpesa,
  };

  if (tipoDivisione === "equa") {
    payload.beneficiari = uidsSelezionati;
  } else {
    const quote = [];
    let somma = 0;

    for (const uid of uidsSelezionati) {
      const inp = listaBeneficiari.querySelector(`.quota-input[data-uid="${uid}"]`);
      const testo = inp ? inp.value.trim() : "";
      const cent = testo ? euroInCentesimi(testo) : 0;
      if (cent === null) {
        mostraErroreModal(erroreSpesa, "Controlla il formato delle quote personalizzate.");
        return;
      }
      somma += cent;
      quote.push({ utente_uid: uid, quota_centesimi: cent });
    }

    if (somma !== importoCentesimi) {
      mostraErroreModal(erroreSpesa, "La somma delle quote deve essere uguale all'importo totale.");
      return;
    }
    payload.quote = quote;
  }

  setLoading(btnSalvaSpesa, true, "Salvataggio...");

  try {
    await apiFetch("/api/spese", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    chiudiModalSpesa();
    if (window.location.search.includes("titolo=")) {
      window.history.replaceState({}, "", "spese.html");
    }
    mostraFeedback(`Spesa "${titolo}" salvata con successo!`, "successo");
    await caricaDatiFinanziari();
  } catch (err) {
    if (err.status === 401) {
      chiudiModalSpesa();
      pollingController?.stop();
      await signOut(auth);
      window.location.replace("index.html");
      return;
    }
    // Mantiene la stessa chiaveRichiestaSpesa per eventuali ritentativi sicuri
    mostraErroreModal(erroreSpesa, err.message || "Errore durante il salvataggio della spesa.");
  } finally {
    setLoading(btnSalvaSpesa, false);
    if (modalSpesa.classList.contains("aperto")) {
      aggiornaIndicatoreQuote();
    }
  }
});

// ---------- Pop-up: Registra Rimborso ----------
function apriModalRimborso({ daUid = null, aUid = null, importoCentesimi = null } = {}) {
  nascondiErroreModal(erroreRimborso);
  formRimborso.reset();

  if (membriCasa.length < 2) {
    popolaSelectMembri(selectRimborsoDa, profiloCorrente?.firebase_uid);
    popolaSelectMembri(selectRimborsoA, profiloCorrente?.firebase_uid);
    btnSalvaRimborso.disabled = true;
    mostraErroreModal(
      erroreRimborso,
      "Servono almeno 2 coinquilini nell'appartamento per registrare un rimborso."
    );
    modalRimborso.classList.add("aperto");
    aggiornaStatoBodyModal();
    return;
  }

  btnSalvaRimborso.disabled = false;
  chiaveRichiestaRimborso = generaChiaveRichiesta();

  const defaultDa = daUid || profiloCorrente?.firebase_uid || membriCasa[0].firebase_uid;
  const altroMembro = membriCasa.find((m) => m.firebase_uid !== defaultDa);
  const defaultA = aUid && aUid !== defaultDa ? aUid : altroMembro?.firebase_uid;

  popolaSelectMembri(selectRimborsoDa, defaultDa);
  popolaSelectMembri(selectRimborsoA, defaultA);
  inputRimborsoImporto.value =
    importoCentesimi && importoCentesimi > 0 ? centesimiPerInput(importoCentesimi) : "";
  inputRimborsoData.value = dataOggiLocale();

  modalRimborso.classList.add("aperto");
  aggiornaStatoBodyModal();
  inputRimborsoImporto.focus();
}

function chiudiModalRimborso() {
  modalRimborso.classList.remove("aperto");
  chiaveRichiestaRimborso = null;
  nascondiErroreModal(erroreRimborso);
  aggiornaStatoBodyModal();
}

formRimborso.addEventListener("submit", async (e) => {
  e.preventDefault();
  nascondiErroreModal(erroreRimborso);

  const daUid = selectRimborsoDa.value;
  const aUid = selectRimborsoA.value;
  const importoCentesimi = euroInCentesimi(inputRimborsoImporto.value);
  const data = inputRimborsoData.value;

  if (!daUid || !aUid) {
    mostraErroreModal(erroreRimborso, "Seleziona chi paga e chi riceve il rimborso.");
    return;
  }
  if (daUid === aUid) {
    mostraErroreModal(erroreRimborso, "Chi paga e chi riceve devono essere due persone diverse.");
    return;
  }
  if (!importoCentesimi || importoCentesimi <= 0) {
    mostraErroreModal(erroreRimborso, "Inserisci un importo valido maggiore di zero (es. 10,00).");
    return;
  }
  if (!data) {
    mostraErroreModal(erroreRimborso, "Seleziona una data valida.");
    return;
  }

  if (!chiaveRichiestaRimborso) {
    chiaveRichiestaRimborso = generaChiaveRichiesta();
  }

  setLoading(btnSalvaRimborso, true, "Salvataggio...");

  try {
    await apiFetch("/api/rimborsi", {
      method: "POST",
      body: JSON.stringify({
        da_uid: daUid,
        a_uid: aUid,
        importo_centesimi: importoCentesimi,
        data,
        chiave_richiesta: chiaveRichiestaRimborso,
      }),
    });

    chiudiModalRimborso();
    mostraFeedback("Rimborso registrato con successo!", "successo");
    await caricaDatiFinanziari();
  } catch (err) {
    if (err.status === 401) {
      chiudiModalRimborso();
      pollingController?.stop();
      await signOut(auth);
      window.location.replace("index.html");
      return;
    }
    mostraErroreModal(
      erroreRimborso,
      err.message || "Errore durante il salvataggio del rimborso."
    );
  } finally {
    setLoading(btnSalvaRimborso, false);
  }
});

// ---------- Event Listeners ----------
fabNuovaSpesa.addEventListener("click", () => apriModalSpesa());
btnChiudiModalSpesa.addEventListener("click", chiudiModalSpesa);
btnAnnullaSpesa.addEventListener("click", chiudiModalSpesa);
modalSpesa.addEventListener("click", (e) => {
  if (e.target === modalSpesa) chiudiModalSpesa();
});

btnApriRimborso.addEventListener("click", () => apriModalRimborso());
btnChiudiModalRimborso.addEventListener("click", chiudiModalRimborso);
btnAnnullaRimborso.addEventListener("click", chiudiModalRimborso);
modalRimborso.addEventListener("click", (e) => {
  if (e.target === modalRimborso) chiudiModalRimborso();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (modalSpesa.classList.contains("aperto")) chiudiModalSpesa();
    if (modalRimborso.classList.contains("aperto")) chiudiModalRimborso();
  }
});

inputSpesaImporto.addEventListener("input", aggiornaIndicatoreQuote);
contenitoreTipoDivisione.addEventListener("change", () => {
  aggiornaInterfacciaDivisione({ precompilaPersonalizzata: true });
});

btnLogout.addEventListener("click", async () => {
  pollingController?.stop();
  await signOut(auth);
  window.location.replace("index.html");
});

window.addEventListener("beforeunload", () => {
  pollingController?.stop();
});

// ---------- Avvio ----------
async function init() {
  const sessione = await verificaAccesso({ richiediCasa: true });
  if (!sessione) return;

  inizializzaNav("spese");

  if (sessione.errore || !sessione.profilo) {
    salutoUtente.textContent = sessione.user.email || "";
    mostraFeedback(
      sessione.errore?.message || "Server non raggiungibile. Verifica che il back-end sia attivo."
    );
    return;
  }

  profiloCorrente = sessione.profilo;
  salutoUtente.textContent = `Ciao, ${profiloCorrente.nome} ${profiloCorrente.cognome}`;

  await caricaDatiFinanziari();

  // Se l'URL contiene ?titolo=... (usato da Inventario in Settimana 4), apre subito il pop-up precompilato
  const titoloUrl = new URLSearchParams(window.location.search).get("titolo");
  if (titoloUrl && titoloUrl.trim()) {
    apriModalSpesa({ titoloPrecompilato: titoloUrl.trim() });
  }

  pollingController = avviaPolling(() => caricaDatiFinanziari({ silenzioso: true }), 20000);
}

init();