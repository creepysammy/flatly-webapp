const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const express = require('express');
const cors = require('cors');
const pool = require('./db/pool');
const verificaToken = require('./middleware/verificaToken');

const crypto = require('crypto');
const verificaAppartenenza = require('./middleware/appartenenza');
const { limiterInvito } = require('./middleware/ratelimit');
const finanzeRoutes = require('./routes/finanze');
const inventarioRoutes = require('./routes/inventario');
const sondaggiRoutes = require('./routes/sondaggi');
const faccendeRoutes = require('./routes/faccende');
const compression = require('compression');
const dashboardRoutes = require('./routes/dashboard');
const gestioneCasaRoutes = require('./routes/gestioneCasa');
const accountRoutes = require('./routes/account');




const app = express();
app.use(compression());


app.set('trust proxy', 1);

const PORT = process.env.PORT || 3000;

// Parser JSON per leggere il body delle richieste
app.use(express.json());

// CORS attivo SOLO in sviluppo per Live Server (porta 5500)
if (process.env.NODE_ENV !== 'production') {
  app.use(
    cors({
      origin: ['http://localhost:5500', 'http://127.0.0.1:5500'],
    })
  );
}

// Serve i file statici del front-end
app.use(express.static(path.join(__dirname, '..', 'frontend')));

function generaCodiceInvito() {
  const caratteri = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let codice = 'FLT-';
  for (let i = 0; i < 6; i++) {
    codice += caratteri[crypto.randomInt(0, caratteri.length)];
  }
  return codice;
}

// Rotta di verifica stato server + database
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connesso' });
  } catch (err) {
    console.error('Errore connessione DB:', err.message);
    res.status(500).json({ status: 'errore', database: 'non connesso' });
  }
});

