// js/inventory.js - Controller di inventario.html (Settimana 4)

import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { avviaPolling } from "./polling.js";
import { inizializzaNav } from "./nav.js";

const STATI_LABEL = {
  disponibile: "Disponibile",
  in_esaurimento: "In esaurimento",
  esaurito: "Esaurito",
};

const STATI_ORDINE = ["disponibile", "in_esaurimento", "esaurito"];

// Riferimenti DOM
const salutoUtente = document.getElementById("saluto-utente");
const btnLogout = document.getElementById("btn-logout");
const msgFeedback = document.getElementById("msg-feedback");
const ultimoAggiornamento = document.getElementById("ultimo-aggiornamento");

const tabTutti = document.getElementById("tab-tutti");
const tabDaComprare = document.getElementById("tab-da-comprare");
const badgeDaComprare = document.getElementById("badge-da-comprare");
const barraFiltriStato = document.getElementById("barra-filtri-stato");
const titoloLista = document.getElementById("titolo-lista-inventario");
const conteggioProdotti = document.getElementById("conteggio-prodotti");
const listaProdotti = document.getElementById("lista-prodotti");
const statoVuoto = document.getElementById("stato-vuoto");

const btnApriProdotto = document.getElementById("btn-apri-prodotto");
const modalProdotto = document.getElementById("modal-prodotto");
const modalTitolo = document.getElementById("modal-prodotto-titolo");
const btnChiudiProdotto = document.getElementById("btn-chiudi-prodotto");
const formProdotto = document.getElementById("form-prodotto");
const inputNome = document.getElementById("input-nome-prodotto");
const selectStato = document.getElementById("select-stato-prodotto");
const erroreProdotto = document.getElementById("errore-prodotto");
const btnAnnullaProdotto = document.getElementById("btn-annulla-prodotto");
const btnSalvaProdotto = document.getElementById("btn-salva-prodotto");

// Stato della schermata
let tabAttiva = "tutti"; // "tutti" | "da_comprare"
let filtroStato = ""; // "" | "disponibile" | "in_esaurimento" | "esaurito"
let prodottoInModificaId = null;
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

function mostraErroreModale(testo) {
  erroreProdotto.textContent = testo;
  erroreProdotto.style.display = "block";
}

function nascondiErroreModale() {
  erroreProdotto.textContent = "";
  erroreProdotto.style.display = "none";
}

function formattaOra(date = new Date()) {
  return date.toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formattaData(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function estraiMessaggioErrore(err, fallback) {
  if (!err) return fallback;
  return err.message || fallback;
}

function aggiornaControlliVista() {
  const isDaComprare = tabAttiva === "da_comprare";
  tabTutti.classList.toggle("attiva", !isDaComprare);
  tabTutti.setAttribute("aria-selected", String(!isDaComprare));
  tabDaComprare.classList.toggle("attiva", isDaComprare);
  tabDaComprare.setAttribute("aria-selected", String(isDaComprare));

  barraFiltriStato.style.display = isDaComprare ? "none" : "flex";
  titoloLista.textContent = isDaComprare ? "Lista Da Comprare" : "Scorte della casa";

  barraFiltriStato.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.classList.toggle("attiva", chip.dataset.stato === filtroStato);
  });
}

async function caricaInventario() {
  try {
    let endpoint = "/api/inventario";
    if (tabAttiva === "da_comprare") {
      endpoint = "/api/inventario?stato=esaurito";
    } else if (filtroStato) {
      endpoint = `/api/inventario?stato=${encodeURIComponent(filtroStato)}`;
    }

    const dati = await apiFetch(endpoint);
    const prodotti = Array.isArray(dati?.prodotti) ? dati.prodotti : [];
    const daComprareCount = Number(dati?.da_comprare_count ?? 0);

    badgeDaComprare.textContent = String(daComprareCount);
    badgeDaComprare.classList.toggle("non-zero", daComprareCount > 0);
    renderizzaProdotti(prodotti);
    ultimoAggiornamento.textContent = `Aggiornato alle ${formattaOra()} (auto ogni 20s)`;
  } catch (err) {
    mostraFeedback(
      estraiMessaggioErrore(err, "Errore durante il caricamento dell'inventario."),
      "error"
    );
  }
}

