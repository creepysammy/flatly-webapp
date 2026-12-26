// js/profile.js - Controller di profilo.html (Settimana 5)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { inizializzaNav, aggiornaBadgeNav } from "./nav.js";

// Riferimenti DOM
const salutoUtente = document.getElementById("saluto-utente");
const btnLogout = document.getElementById("btn-logout");
const msgFeedback = document.getElementById("msg-feedback");
const sezioneProfilo = document.getElementById("sezione-profilo");

const profiloRuoloBadge = document.getElementById("profilo-ruolo-badge");
const profiloNome = document.getElementById("profilo-nome");
const profiloEmail = document.getElementById("profilo-email");

const casaNome = document.getElementById("casa-nome");
const casaIndirizzo = document.getElementById("casa-indirizzo");
const casaCodiceInvito = document.getElementById("casa-codice-invito");
const btnCopiaCodice = document.getElementById("btn-copia-codice");
const casaCreatoIl = document.getElementById("casa-creato-il");

const boxAdmin = document.getElementById("box-admin");
const notaSoloAdmin = document.getElementById("nota-solo-admin");
const formRinominaCasa = document.getElementById("form-rinomina-casa");
const inputNomeCasa = document.getElementById("input-nome-casa");
const btnRinominaCasa = document.getElementById("btn-rinomina-casa");
const btnRigeneraCodice = document.getElementById("btn-rigenera-codice");

const conteggioMembri = document.getElementById("conteggio-membri");
const listaMembri = document.getElementById("lista-membri");

const conteggioNotifiche = document.getElementById("conteggio-notifiche");
const listaNotifiche = document.getElementById("lista-notifiche");
const notificheVuote = document.getElementById("notifiche-vuote");

let codiceAttuale = "";
let mioUid = null;
let feedbackTimer = null;

function mostraFeedback(testo, tipo = "success") {
  msgFeedback.className = tipo === "error" ? "msg-error" : "msg-success";
  msgFeedback.textContent = testo;
  msgFeedback.style.display = "block";
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    msgFeedback.style.display = "none";
  }, 5000);
}

