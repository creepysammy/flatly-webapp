import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";
import { inizializzaNav } from "./nav.js";

const titoloCasa = document.getElementById("titolo-casa");
const salutoUtente = document.getElementById("saluto-utente");
const btnLogout = document.getElementById("btn-logout");
const msgFeedback = document.getElementById("msg-feedback");

const sezioneDashboard = document.getElementById("sezione-dashboard");
const infoIndirizzo = document.getElementById("info-indirizzo");
const infoCodiceInvito = document.getElementById("info-codice-invito");
const btnCopiaCodice = document.getElementById("btn-copia-codice");
const infoRuolo = document.getElementById("info-ruolo");
const infoCreatoIl = document.getElementById("info-creato-il");
const conteggioMembri = document.getElementById("conteggio-membri");
const listaMembri = document.getElementById("lista-membri");

function mostraMessaggio(testo, tipo = "errore") {
  msgFeedback.textContent = testo;
  msgFeedback.className = tipo === "successo" ? "msg-success" : "msg-error";
  msgFeedback.style.display = "block";
}

function formattaData(dataIso) {
  if (!dataIso) return "data non disponibile";
  const data = new Date(dataIso);
  if (Number.isNaN(data.getTime())) return "data non disponibile";
  return data.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function renderizzaDashboard(casa) {
  titoloCasa.textContent = casa.nome;
  infoIndirizzo.textContent = casa.indirizzo || "Nessun indirizzo specificato";
  infoCodiceInvito.textContent = casa.codice_invito;
  infoRuolo.textContent = casa.ruolo_utente || "membro";
  infoCreatoIl.textContent = formattaData(casa.creato_il);

  const membri = Array.isArray(casa.membri) ? casa.membri : [];
  conteggioMembri.textContent =
    membri.length === 1 ? "1 membro" : `${membri.length} membri`;

  listaMembri.replaceChildren();

  membri.forEach((m) => {
    const li = document.createElement("li");
    li.style.padding = "0.7rem 0";
    li.style.borderBottom = "1px solid currentColor";

    const intestazione = document.createElement("div");
    const nomeCompleto = document.createElement("strong");
    nomeCompleto.textContent = `${m.nome} ${m.cognome}`;

    const ruolo = document.createElement("span");
    ruolo.style.marginLeft = "0.5rem";
    ruolo.style.fontSize = "0.85rem";
    ruolo.style.opacity = "0.8";
    ruolo.textContent = `(${m.ruolo})`;

    intestazione.appendChild(nomeCompleto);
    intestazione.appendChild(ruolo);

    const dettagli = document.createElement("div");
    dettagli.style.fontSize = "0.9rem";
    dettagli.style.opacity = "0.85";
    dettagli.textContent = `${m.email} · Entrato il ${formattaData(m.entrato_il)}`;

    li.appendChild(intestazione);
    li.appendChild(dettagli);
    listaMembri.appendChild(li);
  });

  sezioneDashboard.style.display = "block";
}

async function init() {
  // richiediCasa: true manda a setup-casa.html chi non ha ancora un appartamento
  const sessione = await verificaAccesso({ richiediCasa: true });
  if (!sessione) return;
  inizializzaNav("dashboard");
  
  if (sessione.errore || !sessione.profilo) {
    salutoUtente.textContent = sessione.user.email || "";
    mostraMessaggio(
      sessione.errore?.message || "Impossibile collegarsi al server. Verifica che il back-end sia attivo."
    );
    return;
  }

  const { profilo } = sessione;
  salutoUtente.textContent = `Ciao, ${profilo.nome} ${profilo.cognome}`;

  try {
    const casa = await apiFetch("/api/appartamenti/mio");
    renderizzaDashboard(casa);
  } catch (err) {
    if (err.status === 403) {
      window.location.replace("setup-casa.html");
      return;
    }
    if (err.status === 401) {
      await signOut(auth);
      window.location.replace("index.html");
      return;
    }
    mostraMessaggio(err.message || "Errore nel caricamento dei dati dell'appartamento.");
  }
}

btnCopiaCodice.addEventListener("click", async () => {
  const codice = infoCodiceInvito.textContent;
  if (!codice) return;

  try {
    await navigator.clipboard.writeText(codice);
    mostraMessaggio("Codice invito copiato negli appunti!", "successo");
  } catch {
    mostraMessaggio("Copia non riuscita: seleziona il codice manualmente.");
  }
});

btnLogout.addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("index.html");
});

init();