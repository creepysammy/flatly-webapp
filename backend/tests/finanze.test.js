const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const pool = require('../db/pool');
const {
  calcolaDivisioneEqua,
  validaDivisionePersonalizzata,
} = require('../utils/spese');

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

describe('Logica divisione spese (backend/utils/spese.js)', () => {
  it('Divisione equa: 10,00 € (1000 cent) in 3 persone assegna il resto in ordine fisso', () => {
    const quote = calcolaDivisioneEqua(1000, ['u3', 'u1', 'u2']);
    assert.deepEqual(quote, [
      { utente_uid: 'u1', quota_centesimi: 334 },
      { utente_uid: 'u2', quota_centesimi: 333 },
      { utente_uid: 'u3', quota_centesimi: 333 },
    ]);
    const somma = quote.reduce((acc, q) => acc + q.quota_centesimi, 0);
    assert.equal(somma, 1000);
  });

  it('Divisione equa: 0,01 € (1 cent) in 2 persone produce 1 e 0', () => {
    const quote = calcolaDivisioneEqua(1, ['b', 'a']);
    assert.deepEqual(quote, [
      { utente_uid: 'a', quota_centesimi: 1 },
      { utente_uid: 'b', quota_centesimi: 0 },
    ]);
  });

  it('Divisione equa: un solo beneficiario riceve l’intero importo', () => {
    const quote = calcolaDivisioneEqua(1250, ['u1']);
    assert.deepEqual(quote, [{ utente_uid: 'u1', quota_centesimi: 1250 }]);
  });

  it('Divisione equa: rifiuta importo 0 o negativo', () => {
    assert.throws(() => calcolaDivisioneEqua(0, ['u1']), { status: 400 });
    assert.throws(() => calcolaDivisioneEqua(-500, ['u1']), { status: 400 });
  });

  it('Divisione personalizzata: accetta quote corrette e rifiuta somma diversa o quote negative', () => {
    const valide = validaDivisionePersonalizzata(1000, [
      { utente_uid: 'u1', quota_centesimi: 700 },
      { utente_uid: 'u2', quota_centesimi: 300 },
    ]);
    assert.equal(valide.length, 2);

    assert.throws(
      () =>
        validaDivisionePersonalizzata(1000, [
          { utente_uid: 'u1', quota_centesimi: 600 },
          { utente_uid: 'u2', quota_centesimi: 300 },
        ]),
      { status: 400 }
    );

    assert.throws(
      () =>
        validaDivisionePersonalizzata(1000, [
          { utente_uid: 'u1', quota_centesimi: 1200 },
          { utente_uid: 'u2', quota_centesimi: -200 },
        ]),
      { status: 400 }
    );
  });
});