function renderizzaProdotti(prodotti) {
  listaProdotti.innerHTML = "";
  const n = prodotti.length;
  conteggioProdotti.textContent = n === 1 ? "1 prodotto" : `${n} prodotti`;

  if (n === 0) {
    statoVuoto.style.display = "block";
    if (tabAttiva === "da_comprare") {
      statoVuoto.textContent = "Nessun prodotto da comprare al momento.";
    } else if (filtroStato) {
      statoVuoto.textContent = `Nessun prodotto con stato "${STATI_LABEL[filtroStato]}".`;
    } else {
      statoVuoto.textContent = "L'inventario è vuoto. Tocca + per aggiungere il primo prodotto.";
    }
    return;
  }

  statoVuoto.style.display = "none";

  prodotti.forEach((prodotto) => {
    const li = document.createElement("li");
    li.className = "voce-card";

    const top = document.createElement("div");
    top.className = "voce-top";

    const info = document.createElement("div");
    const titolo = document.createElement("div");
    titolo.className = "voce-titolo";
    titolo.textContent = prodotto.nome_prodotto;

    const meta = document.createElement("div");
    meta.className = "voce-meta";
    const dataAgg = formattaData(prodotto.aggiornato_il || prodotto.creato_il);
    meta.textContent = dataAgg ? `Aggiornato il ${dataAgg}` : "";

    info.appendChild(titolo);
    if (dataAgg) info.appendChild(meta);

    const pill = document.createElement("span");
    pill.className = `status-pill status-${prodotto.stato}`;
    pill.textContent = STATI_LABEL[prodotto.stato] || prodotto.stato;

    top.appendChild(info);
    top.appendChild(pill);
    li.appendChild(top);

    // Azioni specifiche in base alla tab
    if (tabAttiva === "da_comprare") {
      const azioni = document.createElement("div");
      azioni.className = "voce-actions-row";

      const btnAcquistatoSpesa = document.createElement("button");
      btnAcquistatoSpesa.type = "button";
      btnAcquistatoSpesa.className = "btn btn-small";
      btnAcquistatoSpesa.textContent = "Acquistato (+ spesa)";
      btnAcquistatoSpesa.addEventListener("click", () =>
        ripristinaProdotto(prodotto, true, btnAcquistatoSpesa)
      );

      const btnSoloRipristina = document.createElement("button");
      btnSoloRipristina.type = "button";
      btnSoloRipristina.className = "btn btn-small btn-secondary";
      btnSoloRipristina.textContent = "Solo ripristina";
      btnSoloRipristina.addEventListener("click", () =>
        ripristinaProdotto(prodotto, false, btnSoloRipristina)
      );

      azioni.appendChild(btnAcquistatoSpesa);
      azioni.appendChild(btnSoloRipristina);
      li.appendChild(azioni);
    } else {
      // Cambio stato rapido con un tocco (PATCH /api/inventario/:id/stato)
      const barraStati = document.createElement("div");
      barraStati.className = "quick-status-group";

      STATI_ORDINE.forEach((stato) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `quick-status-btn status-btn-${stato}`;
        btn.textContent = STATI_LABEL[stato];
        if (prodotto.stato === stato) {
          btn.classList.add("attiva");
          btn.disabled = true;
        } else {
          btn.addEventListener("click", () => cambiaStatoRapido(prodotto, stato, btn));
        }
        barraStati.appendChild(btn);
      });
      li.appendChild(barraStati);
    }

    // Footer: Modifica ed Elimina
    const footer = document.createElement("div");
    footer.className = "voce-footer";

    const btnModifica = document.createElement("button");
    btnModifica.type = "button";
    btnModifica.className = "btn btn-small btn-secondary";
    btnModifica.textContent = "Modifica";
    btnModifica.addEventListener("click", () => apriModaleModifica(prodotto));

    const btnElimina = document.createElement("button");
    btnElimina.type = "button";
    btnElimina.className = "btn btn-small btn-danger";
    btnElimina.textContent = "Elimina";
    btnElimina.addEventListener("click", () => eliminaProdotto(prodotto, btnElimina));

    footer.appendChild(btnModifica);
    footer.appendChild(btnElimina);
    li.appendChild(footer);

    listaProdotti.appendChild(li);
  });
}

async function cambiaStatoRapido(prodotto, nuovoStato, bottone) {
  bottone.disabled = true;
  try {
    await apiFetch(`/api/inventario/${prodotto.id}/stato`, {
      method: "PATCH",
      body: JSON.stringify({ stato: nuovoStato }),
    });
    mostraFeedback(
      `"${prodotto.nome_prodotto}" segnato come ${STATI_LABEL[nuovoStato]}.`,
      "success"
    );
    await caricaInventario();
  } catch (err) {
    bottone.disabled = false;
    mostraFeedback(
      estraiMessaggioErrore(err, "Impossibile aggiornare lo stato del prodotto."),
      "error"
    );
  }
}

async function ripristinaProdotto(prodotto, apriSpese, bottone) {
  const testoOriginale = bottone.textContent;
  bottone.disabled = true;
  bottone.textContent = "Salvataggio...";
  try {
    await apiFetch(`/api/inventario/${prodotto.id}/ripristina`, {
      method: "POST",
    });

    if (apriSpese) {
      const titoloCodificato = encodeURIComponent(prodotto.nome_prodotto);
      window.location.href = `spese.html?titolo=${titoloCodificato}`;
      return;
    }

    mostraFeedback(`"${prodotto.nome_prodotto}" ripristinato come Disponibile.`, "success");
    await caricaInventario();
  } catch (err) {
    bottone.disabled = false;
    bottone.textContent = testoOriginale;
    mostraFeedback(
      estraiMessaggioErrore(err, "Errore durante il ripristino del prodotto."),
      "error"
    );
  }
}

