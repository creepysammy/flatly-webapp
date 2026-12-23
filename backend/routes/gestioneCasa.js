const express = require('express');
const crypto = require('node:crypto');
const router = express.Router();
const pool = require('../db/pool');
const verificaToken = require('../middleware/verificaToken');
const verificaAppartenenza = require('../middleware/appartenenza');

function verificaAdmin(req, res, next) {
  if (req.appartamento.ruolo !== 'admin') {
    return res.status(403).json({
      errore: 'Operazione riservata all’Amministratore dell’appartamento.',
    });
  }
  next();
}

function generaCodiceInvito() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

// PATCH /api/appartamenti/mio - Rinomina l'appartamento (solo Admin)
router.patch(
  '/appartamenti/mio',
  verificaToken,
  verificaAppartenenza,
  verificaAdmin,
  async (req, res) => {
    const { nome } = req.body;

    if (typeof nome !== 'string' || !nome.trim()) {
      return res.status(400).json({ errore: 'Il nuovo nome dell’appartamento è obbligatorio.' });
    }

    const nomePulito = nome.trim();
    if (nomePulito.length > 100) {
      return res.status(400).json({ errore: 'Il nome dell’appartamento non può superare 100 caratteri.' });
    }

    try {
      const updateRes = await pool.query(
        `UPDATE appartamenti
         SET nome = $1
         WHERE id = $2
         RETURNING id, nome, codice_invito`,
        [nomePulito, req.appartamento.id]
      );

      res.json(updateRes.rows[0]);
    } catch (err) {
      console.error('Errore rinomina appartamento:', err.message);
      res.status(500).json({ errore: 'Errore interno durante la rinomina dell’appartamento.' });
    }
  }
);

// POST /api/appartamenti/mio/rigenera-codice - Genera un nuovo codice invito (solo Admin)
router.post(
  '/appartamenti/mio/rigenera-codice',
  verificaToken,
  verificaAppartenenza,
  verificaAdmin,
  async (req, res) => {
    try {
      for (let tentativo = 0; tentativo < 5; tentativo++) {
        const nuovoCodice = generaCodiceInvito();
        try {
          const updateRes = await pool.query(
            `UPDATE appartamenti
             SET codice_invito = $1
             WHERE id = $2
             RETURNING id, nome, codice_invito`,
            [nuovoCodice, req.appartamento.id]
          );
          return res.json(updateRes.rows[0]);
        } catch (err) {
          if (err.code === '23505') {
            continue;
          }
          throw err;
        }
      }

      res.status(500).json({ errore: 'Impossibile generare un codice invito univoco. Riprova.' });
    } catch (err) {
      console.error('Errore rigenerazione codice invito:', err.message);
      res.status(500).json({ errore: 'Errore interno durante la rigenerazione del codice invito.' });
    }
  }
);

module.exports = router;