describe('API Finanze: idempotenza (chiave_richiesta) e saldi a somma zero', () => {
  const suffisso = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const u1 = `test_u1_${suffisso}`;
  const u2 = `test_u2_${suffisso}`;
  const u3 = `test_u3_${suffisso}`;
  const codiceInvito = `T${String(Date.now()).slice(-7)}`;

  let appartamentoId = null;
  let server = null;
  let baseUrl = '';

  before(async () => {
    // Crea 3 utenti e 1 appartamento temporaneo di test su PostgreSQL
    for (const [uid, nome] of [
      [u1, 'Uno'],
      [u2, 'Due'],
      [u3, 'Tre'],
    ]) {
      await pool.query(
        `INSERT INTO utenti (firebase_uid, nome, cognome, email, consenso_privacy_il)
         VALUES ($1, $2, 'Test', $3, NOW())`,
        [uid, nome, `${uid}@test.flatly.local`]
      );
    }

    const appRes = await pool.query(
      `INSERT INTO appartamenti (nome, codice_invito, creato_da)
       VALUES ('Casa Test Auto', $1, $2)
       RETURNING id`,
      [codiceInvito, u1]
    );
    appartamentoId = appRes.rows[0].id;

    await pool.query(
      `INSERT INTO membri_appartamento (appartamento_id, utente_uid, ruolo)
       VALUES ($1, $2, 'admin'), ($1, $3, 'membro'), ($1, $4, 'membro')`,
      [appartamentoId, u1, u2, u3]
    );

    // Avvia Express temporaneo su una porta libera casuale
    const app = express();
    app.use(express.json());
    app.use('/api', finanzeRoutes);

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
    if (appartamentoId) {
      await pool.query('DELETE FROM appartamenti WHERE id = $1', [appartamentoId]);
    }
    await pool.query('DELETE FROM utenti WHERE firebase_uid = ANY($1)', [[u1, u2, u3]]);
    await pool.end();
  });

  it('Doppio invio spesa con la stessa chiave_richiesta crea una sola riga e mantiene i saldi invariati a somma 0', async () => {
    const chiave = crypto.randomUUID();
    const payload = {
      titolo: 'Bolletta Luce Test',
      importo_centesimi: 1000,
      data: '2026-12-08',
      pagatore_uid: u1,
      tipo_divisione: 'equa',
      beneficiari: [u1, u2, u3],
      chiave_richiesta: chiave,
    };

    // Primo invio -> 201 Created
    const res1 = await fetch(`${baseUrl}/api/spese`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify(payload),
    });
    assert.equal(res1.status, 201);
    const spesa1 = await res1.json();

    // Leggi i saldi dopo il primo invio
    const saldiRes1 = await fetch(`${baseUrl}/api/saldi`, {
      headers: { 'x-test-uid': u1 },
    });
    assert.equal(saldiRes1.status, 200);
    const { saldi: saldiDopoPrimo } = await saldiRes1.json();

    // Secondo invio identico con la stessa chiave -> 200 OK, stesso ID
    const res2 = await fetch(`${baseUrl}/api/spese`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify(payload),
    });
    assert.equal(res2.status, 200);
    const spesa2 = await res2.json();
    assert.equal(spesa2.id, spesa1.id);

    // Verifica sul database che esista una sola riga con quella chiave
    const countRes = await pool.query(
      'SELECT COUNT(*)::INT AS totale FROM spese WHERE chiave_richiesta = $1',
      [chiave]
    );
    assert.equal(countRes.rows[0].totale, 1);

    // Verifica che i saldi siano invariati e che la loro somma sia esattamente 0
    const saldiRes2 = await fetch(`${baseUrl}/api/saldi`, {
      headers: { 'x-test-uid': u1 },
    });
    const { saldi: saldiDopoSecondo } = await saldiRes2.json();
    assert.deepEqual(saldiDopoSecondo, saldiDopoPrimo);

    const sommaSaldi = saldiDopoSecondo.reduce((acc, m) => acc + m.saldo_centesimi, 0);
    assert.equal(sommaSaldi, 0);
  });

  it('Doppio invio rimborso con la stessa chiave_richiesta crea un solo rimborso e mantiene somma saldi a 0', async () => {
    const chiave = crypto.randomUUID();
    const payload = {
      da_uid: u2,
      a_uid: u1,
      importo_centesimi: 333,
      data: '2026-12-08',
      chiave_richiesta: chiave,
    };

    const res1 = await fetch(`${baseUrl}/api/rimborsi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify(payload),
    });
    assert.equal(res1.status, 201);
    const rimborso1 = await res1.json();

    const res2 = await fetch(`${baseUrl}/api/rimborsi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify(payload),
    });
    assert.equal(res2.status, 200);
    const rimborso2 = await res2.json();
    assert.equal(rimborso2.id, rimborso1.id);

    const saldiRes = await fetch(`${baseUrl}/api/saldi`, {
      headers: { 'x-test-uid': u1 },
    });
    const { saldi } = await saldiRes.json();

    const saldoU2 = saldi.find((m) => m.firebase_uid === u2).saldo_centesimi;
    assert.equal(saldoU2, 0); // Aveva -333 e ha rimborsato 333 -> ora è esattamente a 0

    const sommaSaldi = saldi.reduce((acc, m) => acc + m.saldo_centesimi, 0);
    assert.equal(sommaSaldi, 0);
  });
});