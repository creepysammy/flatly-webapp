// js/polling.js - Aggiornamento periodico dati condivisi (RNF2.2)

export function avviaPolling(callback, intervalloMs = 20000) {
  let timerId = null;
  let attivo = true;
  let inCorso = false;

  async function esegui() {
    if (!attivo || document.hidden || inCorso) return;
    inCorso = true;
    try {
      await callback();
    } catch (err) {
      console.error("Errore durante l'aggiornamento periodico:", err);
    } finally {
      inCorso = false;
    }
  }

  function pianifica() {
    if (timerId !== null) clearInterval(timerId);
    if (!attivo || document.hidden) return;
    timerId = setInterval(esegui, intervalloMs);
  }

  function gestisciVisibilita() {
    if (!attivo) return;
    if (document.hidden) {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    } else {
      esegui();
      pianifica();
    }
  }

  document.addEventListener("visibilitychange", gestisciVisibilita);
  pianifica();

  return {
    stop() {
      attivo = false;
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
      document.removeEventListener("visibilitychange", gestisciVisibilita);
    },
    refresh() {
      return esegui();
    },
  };
}