// POST /api/utenti - Salva profilo e consenso privacy dopo registrazione Firebase
app.post('/api/utenti', verificaToken, async (req, res) => {
  const { nome, cognome, consenso_privacy } = req.body;
  const { uid, email } = req.user;

  if (!nome || !cognome || !consenso_privacy) {
    return res.status(400).json({
      errore: 'Nome, cognome e consenso alla privacy sono obbligatori.',
    });
  }

  try {
    const result = await pool.query(
      `INSERT INTO utenti (firebase_uid, nome, cognome, email, consenso_privacy_il)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (firebase_uid) DO UPDATE
       SET nome = EXCLUDED.nome, cognome = EXCLUDED.cognome
       RETURNING firebase_uid, nome, cognome, email, consenso_privacy_il`,
      [uid, nome.trim(), cognome.trim(), email]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Errore salvataggio utente:', err.message);
    res.status(500).json({ errore: 'Errore interno durante il salvataggio del profilo.' });
  }
});

// GET /api/me - Restituisce il profilo e verifica se l'utente ha già una casa
app.get('/api/me', verificaToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.firebase_uid, u.nome, u.cognome, u.email, u.consenso_privacy_il,
              m.appartamento_id, m.ruolo
       FROM utenti u
       LEFT JOIN membri_appartamento m ON u.firebase_uid = m.utente_uid
       WHERE u.firebase_uid = $1`,
      [req.user.uid]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ errore: 'Profilo utente non trovato.' });
    }

    const row = result.rows[0];
    res.json({
      firebase_uid: row.firebase_uid,
      nome: row.nome,
      cognome: row.cognome,
      email: row.email,
      consenso_privacy_il: row.consenso_privacy_il,
      ha_casa: Boolean(row.appartamento_id),
      appartamento_id: row.appartamento_id || null,
      ruolo: row.ruolo || null,
    });
  } catch (err) {
    console.error('Errore lettura profilo:', err.message);
    res.status(500).json({ errore: 'Errore interno del server.' });
  }
});

// POST /api/appartamenti - Crea un nuovo appartamento e imposta il creatore come admin
app.post('/api/appartamenti', verificaToken, async (req, res) => {
  const { nome, indirizzo } = req.body;
  const { uid } = req.user;

  if (!nome || !nome.trim()) {
    return res.status(400).json({ errore: 'Il nome dell’appartamento è obbligatorio.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Controlla se l'utente fa già parte di una casa
    const esistente = await client.query(
      'SELECT id FROM membri_appartamento WHERE utente_uid = $1',
      [uid]
    );
    if (esistente.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ errore: 'Fai già parte di un appartamento.' });
    }

    const codiceInvito = generaCodiceInvito();

    const appResult = await client.query(
      `INSERT INTO appartamenti (nome, indirizzo, codice_invito, creato_da)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nome, indirizzo, codice_invito, creato_da, creato_il`,
      [nome.trim(), indirizzo ? indirizzo.trim() : null, codiceInvito, uid]
    );

    const appartamento = appResult.rows[0];

    await client.query(
      `INSERT INTO membri_appartamento (appartamento_id, utente_uid, ruolo)
       VALUES ($1, $2, 'admin')`,
      [appartamento.id, uid]
    );

    await client.query('COMMIT');

    res.status(201).json({
      ...appartamento,
      ruolo: 'admin',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23503') {
      return res.status(404).json({ errore: 'Profilo utente non trovato. Completa prima la registrazione.' });
    }
    console.error('Errore creazione appartamento:', err.message);
    res.status(500).json({ errore: 'Errore interno durante la creazione dell’appartamento.' });
  } finally {
    client.release();
  }
});

// POST /api/appartamenti/entra - Entra in un appartamento tramite codice invito
app.post('/api/appartamenti/entra', limiterInvito, verificaToken, async (req, res) => {
  const { codice_invito } = req.body;
  const { uid } = req.user;

  if (!codice_invito || !codice_invito.trim()) {
    return res.status(400).json({ errore: 'Inserisci un codice invito valido.' });
  }

  const codicePulito = codice_invito.trim().toUpperCase();

  try {
    // Controlla se l'utente ha già una casa
    const esistente = await pool.query(
      'SELECT id FROM membri_appartamento WHERE utente_uid = $1',
      [uid]
    );
    if (esistente.rows.length > 0) {
      return res.status(409).json({ errore: 'Fai già parte di un appartamento.' });
    }

    // Cerca l'appartamento corrispondente al codice
    const appResult = await pool.query(
      'SELECT id, nome, indirizzo, codice_invito, creato_da, creato_il FROM appartamenti WHERE codice_invito = $1',
      [codicePulito]
    );
    if (appResult.rows.length === 0) {
      return res.status(404).json({ errore: 'Codice invito non valido o inesistente.' });
    }

    const appartamento = appResult.rows[0];

    await pool.query(
      `INSERT INTO membri_appartamento (appartamento_id, utente_uid, ruolo)
       VALUES ($1, $2, 'membro')`,
      [appartamento.id, uid]
    );

    res.status(200).json({
      ...appartamento,
      ruolo: 'membro',
    });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(404).json({ errore: 'Profilo utente non trovato. Completa prima la registrazione.' });
    }
    console.error('Errore ingresso appartamento:', err.message);
    res.status(500).json({ errore: 'Errore interno durante l’accesso all’appartamento.' });
  }
});

// GET /api/appartamenti/mio - Dettagli del proprio appartamento ed elenco coinquilini
app.get('/api/appartamenti/mio', verificaToken, verificaAppartenenza, async (req, res) => {
  try {
    const appResult = await pool.query(
      'SELECT id, nome, indirizzo, codice_invito, creato_da, creato_il FROM appartamenti WHERE id = $1',
      [req.appartamento.id]
    );

    const membriResult = await pool.query(
      `SELECT u.firebase_uid, u.nome, u.cognome, u.email, m.ruolo, m.entrato_il
       FROM membri_appartamento m
       JOIN utenti u ON u.firebase_uid = m.utente_uid
       WHERE m.appartamento_id = $1
       ORDER BY m.entrato_il ASC`,
      [req.appartamento.id]
    );

    res.json({
      ...appResult.rows[0],
      ruolo_utente: req.appartamento.ruolo,
      membri: membriResult.rows,
    });
  } catch (err) {
    console.error('Errore lettura appartamento:', err.message);
    res.status(500).json({ errore: 'Errore interno del server.' });
  }
});

app.use('/api', finanzeRoutes);
app.use('/api', inventarioRoutes);
app.use('/api', sondaggiRoutes);
app.use('/api', faccendeRoutes);
app.use('/api', dashboardRoutes);
app.use('/api', gestioneCasaRoutes);
app.use('/api', accountRoutes);


app.listen(PORT, () => {
  console.log(`Server Flatly avviato su http://localhost:${PORT}`);
});