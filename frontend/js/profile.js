// js/profile.js - Controller di profilo.html (Settimane 5 e 6)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { inizializzaNav, aggiornaBadgeNav } from "./nav.js";
import {
  aggiornaCampanella,
  ricaricaNotifiche,
  fermaNotifiche,
} from "./notifications.js";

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

const uscitaSaldoInfo = document.getElementById("uscita-saldo-info");
const btnEsciCasa = document.getElementById("btn-esci-casa");
const msgUscita = document.getElementById("msg-uscita");

const btnCancellaAccount = document.getElementById("btn-cancella-account");
const msgCancellazione = document.getElementById("msg-cancellazione");

// Stato
let codiceAttuale = "";
let mioUid = null;
let membriAttuali = [];
let ruoloAttuale = "membro";
let saldiCaricati = false;
let saldiPerUid = new Map();
let feedbackTimer = null;

function mostraFeedback(testo, tipo = "success") {
  msgFeedback.className = tipo === "error" ? "msg-error" : "msg-success";
  msgFeedback.textContent = testo;
  msgFeedback.style.display = "block";
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    msgFeedback.style.display = "none";
  }, 5500);
}

function mostraMessaggioSezione(contenitore, testo, tipo = "error", link = null) {
  contenitore.className = `zona-msg ${
    tipo === "error"
      ? "msg-error"
      : tipo === "info"
      ? "status-info-box"
      : "msg-success"
  }`;
  contenitore.innerHTML = "";

  const span = document.createElement("span");
  span.textContent = testo;
  contenitore.appendChild(span);

  if (link && link.href && link.label) {
    contenitore.appendChild(document.createTextNode(" "));
    const a = document.createElement("a");
    a.href = link.href;
    a.className = "link-inline zona-msg-link";
    a.textContent = link.label;
    contenitore.appendChild(a);
  }

  contenitore.style.display = "block";
}

function nascondiMessaggioSezione(contenitore) {
  contenitore.innerHTML = "";
  contenitore.style.display = "none";
}

