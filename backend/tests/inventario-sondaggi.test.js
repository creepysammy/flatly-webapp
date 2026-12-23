const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const pool = require('../db/pool');

// Simula solo il middleware del token Firebase nei test (lascia reali appartenenza e PostgreSQL)
const authPath = require.resolve('../middleware/verificaToken');
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: (req, res, next) => {
    const uid = req.headers['x-test-uid'];
    if (!uid) {
      return res.status(401).json({ errore: 'Token mancante o non valido.' });
    }
    req.user = { uid };
    next();
  },
};

const inventarioRoutes = require('../routes/inventario');
const sondaggiRoutes = require('../routes/sondaggi');

describe('API Inventario e Sondaggi (Settimana 4)', () => {
  const suffisso = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const u1 = `test_s4_u1_${suffisso}`;
  const u2 = `test_s4_u2_${suffisso}`;
  const uEsterno = `test_s4_ext_${suffisso}`;
  const codiceCasaA = `A${String(Date.now()).slice(-6)}`;
  const codiceCasaB = `B${String(Date.now()).slice(-6)}`;

  let casaAId = null;
  let casaBId = null;
  let server = null;
  let baseUrl = '';

  const scadenzaFutura = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();

  before(async () => {
    // Crea 3 utenti di test: u1 e u2 in Casa A, uEsterno in Casa B
    for (const [uid, nome] of [
      [u1, 'Mario'],
      [u2, 'Luca'],
      [uEsterno, 'Esterno'],
    ]) {
      await pool.query(
        `INSERT INTO utenti (firebase_uid, nome, cognome, email, consenso_privacy_il)
         VALUES ($1, $2, 'Test', $3, NOW())`,
        [uid, nome, `${uid}@test.flatly.local`]
      );
    }

    const resA = await pool.query(
      `INSERT INTO appartamenti (nome, codice_invito, creato_da)
       VALUES ('Casa Test A', $1, $2)
       RETURNING id`,
      [codiceCasaA, u1]
    );
    casaAId = resA.rows[0].id;

    const resB = await pool.query(
      `INSERT INTO appartamenti (nome, codice_invito, creato_da)
       VALUES ('Casa Test B', $1, $2)
       RETURNING id`,
      [codiceCasaB, uEsterno]
    );
    casaBId = resB.rows[0].id;

    await pool.query(
      `INSERT INTO membri_appartamento (appartamento_id, utente_uid, ruolo)
       VALUES ($1, $2, 'admin'), ($1, $3, 'membro'), ($4, $5, 'admin')`,
      [casaAId, u1, u2, casaBId, uEsterno]
    );

    const app = express();
    app.use(express.json());
    app.use('/api', inventarioRoutes);
    app.use('/api', sondaggiRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (casaAId) {
      await pool.query('DELETE FROM appartamenti WHERE id = $1', [casaAId]);
    }
    if (casaBId) {
      await pool.query('DELETE FROM appartamenti WHERE id = $1', [casaBId]);
    }
    await pool.query('DELETE FROM utenti WHERE firebase_uid = ANY($1)', [[u1, u2, uEsterno]]);
    await pool.end();
  });

  // --- TEST INVENTARIO ---

  it('Inventario: rifiuta nomi vuoti e duplicati case-insensitive, gestisce stati e ripristino', async () => {
    // Nome vuoto -> 400
    const vuotoRes = await fetch(`${baseUrl}/api/inventario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ nome_prodotto: '   ' }),
    });
    assert.equal(vuotoRes.status, 400);

    // Creazione valida -> 201
    const creaRes = await fetch(`${baseUrl}/api/inventario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ nome_prodotto: 'Carta Igienica' }),
    });
    assert.equal(creaRes.status, 201);
    const prodotto = await creaRes.json();
    assert.equal(prodotto.stato, 'disponibile');

    // Duplicato case-insensitive nella stessa casa -> 409
    const dupRes = await fetch(`${baseUrl}/api/inventario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ nome_prodotto: 'carta igienica' }),
    });
    assert.equal(dupRes.status, 409);

    // Cambio stato a esaurito -> compare nei "Da Comprare"
    const statoRes = await fetch(`${baseUrl}/api/inventario/${prodotto.id}/stato`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ stato: 'esaurito' }),
    });
    assert.equal(statoRes.status, 200);

    const daComprareRes = await fetch(`${baseUrl}/api/inventario?stato=esaurito`, {
      headers: { 'x-test-uid': u1 },
    });
    assert.equal(daComprareRes.status, 200);
    const daComprare = await daComprareRes.json();
    assert.equal(daComprare.da_comprare_count, 1);
    assert.equal(daComprare.prodotti[0].id, prodotto.id);

    // Utente di un'altra casa riceve 403 su modifica stato e cancellazione
    const extPatch = await fetch(`${baseUrl}/api/inventario/${prodotto.id}/stato`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uEsterno },
      body: JSON.stringify({ stato: 'disponibile' }),
    });
    assert.equal(extPatch.status, 403);

    const extDel = await fetch(`${baseUrl}/api/inventario/${prodotto.id}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uEsterno },
    });
    assert.equal(extDel.status, 403);

    // Ripristino come acquistato -> torna disponibile
    const ripRes = await fetch(`${baseUrl}/api/inventario/${prodotto.id}/ripristina`, {
      method: 'POST',
      headers: { 'x-test-uid': u1 },
    });
    assert.equal(ripRes.status, 200);
    const ripristinato = await ripRes.json();
    assert.equal(ripristinato.stato, 'disponibile');
  });

  // --- TEST SONDAGGI ---

  it('Sondaggi: chiusura automatica quando hanno votato tutti i membri con vincitore chiaro', async () => {
    const creaRes = await fetch(`${baseUrl}/api/sondaggi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        domanda: 'Che film vediamo stasera?',
        opzioni: ['Interstellar', 'Inception'],
        scade_il: scadenzaFutura(),
      }),
    });
    assert.equal(creaRes.status, 201);
    const sondaggio = await creaRes.json();
    assert.equal(sondaggio.stato, 'attivo');

    const opzioneVincente = sondaggio.opzioni[0];

    // Vota u1 -> il sondaggio resta attivo (manca u2)
    const voto1Res = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        opzione_id: opzioneVincente.id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(voto1Res.status, 201);
    const dopoVoto1 = await voto1Res.json();
    assert.equal(dopoVoto1.stato, 'attivo');

    // Vota u2 -> hanno votato tutti i membri di Casa A -> si chiude subito
    const voto2Res = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({
        opzione_id: opzioneVincente.id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(voto2Res.status, 201);
    const dopoVoto2 = await voto2Res.json();
    assert.equal(dopoVoto2.stato, 'chiuso');
    assert.ok(dopoVoto2.chiuso_il);
    assert.equal(dopoVoto2.esito.tipo, 'vincitore');
    assert.equal(dopoVoto2.esito.opzioni_vincenti[0].id, opzioneVincente.id);
    assert.equal(dopoVoto2.esito.max_voti, 2);
  });

  it('Sondaggi: secondo voto rifiutato (409) ma stesso invio con uguale chiave_richiesta è idempotente (200)', async () => {
    const creaRes = await fetch(`${baseUrl}/api/sondaggi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        domanda: 'Giorno per la riunione di casa?',
        opzioni: ['Lunedì', 'Giovedì'],
        scade_il: scadenzaFutura(),
      }),
    });
    assert.equal(creaRes.status, 201);
    const sondaggio = await creaRes.json();
    const chiave = crypto.randomUUID();

    // Primo voto di u1 -> 201
    const res1 = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ opzione_id: sondaggio.opzioni[0].id, chiave_richiesta: chiave }),
    });
    assert.equal(res1.status, 201);

    // Ritentativo di rete con la stessa chiave_richiesta -> 200 OK, nessun duplicato
    const retryRes = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ opzione_id: sondaggio.opzioni[0].id, chiave_richiesta: chiave }),
    });
    assert.equal(retryRes.status, 200);
    const dopoRetry = await retryRes.json();
    assert.equal(dopoRetry.totale_voti, 1);

    // Secondo voto distinto di u1 con nuova chiave -> 409 Conflict
    const doppioVotoRes = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        opzione_id: sondaggio.opzioni[1].id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(doppioVotoRes.status, 409);
  });

  it('Sondaggi: chiusura automatica per scadenza raggiunta e rifiuto voto su sondaggio chiuso (400)', async () => {
    const creaRes = await fetch(`${baseUrl}/api/sondaggi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        domanda: 'Compriamo la friggitrice ad aria?',
        opzioni: ['Sì', 'No'],
        scade_il: scadenzaFutura(),
      }),
    });
    assert.equal(creaRes.status, 201);
    const sondaggio = await creaRes.json();

    // u1 vota prima della scadenza
    const voto1Res = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        opzione_id: sondaggio.opzioni[0].id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(voto1Res.status, 201);

    // Simula il passaggio del tempo portando scade_il nel passato
    await pool.query(
      `UPDATE sondaggi SET scade_il = NOW() - INTERVAL '1 minute' WHERE id = $1`,
      [sondaggio.id]
    );

    // u2 prova a votare dopo la scadenza -> 400 Bad Request ("Il sondaggio è già chiuso.")
    const votoTardivoRes = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({
        opzione_id: sondaggio.opzioni[1].id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(votoTardivoRes.status, 400);

    // Leggendo lo storico il sondaggio risulta chiuso con l'esito del voto di u1
    const storicoRes = await fetch(`${baseUrl}/api/sondaggi?stato=chiuso`, {
      headers: { 'x-test-uid': u1 },
    });
    assert.equal(storicoRes.status, 200);
    const { sondaggi } = await storicoRes.json();
    const chiuso = sondaggi.find((s) => s.id === sondaggio.id);
    assert.ok(chiuso);
    assert.equal(chiuso.stato, 'chiuso');
    assert.ok(chiuso.chiuso_il);
    assert.equal(chiuso.esito.tipo, 'vincitore');
    assert.equal(chiuso.esito.max_voti, 1);
  });

  it('Sondaggi: esito in parità quando due opzioni ricevono gli stessi voti', async () => {
    const creaRes = await fetch(`${baseUrl}/api/sondaggi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        domanda: 'Pizza o sushi venerdì?',
        opzioni: ['Pizza', 'Sushi'],
        scade_il: scadenzaFutura(),
      }),
    });
    assert.equal(creaRes.status, 201);
    const sondaggio = await creaRes.json();

    // u1 vota Pizza, u2 vota Sushi
    await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        opzione_id: sondaggio.opzioni[0].id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });

    const voto2Res = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({
        opzione_id: sondaggio.opzioni[1].id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(voto2Res.status, 201);
    const risultato = await voto2Res.json();
    assert.equal(risultato.stato, 'chiuso');
    assert.equal(risultato.esito.tipo, 'parita');
    assert.equal(risultato.esito.opzioni_vincenti.length, 2);
    assert.equal(risultato.esito.max_voti, 1);
  });

  it('Sondaggi: utente di un’altra casa riceve 403 sia in lettura dettaglio sia al voto', async () => {
    const creaRes = await fetch(`${baseUrl}/api/sondaggi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        domanda: 'Cambiamo operatore fibra?',
        opzioni: ['Sì', 'Restiamo così'],
        scade_il: scadenzaFutura(),
      }),
    });
    assert.equal(creaRes.status, 201);
    const sondaggio = await creaRes.json();

    // uEsterno (membro di Casa B) prova a leggere il sondaggio di Casa A -> 403
    const getExt = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}`, {
      headers: { 'x-test-uid': uEsterno },
    });
    assert.equal(getExt.status, 403);

    // uEsterno prova a votare nel sondaggio di Casa A -> 403
    const voteExt = await fetch(`${baseUrl}/api/sondaggi/${sondaggio.id}/vota`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uEsterno },
      body: JSON.stringify({
        opzione_id: sondaggio.opzioni[0].id,
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(voteExt.status, 403);
  });
});