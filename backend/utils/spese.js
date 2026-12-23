function erroreValidazione(messaggio) {
  const err = new Error(messaggio);
  err.status = 400;
  return err;
}

/**
 * RF2.2 - Divisione equa in centesimi interi.
 * I centesimi di resto vengono assegnati (+1 ciascuno) ai primi beneficiari
 * in ordine alfabetico fisso di UID, così il risultato è sempre deterministico.
 */
function calcolaDivisioneEqua(importoCentesimi, beneficiariUid) {
  if (!Number.isInteger(importoCentesimi) || importoCentesimi <= 0) {
    throw erroreValidazione('L’importo deve essere un numero intero positivo in centesimi.');
  }

  if (!Array.isArray(beneficiariUid) || beneficiariUid.length === 0) {
    throw erroreValidazione('Seleziona almeno un beneficiario per la spesa.');
  }

  // Rimuove spazi e controlla che non ci siano UID vuoti o duplicati
  const uidPuliti = beneficiariUid.map((uid) => (typeof uid === 'string' ? uid.trim() : ''));
  if (uidPuliti.some((uid) => !uid)) {
    throw erroreValidazione('Tutti i beneficiari devono avere un identificativo valido.');
  }

  const unici = new Set(uidPuliti);
  if (unici.size !== uidPuliti.length) {
    throw erroreValidazione('La lista dei beneficiari contiene duplicati.');
  }

  // Ordine fisso deterministico per assegnare gli eventuali centesimi di resto
  const ordinati = [...uidPuliti].sort();
  const numeroBeneficiari = ordinati.length;
  const quotaBase = Math.floor(importoCentesimi / numeroBeneficiari);
  const resto = importoCentesimi % numeroBeneficiari;

  return ordinati.map((utente_uid, indice) => ({
    utente_uid,
    quota_centesimi: quotaBase + (indice < resto ? 1 : 0),
  }));
}

/**
 * RF2.3 - Validazione della divisione personalizzata in centesimi interi.
 * Rifiuta quote negative, non intere, beneficiari duplicati o somme diverse dall'importo.
 */
function validaDivisionePersonalizzata(importoCentesimi, quote) {
  if (!Number.isInteger(importoCentesimi) || importoCentesimi <= 0) {
    throw erroreValidazione('L’importo deve essere un numero intero positivo in centesimi.');
  }

  if (!Array.isArray(quote) || quote.length === 0) {
    throw erroreValidazione('Inserisci le quote per almeno un beneficiario.');
  }

  const visti = new Set();
  const quoteValide = [];
  let somma = 0;

  for (const voce of quote) {
    const uid = typeof voce?.utente_uid === 'string' ? voce.utente_uid.trim() : '';
    const quota = voce?.quota_centesimi;

    if (!uid) {
      throw erroreValidazione('Ogni quota deve indicare un beneficiario valido.');
    }
    if (visti.has(uid)) {
      throw erroreValidazione('La lista delle quote contiene beneficiari duplicati.');
    }
    if (!Number.isInteger(quota) || quota < 0) {
      throw erroreValidazione('Ogni quota deve essere un numero intero maggiore o uguale a zero.');
    }

    visti.add(uid);
    somma += quota;
    quoteValide.push({ utente_uid: uid, quota_centesimi: quota });
  }

  if (somma !== importoCentesimi) {
    throw erroreValidazione(
      `La somma delle quote (${somma}) non corrisponde all’importo totale (${importoCentesimi}).`
    );
  }

  return quoteValide;
}

module.exports = {
  calcolaDivisioneEqua,
  validaDivisionePersonalizzata,
};