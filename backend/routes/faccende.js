const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const verificaToken = require('../middleware/verificaToken');
const verificaAppartenenza = require('../middleware/appartenenza');
const {
  RICORRENZE_VALIDE,
  calcolaNuovaScadenza,
  calcolaProssimoAssegnatario,
} = require('../utils/faccende');

function parseId(valore) {
  const id = Number(valore);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function caricaFaccende(db, appartamentoId, utenteUid, ruoloUtente, faccendaId = null) {
  const params = [appartamentoId];
  let where = 'f.appartamento_id = $1';

  if (faccendaId) {
    params.push(faccendaId);
    where += ' AND f.id = $2';
  }

  const faccendeRes = await db.query(
    `SELECT f.id, f.appartamento_id, f.nome, f.descrizione, f.ricorrenza,
            f.assegnatario_uid,
            ua.nome AS assegnatario_nome, ua.cognome AS assegnatario_cognome,
            f.data_scadenza, f.creato_da, f.creato_il,
            uc.completato_il AS ultimo_completamento_il,
            uc.utente_uid AS ultimo_completato_da_uid,
            uu.nome AS ultimo_completato_da_nome,
            uu.cognome AS ultimo_completato_da_cognome
     FROM faccende f
     JOIN utenti ua ON ua.firebase_uid = f.assegnatario_uid
     LEFT JOIN LATERAL (
       SELECT fc.completato_il, fc.utente_uid
       FROM faccende_completamenti fc
       WHERE fc.faccenda_id = f.id
       ORDER BY fc.completato_il DESC, fc.id DESC
       LIMIT 1
     ) uc ON TRUE
     LEFT JOIN utenti uu ON uu.firebase_uid = uc.utente_uid
     WHERE ${where}
     ORDER BY f.data_scadenza ASC, f.id ASC`,
    params
  );

  return faccendeRes.rows.map((f) => ({
    ...f,
    scaduta: new Date(f.data_scadenza).getTime() < Date.now(),
    puo_completare: f.assegnatario_uid === utenteUid || ruoloUtente === 'admin',
  }));
}

// GET /api/faccende - Elenco faccende attive + storico completamenti recenti (RF3.1, RF3.3)
router.get('/faccende', verificaToken, verificaAppartenenza, async (req, res) => {
  try {
    const [faccende, storicoRes] = await Promise.all([
      caricaFaccende(pool, req.appartamento.id, req.user.uid, req.appartamento.ruolo),
      pool.query(
        `SELECT fc.id, fc.faccenda_id, f.nome AS faccenda_nome,
                fc.utente_uid, u.nome, u.cognome, fc.completato_il
         FROM faccende_completamenti fc
         JOIN faccende f ON f.id = fc.faccenda_id
         JOIN utenti u ON u.firebase_uid = fc.utente_uid
         WHERE f.appartamento_id = $1
         ORDER BY fc.completato_il DESC, fc.id DESC
         LIMIT 30`,
        [req.appartamento.id]
      ),
    ]);

    res.json({
      faccende,
      storico_completamenti: storicoRes.rows,
    });
  } catch (err) {
    console.error('Errore lettura faccende:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento delle faccende.' });
  }
});

// POST /api/faccende - Crea una nuova faccenda (primo assegnatario = chi la crea) (RF3.1)
router.post('/faccende', verificaToken, verificaAppartenenza, async (req, res) => {
  const { nome, descrizione = '', ricorrenza } = req.body;

  if (typeof nome !== 'string' || !nome.trim()) {
    return res.status(400).json({ errore: 'Il nome della faccenda è obbligatorio.' });
  }
  const nomePulito = nome.trim();
  if (nomePulito.length > 150) {
    return res.status(400).json({ errore: 'Il nome della faccenda non può superare 150 caratteri.' });
  }

  if (descrizione !== undefined && typeof descrizione !== 'string') {
    return res.status(400).json({ errore: 'La descrizione deve essere un testo.' });
  }
  const descrizionePulita = (descrizione || '').trim();

  if (!RICORRENZE_VALIDE.has(ricorrenza)) {
    return res.status(400).json({
      errore: 'Ricorrenza non valida. Valori ammessi: giornaliera, settimanale, mensile.',
    });
  }

  const primaScadenza = calcolaNuovaScadenza(new Date(), ricorrenza);

  try {
    const insertRes = await pool.query(
      `INSERT INTO faccende (
         appartamento_id, nome, descrizione, ricorrenza,
         assegnatario_uid, data_scadenza, creato_da
       )
       VALUES ($1, $2, $3, $4, $5, $6, $5)
       RETURNING id`,
      [
        req.appartamento.id,
        nomePulito,
        descrizionePulita,
        ricorrenza,
        req.user.uid,
        primaScadenza.toISOString(),
      ]
    );

    const [faccendaCreata] = await caricaFaccende(
      pool,
      req.appartamento.id,
      req.user.uid,
      req.appartamento.ruolo,
      insertRes.rows[0].id
    );

    res.status(201).json(faccendaCreata);
  } catch (err) {
    console.error('Errore creazione faccenda:', err.message);
    res.status(500).json({ errore: 'Errore interno durante la creazione della faccenda.' });
  }
});

