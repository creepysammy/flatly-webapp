const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const verificaToken = require('../middleware/verificaToken');
const verificaAppartenenza = require('../middleware/appartenenza');
const {
  calcolaDivisioneEqua,
  validaDivisionePersonalizzata,
} = require('../utils/spese');

function isDataValida(valore) {
  if (typeof valore !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valore)) {
    return false;
  }
  const [anno, mese, giorno] = valore.split('-').map(Number);
  const d = new Date(Date.UTC(anno, mese - 1, giorno));
  return (
    d.getUTCFullYear() === anno &&
    d.getUTCMonth() === mese - 1 &&
    d.getUTCDate() === giorno
  );
}

async function caricaSpesaCompleta(db, spesaId) {
  const spesaRes = await db.query(
    `SELECT s.id, s.appartamento_id, s.titolo, s.importo_centesimi,
            TO_CHAR(s.data, 'YYYY-MM-DD') AS data,
            s.pagatore_uid, u.nome AS pagatore_nome, u.cognome AS pagatore_cognome,
            s.creato_da, s.tipo_divisione, s.chiave_richiesta, s.creato_il
     FROM spese s
     JOIN utenti u ON u.firebase_uid = s.pagatore_uid
     WHERE s.id = $1`,
    [spesaId]
  );

  if (spesaRes.rows.length === 0) return null;

  const quoteRes = await db.query(
    `SELECT sb.utente_uid, u.nome, u.cognome, sb.quota_centesimi
     FROM spese_beneficiari sb
     JOIN utenti u ON u.firebase_uid = sb.utente_uid
     WHERE sb.spesa_id = $1
     ORDER BY sb.utente_uid ASC`,
    [spesaId]
  );

  return {
    ...spesaRes.rows[0],
    quote: quoteRes.rows,
  };
}