async function eliminaProdotto(prodotto, bottone) {
  const confermato = window.confirm(
    `Vuoi eliminare definitivamente "${prodotto.nome_prodotto}" dall'inventario?`
  );
  if (!confermato) return;

  bottone.disabled = true;
  try {
    await apiFetch(`/api/inventario/${prodotto.id}`, {
      method: "DELETE",
    });
    mostraFeedback(`"${prodotto.nome_prodotto}" eliminato.`, "success");
    await caricaInventario();
  } catch (err) {
    bottone.disabled = false;
    mostraFeedback(
      estraiMessaggioErrore(err, "Impossibile eliminare il prodotto."),
      "error"
    );
  }
}

function apriModaleNuovo() {
  prodottoInModificaId = null;
  modalTitolo.textContent = "Nuovo prodotto";
  inputNome.value = "";
  selectStato.value = tabAttiva === "da_comprare" ? "esaurito" : "disponibile";
  btnSalvaProdotto.textContent = "Salva";
  nascondiErroreModale();
  modalProdotto.classList.add("aperto");
  document.body.classList.add("modal-open");
  inputNome.focus();
}

function apriModaleModifica(prodotto) {
  prodottoInModificaId = prodotto.id;
  modalTitolo.textContent = "Modifica prodotto";
  inputNome.value = prodotto.nome_prodotto;
  selectStato.value = prodotto.stato;
  btnSalvaProdotto.textContent = "Aggiorna";
  nascondiErroreModale();
  modalProdotto.classList.add("aperto");
  document.body.classList.add("modal-open");
  inputNome.focus();
}

function chiudiModale() {
  modalProdotto.classList.remove("aperto");
  document.body.classList.remove("modal-open");
  prodottoInModificaId = null;
  nascondiErroreModale();
}

async function salvaProdotto(e) {
  e.preventDefault();
  nascondiErroreModale();

  const nome = inputNome.value.trim();
  const stato = selectStato.value;

  if (!nome) {
    mostraErroreModale("Inserisci il nome del prodotto.");
    return;
  }
  if (nome.length > 150) {
    mostraErroreModale("Il nome del prodotto non può superare i 150 caratteri.");
    return;
  }

  btnSalvaProdotto.disabled = true;
  const testoOriginale = btnSalvaProdotto.textContent;
  btnSalvaProdotto.textContent = "Salvataggio...";

  try {
    if (prodottoInModificaId === null) {
      await apiFetch("/api/inventario", {
        method: "POST",
        body: JSON.stringify({ nome_prodotto: nome, stato }),
      });
      chiudiModale();
      mostraFeedback(`"${nome}" aggiunto all'inventario.`, "success");
    } else {
      await apiFetch(`/api/inventario/${prodottoInModificaId}`, {
        method: "PUT",
        body: JSON.stringify({ nome_prodotto: nome, stato }),
      });
      chiudiModale();
      mostraFeedback(`"${nome}" aggiornato con successo.`, "success");
    }
    await caricaInventario();
  } catch (err) {
    if (err?.status === 409) {
      mostraErroreModale("Esiste già un prodotto con questo nome nell'inventario della casa.");
    } else {
      mostraErroreModale(estraiMessaggioErrore(err, "Errore durante il salvataggio."));
    }
  } finally {
    btnSalvaProdotto.disabled = false;
    btnSalvaProdotto.textContent = testoOriginale;
  }
}

function collegaEventi() {
  tabTutti.addEventListener("click", () => {
    if (tabAttiva === "tutti") return;
    tabAttiva = "tutti";
    aggiornaControlliVista();
    caricaInventario();
  });

  tabDaComprare.addEventListener("click", () => {
    if (tabAttiva === "da_comprare") return;
    tabAttiva = "da_comprare";
    aggiornaControlliVista();
    caricaInventario();
  });

  barraFiltriStato.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      filtroStato = chip.dataset.stato || "";
      aggiornaControlliVista();
      caricaInventario();
    });
  });

  btnApriProdotto.addEventListener("click", apriModaleNuovo);
  btnChiudiProdotto.addEventListener("click", chiudiModale);
  btnAnnullaProdotto.addEventListener("click", chiudiModale);
  formProdotto.addEventListener("submit", salvaProdotto);

  modalProdotto.addEventListener("click", (e) => {
    if (e.target === modalProdotto) chiudiModale();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalProdotto.classList.contains("aperto")) {
      chiudiModale();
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

  inizializzaNav("inventario");

  const utente = sessione.profilo || sessione.utente || sessione;
  const nome = [utente?.nome, utente?.cognome].filter(Boolean).join(" ").trim()
    || utente?.email
    || "coinquilino";
  salutoUtente.textContent = `Ciao, ${nome}`;

  collegaEventi();
  aggiornaControlliVista();
  await caricaInventario();

  pollingController = avviaPolling(caricaInventario, 20000);
}

init();