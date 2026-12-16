const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const verificaToken = require('../middleware/verificaToken');
const verificaAppartenenza = require('../middleware/appartenenza');

const STATI_VALIDI = new Set(['disponibile', 'in_esaurimento', 'esaurito']);

function parseId(valore) {
  const id = Number(valore);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function trovaProdottoAutorizzato(prodottoId, appartamentoId) {
  const res = await pool.query(
    `SELECT id, appartamento_id, nome_prodotto, stato, creato_il, aggiornato_il
     FROM inventario
     WHERE id = $1`,
    [prodottoId]
  );

  if (res.rows.length === 0) {
    return { errore: { status: 404, messaggio: 'Prodotto non trovato.' } };
  }

  if (res.rows[0].appartamento_id !== appartamentoId) {
    return { errore: { status: 403, messaggio: 'Non sei autorizzato ad accedere a questo prodotto.' } };
  }

  return { prodotto: res.rows[0] };
}

// GET /api/inventario - Elenco prodotti dell'appartamento (RF4.1, RF4.3)
// Opzionale: ?stato=disponibile | in_esaurimento | esaurito
router.get('/inventario', verificaToken, verificaAppartenenza, async (req, res) => {
  const { stato } = req.query;

  if (stato !== undefined && !STATI_VALIDI.has(stato)) {
    return res.status(400).json({
      errore: 'Stato non valido. Valori ammessi: disponibile, in_esaurimento, esaurito.',
    });
  }

  try {
    const params = [req.appartamento.id];
    let query = `
      SELECT id, appartamento_id, nome_prodotto, stato, creato_il, aggiornato_il
      FROM inventario
      WHERE appartamento_id = $1
    `;

    if (stato) {
      params.push(stato);
      query += ' AND stato = $2';
    }

    query += ' ORDER BY LOWER(nome_prodotto) ASC, id ASC';

    const [prodottiRes, countRes] = await Promise.all([
      pool.query(query, params),
      pool.query(
        `SELECT COUNT(*)::INT AS totale
         FROM inventario
         WHERE appartamento_id = $1 AND stato = 'esaurito'`,
        [req.appartamento.id]
      ),
    ]);

    res.json({
      prodotti: prodottiRes.rows,
      da_comprare_count: countRes.rows[0].totale,
    });
  } catch (err) {
    console.error('Errore lettura inventario:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento dell’inventario.' });
  }
});

// POST /api/inventario - Aggiunge un nuovo prodotto (RF4.1)
router.post('/inventario', verificaToken, verificaAppartenenza, async (req, res) => {
  const { nome_prodotto, stato } = req.body;

  if (typeof nome_prodotto !== 'string' || !nome_prodotto.trim()) {
    return res.status(400).json({ errore: 'Il nome del prodotto è obbligatorio.' });
  }

  const nomePulito = nome_prodotto.trim();
  if (nomePulito.length > 150) {
    return res.status(400).json({ errore: 'Il nome del prodotto non può superare 150 caratteri.' });
  }

  const statoFinale = stato === undefined ? 'disponibile' : stato;
  if (!STATI_VALIDI.has(statoFinale)) {
    return res.status(400).json({
      errore: 'Stato non valido. Valori ammessi: disponibile, in_esaurimento, esaurito.',
    });
  }

  try {
    const dup = await pool.query(
      `SELECT id
       FROM inventario
       WHERE appartamento_id = $1 AND LOWER(TRIM(nome_prodotto)) = LOWER($2)`,
      [req.appartamento.id, nomePulito]
    );

    if (dup.rows.length > 0) {
      return res.status(409).json({
        errore: 'Questo prodotto è già presente nell’inventario della casa.',
      });
    }

    const insertRes = await pool.query(
      `INSERT INTO inventario (appartamento_id, nome_prodotto, stato)
       VALUES ($1, $2, $3)
       RETURNING id, appartamento_id, nome_prodotto, stato, creato_il, aggiornato_il`,
      [req.appartamento.id, nomePulito, statoFinale]
    );

    res.status(201).json(insertRes.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        errore: 'Questo prodotto è già presente nell’inventario della casa.',
      });
    }
    console.error('Errore inserimento prodotto:', err.message);
    res.status(500).json({ errore: 'Errore interno durante l’aggiunta del prodotto.' });
  }
});

