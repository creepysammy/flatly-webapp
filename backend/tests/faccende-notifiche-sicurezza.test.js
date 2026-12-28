const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const pool = require('../db/pool');
const {
  calcolaNuovaScadenza,
  calcolaProssimoAssegnatario,
} = require('../utils/faccende');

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

const finanzeRoutes = require('../routes/finanze');
const inventarioRoutes = require('../routes/inventario');
const sondaggiRoutes = require('../routes/sondaggi');
const faccendeRoutes = require('../routes/faccende');
const dashboardRoutes = require('../routes/dashboard');
const gestioneCasaRoutes = require('../routes/gestioneCasa');

describe('Logica faccende e turnazione (backend/utils/faccende.js)', () => {
  it('Calcola correttamente ricorrenza giornaliera, settimanale e mensile (inclusi i fine mese)', () => {
    const base = new Date('2026-01-31T10:00:00.000Z');

    const giorn = calcolaNuovaScadenza(base, 'giornaliera');
    assert.equal(giorn.toISOString(), '2026-02-01T10:00:00.000Z');

    const sett = calcolaNuovaScadenza(base, 'settimanale');
    assert.equal(sett.toISOString(), '2026-02-07T10:00:00.000Z');

    // 31 gennaio 2026 (anno non bisestile) + 1 mese -> 28 febbraio 2026
    const mensNonBis = calcolaNuovaScadenza(base, 'mensile');
    assert.equal(mensNonBis.toISOString(), '2026-02-28T10:00:00.000Z');

    // 31 gennaio 2028 (anno bisestile) + 1 mese -> 29 febbraio 2028
    const mensBis = calcolaNuovaScadenza(new Date('2028-01-31T10:00:00.000Z'), 'mensile');
    assert.equal(mensBis.toISOString(), '2028-02-29T10:00:00.000Z');

    // 31 marzo + 1 mese -> 30 aprile
    const mensAprile = calcolaNuovaScadenza(new Date('2026-03-31T10:00:00.000Z'), 'mensile');
    assert.equal(mensAprile.toISOString(), '2026-04-30T10:00:00.000Z');
  });

  it('Turnazione sequenziale ruota su 3 membri con ritorno al primo e gestisce 1 solo membro', () => {
    const tre = ['u1', 'u2', 'u3'];
    assert.equal(calcolaProssimoAssegnatario(tre, 'u1'), 'u2');
    assert.equal(calcolaProssimoAssegnatario(tre, 'u2'), 'u3');
    assert.equal(calcolaProssimoAssegnatario(tre, 'u3'), 'u1');

    // 1 solo membro: rimane sempre a lui
    assert.equal(calcolaProssimoAssegnatario(['u_solo'], 'u_solo'), 'u_solo');
  });
});