// GET /api/saldi - Elenco membri della casa con il saldo calcolato (RF2.4)
router.get('/saldi', verificaToken, verificaAppartenenza, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         u.firebase_uid,
         u.nome,
         u.cognome,
         u.email,
         m.ruolo,
         COALESCE(p.totale_pagato, 0)::INT AS totale_pagato_centesimi,
         COALESCE(q.totale_dovuto, 0)::INT AS totale_dovuto_centesimi,
         COALESCE(ri.totale_inviato, 0)::INT AS rimborsi_inviati_centesimi,
         COALESCE(rr.totale_ricevuto, 0)::INT AS rimborsi_ricevuti_centesimi,
         (
           COALESCE(p.totale_pagato, 0)
           - COALESCE(q.totale_dovuto, 0)
           + COALESCE(ri.totale_inviato, 0)
           - COALESCE(rr.totale_ricevuto, 0)
         )::INT AS saldo_centesimi
       FROM membri_appartamento m
       JOIN utenti u ON u.firebase_uid = m.utente_uid
       LEFT JOIN (
         SELECT pagatore_uid, SUM(importo_centesimi) AS totale_pagato
         FROM spese
         WHERE appartamento_id = $1
         GROUP BY pagatore_uid
       ) p ON p.pagatore_uid = m.utente_uid
       LEFT JOIN (
         SELECT sb.utente_uid, SUM(sb.quota_centesimi) AS totale_dovuto
         FROM spese_beneficiari sb
         JOIN spese s ON s.id = sb.spesa_id
         WHERE s.appartamento_id = $1
         GROUP BY sb.utente_uid
       ) q ON q.utente_uid = m.utente_uid
       LEFT JOIN (
         SELECT da_uid, SUM(importo_centesimi) AS totale_inviato
         FROM rimborsi
         WHERE appartamento_id = $1
         GROUP BY da_uid
       ) ri ON ri.da_uid = m.utente_uid
       LEFT JOIN (
         SELECT a_uid, SUM(importo_centesimi) AS totale_ricevuto
         FROM rimborsi
         WHERE appartamento_id = $1
         GROUP BY a_uid
       ) rr ON rr.a_uid = m.utente_uid
       WHERE m.appartamento_id = $1
       ORDER BY m.entrato_il ASC`,
      [req.appartamento.id]
    );

    res.json({
      appartamento_id: req.appartamento.id,
      saldi: result.rows,
    });
  } catch (err) {
    console.error('Errore calcolo saldi:', err.message);
    res.status(500).json({ errore: 'Errore interno nel calcolo dei saldi.' });
  }
});

// GET /api/spese - Storico spese dell'appartamento con relative quote
router.get('/spese', verificaToken, verificaAppartenenza, async (req, res) => {
  try {
    const speseRes = await pool.query(
      `SELECT s.id, s.appartamento_id, s.titolo, s.importo_centesimi,
              TO_CHAR(s.data, 'YYYY-MM-DD') AS data,
              s.pagatore_uid, u.nome AS pagatore_nome, u.cognome AS pagatore_cognome,
              s.creato_da, s.tipo_divisione, s.chiave_richiesta, s.creato_il
       FROM spese s
       JOIN utenti u ON u.firebase_uid = s.pagatore_uid
       WHERE s.appartamento_id = $1
       ORDER BY s.data DESC, s.id DESC`,
      [req.appartamento.id]
    );

    const quoteRes = await pool.query(
      `SELECT sb.spesa_id, sb.utente_uid, u.nome, u.cognome, sb.quota_centesimi
       FROM spese_beneficiari sb
       JOIN spese s ON s.id = sb.spesa_id
       JOIN utenti u ON u.firebase_uid = sb.utente_uid
       WHERE s.appartamento_id = $1
       ORDER BY sb.utente_uid ASC`,
      [req.appartamento.id]
    );

    const quotePerSpesa = new Map();
    for (const q of quoteRes.rows) {
      if (!quotePerSpesa.has(q.spesa_id)) {
        quotePerSpesa.set(q.spesa_id, []);
      }
      quotePerSpesa.get(q.spesa_id).push({
        utente_uid: q.utente_uid,
        nome: q.nome,
        cognome: q.cognome,
        quota_centesimi: q.quota_centesimi,
      });
    }

    const spese = speseRes.rows.map((s) => ({
      ...s,
      puo_eliminare: s.creato_da === req.user.uid || req.appartamento.ruolo === 'admin',
      quote: quotePerSpesa.get(s.id) || [],
    }));

    res.json({ spese });
  } catch (err) {
    console.error('Errore lettura storico spese:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento delle spese.' });
  }
});

// POST /api/spese - Inserisce una nuova spesa (equa o personalizzata) con anti-duplicato
router.post('/spese', verificaToken, verificaAppartenenza, async (req, res) => {
  const {
    titolo,
    importo_centesimi,
    data,
    pagatore_uid,
    tipo_divisione,
    beneficiari,
    quote,
    chiave_richiesta,
  } = req.body;

  if (!titolo || typeof titolo !== 'string' || !titolo.trim()) {
    return res.status(400).json({ errore: 'Il titolo della spesa è obbligatorio.' });
  }
  if (titolo.trim().length > 150) {
    return res.status(400).json({ errore: 'Il titolo non può superare 150 caratteri.' });
  }
  if (importo_centesimi > 100000000) {
    return res.status(400).json({ errore: 'Importo troppo alto (massimo 1.000.000 €).' });
  }
  if (!isDataValida(data)) {
    return res.status(400).json({ errore: 'Inserisci una data valida (formato AAAA-MM-GG).' });
  }
  if (!pagatore_uid || typeof pagatore_uid !== 'string') {
    return res.status(400).json({ errore: 'Seleziona chi ha pagato la spesa.' });
  }
  if (tipo_divisione !== 'equa' && tipo_divisione !== 'personalizzata') {
    return res.status(400).json({ errore: 'Tipo di divisione non valido (usa "equa" o "personalizzata").' });
  }
  if (!chiave_richiesta || typeof chiave_richiesta !== 'string' || !chiave_richiesta.trim()) {
    return res.status(400).json({ errore: 'Chiave di richiesta mancante.' });
  }

  const chiavePulita = chiave_richiesta.trim();

  // Calcola o valida le quote prima di aprire la transazione
  let quoteCalcolate;
  try {
    quoteCalcolate =
      tipo_divisione === 'equa'
        ? calcolaDivisioneEqua(importo_centesimi, beneficiari)
        : validaDivisionePersonalizzata(importo_centesimi, quote);
  } catch (err) {
    return res.status(err.status || 400).json({ errore: err.message });
  }

  const client = await pool.connect();
  try {
    // Controllo idempotenza (RNF3.2): se la chiave esiste già, restituisce la spesa salvata
    const esistente = await client.query(
      'SELECT id, appartamento_id FROM spese WHERE chiave_richiesta = $1',
      [chiavePulita]
    );
    if (esistente.rows.length > 0) {
      if (esistente.rows[0].appartamento_id !== req.appartamento.id) {
        return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
      }
      const spesaSalvata = await caricaSpesaCompleta(client, esistente.rows[0].id);
      return res.status(200).json(spesaSalvata);
    }

    // Verifica che pagatore e beneficiari siano tutti membri dell'appartamento
    const membriRes = await client.query(
      'SELECT utente_uid FROM membri_appartamento WHERE appartamento_id = $1',
      [req.appartamento.id]
    );
    const membriSet = new Set(membriRes.rows.map((r) => r.utente_uid));

    if (!membriSet.has(pagatore_uid)) {
      return res.status(400).json({ errore: 'Il pagatore selezionato non fa parte di questo appartamento.' });
    }
    for (const q of quoteCalcolate) {
      if (!membriSet.has(q.utente_uid)) {
        return res.status(400).json({ errore: 'Uno o più beneficiari non fanno parte di questo appartamento.' });
      }
    }

    await client.query('BEGIN');

    const insertSpesa = await client.query(
      `INSERT INTO spese (
         appartamento_id, titolo, importo_centesimi, data,
         pagatore_uid, creato_da, tipo_divisione, chiave_richiesta
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        req.appartamento.id,
        titolo.trim(),
        importo_centesimi,
        data,
        pagatore_uid,
        req.user.uid,
        tipo_divisione,
        chiavePulita,
      ]
    );

    const spesaId = insertSpesa.rows[0].id;

    for (const q of quoteCalcolate) {
      await client.query(
        `INSERT INTO spese_beneficiari (spesa_id, utente_uid, quota_centesimi)
         VALUES ($1, $2, $3)`,
        [spesaId, q.utente_uid, q.quota_centesimi]
      );
    }

    await client.query('COMMIT');

    const spesaCreata = await caricaSpesaCompleta(client, spesaId);
    res.status(201).json(spesaCreata);
  } catch (err) {
    await client.query('ROLLBACK');
    // Gestisce il doppio invio simultaneo (race condition sulla chiave_richiesta)
    if (err.code === '23505') {
      const dup = await pool.query(
        'SELECT id FROM spese WHERE chiave_richiesta = $1 AND appartamento_id = $2',
        [chiavePulita, req.appartamento.id]
      );
      if (dup.rows.length > 0) {
        const spesaSalvata = await caricaSpesaCompleta(pool, dup.rows[0].id);
        return res.status(200).json(spesaSalvata);
      }
      return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
    }
    console.error('Errore salvataggio spesa:', err.message);
    res.status(500).json({ errore: 'Errore interno durante il salvataggio della spesa.' });
  } finally {
    client.release();
  }
});

