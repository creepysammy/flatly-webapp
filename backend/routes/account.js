const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const verificaToken = require('../middleware/verificaToken');
const verificaAppartenenza = require('../middleware/appartenenza');
const { rimuoviMembroConRegole } = require('../utils/uscita');
const { inviaNotificaCancellazione } = require('../utils/mailer');

function verificaAdmin(req, res, next) {
  if (req.appartamento.ruolo !== 'admin') {
    return res.status(403).json({
      errore: 'Operazione riservata all’Amministratore dell’appartamento.',
    });
  }
  next();
}

// POST /api/appartamenti/mio/esci - Uscita volontaria dalla casa (RF1.4)
router.post(
  '/appartamenti/mio/esci',
  verificaToken,
  verificaAppartenenza,
  async (req, res) => {
    try {
      const risultato = await rimuoviMembroConRegole(pool, {
        appartamentoId: req.appartamento.id,
        targetUid: req.user.uid,
      });

      return res.status(200).json({
        messaggio: risultato.casa_eliminata
          ? 'Sei uscito e, essendo l’ultimo membro, l’appartamento è stato eliminato.'
          : 'Sei uscito dall’appartamento con successo.',
        ...risultato,
      });
    } catch (err) {
      if (err.status) {
        const payload = { errore: err.message };
        if (typeof err.saldo_centesimi === 'number') {
          payload.saldo_centesimi = err.saldo_centesimi;
        }
        return res.status(err.status).json(payload);
      }
      console.error('Errore uscita appartamento:', err.message);
      return res.status(500).json({ errore: 'Errore interno del server.' });
    }
  }
);

// DELETE /api/membri/:uid - Rimozione coinquilino da parte dell'Admin (RF1.4)
router.delete(
  '/membri/:uid',
  verificaToken,
  verificaAppartenenza,
  verificaAdmin,
  async (req, res) => {
    const targetUid = String(req.params.uid || '').trim();
    if (!targetUid) {
      return res.status(400).json({ errore: 'UID membro non valido.' });
    }

    if (targetUid === req.user.uid) {
      return res.status(400).json({
        errore: 'Per lasciare l’appartamento usa la funzione Esci dall’Appartamento.',
      });
    }

    try {
      const risultato = await rimuoviMembroConRegole(pool, {
        appartamentoId: req.appartamento.id,
        targetUid,
      });

      return res.status(200).json({
        messaggio: risultato.casa_eliminata
          ? 'Membro rimosso e appartamento eliminato.'
          : 'Membro rimosso dall’appartamento con successo.',
        uid_rimosso: targetUid,
        ...risultato,
      });
    } catch (err) {
      if (err.status) {
        const payload = { errore: err.message };
        if (typeof err.saldo_centesimi === 'number') {
          payload.saldo_centesimi = err.saldo_centesimi;
        }
        return res.status(err.status).json(payload);
      }
      console.error('Errore rimozione membro:', err.message);
      return res.status(500).json({ errore: 'Errore interno del server.' });
    }
  }
);

// POST /api/utenti/me/cancellazione - Richiesta cancellazione account (RNF4.3)
// Protetta dal solo verificaToken: deve funzionare anche senza appartamento
router.post('/utenti/me/cancellazione', verificaToken, async (req, res) => {
  const uid = req.user.uid;

  try {
    const utentiRes = await pool.query(
      'SELECT firebase_uid, nome, cognome, email FROM utenti WHERE firebase_uid = $1',
      [uid]
    );
    if (utentiRes.rows.length === 0) {
      return res.status(404).json({ errore: 'Profilo utente non trovato.' });
    }

    const insertRes = await pool.query(
      `INSERT INTO richieste_cancellazione (utente_uid, stato)
       VALUES ($1, 'in_attesa')
       RETURNING id, utente_uid, richiesta_il, stato`,
      [uid]
    );
    const richiesta = insertRes.rows[0];

    let emailInviata = false;
    try {
      const esito = await inviaNotificaCancellazione({
        utente: utentiRes.rows[0],
        richiesta,
      });
      emailInviata = Boolean(esito?.inviata);
    } catch (mailErr) {
      console.error(
        'Errore invio email notifica cancellazione (richiesta comunque salvata):',
        mailErr.message
      );
    }

    return res.status(201).json({
      ...richiesta,
      email_inviata: emailInviata,
      messaggio: 'Richiesta inviata: sarà evasa entro 30 giorni.',
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        errore: 'Hai già una richiesta di cancellazione in attesa.',
      });
    }
    console.error('Errore richiesta cancellazione account:', err.message);
    return res.status(500).json({ errore: 'Errore interno del server.' });
  }
});

module.exports = router;
