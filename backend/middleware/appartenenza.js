const pool = require('../db/pool');

async function verificaAppartenenza(req, res, next) {
  try {
    const result = await pool.query(
      'SELECT appartamento_id, ruolo FROM membri_appartamento WHERE utente_uid = $1',
      [req.user.uid]
    );

    if (result.rows.length === 0) {
      return res.status(403).json({
        errore: 'Accesso negato: non appartieni ancora a nessun appartamento.',
      });
    }

    const { appartamento_id, ruolo } = result.rows[0];

    // Se una rotta futura contiene :appartamentoId nell'URL, verifica che sia la propria casa
    if (req.params.appartamentoId && Number(req.params.appartamentoId) !== appartamento_id) {
      return res.status(403).json({
        errore: 'Accesso negato: non hai i permessi per questo appartamento.',
      });
    }

    req.appartamento = {
      id: appartamento_id,
      ruolo,
    };

    next();
  } catch (err) {
    console.error('Errore verifica appartenenza:', err.message);
    return res.status(500).json({ errore: 'Errore interno del server.' });
  }
}

module.exports = verificaAppartenenza;