// POST /api/faccende/:id/completa - Completa la faccenda, registra timestamp e passa il turno (RF3.2, RF3.3, RNF3.2)
router.post('/faccende/:id/completa', verificaToken, verificaAppartenenza, async (req, res) => {
  const faccendaId = parseId(req.params.id);
  if (!faccendaId) {
    return res.status(400).json({ errore: 'ID faccenda non valido.' });
  }

  const { chiave_richiesta } = req.body;
  if (typeof chiave_richiesta !== 'string' || !chiave_richiesta.trim()) {
    return res.status(400).json({ errore: 'Chiave di richiesta mancante.' });
  }
  const chiavePulita = chiave_richiesta.trim();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Blocca la riga della faccenda per evitare doppi passaggi di turno simultanei
    const faccendaRes = await client.query(
      `SELECT id, appartamento_id, ricorrenza, assegnatario_uid
       FROM faccende
       WHERE id = $1
       FOR UPDATE`,
      [faccendaId]
    );

    if (faccendaRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ errore: 'Faccenda non trovata.' });
    }

    const faccenda = faccendaRes.rows[0];
    if (faccenda.appartamento_id !== req.appartamento.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ errore: 'Non sei autorizzato ad accedere a questa faccenda.' });
    }

    // Controllo idempotenza (RNF3.2): se la stessa chiave è già stata registrata per questa faccenda
    const esistenteRes = await client.query(
      `SELECT id, faccenda_id, utente_uid, completato_il, chiave_richiesta
       FROM faccende_completamenti
       WHERE chiave_richiesta = $1`,
      [chiavePulita]
    );

    if (esistenteRes.rows.length > 0) {
      const esistente = esistenteRes.rows[0];
      if (esistente.faccenda_id === faccendaId && esistente.utente_uid === req.user.uid) {
        await client.query('COMMIT');
        const [faccendaAggiornata] = await caricaFaccende(
          pool,
          req.appartamento.id,
          req.user.uid,
          req.appartamento.ruolo,
          faccendaId
        );
        return res.status(200).json({
          faccenda: faccendaAggiornata,
          completamento: esistente,
        });
      }
      await client.query('ROLLBACK');
      return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
    }

    // Solo l'assegnatario di turno o l'Amministratore può segnare la faccenda come completata
    if (faccenda.assegnatario_uid !== req.user.uid && req.appartamento.ruolo !== 'admin') {
      await client.query('ROLLBACK');
      return res.status(403).json({
        errore: 'Solo chi è di turno (o l’Amministratore) può contrassegnare questa faccenda come completata.',
      });
    }

    // Membri attivi in ordine di ingresso (RF3.2)
    const membriRes = await client.query(
      `SELECT utente_uid
       FROM membri_appartamento
       WHERE appartamento_id = $1
       ORDER BY entrato_il ASC, utente_uid ASC`,
      [req.appartamento.id]
    );
    const membriUid = membriRes.rows.map((r) => r.utente_uid);
    const prossimoAssegnatario = calcolaProssimoAssegnatario(membriUid, faccenda.assegnatario_uid);

    const completatoIl = new Date();
    const nuovaScadenza = calcolaNuovaScadenza(completatoIl, faccenda.ricorrenza);

    const insertComp = await client.query(
      `INSERT INTO faccende_completamenti (faccenda_id, utente_uid, completato_il, chiave_richiesta)
       VALUES ($1, $2, $3, $4)
       RETURNING id, faccenda_id, utente_uid, completato_il, chiave_richiesta`,
      [faccendaId, req.user.uid, completatoIl.toISOString(), chiavePulita]
    );

    await client.query(
      `UPDATE faccende
       SET assegnatario_uid = $1, data_scadenza = $2
       WHERE id = $3`,
      [prossimoAssegnatario, nuovaScadenza.toISOString(), faccendaId]
    );

    await client.query('COMMIT');

    const [faccendaAggiornata] = await caricaFaccende(
      pool,
      req.appartamento.id,
      req.user.uid,
      req.appartamento.ruolo,
      faccendaId
    );

    res.status(201).json({
      faccenda: faccendaAggiornata,
      completamento: insertComp.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      const dup = await pool.query(
        `SELECT id, faccenda_id, utente_uid, completato_il, chiave_richiesta
         FROM faccende_completamenti
         WHERE chiave_richiesta = $1`,
        [chiavePulita]
      );
      if (
        dup.rows.length > 0 &&
        dup.rows[0].faccenda_id === faccendaId &&
        dup.rows[0].utente_uid === req.user.uid
      ) {
        const [faccendaAggiornata] = await caricaFaccende(
          pool,
          req.appartamento.id,
          req.user.uid,
          req.appartamento.ruolo,
          faccendaId
        );
        return res.status(200).json({
          faccenda: faccendaAggiornata,
          completamento: dup.rows[0],
        });
      }
      return res.status(409).json({ errore: 'Chiave di richiesta già utilizzata.' });
    }
    console.error('Errore completamento faccenda:', err.message);
    res.status(500).json({ errore: 'Errore interno durante il completamento della faccenda.' });
  } finally {
    client.release();
  }
});

// DELETE /api/faccende/:id - Elimina una faccenda (RF3.1)
router.delete('/faccende/:id', verificaToken, verificaAppartenenza, async (req, res) => {
  const faccendaId = parseId(req.params.id);
  if (!faccendaId) {
    return res.status(400).json({ errore: 'ID faccenda non valido.' });
  }

  try {
    const check = await pool.query(
      'SELECT id, appartamento_id FROM faccende WHERE id = $1',
      [faccendaId]
    );

    if (check.rows.length === 0) {
      return res.status(404).json({ errore: 'Faccenda non trovata.' });
    }
    if (check.rows[0].appartamento_id !== req.appartamento.id) {
      return res.status(403).json({ errore: 'Non sei autorizzato a eliminare questa faccenda.' });
    }

    await pool.query(
      'DELETE FROM faccende WHERE id = $1 AND appartamento_id = $2',
      [faccendaId, req.appartamento.id]
    );

    res.json({ messaggio: 'Faccenda eliminata con successo.', id: faccendaId });
  } catch (err) {
    console.error('Errore eliminazione faccenda:', err.message);
    res.status(500).json({ errore: 'Errore interno durante l’eliminazione della faccenda.' });
  }
});

module.exports = router;
