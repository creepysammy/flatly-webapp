const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const express = require('express');
const pool = require('../db/pool');

// Simula solo verificaToken (lascia reali verificaAppartenenza, PostgreSQL e le transazioni)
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
    req.user = { uid, email: `${uid}@test.flatly.local` };
    next();
  },
};

const finanzeRoutes = require('../routes/finanze');
const faccendeRoutes = require('../routes/faccende');
const accountRoutes = require('../routes/account');

describe('Settimana 6: Uscita, rimozione membri (RF1.4) e richiesta cancellazione (RNF4.3)', () => {
  const suffisso = `${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const u1 = `test_s6_u1_${suffisso}`;
  const u2 = `test_s6_u2_${suffisso}`;
  const u3 = `test_s6_u3_${suffisso}`;
  const uAdminC = `test_s6_ac_${suffisso}`;
  const uMembroC1 = `test_s6_mc1_${suffisso}`;
  const uMembroC2 = `test_s6_mc2_${suffisso}`;
  const uEsterno = `test_s6_ext_${suffisso}`;
  const uSenzaCasa = `test_s6_nohome_${suffisso}`;
  const uSmtpFail = `test_s6_smtp_${suffisso}`;

  const tuttiGliUtenti = [
    u1,
    u2,
    u3,
    uAdminC,
    uMembroC1,
    uMembroC2,
    uEsterno,
    uSenzaCasa,
    uSmtpFail,
  ];

  let casaAId = null;
  let casaBId = null;
  let casaCId = null;
  let server = null;
  let baseUrl = '';

  before(async () => {
    for (const [uid, nome] of [
      [u1, 'Uno'],
      [u2, 'Due'],
      [u3, 'Tre'],
      [uAdminC, 'AdminC'],
      [uMembroC1, 'MembroC1'],
      [uMembroC2, 'MembroC2'],
      [uEsterno, 'Esterno'],
      [uSenzaCasa, 'SenzaCasa'],
      [uSmtpFail, 'SmtpFail'],
    ]) {
      await pool.query(
        `INSERT INTO utenti (firebase_uid, nome, cognome, email, consenso_privacy_il)
         VALUES ($1, $2, 'Test', $3, NOW())`,
        [uid, nome, `${uid}@test.flatly.local`]
      );
    }

    casaAId = (
      await pool.query(
        `INSERT INTO appartamenti (nome, codice_invito, creato_da)
         VALUES ('Casa Test S6 A', $1, $2) RETURNING id`,
        [crypto.randomBytes(4).toString('hex').toUpperCase(), u1]
      )
    ).rows[0].id;

    casaBId = (
      await pool.query(
        `INSERT INTO appartamenti (nome, codice_invito, creato_da)
         VALUES ('Casa Test S6 B', $1, $2) RETURNING id`,
        [crypto.randomBytes(4).toString('hex').toUpperCase(), uEsterno]
      )
    ).rows[0].id;

    casaCId = (
      await pool.query(
        `INSERT INTO appartamenti (nome, codice_invito, creato_da)
         VALUES ('Casa Test S6 C', $1, $2) RETURNING id`,
        [crypto.randomBytes(4).toString('hex').toUpperCase(), uAdminC]
      )
    ).rows[0].id;

    await pool.query(
      `INSERT INTO membri_appartamento (appartamento_id, utente_uid, ruolo, entrato_il)
       VALUES
         ($1, $2, 'admin',  NOW() - INTERVAL '3 minutes'),
         ($1, $3, 'membro', NOW() - INTERVAL '2 minutes'),
         ($1, $4, 'membro', NOW() - INTERVAL '1 minute'),
         ($5, $6, 'admin',  NOW()),
         ($7, $8, 'admin',  NOW() - INTERVAL '3 minutes'),
         ($7, $9, 'membro', NOW() - INTERVAL '2 minutes'),
         ($7, $10, 'membro', NOW() - INTERVAL '1 minute')`,
      [casaAId, u1, u2, u3, casaBId, uEsterno, casaCId, uAdminC, uMembroC1, uMembroC2]
    );

    const app = express();
    app.use(express.json());
    app.use('/api', finanzeRoutes);
    app.use('/api', faccendeRoutes);
    app.use('/api', accountRoutes);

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
    const caseRimaste = [casaAId, casaBId, casaCId].filter(Boolean);
    if (caseRimaste.length > 0) {
      await pool.query('DELETE FROM appartamenti WHERE id = ANY($1)', [caseRimaste]);
    }
    await pool.query('DELETE FROM richieste_cancellazione WHERE utente_uid = ANY($1)', [
      tuttiGliUtenti,
    ]);
    await pool.query('DELETE FROM utenti WHERE firebase_uid = ANY($1)', [tuttiGliUtenti]);
    await pool.end();
  });

  it('Uscita bloccata con 409 se il saldo non è zero', async () => {
    const spesaRes = await fetch(`${baseUrl}/api/spese`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({
        titolo: 'Spesa test uscita',
        importo_centesimi: 1000,
        data: '2026-12-28',
        pagatore_uid: u1,
        tipo_divisione: 'equa',
        beneficiari: [u1, u2],
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(spesaRes.status, 201);

    const esciRes = await fetch(`${baseUrl}/api/appartamenti/mio/esci`, {
      method: 'POST',
      headers: { 'x-test-uid': u2 },
    });
    assert.equal(esciRes.status, 409);
    const body = await esciRes.json();
    assert.equal(body.saldo_centesimi, -500);

    const check = await pool.query(
      'SELECT id FROM membri_appartamento WHERE appartamento_id = $1 AND utente_uid = $2',
      [casaAId, u2]
    );
    assert.equal(check.rows.length, 1);
  });

  it('Uscita consentita a saldo 0: riassegna faccende e mantiene intatto lo storico spese', async () => {
    const rimborsoRes = await fetch(`${baseUrl}/api/rimborsi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({
        da_uid: u2,
        a_uid: u1,
        importo_centesimi: 500,
        data: '2026-12-28',
        chiave_richiesta: crypto.randomUUID(),
      }),
    });
    assert.equal(rimborsoRes.status, 201);

    const faccRes = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u2 },
      body: JSON.stringify({ nome: 'Faccenda di u2', ricorrenza: 'settimanale' }),
    });
    assert.equal(faccRes.status, 201);
    const faccenda = await faccRes.json();

    const esciRes = await fetch(`${baseUrl}/api/appartamenti/mio/esci`, {
      method: 'POST',
      headers: { 'x-test-uid': u2 },
    });
    assert.equal(esciRes.status, 200);
    const esito = await esciRes.json();
    assert.equal(esito.casa_eliminata, false);
    assert.equal(esito.nuovo_admin_uid, null);
    assert.equal(esito.faccende_riassegnate, 1);

    const faccDopo = await pool.query(
      'SELECT assegnatario_uid FROM faccende WHERE id = $1',
      [faccenda.id]
    );
    assert.equal(faccDopo.rows[0].assegnatario_uid, u3);

    const speseRes = await fetch(`${baseUrl}/api/spese`, {
      headers: { 'x-test-uid': u1 },
    });
    assert.equal(speseRes.status, 200);
    const { spese } = await speseRes.json();
    assert.equal(spese.length, 1);

    const saldiRes = await fetch(`${baseUrl}/api/saldi`, {
      headers: { 'x-test-uid': u1 },
    });
    const { saldi } = await saldiRes.json();
    assert.equal(
      saldi.reduce((acc, s) => acc + s.saldo_centesimi, 0),
      0
    );
  });

  it('Passaggio ruolo Admin quando esce l’amministratore e rimangono altri membri', async () => {
    const faccRes = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': u1 },
      body: JSON.stringify({ nome: 'Faccenda di u1', ricorrenza: 'giornaliera' }),
    });
    assert.equal(faccRes.status, 201);

    const esciRes = await fetch(`${baseUrl}/api/appartamenti/mio/esci`, {
      method: 'POST',
      headers: { 'x-test-uid': u1 },
    });
    assert.equal(esciRes.status, 200);
    const esito = await esciRes.json();
    assert.equal(esito.casa_eliminata, false);
    assert.equal(esito.nuovo_admin_uid, u3);
    assert.equal(esito.faccende_riassegnate, 1);

    const ruoloRes = await pool.query(
      'SELECT ruolo FROM membri_appartamento WHERE appartamento_id = $1 AND utente_uid = $2',
      [casaAId, u3]
    );
    assert.equal(ruoloRes.rows[0].ruolo, 'admin');
  });

  it('Uscita ultimo membro elimina l’appartamento e i dati collegati (CASCADE)', async () => {
    const esciRes = await fetch(`${baseUrl}/api/appartamenti/mio/esci`, {
      method: 'POST',
      headers: { 'x-test-uid': u3 },
    });
    assert.equal(esciRes.status, 200);
    const esito = await esciRes.json();
    assert.equal(esito.casa_eliminata, true);

    const appCheck = await pool.query('SELECT id FROM appartamenti WHERE id = $1', [casaAId]);
    assert.equal(appCheck.rows.length, 0);

    const speseCheck = await pool.query('SELECT id FROM spese WHERE appartamento_id = $1', [
      casaAId,
    ]);
    assert.equal(speseCheck.rows.length, 0);

    const faccCheck = await pool.query('SELECT id FROM faccende WHERE appartamento_id = $1', [
      casaAId,
    ]);
    assert.equal(faccCheck.rows.length, 0);
  });

  it('DELETE /api/membri/:uid: blocchi di sicurezza e rimozione con saldo 0', async () => {
    // Senza token -> 401
    const noTok = await fetch(`${baseUrl}/api/membri/${uMembroC1}`, { method: 'DELETE' });
    assert.equal(noTok.status, 401);

    // Utente senza casa -> 403
    const noHome = await fetch(`${baseUrl}/api/membri/${uMembroC1}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uSenzaCasa },
    });
    assert.equal(noHome.status, 403);

    // Membro non admin -> 403
    const nonAdmin = await fetch(`${baseUrl}/api/membri/${uMembroC2}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uMembroC1 },
    });
    assert.equal(nonAdmin.status, 403);

    // Admin su se stesso -> 400
    const selfRes = await fetch(`${baseUrl}/api/membri/${uAdminC}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uAdminC },
    });
    assert.equal(selfRes.status, 400);

    // Admin di Casa B su membro di Casa C -> 404
    const crossHome = await fetch(`${baseUrl}/api/membri/${uMembroC1}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uEsterno },
    });
    assert.equal(crossHome.status, 404);

    // Crea debito per uMembroC1 -> admin bloccato con 409
    await fetch(`${baseUrl}/api/spese`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uAdminC },
      body: JSON.stringify({
        titolo: 'Spesa casa C',
        importo_centesimi: 600,
        data: '2026-12-28',
        pagatore_uid: uAdminC,
        tipo_divisione: 'equa',
        beneficiari: [uAdminC, uMembroC1],
        chiave_richiesta: crypto.randomUUID(),
      }),
    });

    const bloccato409 = await fetch(`${baseUrl}/api/membri/${uMembroC1}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uAdminC },
    });
    assert.equal(bloccato409.status, 409);

    // Azzera saldo + assegna faccenda -> admin rimuove con 200 e faccenda passa a uMembroC2
    await fetch(`${baseUrl}/api/rimborsi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uMembroC1 },
      body: JSON.stringify({
        da_uid: uMembroC1,
        a_uid: uAdminC,
        importo_centesimi: 300,
        data: '2026-12-28',
        chiave_richiesta: crypto.randomUUID(),
      }),
    });

    const faccRes = await fetch(`${baseUrl}/api/faccende`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-uid': uMembroC1 },
      body: JSON.stringify({ nome: 'Faccenda C1', ricorrenza: 'mensile' }),
    });
    const facc = await faccRes.json();

    const rimuoviOk = await fetch(`${baseUrl}/api/membri/${uMembroC1}`, {
      method: 'DELETE',
      headers: { 'x-test-uid': uAdminC },
    });
    assert.equal(rimuoviOk.status, 200);
    const bodyOk = await rimuoviOk.json();
    assert.equal(bodyOk.uid_rimosso, uMembroC1);
    assert.equal(bodyOk.faccende_riassegnate, 1);

    const faccDopo = await pool.query(
      'SELECT assegnatario_uid FROM faccende WHERE id = $1',
      [facc.id]
    );
    assert.equal(faccDopo.rows[0].assegnatario_uid, uMembroC2);
  });

  it('POST /api/utenti/me/cancellazione: salva senza casa, blocca duplicati e resiste a errori SMTP', async () => {
    const noTok = await fetch(`${baseUrl}/api/utenti/me/cancellazione`, { method: 'POST' });
    assert.equal(noTok.status, 401);

    const chiavi = [
      'SMTP_HOST',
      'SMTP_PORT',
      'SMTP_SECURE',
      'SMTP_USER',
      'SMTP_PASS',
      'SMTP_FROM',
      'ADMIN_NOTIFY_EMAIL',
    ];
    const backup = Object.fromEntries(chiavi.map((k) => [k, process.env[k]]));

    try {
      // Caso 1: SMTP non configurato -> richiesta comunque salvata con 201
      for (const k of chiavi) delete process.env[k];

      const res1 = await fetch(`${baseUrl}/api/utenti/me/cancellazione`, {
        method: 'POST',
        headers: { 'x-test-uid': uSenzaCasa },
      });
      assert.equal(res1.status, 201);
      const data1 = await res1.json();
      assert.equal(data1.stato, 'in_attesa');
      assert.equal(data1.email_inviata, false);

      // Richiesta doppia -> 409 Conflict
      const dupRes = await fetch(`${baseUrl}/api/utenti/me/cancellazione`, {
        method: 'POST',
        headers: { 'x-test-uid': uSenzaCasa },
      });
      assert.equal(dupRes.status, 409);

      // Caso 2: server SMTP irraggiungibile -> richiesta comunque salvata con 201
      process.env.SMTP_HOST = '127.0.0.1';
      process.env.SMTP_PORT = '1';
      process.env.SMTP_SECURE = 'false';
      process.env.SMTP_USER = 'test';
      process.env.SMTP_PASS = 'test';
      process.env.ADMIN_NOTIFY_EMAIL = 'admin@test.flatly.local';

      const res2 = await fetch(`${baseUrl}/api/utenti/me/cancellazione`, {
        method: 'POST',
        headers: { 'x-test-uid': uSmtpFail },
      });
      assert.equal(res2.status, 201);
      const data2 = await res2.json();
      assert.equal(data2.stato, 'in_attesa');
      assert.equal(data2.email_inviata, false);

      const dbCheck = await pool.query(
        'SELECT utente_uid FROM richieste_cancellazione WHERE utente_uid = ANY($1)',
        [[uSenzaCasa, uSmtpFail]]
      );
      assert.equal(dbCheck.rows.length, 2);
    } finally {
      for (const k of chiavi) {
        if (backup[k] === undefined) delete process.env[k];
        else process.env[k] = backup[k];
      }
    }
  });
});