function formattaData(isoString) {
  if (!isoString) return "n/d";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "n/d";
  return d.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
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

function renderizzaCasa(casa) {
  casaNome.textContent = casa.nome || "Appartamento";
  casaIndirizzo.textContent = casa.indirizzo || "Indirizzo non specificato";
  codiceAttuale = casa.codice_invito || "";
  casaCodiceInvito.textContent = codiceAttuale;
  casaCreatoIl.textContent = formattaData(casa.creato_il);
  inputNomeCasa.value = casa.nome || "";

  const membri = Array.isArray(casa.membri) ? casa.membri : [];
  const miaEmail = (auth.currentUser?.email || "").toLowerCase();
  const uidAttuale = mioUid || auth.currentUser?.uid || null;
  const mioMembro = membri.find(
    (m) =>
      (uidAttuale && (m.utente_uid === uidAttuale || m.firebase_uid === uidAttuale)) ||
      (miaEmail && (m.email || "").toLowerCase() === miaEmail)
  );

  const ruolo =
    casa.ruolo_utente || casa.mio_ruolo || casa.ruolo || mioMembro?.ruolo || "membro";
  const isAdmin = ruolo === "admin";
  profiloRuoloBadge.textContent = isAdmin ? "Amministratore" : "Membro";
  boxAdmin.style.display = isAdmin ? "block" : "none";
  notaSoloAdmin.style.display = isAdmin ? "none" : "block";

  if (mioMembro) {
    const nomeReale = [mioMembro.nome, mioMembro.cognome]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (nomeReale) {
      profiloNome.textContent = nomeReale;
      salutoUtente.textContent = `Ciao, ${nomeReale}`;
    }
  }

  conteggioMembri.textContent =
    membri.length === 1 ? "1 membro" : `${membri.length} membri`;

  listaMembri.innerHTML = "";
  membri.forEach((m) => {
    const li = document.createElement("li");
    li.className = "membro-row";

    const info = document.createElement("div");
    info.className = "membro-info";

    const nomeCompleto = document.createElement("strong");
    nomeCompleto.textContent =
      [m.nome, m.cognome].filter(Boolean).join(" ").trim() || m.email || "Utente";

    const dettagli = document.createElement("span");
    dettagli.className = "meta-text";
    dettagli.textContent = `${m.email || ""}${
      m.entrato_il ? ` · Entrato il ${formattaData(m.entrato_il)}` : ""
    }`;

    info.appendChild(nomeCompleto);
    info.appendChild(dettagli);

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = m.ruolo === "admin" ? "Admin" : "Membro";

    li.appendChild(info);
    li.appendChild(badge);
    listaMembri.appendChild(li);
  });
}

function renderizzaNotifiche(dati) {
  const notifiche = Array.isArray(dati?.notifiche) ? dati.notifiche : [];
  const conteggi = dati?.conteggi || {};
  const totale = Number(conteggi.totale ?? notifiche.length);

  conteggioNotifiche.textContent = String(totale);
  conteggioNotifiche.classList.toggle("non-zero", totale > 0);
  aggiornaBadgeNav(conteggi);

  listaNotifiche.innerHTML = "";
  if (notifiche.length === 0) {
    notificheVuote.style.display = "block";
    return;
  }

  notificheVuote.style.display = "none";

  notifiche.forEach((n) => {
    const li = document.createElement("li");
    const linkValido = normalizzaLinkInterno(n.link);
    const classeTipo = n.urgente
      ? "notifica-urgente"
      : n.tipo === "faccenda_in_scadenza"
      ? "notifica-warning"
      : "notifica-info";
    li.className = `notifica-item ${classeTipo}`;

    const contenitore = linkValido
      ? document.createElement("a")
      : document.createElement("div");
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
    listaNotifiche.appendChild(li);
  });
}

async function caricaDatiProfilo() {
  try {
    const [casa, notifiche] = await Promise.all([
      apiFetch("/api/appartamenti/mio"),
      apiFetch("/api/notifiche"),
    ]);
    renderizzaCasa(casa);
    renderizzaNotifiche(notifiche);
    sezioneProfilo.style.display = "block";
  } catch (err) {
    mostraFeedback(
      err?.message || "Errore durante il caricamento del profilo.",
      "error"
    );
  }
}

async function copiaCodiceInvito() {
  if (!codiceAttuale) return;
  try {
    await navigator.clipboard.writeText(codiceAttuale);
    mostraFeedback("Codice invito copiato negli appunti!", "success");
  } catch {
    mostraFeedback(
      `Copia non riuscita in automatico. Codice invito: ${codiceAttuale}`,
      "error"
    );
  }
}

async function rinominaCasa(e) {
  e.preventDefault();
  const nuovoNome = inputNomeCasa.value.trim();
  if (!nuovoNome) {
    mostraFeedback("Inserisci un nome valido per l'appartamento.", "error");
    return;
  }
  if (nuovoNome.length > 100) {
    mostraFeedback("Il nome dell'appartamento non può superare i 100 caratteri.", "error");
    return;
  }

  btnRinominaCasa.disabled = true;
  btnRinominaCasa.textContent = "Salvataggio...";
  try {
    const aggiornata = await apiFetch("/api/appartamenti/mio", {
      method: "PATCH",
      body: JSON.stringify({ nome: nuovoNome }),
    });
    casaNome.textContent = aggiornata.nome;
    inputNomeCasa.value = aggiornata.nome;
    mostraFeedback(`Appartamento rinominato in "${aggiornata.nome}".`, "success");
  } catch (err) {
    mostraFeedback(
      err?.message || "Impossibile rinominare l'appartamento.",
      "error"
    );
  } finally {
    btnRinominaCasa.disabled = false;
    btnRinominaCasa.textContent = "Salva nome";
  }
}

async function rigeneraCodice() {
  const confermato = window.confirm(
    "Vuoi rigenerare il codice invito? Quello attuale smetterà immediatamente di funzionare."
  );
  if (!confermato) return;

  btnRigeneraCodice.disabled = true;
  btnRigeneraCodice.textContent = "Rigenerazione...";
  try {
    const aggiornata = await apiFetch("/api/appartamenti/mio/rigenera-codice", {
      method: "POST",
    });
    codiceAttuale = aggiornata.codice_invito;
    casaCodiceInvito.textContent = codiceAttuale;
    mostraFeedback(`Nuovo codice invito generato: ${codiceAttuale}`, "success");
  } catch (err) {
    mostraFeedback(
      err?.message || "Impossibile rigenerare il codice invito.",
      "error"
    );
  } finally {
    btnRigeneraCodice.disabled = false;
    btnRigeneraCodice.textContent = "Rigenera codice";
  }
}

function collegaEventi() {
  btnCopiaCodice.addEventListener("click", copiaCodiceInvito);
  formRinominaCasa.addEventListener("submit", rinominaCasa);
  btnRigeneraCodice.addEventListener("click", rigeneraCodice);

  btnLogout.addEventListener("click", async () => {
    try {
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

  inizializzaNav("profilo", { fetchBadge: false });

  const utente = sessione.profilo || sessione.utente || sessione;
  mioUid = utente?.firebase_uid || auth.currentUser?.uid || null;

  const nomeCompleto =
    [utente?.nome, utente?.cognome].filter(Boolean).join(" ").trim() ||
    "Coinquilino";
  profiloNome.textContent = nomeCompleto;
  profiloEmail.textContent = utente?.email || auth.currentUser?.email || "n/d";
  salutoUtente.textContent = `Ciao, ${nomeCompleto}`;

  collegaEventi();
  await caricaDatiProfilo();
}

init();