// DELETE /api/spese/:id - Elimina una spesa (solo creatore o admin)
router.delete('/spese/:id', verificaToken, verificaAppartenenza, async (req, res) => {
  const spesaId = Number(req.params.id);
  if (!Number.isInteger(spesaId) || spesaId <= 0) {
    return res.status(400).json({ errore: 'ID spesa non valido.' });
  }

  try {
    const spesaRes = await pool.query(
      'SELECT id, creato_da FROM spese WHERE id = $1 AND appartamento_id = $2',
      [spesaId, req.appartamento.id]
    );

    if (spesaRes.rows.length === 0) {
      return res.status(404).json({ errore: 'Spesa non trovata.' });
    }

    const spesa = spesaRes.rows[0];
    if (spesa.creato_da !== req.user.uid && req.appartamento.ruolo !== 'admin') {
      return res.status(403).json({
        errore: 'Puoi eliminare solo le spese che hai inserito tu oppure se sei Amministratore.',
      });
    }

    // Una spesa che coinvolge un ex coinquilino non si può eliminare:
    // cambierebbe un saldo già chiuso e la somma dei saldi non sarebbe più zero
    const exMembri = await pool.query(
      `SELECT 1
       FROM (
         SELECT pagatore_uid AS uid FROM spese WHERE id = $1
         UNION
         SELECT utente_uid FROM spese_beneficiari WHERE spesa_id = $1
       ) coinvolti
       WHERE uid NOT IN (
         SELECT utente_uid FROM membri_appartamento WHERE appartamento_id = $2
       )
       LIMIT 1`,
      [spesaId, req.appartamento.id]
    );
    if (exMembri.rows.length > 0) {
      return res.status(409).json({
        errore: 'Non puoi eliminare una spesa che coinvolge un ex coinquilino.',
      });
    }

    await pool.query('DELETE FROM spese WHERE id = $1 AND appartamento_id = $2', [
      spesaId,
      req.appartamento.id,
    ]);

    res.json({ messaggio: 'Spesa eliminata con successo.', id: spesaId });
  } catch (err) {
    console.error('Errore eliminazione spesa:', err.message);
    res.status(500).json({ errore: 'Errore interno durante l’eliminazione della spesa.' });
  }
});