function formattaEuro(centesimi, mostraSegno = false) {
  const num = Number(centesimi ?? 0);
  const abs = (Math.abs(num) / 100).toFixed(2).replace(".", ",");
  if (num < 0) return `-${abs} €`;
  if (num > 0 && mostraSegno) return `+${abs} €`;
  return `${abs} €`;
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

function chiaveCancellazione() {
  const uid = mioUid || auth.currentUser?.uid || "anon";
  return `flatly_cancellazione_richiesta_${uid}`;
}

function leggiCancellazioneSalvata() {
  try {
    const raw = localStorage.getItem(chiaveCancellazione());
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function salvaCancellazioneLocale(dati = {}) {
  try {
    localStorage.setItem(
      chiaveCancellazione(),
      JSON.stringify({
        richiesta_il: dati.richiesta_il || new Date().toISOString(),
        stato: dati.stato || "in_attesa",
      })
    );
  } catch {
    // Storage non disponibile o bloccato: il backend protegge comunque con 409
  }
}

function bloccaBottoneCancellazione(messaggio, richiestaIl = null) {
  btnCancellaAccount.disabled = true;
  btnCancellaAccount.textContent = "Richiesta già inviata";
  const dataTxt = richiestaIl ? ` (inviata il ${formattaData(richiestaIl)})` : "";
  mostraMessaggioSezione(
    msgCancellazione,
    `${messaggio}${dataTxt}`,
    "info"
  );
}

function applicaStatoCancellazioneLocale() {
  const salvata = leggiCancellazioneSalvata();
  if (salvata) {
    bloccaBottoneCancellazione(
      "Richiesta inviata: sarà evasa entro 30 giorni.",
      salvata.richiesta_il
    );
  }
}

function aggiornaMappaSaldi(saldiRes) {
  saldiPerUid = new Map();
  if (!saldiRes) {
    saldiCaricati = false;
    return;
  }

  const elenco = Array.isArray(saldiRes?.saldi)
    ? saldiRes.saldi
    : Array.isArray(saldiRes)
    ? saldiRes
    : null;

  if (!elenco) {
    saldiCaricati = false;
    return;
  }

  elenco.forEach((s) => {
    const uid = s?.utente_uid || s?.firebase_uid;
    const val = Number(s?.saldo_centesimi);
    if (uid && Number.isFinite(val)) {
      saldiPerUid.set(uid, Math.trunc(val));
    }
  });
  saldiCaricati = true;
}

function aggiornaRiquadroSaldoUscita(uidAttuale) {
  uscitaSaldoInfo.className = "meta-text";
  if (!saldiCaricati || !uidAttuale || !saldiPerUid.has(uidAttuale)) {
    uscitaSaldoInfo.textContent = "Il saldo viene verificato dal server al momento dell'uscita.";
    return;
  }

  const mioSaldo = saldiPerUid.get(uidAttuale);
  uscitaSaldoInfo.textContent = "Il tuo saldo attuale: ";
  const valSpan = document.createElement("strong");
  valSpan.textContent = formattaEuro(mioSaldo, true);
  if (mioSaldo > 0) valSpan.className = "credito";
  else if (mioSaldo < 0) valSpan.className = "debito";
  uscitaSaldoInfo.appendChild(valSpan);

  if (mioSaldo !== 0) {
    uscitaSaldoInfo.appendChild(document.createTextNode(" · "));
    const linkSpese = document.createElement("a");
    linkSpese.href = "spese.html";
    linkSpese.className = "link-inline";
    linkSpese.textContent = "Salda in Spese";
    uscitaSaldoInfo.appendChild(linkSpese);
  }
}

function renderizzaCasa(casa) {
  casaNome.textContent = casa.nome || "Appartamento";
  casaIndirizzo.textContent = casa.indirizzo || "Indirizzo non specificato";
  codiceAttuale = casa.codice_invito || "";
  casaCodiceInvito.textContent = codiceAttuale;
  casaCreatoIl.textContent = formattaData(casa.creato_il);
  inputNomeCasa.value = casa.nome || "";

  const membri = Array.isArray(casa.membri) ? casa.membri : [];
  membriAttuali = membri;

  const miaEmail = (auth.currentUser?.email || "").toLowerCase();
  const uidAttuale = mioUid || auth.currentUser?.uid || null;
  const mioMembro = membri.find(
    (m) =>
      (uidAttuale && (m.utente_uid === uidAttuale || m.firebase_uid === uidAttuale)) ||
      (miaEmail && (m.email || "").toLowerCase() === miaEmail)
  );

  const mioUidEffettivo =
    mioMembro?.utente_uid || mioMembro?.firebase_uid || uidAttuale;
  if (mioUidEffettivo && !mioUid) {
    mioUid = mioUidEffettivo;
    applicaStatoCancellazioneLocale();
  }

  ruoloAttuale =
    casa.ruolo_utente || casa.mio_ruolo || casa.ruolo || mioMembro?.ruolo || "membro";
  const isAdmin = ruoloAttuale === "admin";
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

  aggiornaRiquadroSaldoUscita(mioUidEffettivo);

  conteggioMembri.textContent =
    membri.length === 1 ? "1 membro" : `${membri.length} membri`;

  listaMembri.innerHTML = "";
  membri.forEach((m) => {
    const uidMembro = m.utente_uid || m.firebase_uid || "";
    const isIo =
      Boolean(mioUidEffettivo && uidMembro === mioUidEffettivo) ||
      Boolean(miaEmail && (m.email || "").toLowerCase() === miaEmail);
    const nomeDisplay =
      [m.nome, m.cognome].filter(Boolean).join(" ").trim() || m.email || "Utente";
    const saldoMembro =
      saldiCaricati && uidMembro && saldiPerUid.has(uidMembro)
        ? saldiPerUid.get(uidMembro)
        : null;

    const li = document.createElement("li");
    li.className = "membro-row";

    const info = document.createElement("div");
    info.className = "membro-info";

    const nomeCompleto = document.createElement("strong");
    nomeCompleto.textContent = isIo ? `${nomeDisplay} (tu)` : nomeDisplay;

    const dettagli = document.createElement("span");
    dettagli.className = "meta-text";
    dettagli.textContent = `${m.email || ""}${
      m.entrato_il ? ` · Entrato il ${formattaData(m.entrato_il)}` : ""
    }`;

    info.appendChild(nomeCompleto);
    info.appendChild(dettagli);

    if (saldoMembro !== null) {
      const saldoEl = document.createElement("span");
      saldoEl.className = "membro-saldo";
      saldoEl.textContent = `Saldo: ${formattaEuro(saldoMembro, true)}`;
      if (saldoMembro > 0) saldoEl.classList.add("credito");
      else if (saldoMembro < 0) saldoEl.classList.add("debito");
      info.appendChild(saldoEl);
    }

    const azioni = document.createElement("div");
    azioni.className = "membro-actions";

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = m.ruolo === "admin" ? "Admin" : "Membro";
    azioni.appendChild(badge);

    // Bottone "Rimuovi": solo per l'Admin, non su se stessi, e solo se saldo === 0
    if (isAdmin && !isIo && uidMembro) {
      if (saldoMembro === 0) {
        const btnRimuovi = document.createElement("button");
        btnRimuovi.type = "button";
        btnRimuovi.className = "btn btn-auto btn-small btn-danger";
        btnRimuovi.textContent = "Rimuovi";
        btnRimuovi.addEventListener("click", () =>
          rimuoviMembro(uidMembro, nomeDisplay, btnRimuovi)
        );
        azioni.appendChild(btnRimuovi);
      } else if (saldoMembro !== null) {
        const nota = document.createElement("span");
        nota.className = "membro-nota-blocco";
        nota.textContent = "Saldo ≠ 0 €";
        nota.title = "Per rimuovere questo coinquilino il suo saldo deve essere 0,00 €.";
        azioni.appendChild(nota);
      }
    }

    li.appendChild(info);
    li.appendChild(azioni);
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
  aggiornaCampanella(notifiche, conteggi);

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
    const [casa, notifiche, saldiRes] = await Promise.all([
      apiFetch("/api/appartamenti/mio"),
      apiFetch("/api/notifiche"),
      apiFetch("/api/saldi").catch(() => null),
    ]);
    aggiornaMappaSaldi(saldiRes);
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

async function rimuoviMembro(uidMembro, nomeDisplay, bottone) {
  const confermato = window.confirm(
    `Vuoi rimuovere "${nomeDisplay}" dall'appartamento?\n\nLe eventuali faccende assegnate a questa persona passeranno automaticamente al coinquilino successivo.`
  );
  if (!confermato) return;

  bottone.disabled = true;
  bottone.textContent = "Un attimo...";
  try {
    const ris = await apiFetch(`/api/membri/${encodeURIComponent(uidMembro)}`, {
      method: "DELETE",
    });

    if (ris?.casa_eliminata) {
      fermaNotifiche();
      window.location.replace("setup-casa.html");
      return;
    }

    const riassegnate = Number(ris?.faccende_riassegnate ?? 0);
    const notaFaccende =
      riassegnate > 0
        ? ` (${riassegnate} ${
            riassegnate === 1 ? "faccenda riassegnata" : "faccende riassegnate"
          }).`
        : "";
    mostraFeedback(
      `${ris?.messaggio || `${nomeDisplay} rimosso dall'appartamento.`}${notaFaccende}`,
      "success"
    );
    await caricaDatiProfilo();
    ricaricaNotifiche();
  } catch (err) {
    bottone.disabled = false;
    bottone.textContent = "Rimuovi";

    if (err?.status === 409) {
      const saldoErr = err?.data?.saldo_centesimi;
      const extraSaldo =
        saldoErr !== undefined && saldoErr !== null
          ? ` (saldo attuale: ${formattaEuro(saldoErr, true)})`
          : "";
      mostraMessaggioSezione(
        msgUscita,
        `Impossibile rimuovere ${nomeDisplay}: il saldo non è zero${extraSaldo}.`,
        "error",
        { href: "spese.html", label: "Vai a Spese e Saldi →" }
      );
      await caricaDatiProfilo();
    } else {
      mostraFeedback(
        err?.message || "Impossibile rimuovere il coinquilino.",
        "error"
      );
    }
  }
}

async function esciDallaCasa() {
  nascondiMessaggioSezione(msgUscita);

  const numeroAdmin = membriAttuali.filter((m) => m.ruolo === "admin").length;
  let testoConferma;
  if (membriAttuali.length <= 1) {
    testoConferma =
      "Sei l'ultimo membro rimasto nell'appartamento.\n\nSe confermi l'uscita, la casa e tutti i suoi dati saranno eliminati definitivamente. Vuoi procedere?";
  } else if (ruoloAttuale === "admin" && numeroAdmin === 1) {
    testoConferma =
      "Sei l'ultimo amministratore dell'appartamento.\n\nUscendo, il ruolo di amministratore passerà al coinquilino entrato per primo e le tue eventuali faccende saranno riassegnate. Vuoi procedere?";
  } else {
    testoConferma =
      "Vuoi uscire davvero dall'appartamento?\n\nLe tue eventuali faccende assegnate passeranno al coinquilino successivo. Potrai rientrare solo con un codice invito valido.";
  }

  if (!window.confirm(testoConferma)) return;

  btnEsciCasa.disabled = true;
  btnEsciCasa.textContent = "Uscita in corso...";

  try {
    const ris = await apiFetch("/api/appartamenti/mio/esci", {
      method: "POST",
    });

    fermaNotifiche();
    mostraMessaggioSezione(
      msgUscita,
      ris?.messaggio || "Sei uscito dall'appartamento con successo.",
      "success"
    );
    setTimeout(() => {
      window.location.replace("setup-casa.html");
    }, 800);
  } catch (err) {
    btnEsciCasa.disabled = false;
    btnEsciCasa.textContent = "Esci dall'Appartamento";

    if (err?.status === 409) {
      const saldoErr = err?.data?.saldo_centesimi;
      const dettaglioSaldo =
        saldoErr !== undefined && saldoErr !== null
          ? ` (Saldo attuale: ${formattaEuro(saldoErr, true)}).`
          : ".";
      mostraMessaggioSezione(
        msgUscita,
        `Impossibile uscire: salda prima i tuoi debiti (o incassa i crediti) con i coinquilini${dettaglioSaldo}`,
        "error",
        { href: "spese.html", label: "Vai a Spese e Saldi →" }
      );
    } else {
      mostraMessaggioSezione(
        msgUscita,
        err?.message || "Errore durante l'uscita dall'appartamento. Riprova.",
        "error"
      );
    }
  }
}

async function richiediCancellazioneAccount() {
  const confermato = window.confirm(
    "Vuoi inviare la richiesta di cancellazione del tuo account?\n\nLa richiesta sarà presa in carico dagli amministratori ed evasa entro 30 giorni. Per completare l'eliminazione dovrai comunque uscire dalla casa con saldo 0,00 €."
  );
  if (!confermato) return;

  btnCancellaAccount.disabled = true;
  btnCancellaAccount.textContent = "Invio in corso...";

  try {
    const ris = await apiFetch("/api/utenti/me/cancellazione", {
      method: "POST",
    });

    salvaCancellazioneLocale({
      richiesta_il: ris?.richiesta_il,
      stato: ris?.stato || "in_attesa",
    });
    bloccaBottoneCancellazione(
      ris?.messaggio || "Richiesta inviata: sarà evasa entro 30 giorni.",
      ris?.richiesta_il
    );
  } catch (err) {
    if (err?.status === 409) {
      salvaCancellazioneLocale({ stato: "in_attesa" });
      bloccaBottoneCancellazione(
        "Richiesta inviata: sarà evasa entro 30 giorni."
      );
    } else {
      btnCancellaAccount.disabled = false;
      btnCancellaAccount.textContent = "Richiedi cancellazione account";
      mostraMessaggioSezione(
        msgCancellazione,
        err?.message || "Impossibile inviare la richiesta. Riprova.",
        "error"
      );
    }
  }
}

function collegaEventi() {
  btnCopiaCodice.addEventListener("click", copiaCodiceInvito);
  formRinominaCasa.addEventListener("submit", rinominaCasa);
  btnRigeneraCodice.addEventListener("click", rigeneraCodice);
  btnEsciCasa.addEventListener("click", esciDallaCasa);
  btnCancellaAccount.addEventListener("click", richiediCancellazioneAccount);

  btnLogout.addEventListener("click", async () => {
    try {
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

  // fetchBadge: false perché caricaDatiProfilo() carica /api/notifiche e aggiorna subito anche la campanella
  inizializzaNav("profilo", { fetchBadge: false });

  const utente = sessione.profilo || sessione.utente || sessione;
  mioUid = utente?.firebase_uid || auth.currentUser?.uid || null;

  const nomeCompleto =
    [utente?.nome, utente?.cognome].filter(Boolean).join(" ").trim() ||
    "Coinquilino";
  profiloNome.textContent = nomeCompleto;
  profiloEmail.textContent = utente?.email || auth.currentUser?.email || "n/d";
  salutoUtente.textContent = `Ciao, ${nomeCompleto}`;

  applicaStatoCancellazioneLocale();
  collegaEventi();
  await caricaDatiProfilo();
}

init();