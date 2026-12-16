const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const verificaToken = require('../middleware/verificaToken');
const verificaAppartenenza = require('../middleware/appartenenza');

const STATI_VALIDI = new Set(['attivo', 'chiuso']);

function parseId(valore) {
  const id = Number(valore);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * Calcola l'esito finale di un sondaggio chiuso:
 * - 'nessun_voto' se totale voti = 0
 * - 'vincitore' se c'è un'unica opzione con il massimo dei voti
 * - 'parita' se due o più opzioni condividono il massimo dei voti
 */
function calcolaEsito(opzioni) {
  const totaleVoti = opzioni.reduce((acc, o) => acc + o.voti, 0);
  if (totaleVoti === 0) {
    return {
      tipo: 'nessun_voto',
      opzioni_vincenti: [],
      max_voti: 0,
    };
  }

  const maxVoti = Math.max(...opzioni.map((o) => o.voti));
  const vincenti = opzioni.filter((o) => o.voti === maxVoti);

  return {
    tipo: vincenti.length === 1 ? 'vincitore' : 'parita',
    opzioni_vincenti: vincenti,
    max_voti: maxVoti,
  };
}

/**
 * RF5.3 - Chiusura automatica senza processi in background:
 * chiude i sondaggi attivi della casa se scaduti o se hanno votato tutti i membri.
 */
async function chiudiSondaggiScadutiOCompletati(db, appartamentoId) {
  await db.query(
    `UPDATE sondaggi s
     SET stato = 'chiuso',
         chiuso_il = NOW()
     WHERE s.appartamento_id = $1
       AND s.stato = 'attivo'
       AND (
         s.scade_il <= NOW()
         OR (
           EXISTS (
             SELECT 1
             FROM membri_appartamento m
             WHERE m.appartamento_id = s.appartamento_id
           )
           AND NOT EXISTS (
             SELECT 1
             FROM membri_appartamento m
             WHERE m.appartamento_id = s.appartamento_id
               AND NOT EXISTS (
                 SELECT 1
                 FROM voti v
                 WHERE v.sondaggio_id = s.id
                   AND v.utente_uid = m.utente_uid
               )
           )
         )
       )`,
    [appartamentoId]
  );
}

async function caricaSondaggi(db, appartamentoId, utenteUid, { stato, sondaggioId } = {}) {
  const params = [appartamentoId];
  let where = 's.appartamento_id = $1';

  if (stato) {
    params.push(stato);
    where += ` AND s.stato = $${params.length}`;
  }
  if (sondaggioId) {
    params.push(sondaggioId);
    where += ` AND s.id = $${params.length}`;
  }

  const sondaggiRes = await db.query(
    `SELECT s.id, s.appartamento_id, s.domanda, s.creato_da,
            u.nome AS creatore_nome, u.cognome AS creatore_cognome,
            s.scade_il, s.stato, s.chiuso_il, s.creato_il
     FROM sondaggi s
     JOIN utenti u ON u.firebase_uid = s.creato_da
     WHERE ${where}
     ORDER BY
       CASE WHEN s.stato = 'attivo' THEN 0 ELSE 1 END,
       s.chiuso_il DESC NULLS LAST,
       s.scade_il ASC,
       s.id DESC`,
    params
  );

  if (sondaggiRes.rows.length === 0) {
    return [];
  }

  const ids = sondaggiRes.rows.map((s) => s.id);

  const [opzioniRes, mieiVotiRes] = await Promise.all([
    db.query(
      `SELECT o.id, o.sondaggio_id, o.testo, COUNT(v.utente_uid)::INT AS voti
       FROM sondaggi_opzioni o
       LEFT JOIN voti v ON v.opzione_id = o.id
       WHERE o.sondaggio_id = ANY($1)
       GROUP BY o.id, o.sondaggio_id, o.testo
       ORDER BY o.id ASC`,
      [ids]
    ),
    db.query(
      `SELECT v.sondaggio_id, v.opzione_id, o.testo
       FROM voti v
       JOIN sondaggi_opzioni o ON o.id = v.opzione_id
       WHERE v.sondaggio_id = ANY($1) AND v.utente_uid = $2`,
      [ids, utenteUid]
    ),
  ]);

  const opzioniPerSondaggio = new Map();
  for (const op of opzioniRes.rows) {
    if (!opzioniPerSondaggio.has(op.sondaggio_id)) {
      opzioniPerSondaggio.set(op.sondaggio_id, []);
    }
    opzioniPerSondaggio.get(op.sondaggio_id).push({
      id: op.id,
      testo: op.testo,
      voti: op.voti,
    });
  }

  const mioVotoPerSondaggio = new Map();
  for (const v of mieiVotiRes.rows) {
    mioVotoPerSondaggio.set(v.sondaggio_id, {
      opzione_id: v.opzione_id,
      testo: v.testo,
    });
  }

  return sondaggiRes.rows.map((s) => {
    const opzioni = opzioniPerSondaggio.get(s.id) || [];
    const totaleVoti = opzioni.reduce((acc, o) => acc + o.voti, 0);
    return {
      ...s,
      opzioni,
      totale_voti: totaleVoti,
      mio_voto: mioVotoPerSondaggio.get(s.id) || null,
      esito: s.stato === 'chiuso' ? calcolaEsito(opzioni) : null,
    };
  });
}

// GET /api/sondaggi - Elenco sondaggi (attivi, storico o tutti) (RF5.1, RF5.3)
// Opzionale: ?stato=attivo | chiuso
router.get('/sondaggi', verificaToken, verificaAppartenenza, async (req, res) => {
  const { stato } = req.query;

  if (stato !== undefined && !STATI_VALIDI.has(stato)) {
    return res.status(400).json({
      errore: 'Stato non valido. Valori ammessi: attivo, chiuso.',
    });
  }

  try {
    await chiudiSondaggiScadutiOCompletati(pool, req.appartamento.id);
    const sondaggi = await caricaSondaggi(pool, req.appartamento.id, req.user.uid, { stato });
    res.json({ sondaggi });
  } catch (err) {
    console.error('Errore lettura sondaggi:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento dei sondaggi.' });
  }
});

