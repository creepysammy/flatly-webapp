import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { apiFetch } from "./api.js";

/**
 * Protegge una pagina verificando autenticazione Firebase e profilo su PostgreSQL.
 * @param {Object} options
 * @param {boolean} options.richiediCasa - Se true, reindirizza a setup-casa.html se ha_casa === false.
 * @returns {Promise<{ user: import("firebase/auth").User, profilo: Object } | null>}
 */
export function verificaAccesso({ richiediCasa = false } = {}) {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();

      if (!user) {
        window.location.replace("index.html");
        resolve(null);
        return;
      }

      try {
        const profilo = await apiFetch("/api/me");

        if (richiediCasa && !profilo.ha_casa) {
          window.location.replace("setup-casa.html");
          resolve(null);
          return;
        }

        resolve({ user, profilo });
      } catch (err) {
        if (err.status === 401) {
          await signOut(auth);
          window.location.replace("index.html");
          resolve(null);
          return;
        }

        if (err.status === 404) {
          // Utente presente su Firebase ma profilo non ancora salvato su PostgreSQL
          window.location.replace("register.html?profilo=mancante");
          resolve(null);
          return;
        }

        // Errore di rete o 500: lascia gestire il messaggio alla pagina chiamante
        resolve({ user, profilo: null, errore: err });
      }
    });
  });
}