const RICORRENZE_VALIDE = new Set(['giornaliera', 'settimanale', 'mensile']);

/**
 * RF3.2 / RF3.3 - Calcola la nuova data di scadenza a partire dalla data di riferimento:
 * - giornaliera: +1 giorno
 * - settimanale: +7 giorni
 * - mensile: +1 mese di calendario (gestendo i fine mese, es. 31 gennaio -> 28/29 febbraio)
 */
function calcolaNuovaScadenza(dataBase, ricorrenza) {
  if (!RICORRENZE_VALIDE.has(ricorrenza)) {
    const err = new Error('Ricorrenza non valida. Usa: giornaliera, settimanale o mensile.');
    err.status = 400;
    throw err;
  }

  const base = dataBase instanceof Date ? new Date(dataBase.getTime()) : new Date(dataBase);
  if (Number.isNaN(base.getTime())) {
    const err = new Error('Data di riferimento non valida.');
    err.status = 400;
    throw err;
  }

  if (ricorrenza === 'giornaliera') {
    base.setUTCDate(base.getUTCDate() + 1);
    return base;
  }

  if (ricorrenza === 'settimanale') {
    base.setUTCDate(base.getUTCDate() + 7);
    return base;
  }

  // Ricorrenza mensile (+1 mese di calendario senza sforare nel mese successivo)
  const anno = base.getUTCFullYear();
  const mese = base.getUTCMonth();
  const giornoOriginale = base.getUTCDate();
  const ore = base.getUTCHours();
  const minuti = base.getUTCMinutes();
  const secondi = base.getUTCSeconds();
  const millisecondi = base.getUTCMilliseconds();

  const meseTarget = mese + 1;
  const ultimoGiornoMeseTarget = new Date(Date.UTC(anno, meseTarget + 1, 0)).getUTCDate();
  const giornoFinale = Math.min(giornoOriginale, ultimoGiornoMeseTarget);

  return new Date(Date.UTC(anno, meseTarget, giornoFinale, ore, minuti, secondi, millisecondi));
}

/**
 * RF3.2 - Turnazione sequenziale tra i membri attivi (già ordinati per data di ingresso).
 * Ritorna il membro successivo, ricominciando dal primo dopo l'ultimo.
 */
function calcolaProssimoAssegnatario(membriOrdinatiUid, assegnatarioAttualeUid) {
  if (!Array.isArray(membriOrdinatiUid) || membriOrdinatiUid.length === 0) {
    throw new Error('Nessun membro disponibile per la turnazione.');
  }

  const indiceAttuale = membriOrdinatiUid.indexOf(assegnatarioAttualeUid);
  if (indiceAttuale === -1) {
    return membriOrdinatiUid[0];
  }

  const prossimoIndice = (indiceAttuale + 1) % membriOrdinatiUid.length;
  return membriOrdinatiUid[prossimoIndice];
}

module.exports = {
  RICORRENZE_VALIDE,
  calcolaNuovaScadenza,
  calcolaProssimoAssegnatario,
};