// GET /api/sondaggi/:id - Dettaglio di un singolo sondaggio
router.get('/sondaggi/:id', verificaToken, verificaAppartenenza, async (req, res) => {
  const sondaggioId = parseId(req.params.id);
  if (!sondaggioId) {
    return res.status(400).json({ errore: 'ID sondaggio non valido.' });
  }

  try {
    const check = await pool.query(
      'SELECT id, appartamento_id FROM sondaggi WHERE id = $1',
      [sondaggioId]
    );
    if (check.rows.length === 0) {
      return res.status(404).json({ errore: 'Sondaggio non trovato.' });
    }
    if (check.rows[0].appartamento_id !== req.appartamento.id) {
      return res.status(403).json({ errore: 'Non sei autorizzato ad accedere a questo sondaggio.' });
    }

    await chiudiSondaggiScadutiOCompletati(pool, req.appartamento.id);
    const [sondaggio] = await caricaSondaggi(pool, req.appartamento.id, req.user.uid, { sondaggioId });
    res.json(sondaggio);
  } catch (err) {
    console.error('Errore lettura sondaggio:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento del sondaggio.' });
  }
});

// POST /api/sondaggi - Crea un nuovo sondaggio con almeno 2 opzioni e scadenza futura (RF5.1)
router.post('/sondaggi', verificaToken, verificaAppartenenza, async (req, res) => {
  const { domanda, opzioni, scade_il } = req.body;

  if (typeof domanda !== 'string' || !domanda.trim()) {
    return res.status(400).json({ errore: 'La domanda del sondaggio è obbligatoria.' });
  }
  const domandaPulita = domanda.trim();
  if (domandaPulita.length > 300) {
    return res.status(400).json({ errore: 'La domanda non può superare 300 caratteri.' });
  }

  if (!Array.isArray(opzioni) || opzioni.length < 2) {
    return res.status(400).json({ errore: 'Inserisci almeno due opzioni di risposta.' });
  }

  const opzioniPulite = [];
  const viste = new Set();
  for (const op of opzioni) {
    if (typeof op !== 'string' || !op.trim()) {
      return res.status(400).json({ errore: 'Tutte le opzioni devono contenere testo valido.' });
    }
    const testo = op.trim();
    if (testo.length > 200) {
      return res.status(400).json({ errore: 'Ogni opzione non può superare 200 caratteri.' });
    }
    const chiaveNorm = testo.toLowerCase();
    if (viste.has(chiaveNorm)) {
      return res.status(400).json({ errore: 'Le opzioni del sondaggio devono essere tutte diverse.' });
    }
    viste.add(chiaveNorm);
    opzioniPulite.push(testo);
  }

  if (typeof scade_il !== 'string' || Number.isNaN(Date.parse(scade_il))) {
    return res.status(400).json({ errore: 'Inserisci una data e ora di chiusura valida.' });
  }
  const dataScadenza = new Date(scade_il);
  if (dataScadenza.getTime() <= Date.now()) {
    return res.status(400).json({ errore: 'La data e ora di chiusura deve essere nel futuro.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const sondaggioRes = await client.query(
      `INSERT INTO sondaggi (appartamento_id, domanda, creato_da, scade_il, stato)
       VALUES ($1, $2, $3, $4, 'attivo')
       RETURNING id`,
      [req.appartamento.id, domandaPulita, req.user.uid, dataScadenza.toISOString()]
    );
    const sondaggioId = sondaggioRes.rows[0].id;

    for (const testo of opzioniPulite) {
      await client.query(
        `INSERT INTO sondaggi_opzioni (sondaggio_id, testo)
         VALUES ($1, $2)`,
        [sondaggioId, testo]
      );
    }

    await client.query('COMMIT');

    const [sondaggioCreato] = await caricaSondaggi(pool, req.appartamento.id, req.user.uid, {
      sondaggioId,
    });
    res.status(201).json(sondaggioCreato);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Errore creazione sondaggio:', err.message);
    res.status(500).json({ errore: 'Errore interno durante la creazione del sondaggio.' });
  } finally {
    client.release();
  }
});

// POST /api/sondaggi/:id/vota - Registra il voto dell'utente (RF5.2, RF5.3, RNF3.2)
router.post('/sondaggi/:id/vota', verificaToken, verificaAppartenenza, async (req, res) => {
  const sondaggioId = parseId(req.params.id);
  if (!sondaggioId) {
    return res.status(400).json({ errore: 'ID sondaggio non valido.' });
  }

  const { opzione_id, chiave_richiesta } = req.body;
  const opzioneId = parseId(opzione_id);
  if (!opzioneId) {
    return res.status(400).json({ errore: 'Seleziona un’opzione valida.' });
  }
  if (typeof chiave_richiesta !== 'string' || !chiave_richiesta.trim()) {
    return res.status(400).json({ errore: 'Chiave di richiesta mancante.' });
  }
  const chiavePulita = chiave_richiesta.trim();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Blocca la riga del sondaggio per evitare race condition sulla chiusura automatica
    const sondaggioRes = await client.query(
      'SELECT id, appartamento_id, stato, scade_il FROM sondaggi WHERE id = $1 FOR UPDATE',
      [sondaggioId]
    );
    if (sondaggioRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ errore: 'Sondaggio non trovato.' });
    }
    if (sondaggioRes.rows[0].appartamento_id !== req.appartamento.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ errore: 'Non sei autorizzato a votare in questo sondaggio.' });
    }

    // Controllo idempotenza (RNF3.2): se la stessa chiave è già stata registrata da questo utente
    const votoEsistenteChiave = await client.query(
      'SELECT sondaggio_id, utente_uid FROM voti WHERE chiave_richiesta = $1',
      [chiavePulita]
    );
    if (votoEsistenteChiave.rows.length > 0) {
      const esistente = votoEsistenteChiave.rows[0];
      if (esistente.sondaggio_id === sondaggioId && esistente.utente_uid === req.user.uid) {
        await chiudiSondaggiScadutiOCompletati(client, req.appartamento.id);
        await client.query('COMMIT');
        const [sondaggioAggiornato] = await caricaSondaggi(pool, req.appartamento.id, req.user.uid, {
          sondaggioId,
        });
        return res.status(200).json(sondaggioAggiornato);
      }
      await client.query('ROLLBACK');
      return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
    }

    // Chiude il sondaggio se nel frattempo è scaduto
    await chiudiSondaggiScadutiOCompletati(client, req.appartamento.id);
    const statoAttuale = await client.query('SELECT stato FROM sondaggi WHERE id = $1', [sondaggioId]);
    if (statoAttuale.rows[0].stato === 'chiuso') {
      await client.query('ROLLBACK');
      return res.status(400).json({ errore: 'Il sondaggio è già chiuso.' });
    }

    // Controlla se l'utente ha già votato in questo sondaggio
    const giaVotato = await client.query(
      'SELECT 1 FROM voti WHERE sondaggio_id = $1 AND utente_uid = $2',
      [sondaggioId, req.user.uid]
    );
    if (giaVotato.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ errore: 'Hai già votato a questo sondaggio.' });
    }

    // Verifica che l'opzione appartenga davvero a questo sondaggio
    const opzioneCheck = await client.query(
      'SELECT id FROM sondaggi_opzioni WHERE id = $1 AND sondaggio_id = $2',
      [opzioneId, sondaggioId]
    );
    if (opzioneCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ errore: 'Opzione non valida per questo sondaggio.' });
    }

    await client.query(
      `INSERT INTO voti (sondaggio_id, utente_uid, opzione_id, chiave_richiesta)
       VALUES ($1, $2, $3, $4)`,
      [sondaggioId, req.user.uid, opzioneId, chiavePulita]
    );

    // Se con questo voto hanno votato tutti i membri della casa, chiude subito il sondaggio
    await chiudiSondaggiScadutiOCompletati(client, req.appartamento.id);

    await client.query('COMMIT');

    const [sondaggioAggiornato] = await caricaSondaggi(pool, req.appartamento.id, req.user.uid, {
      sondaggioId,
    });
    res.status(201).json(sondaggioAggiornato);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      if (err.constraint === 'voti_pkey') {
        return res.status(409).json({ errore: 'Hai già votato a questo sondaggio.' });
      }
      const dup = await pool.query(
        'SELECT sondaggio_id, utente_uid FROM voti WHERE chiave_richiesta = $1',
        [chiavePulita]
      );
      if (
        dup.rows.length > 0 &&
        dup.rows[0].sondaggio_id === sondaggioId &&
        dup.rows[0].utente_uid === req.user.uid
      ) {
        const [sondaggioAggiornato] = await caricaSondaggi(pool, req.appartamento.id, req.user.uid, {
          sondaggioId,
        });
        return res.status(200).json(sondaggioAggiornato);
      }
      return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
    }
    console.error('Errore registrazione voto:', err.message);
    res.status(500).json({ errore: 'Errore interno durante la registrazione del voto.' });
  } finally {
    client.release();
  }
});

module.exports = router;