// PUT /api/inventario/:id - Modifica nome e/o stato di un prodotto (RF4.1, RF4.2)
router.put('/inventario/:id', verificaToken, verificaAppartenenza, async (req, res) => {
  const prodottoId = parseId(req.params.id);
  if (!prodottoId) {
    return res.status(400).json({ errore: 'ID prodotto non valido.' });
  }

  const { nome_prodotto, stato } = req.body;

  if (nome_prodotto === undefined && stato === undefined) {
    return res.status(400).json({ errore: 'Specifica almeno un campo da modificare (nome_prodotto o stato).' });
  }

  let nomePulito;
  if (nome_prodotto !== undefined) {
    if (typeof nome_prodotto !== 'string' || !nome_prodotto.trim()) {
      return res.status(400).json({ errore: 'Il nome del prodotto non può essere vuoto.' });
    }
    nomePulito = nome_prodotto.trim();
    if (nomePulito.length > 150) {
      return res.status(400).json({ errore: 'Il nome del prodotto non può superare 150 caratteri.' });
    }
  }

  if (stato !== undefined && !STATI_VALIDI.has(stato)) {
    return res.status(400).json({
      errore: 'Stato non valido. Valori ammessi: disponibile, in_esaurimento, esaurito.',
    });
  }

  try {
    const check = await trovaProdottoAutorizzato(prodottoId, req.appartamento.id);
    if (check.errore) {
      return res.status(check.errore.status).json({ errore: check.errore.messaggio });
    }

    const nuovoNome = nomePulito !== undefined ? nomePulito : check.prodotto.nome_prodotto;
    const nuovoStato = stato !== undefined ? stato : check.prodotto.stato;

    if (nomePulito !== undefined) {
      const dup = await pool.query(
        `SELECT id
         FROM inventario
         WHERE appartamento_id = $1
           AND LOWER(TRIM(nome_prodotto)) = LOWER($2)
           AND id <> $3`,
        [req.appartamento.id, nuovoNome, prodottoId]
      );
      if (dup.rows.length > 0) {
        return res.status(409).json({
          errore: 'Esiste già un altro prodotto con questo nome nell’inventario.',
        });
      }
    }

    const updateRes = await pool.query(
      `UPDATE inventario
       SET nome_prodotto = $1, stato = $2, aggiornato_il = NOW()
       WHERE id = $3 AND appartamento_id = $4
       RETURNING id, appartamento_id, nome_prodotto, stato, creato_il, aggiornato_il`,
      [nuovoNome, nuovoStato, prodottoId, req.appartamento.id]
    );

    res.json(updateRes.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        errore: 'Esiste già un altro prodotto con questo nome nell’inventario.',
      });
    }
    console.error('Errore modifica prodotto:', err.message);
    res.status(500).json({ errore: 'Errore interno durante la modifica del prodotto.' });
  }
});

// PATCH /api/inventario/:id/stato - Cambio stato rapido (RF4.2)
router.patch('/inventario/:id/stato', verificaToken, verificaAppartenenza, async (req, res) => {
  const prodottoId = parseId(req.params.id);
  if (!prodottoId) {
    return res.status(400).json({ errore: 'ID prodotto non valido.' });
  }

  const { stato } = req.body;
  if (!STATI_VALIDI.has(stato)) {
    return res.status(400).json({
      errore: 'Stato non valido. Valori ammessi: disponibile, in_esaurimento, esaurito.',
    });
  }

  try {
    const check = await trovaProdottoAutorizzato(prodottoId, req.appartamento.id);
    if (check.errore) {
      return res.status(check.errore.status).json({ errore: check.errore.messaggio });
    }

    const updateRes = await pool.query(
      `UPDATE inventario
       SET stato = $1, aggiornato_il = NOW()
       WHERE id = $2 AND appartamento_id = $3
       RETURNING id, appartamento_id, nome_prodotto, stato, creato_il, aggiornato_il`,
      [stato, prodottoId, req.appartamento.id]
    );

    res.json(updateRes.rows[0]);
  } catch (err) {
    console.error('Errore cambio stato prodotto:', err.message);
    res.status(500).json({ errore: 'Errore interno durante l’aggiornamento dello stato.' });
  }
});

// POST /api/inventario/:id/ripristina - Segna come acquistato e riporta a "disponibile" (RF4.4)
router.post('/inventario/:id/ripristina', verificaToken, verificaAppartenenza, async (req, res) => {
  const prodottoId = parseId(req.params.id);
  if (!prodottoId) {
    return res.status(400).json({ errore: 'ID prodotto non valido.' });
  }

  try {
    const check = await trovaProdottoAutorizzato(prodottoId, req.appartamento.id);
    if (check.errore) {
      return res.status(check.errore.status).json({ errore: check.errore.messaggio });
    }

    const updateRes = await pool.query(
      `UPDATE inventario
       SET stato = 'disponibile', aggiornato_il = NOW()
       WHERE id = $1 AND appartamento_id = $2
       RETURNING id, appartamento_id, nome_prodotto, stato, creato_il, aggiornato_il`,
      [prodottoId, req.appartamento.id]
    );

    res.json(updateRes.rows[0]);
  } catch (err) {
    console.error('Errore ripristino prodotto:', err.message);
    res.status(500).json({ errore: 'Errore interno durante il ripristino del prodotto.' });
  }
});

// DELETE /api/inventario/:id - Elimina un prodotto (RF4.1)
router.delete('/inventario/:id', verificaToken, verificaAppartenenza, async (req, res) => {
  const prodottoId = parseId(req.params.id);
  if (!prodottoId) {
    return res.status(400).json({ errore: 'ID prodotto non valido.' });
  }

  try {
    const check = await trovaProdottoAutorizzato(prodottoId, req.appartamento.id);
    if (check.errore) {
      return res.status(check.errore.status).json({ errore: check.errore.messaggio });
    }

    await pool.query(
      'DELETE FROM inventario WHERE id = $1 AND appartamento_id = $2',
      [prodottoId, req.appartamento.id]
    );

    res.json({ messaggio: 'Prodotto eliminato con successo.', id: prodottoId });
  } catch (err) {
    console.error('Errore eliminazione prodotto:', err.message);
    res.status(500).json({ errore: 'Errore interno durante l’eliminazione del prodotto.' });
  }
});

module.exports = router;