// GET /api/rimborsi - Storico rimborsi dell'appartamento
router.get('/rimborsi', verificaToken, verificaAppartenenza, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.appartamento_id, r.da_uid,
              u1.nome AS da_nome, u1.cognome AS da_cognome,
              r.a_uid, u2.nome AS a_nome, u2.cognome AS a_cognome,
              r.importo_centesimi, TO_CHAR(r.data, 'YYYY-MM-DD') AS data,
              r.chiave_richiesta, r.creato_il
       FROM rimborsi r
       JOIN utenti u1 ON u1.firebase_uid = r.da_uid
       JOIN utenti u2 ON u2.firebase_uid = r.a_uid
       WHERE r.appartamento_id = $1
       ORDER BY r.data DESC, r.id DESC`,
      [req.appartamento.id]
    );

    res.json({ rimborsi: result.rows });
  } catch (err) {
    console.error('Errore lettura rimborsi:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento dei rimborsi.' });
  }
});

// POST /api/rimborsi - Registra un rimborso tra due coinquilini (RF2.5, RNF3.2)
router.post('/rimborsi', verificaToken, verificaAppartenenza, async (req, res) => {
  const { da_uid, a_uid, importo_centesimi, data, chiave_richiesta } = req.body;

  if (!da_uid || !a_uid || typeof da_uid !== 'string' || typeof a_uid !== 'string') {
    return res.status(400).json({ errore: 'Specifica chi invia e chi riceve il rimborso.' });
  }
  if (da_uid === a_uid) {
    return res.status(400).json({ errore: 'Chi paga e chi riceve il rimborso devono essere diversi.' });
  }
  if (!Number.isInteger(importo_centesimi) || importo_centesimi <= 0) {
    return res.status(400).json({ errore: 'L’importo del rimborso deve essere un numero intero positivo in centesimi.' });
  }
  if (importo_centesimi > 100000000) {
    return res.status(400).json({ errore: 'Importo troppo alto (massimo 1.000.000 €).' });
  }
  if (!isDataValida(data)) {
    return res.status(400).json({ errore: 'Inserisci una data valida (formato AAAA-MM-GG).' });
  }
  if (!chiave_richiesta || typeof chiave_richiesta !== 'string' || !chiave_richiesta.trim()) {
    return res.status(400).json({ errore: 'Chiave di richiesta mancante.' });
  }

  const chiavePulita = chiave_richiesta.trim();

  try {
    // Controllo idempotenza (RNF3.2)
    const esistente = await pool.query(
      `SELECT id, appartamento_id, da_uid, a_uid, importo_centesimi,
              TO_CHAR(data, 'YYYY-MM-DD') AS data, chiave_richiesta, creato_il
       FROM rimborsi
       WHERE chiave_richiesta = $1`,
      [chiavePulita]
    );
    if (esistente.rows.length > 0) {
      if (esistente.rows[0].appartamento_id !== req.appartamento.id) {
        return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
      }
      return res.status(200).json(esistente.rows[0]);
    }

    // Verifica che entrambi gli utenti siano membri dell'appartamento
    const membriRes = await pool.query(
      'SELECT utente_uid FROM membri_appartamento WHERE appartamento_id = $1',
      [req.appartamento.id]
    );
    const membriSet = new Set(membriRes.rows.map((r) => r.utente_uid));

    if (!membriSet.has(da_uid) || !membriSet.has(a_uid)) {
      return res.status(400).json({ errore: 'Entrambi gli utenti del rimborso devono appartenere a questo appartamento.' });
    }

    const insertRes = await pool.query(
      `INSERT INTO rimborsi (appartamento_id, da_uid, a_uid, importo_centesimi, data, chiave_richiesta)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, appartamento_id, da_uid, a_uid, importo_centesimi,
                 TO_CHAR(data, 'YYYY-MM-DD') AS data, chiave_richiesta, creato_il`,
      [req.appartamento.id, da_uid, a_uid, importo_centesimi, data, chiavePulita]
    );

    res.status(201).json(insertRes.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      const dup = await pool.query(
        `SELECT id, appartamento_id, da_uid, a_uid, importo_centesimi,
                TO_CHAR(data, 'YYYY-MM-DD') AS data, chiave_richiesta, creato_il
         FROM rimborsi
         WHERE chiave_richiesta = $1 AND appartamento_id = $2`,
        [chiavePulita, req.appartamento.id]
      );
      if (dup.rows.length > 0) {
        return res.status(200).json(dup.rows[0]);
      }
      return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
    }
    console.error('Errore salvataggio rimborso:', err.message);
    res.status(500).json({ errore: 'Errore interno durante il salvataggio del rimborso.' });
  }
});

module.exports = router;