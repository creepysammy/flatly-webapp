import { auth } from "./firebase-config.js";
import { apiFetch, setLoading } from "./api.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

// ---------- Tutti i messaggi di errore disponibili ----------

function messaggioErrore(codice) {
  const messaggi = {
    "auth/email-already-in-use": "Esiste già un account con questa email.",
    "auth/invalid-email": "L'email inserita non è valida.",
    "auth/weak-password": "La password deve avere almeno 6 caratteri.",
    "auth/invalid-credential": "Email o password errata.",
    "auth/user-not-found": "Email o password errata.",
    "auth/wrong-password": "Email o password errata.",
    "auth/too-many-requests": "Troppi tentativi. Riprova tra qualche minuto.",
    "auth/network-request-failed": "Errore di rete. Controlla la connessione.",
  };
  return messaggi[codice] || "Si è verificato un errore. Riprova.";
}

function nascondiMessaggi() {
  const errBox = document.getElementById("errore");
  const okBox = document.getElementById("successo");
  if (errBox) errBox.style.display = "none";
  if (okBox) okBox.style.display = "none";
}

// Mostra l'errore in #errore (e nasconde #successo)
function mostraErrore(testo) {
  const okBox = document.getElementById("successo");
  if (okBox) okBox.style.display = "none";

  const errBox = document.getElementById("errore");
  if (errBox) {
    errBox.textContent = testo;
    errBox.style.display = "block";
  } else {
    alert(testo);
  }
}

// Mostra la conferma in #successo (e nasconde #errore)
function mostraSuccesso(testo) {
  const errBox = document.getElementById("errore");
  if (errBox) errBox.style.display = "none";

  const okBox = document.getElementById("successo");
  if (okBox) {
    okBox.textContent = testo;
    okBox.style.display = "block";
  } else {
    alert(testo);
  }
}

// ---------- REGISTRAZIONE ----------

const formRegistrazione = document.getElementById("form-register");

if (formRegistrazione) {
  // Avviso se auth-guard.js ha rimandato qui per profilo mancante su PostgreSQL (404)
  const params = new URLSearchParams(window.location.search);
  if (params.get("profilo") === "mancante") {
    mostraErrore("Profilo non ancora salvato nel database. Completa la registrazione con il server attivo.");
  }

  formRegistrazione.addEventListener("submit", async (e) => {
    e.preventDefault();
    nascondiMessaggi();

    const nome = document.getElementById("nome").value.trim();
    const cognome = document.getElementById("cognome").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const password2 = document.getElementById("confirm-password").value;

    if (!nome || !cognome) {
      mostraErrore("Inserisci nome e cognome.");
      return;
    }
    if (password.length < 6) {
      mostraErrore("La password deve avere almeno 6 caratteri.");
      return;
    }
    if (password !== password2) {
      mostraErrore("Le password non coincidono.");
      return;
    }

    const btnSubmit = formRegistrazione.querySelector('button[type="submit"]');
    let utenteCreato = false;
    let staReindirizzando = false;
    setLoading(btnSubmit, true, "Registrazione...");

    try {
      let credenziali;
      try {
        credenziali = await createUserWithEmailAndPassword(auth, email, password);
      } catch (errore) {
        if (errore.code !== "auth/email-already-in-use") throw errore;
        // Account Firebase rimasto senza profilo: si accede e si completa il salvataggio
        credenziali = await signInWithEmailAndPassword(auth, email, password);
        const giaRegistrato = await apiFetch("/api/me").then(
          () => true,
          (e) => { if (e.status === 404) return false; throw e; }
        );
        if (giaRegistrato) throw errore;
      }
      utenteCreato = true;

      await updateProfile(credenziali.user, {
        displayName: `${nome} ${cognome}`,
      });

      await apiFetch("/api/utenti", {
        method: "POST",
        body: JSON.stringify({
          nome,
          cognome,
          consenso_privacy: true,
        }),
      });

      staReindirizzando = true;
      window.location.replace("setup-casa.html");
    } catch (error) {
      console.error(error);
      if (error.code) {
        mostraErrore(messaggioErrore(error.code));
      } else if (utenteCreato) {
        mostraErrore(
          `Account creato su Firebase, ma salvataggio profilo sul server non riuscito: ${error.message || "riprova quando il back-end è attivo."}`
        );
      } else {
        mostraErrore(error.message || "Si è verificato un errore durante la registrazione.");
      }
    } finally {
      if (!staReindirizzando) {
        setLoading(btnSubmit, false);
      }
    }
  });
}

// ---------- LOGIN ----------

const formLogin = document.getElementById("form-login");

if (formLogin) {
  formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    nascondiMessaggi();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    if (!email || !password) {
      mostraErrore("Inserisci email e password.");
      return;
    }

    const btnSubmit =
      document.getElementById("btn-accedi") ||
      formLogin.querySelector('button[type="submit"]');
    let staReindirizzando = false;
    setLoading(btnSubmit, true, "Accesso...");

    try {
      await signInWithEmailAndPassword(auth, email, password);

      const profilo = await apiFetch("/api/me");
      staReindirizzando = true;
      window.location.replace(profilo.ha_casa ? "dashboard.html" : "setup-casa.html");
    } catch (error) {
      console.error(error);
      if (error.code) {
        mostraErrore(messaggioErrore(error.code));
      } else if (error.status === 404) {
        mostraErrore("Profilo non ancora salvato nel database. Completa la registrazione.");
      } else {
        mostraErrore(error.message || "Errore di connessione al server.");
      }
    } finally {
      if (!staReindirizzando) {
        setLoading(btnSubmit, false);
      }
    }
  });
}

// ---------- PASSWORD DIMENTICATA ----------

const linkReset = document.getElementById("link-reset");

if (linkReset) {
  linkReset.addEventListener("click", async (e) => {
    e.preventDefault();
    nascondiMessaggi();

    const email = document.getElementById("email").value.trim();
    if (!email) {
      mostraErrore("Inserisci prima la tua email nel campo qui sopra.");
      return;
    }

    try {
      await sendPasswordResetEmail(auth, email);
      mostraSuccesso("Email di recupero inviata! Controlla la posta (anche nello spam).");
    } catch (error) {
      console.error(error);
      mostraErrore(messaggioErrore(error.code));
    }
  });
}