describe('API Faccende, Notifiche, Dashboard, Gestione Casa e Sicurezza (Settimana 5)', () => {
  const suffisso = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const u1 = `test_s5_u1_${suffisso}`;
  const u2 = `test_s5_u2_${suffisso}`;
  const u3 = `test_s5_u3_${suffisso}`;
  const uEsterno = `test_s5_ext_${suffisso}`;
  const uSenzaCasa = `test_s5_nohome_${suffisso}`;

  const codiceCasaA = crypto.randomBytes(4).toString('hex').toUpperCase();
  const codiceCasaB = crypto.randomBytes(4).toString('hex').toUpperCase();

  let casaAId = null;
  let casaBId = null;
  let server = null;
  let baseUrl = '';

  before(async () => {
    // Crea 5 utenti: u1 (admin), u2, u3 in Casa A; uEsterno (admin solo) in Casa B; uSenzaCasa in nessuna casa
    for (const [uid, nome] of [
      [u1, 'Uno'],
      [u2, 'Due'],
      [u3, 'Tre'],
      [uEsterno, 'Esterno'],
      [uSenzaCasa, 'SenzaCasa'],
    ]) {
      await pool.query(
        `INSERT INTO utenti (firebase_uid, nome, cognome, email, consenso_privacy_il)
         VALUES ($1, $2, 'Test', $3, NOW())`,
        [uid, nome, `${uid}@test.flatly.local`]
      );
    }

    const resA = await pool.query(
      `INSERT INTO appartamenti (nome, codice_invito, creato_da)
       VALUES ('Casa Test S5 A', $1, $2)
       RETURNING id`,
      [codiceCasaA, u1]
    );
    casaAId = resA.rows[0].id;

    const resB = await pool.query(
      `INSERT INTO appartamenti (nome, codice_invito, creato_da)
       VALUES ('Casa Test S5 B', $1, $2)
       RETURNING id`,
      [codiceCasaB, uEsterno]
    );
    casaBId = resB.rows[0].id;

    // Ordine ingresso esplicito: u1 -> u2 -> u3
    await pool.query(
      `INSERT INTO membri_appartamento (appartamento_id, utente_uid, ruolo, entrato_il)
       VALUES
         ($1, $2, 'admin', NOW() - INTERVAL '3 minutes'),
         ($1, $3, 'membro', NOW() - INTERVAL '2 minutes'),
         ($1, $4, 'membro', NOW() - INTERVAL '1 minute'),
         ($5, $6, 'admin', NOW())`,
      [casaAId, u1, u2, u3, casaBId, uEsterno]
    );

    const app = express();
    app.use(express.json());
    app.use('/api', finanzeRoutes);
    app.use('/api', inventarioRoutes);
    app.use('/api', sondaggiRoutes);
    app.use('/api', faccendeRoutes);
    app.use('/api', dashboardRoutes);
    app.use('/api', gestioneCasaRoutes);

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
    await pool.query('DELETE FROM utenti WHERE firebase_uid = ANY($1)', [
      [u1, u2, u3, uEsterno, uSenzaCasa],
    ]);
    await pool.end();
  });

  it('Faccende: turnazione u1 -> u2 -> u3 -> u1, idempotenza chiave_richiesta e blocco 403 per non assegnatario', async () => {
    // u1 crea la faccenda -> assegnata inizialmente a u1
    const creaRes = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        nome: 'Pulizia cucina',
        descrizione: 'Piano cottura e lavello',
        ricorrenza: 'settimanale',
      }),
    });
    assert.equal(creaRes.status, 201);
    const faccenda = await creaRes.json();
    assert.equal(faccenda.assegnatario_uid, u1);

    // u2 (non è di turno e non è admin) prova a completare -> 403
    const bloccoRes = await fetch(`${baseUrl}/api/faccende/${faccenda.id}/completa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ chiave_richiesta: crypto.randomUUID() }),
    });
    assert.equal(bloccoRes.status, 403);

    // u1 completa -> turno passa a u2
    const chiave1 = crypto.randomUUID();
    const comp1Res = await fetch(`${baseUrl}/api/faccende/${faccenda.id}/completa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ chiave_richiesta: chiave1 }),
    });
    assert.equal(comp1Res.status, 201);
    const dopo1 = await comp1Res.json();
    assert.equal(dopo1.faccenda.assegnatario_uid, u2);

    // Ritentativo identico di u1 con la stessa chiave -> 200 OK, turno resta a u2 (non salta a u3!)
    const retryRes = await fetch(`${baseUrl}/api/faccende/${faccenda.id}/completa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ chiave_richiesta: chiave1 }),
    });
    assert.equal(retryRes.status, 200);
    const dopoRetry = await retryRes.json();
    assert.equal(dopoRetry.faccenda.assegnatario_uid, u2);

    // u2 completa -> turno passa a u3
    const comp2Res = await fetch(`${baseUrl}/api/faccende/${faccenda.id}/completa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ chiave_richiesta: crypto.randomUUID() }),
    });
    assert.equal(comp2Res.status, 201);
    const dopo2 = await comp2Res.json();
    assert.equal(dopo2.faccenda.assegnatario_uid, u3);

    // u3 completa -> turno torna al primo membro (u1)
    const comp3Res = await fetch(`${baseUrl}/api/faccende/${faccenda.id}/completa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u3 },
      body: JSON.stringify({ chiave_richiesta: crypto.randomUUID() }),
    });
    assert.equal(comp3Res.status, 201);
    const dopo3 = await comp3Res.json();
    assert.equal(dopo3.faccenda.assegnatario_uid, u1);
  });

  it('Faccende: casa con 1 solo membro mantiene sempre lo stesso assegnatario e aggiorna la scadenza', async () => {
    const creaRes = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uEsterno },
      body: JSON.stringify({
        nome: 'Buttare immondizia',
        ricorrenza: 'giornaliera',
      }),
    });
    assert.equal(creaRes.status, 201);
    const faccenda = await creaRes.json();
    assert.equal(faccenda.assegnatario_uid, uEsterno);

    // Porta la scadenza nel passato per simulare una faccenda scaduta
    await pool.query(
      `UPDATE faccende SET data_scadenza = NOW() - INTERVAL '2 days' WHERE id = $1`,
      [faccenda.id]
    );

    const compRes = await fetch(`${baseUrl}/api/faccende/${faccenda.id}/completa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uEsterno },
      body: JSON.stringify({ chiave_richiesta: crypto.randomUUID() }),
    });
    assert.equal(compRes.status, 201);
    const dopo = await compRes.json();
    assert.equal(dopo.faccenda.assegnatario_uid, uEsterno);
    assert.equal(dopo.faccenda.scaduta, false);
    assert.ok(new Date(dopo.faccenda.data_scadenza).getTime() > Date.now());
  });

  it('Notifiche e Dashboard: mostrano faccenda scaduta, faccenda entro 24h e prodotto esaurito', async () => {
    // Crea 2 faccende per u2 (una scaduta, una in scadenza entro 24h) e 1 prodotto esaurito
    const f1Res = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ nome: 'Pulire bagno', ricorrenza: 'settimanale' }),
    });
    const f1 = await f1Res.json();

    const f2Res = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ nome: 'Passare aspirapolvere', ricorrenza: 'settimanale' }),
    });
    const f2 = await f2Res.json();

    await pool.query(
      `UPDATE faccende SET data_scadenza = NOW() - INTERVAL '3 hours' WHERE id = $1`,
      [f1.id]
    );
    await pool.query(
      `UPDATE faccende SET data_scadenza = NOW() + INTERVAL '4 hours' WHERE id = $1`,
      [f2.id]
    );

    const prodRes = await fetch(`${baseUrl}/api/inventario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ nome_prodotto: 'Detersivo piatti', stato: 'esaurito' }),
    });
    assert.equal(prodRes.status, 201);

    // Verifica GET /api/notifiche per u2
    const notRes = await fetch(`${baseUrl}/api/notifiche`, {
      headers: { 'x-test-uid': u2 },
    });
    assert.equal(notRes.status, 200);
    const datiNot = await notRes.json();
    assert.equal(datiNot.conteggi.faccende, 2);
    assert.equal(datiNot.conteggi.prodotti_esauriti, 1);
    assert.equal(datiNot.conteggi.totale, 3);
    assert.ok(datiNot.notifiche.some((n) => n.tipo === 'faccenda_scaduta' && n.urgente === true));
    assert.ok(datiNot.notifiche.some((n) => n.tipo === 'faccenda_in_scadenza'));
    assert.ok(datiNot.notifiche.some((n) => n.tipo === 'prodotto_esaurito'));

    // Verifica GET /api/dashboard per u2 (unica chiamata aggregata)
    const dashRes = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { 'x-test-uid': u2 },
    });
    assert.equal(dashRes.status, 200);
    const dash = await dashRes.json();
    assert.equal(dash.appartamento.id, casaAId);
    assert.equal(dash.appartamento.mio_ruolo, 'membro');
    assert.equal(dash.faccende.in_scadenza_o_scadute_count, 2);
    assert.equal(dash.inventario.da_comprare_count, 1);
    assert.equal(dash.notifiche_count, 3);
  });

  it('Gestione casa Admin: solo l’Amministratore può rinominare la casa e rigenerare il codice invito', async () => {
    // Membro normale (u2) -> 403 su entrambi gli endpoint
    const rinominaMembro = await fetch(`${baseUrl}/api/appartamenti/mio`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ nome: 'Nome Non Autorizzato' }),
    });
    assert.equal(rinominaMembro.status, 403);

    const rigeneraMembro = await fetch(`${baseUrl}/api/appartamenti/mio/rigenera-codice`, {
      method: 'POST',
      headers: { 'x-test-uid': u2 },
    });
    assert.equal(rigeneraMembro.status, 403);

    // Admin (u1) -> 200 su rinomina e rigenerazione codice
    const rinominaAdmin = await fetch(`${baseUrl}/api/appartamenti/mio`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ nome: 'Casa Nuova S5' }),
    });
    assert.equal(rinominaAdmin.status, 200);
    const casaRinominata = await rinominaAdmin.json();
    assert.equal(casaRinominata.nome, 'Casa Nuova S5');

    const rigeneraAdmin = await fetch(`${baseUrl}/api/appartamenti/mio/rigenera-codice`, {
      method: 'POST',
      headers: { 'x-test-uid': u1 },
    });
    assert.equal(rigeneraAdmin.status, 200);
    const casaCodiceNuovo = await rigeneraAdmin.json();
    assert.notEqual(casaCodiceNuovo.codice_invito, codiceCasaA);
      assert.match(casaCodiceNuovo.codice_invito, /^FLT-[A-HJ-NP-Z2-9]{6}$/);
  });

  it('Sicurezza trasversale (RNF4.2): utente senza casa riceve 403 ovunque e utente esterno è bloccato sulle risorse altrui', async () => {
    // 1. Utente senza casa -> 403 su tutti gli endpoint protetti da verificaAppartenenza
    const endpointProtetti = [
      ['GET', '/api/saldi'],
      ['GET', '/api/spese'],
      ['GET', '/api/rimborsi'],
      ['GET', '/api/inventario'],
      ['GET', '/api/sondaggi'],
      ['GET', '/api/faccende'],
      ['GET', '/api/notifiche'],
      ['GET', '/api/dashboard'],
    ];

    for (const [metodo, percorso] of endpointProtetti) {
      const res = await fetch(`${baseUrl}${percorso}`, {
        method: metodo,
        headers: { 'x-test-uid': uSenzaCasa },
      });
      assert.equal(res.status, 403, `Atteso 403 su ${metodo} ${percorso} per utente senza casa`);
    }

    // 2. Utente di Casa B (uEsterno) prova a toccare una faccenda di Casa A -> 403
    const creaFaccRes = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ nome: 'Spolverare salotto', ricorrenza: 'mensile' }),
    });
    const faccCasaA = await creaFaccRes.json();

    const extCompleta = await fetch(`${baseUrl}/api/faccende/${faccCasaA.id}/completa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uEsterno },
      body: JSON.stringify({ chiave_richiesta: crypto.randomUUID() }),
    });
    assert.equal(extCompleta.status, 403);

    const extElimina = await fetch(`${baseUrl}/api/faccende/${faccCasaA.id}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uEsterno },
    });
    assert.equal(extElimina.status, 403);
  });
});
