import { signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch, setLoading } from "./api.js";
import { verificaAccesso } from "./auth-guard.js";

const salutoUtente = document.getElementById("saluto-utente");
const msgFeedback = document.getElementById("msg-feedback");
const btnLogout = document.getElementById("btn-logout");

const sezioneSetup = document.getElementById("sezione-setup");
const formCreaCasa = document.getElementById("form-crea-casa");
const btnCreaCasa = document.getElementById("btn-crea-casa");
const inputNomeCasa = document.getElementById("nome-casa");
const inputIndirizzoCasa = document.getElementById("indirizzo-casa");

const formEntraCasa = document.getElementById("form-entra-casa");
const btnEntraCasa = document.getElementById("btn-entra-casa");
const inputCodiceInvito = document.getElementById("codice-invito");

function mostraMessaggio(testo, tipo = "errore") {
  msgFeedback.textContent = testo;
  msgFeedback.className = tipo === "successo" ? "msg-success" : "msg-error";
  msgFeedback.style.display = "block";
}

function nascondiMessaggio() {
  msgFeedback.style.display = "none";
  msgFeedback.textContent = "";
}

async function init() {
  const sessione = await verificaAccesso({ richiediCasa: false });
  if (!sessione) return;

  if (sessione.errore || !sessione.profilo) {
    salutoUtente.textContent = sessione.user.email || "";
    mostraMessaggio(
      sessione.errore?.message || "Errore di connessione al server. Verifica che il backend sia attivo."
    );
    return;
  }

  const { profilo } = sessione;

  if (profilo.ha_casa) {
    window.location.replace("dashboard.html");
    return;
  }

  salutoUtente.textContent = `Ciao, ${profilo.nome} ${profilo.cognome}`;
  sezioneSetup.style.display = "block";
}

formCreaCasa.addEventListener("submit", async (e) => {
  e.preventDefault();
  nascondiMessaggio();

  const nome = inputNomeCasa.value.trim();
  const indirizzo = inputIndirizzoCasa.value.trim();

  if (!nome) {
    mostraMessaggio("Inserisci il nome dell'appartamento.");
    return;
  }

  const body = indirizzo ? { nome, indirizzo } : { nome };
  let staReindirizzando = false;
  setLoading(btnCreaCasa, true, "Creazione...");

  try {
    const casaCreata = await apiFetch("/api/appartamenti", {
      method: "POST",
      body: JSON.stringify(body),
    });

    mostraMessaggio(`Appartamento "${casaCreata.nome}" creato con successo!`, "successo");
    staReindirizzando = true;
    window.location.replace("dashboard.html");
  } catch (err) {
    if (err.status === 400) {
      mostraMessaggio("Nome dell'appartamento mancante o non valido.");
    } else if (err.status === 401) {
      staReindirizzando = true;
      await signOut(auth);
      window.location.replace("index.html");
    } else if (err.status === 404) {
      mostraMessaggio("Profilo utente non trovato nel database. Completa la registrazione.");
    } else if (err.status === 409) {
      staReindirizzando = true;
      window.location.replace("dashboard.html");
    } else {
      mostraMessaggio(err.message || "Errore del server durante la creazione dell'appartamento.");
    }
  } finally {
    if (!staReindirizzando) {
      setLoading(btnCreaCasa, false);
    }
  }
});

formEntraCasa.addEventListener("submit", async (e) => {
  e.preventDefault();
  nascondiMessaggio();

  const codiceInvito = inputCodiceInvito.value.trim().toUpperCase();
  if (!codiceInvito) {
    mostraMessaggio("Inserisci un codice invito.");
    return;
  }

  let staReindirizzando = false;
  setLoading(btnEntraCasa, true, "Accesso...");

  try {
    const casa = await apiFetch("/api/appartamenti/entra", {
      method: "POST",
      body: JSON.stringify({ codice_invito: codiceInvito }),
    });

    mostraMessaggio(`Sei entrato in "${casa.nome}"!`, "successo");
    staReindirizzando = true;
    window.location.replace("dashboard.html");
  } catch (err) {
    if (err.status === 400) {
      mostraMessaggio("Codice invito mancante.");
    } else if (err.status === 401) {
      staReindirizzando = true;
      await signOut(auth);
      window.location.replace("index.html");
    } else if (err.status === 404) {
      mostraMessaggio("Codice invito inesistente oppure profilo utente non registrato.");
    } else if (err.status === 409) {
      staReindirizzando = true;
      window.location.replace("dashboard.html");
    } else if (err.status === 429) {
      mostraMessaggio("Troppi tentativi ravvicinati. Attendi qualche minuto prima di riprovare.");
    } else {
      mostraMessaggio(err.message || "Errore del server durante l'accesso all'appartamento.");
    }
  } finally {
    if (!staReindirizzando) {
      setLoading(btnEntraCasa, false);
    }
  }
});

btnLogout.addEventListener("click", async () => {
  await signOut(auth);
  window.location.replace("index.html");
});

init();