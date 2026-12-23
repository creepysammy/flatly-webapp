const express = require('express');
const router = express.Router();
const pool = require('../db/pool');
const verificaToken = require('../middleware/verificaToken');
const verificaAppartenenza = require('../middleware/appartenenza');

/**
 * Chiude eventuali sondaggi scaduti o completati prima di calcolare i contatori della dashboard.
 */
async function chiudiSondaggiScadutiOCompletati(appartamentoId) {
  await pool.query(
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

/**
 * RF3.4 + RF4.5 - Costruisce le notifiche in-app per l'utente:
 * 1) Faccende assegnate all'utente scadute o in scadenza entro 24 ore
 * 2) Prodotti esauriti nella casa (lista "Da Comprare")
 */
async function caricaNotifiche(appartamentoId, utenteUid) {
  const [faccendeRes, esauritiRes] = await Promise.all([
    pool.query(
      `SELECT id, nome, data_scadenza
       FROM faccende
       WHERE appartamento_id = $1
         AND assegnatario_uid = $2
         AND data_scadenza <= NOW() + INTERVAL '24 hours'
       ORDER BY data_scadenza ASC, id ASC`,
      [appartamentoId, utenteUid]
    ),
    pool.query(
      `SELECT id, nome_prodotto, aggiornato_il
       FROM inventario
       WHERE appartamento_id = $1
         AND stato = 'esaurito'
       ORDER BY aggiornato_il DESC, id DESC`,
      [appartamentoId]
    ),
  ]);

  const adesso = Date.now();
  const notifiche = [];

  for (const f of faccendeRes.rows) {
    const scaduta = new Date(f.data_scadenza).getTime() < adesso;
    notifiche.push({
      tipo: scaduta ? 'faccenda_scaduta' : 'faccenda_in_scadenza',
      titolo: f.nome,
      messaggio: scaduta
        ? 'Faccenda scaduta: tocca a te completarla.'
        : 'Faccenda in scadenza entro 24 ore.',
      riferimento_id: f.id,
      link: '/faccende.html',
      urgente: scaduta,
      data: f.data_scadenza,
    });
  }

  for (const p of esauritiRes.rows) {
    notifiche.push({
      tipo: 'prodotto_esaurito',
      titolo: p.nome_prodotto,
      messaggio: 'Prodotto esaurito: aggiunto alla lista Da Comprare.',
      riferimento_id: p.id,
      link: '/inventario.html',
      urgente: false,
      data: p.aggiornato_il,
    });
  }

  return {
    notifiche,
    conteggi: {
      faccende: faccendeRes.rows.length,
      prodotti_esauriti: esauritiRes.rows.length,
      totale: notifiche.length,
    },
  };
}

// GET /api/notifiche - Notifiche in-app (RF3.4, RF4.5)
router.get('/notifiche', verificaToken, verificaAppartenenza, async (req, res) => {
  try {
    const dati = await caricaNotifiche(req.appartamento.id, req.user.uid);
    res.json(dati);
  } catch (err) {
    console.error('Errore caricamento notifiche:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento delle notifiche.' });
  }
});

// GET /api/dashboard - Riepilogo aggregato della schermata Home in una sola richiesta (RNF2.1)
router.get('/dashboard', verificaToken, verificaAppartenenza, async (req, res) => {
  const appartamentoId = req.appartamento.id;
  const utenteUid = req.user.uid;

  try {
    await chiudiSondaggiScadutiOCompletati(appartamentoId);

    const [
      casaRes,
      saldoRes,
      mieFaccendeRes,
      daComprareRes,
      sondaggiRes,
      datiNotifiche,
    ] = await Promise.all([
      pool.query(
        `SELECT a.id, a.nome, a.codice_invito,
                (SELECT COUNT(*)::INT FROM membri_appartamento m WHERE m.appartamento_id = a.id) AS numero_membri
         FROM appartamenti a
         WHERE a.id = $1`,
        [appartamentoId]
      ),
      pool.query(
        `SELECT
           COALESCE((SELECT SUM(importo_centesimi) FROM spese WHERE appartamento_id = $1 AND pagatore_uid = $2), 0)::INT AS totale_pagato_centesimi,
           COALESCE((SELECT SUM(sb.quota_centesimi) FROM spese_beneficiari sb JOIN spese s ON s.id = sb.spesa_id WHERE s.appartamento_id = $1 AND sb.utente_uid = $2), 0)::INT AS totale_dovuto_centesimi,
           COALESCE((SELECT SUM(importo_centesimi) FROM rimborsi WHERE appartamento_id = $1 AND da_uid = $2), 0)::INT AS rimborsi_inviati_centesimi,
           COALESCE((SELECT SUM(importo_centesimi) FROM rimborsi WHERE appartamento_id = $1 AND a_uid = $2), 0)::INT AS rimborsi_ricevuti_centesimi`,
        [appartamentoId, utenteUid]
      ),
      pool.query(
        `SELECT id, nome, ricorrenza, data_scadenza
         FROM faccende
         WHERE appartamento_id = $1 AND assegnatario_uid = $2
         ORDER BY data_scadenza ASC, id ASC
         LIMIT 5`,
        [appartamentoId, utenteUid]
      ),
      pool.query(
        `SELECT id, nome_prodotto, aggiornato_il
         FROM inventario
         WHERE appartamento_id = $1 AND stato = 'esaurito'
         ORDER BY LOWER(nome_prodotto) ASC, id ASC`,
        [appartamentoId]
      ),
      pool.query(
        `SELECT
           COUNT(*)::INT AS sondaggi_attivi,
           COUNT(*) FILTER (
             WHERE NOT EXISTS (
               SELECT 1
               FROM voti v
               WHERE v.sondaggio_id = s.id AND v.utente_uid = $2
             )
           )::INT AS sondaggi_da_votare
         FROM sondaggi s
         WHERE s.appartamento_id = $1 AND s.stato = 'attivo'`,
        [appartamentoId, utenteUid]
      ),
      caricaNotifiche(appartamentoId, utenteUid),
    ]);

    const s = saldoRes.rows[0];
    const saldoCentesimi =
      s.totale_pagato_centesimi -
      s.totale_dovuto_centesimi +
      s.rimborsi_inviati_centesimi -
      s.rimborsi_ricevuti_centesimi;

    const adesso = Date.now();
    const prossimeFaccende = mieFaccendeRes.rows.map((f) => ({
      ...f,
      scaduta: new Date(f.data_scadenza).getTime() < adesso,
    }));

    res.json({
      appartamento: {
        ...casaRes.rows[0],
        mio_ruolo: req.appartamento.ruolo,
      },
      finanze: {
        saldo_centesimi: saldoCentesimi,
        totale_pagato_centesimi: s.totale_pagato_centesimi,
        totale_dovuto_centesimi: s.totale_dovuto_centesimi,
        rimborsi_inviati_centesimi: s.rimborsi_inviati_centesimi,
        rimborsi_ricevuti_centesimi: s.rimborsi_ricevuti_centesimi,
      },
      faccende: {
        mie_prossime: prossimeFaccende,
        in_scadenza_o_scadute_count: datiNotifiche.conteggi.faccende,
      },
      inventario: {
        da_comprare_count: daComprareRes.rows.length,
        da_comprare: daComprareRes.rows,
      },
      sondaggi: {
        attivi_count: sondaggiRes.rows[0].sondaggi_attivi,
        da_votare_count: sondaggiRes.rows[0].sondaggi_da_votare,
      },
      notifiche: datiNotifiche.notifiche,
      notifiche_count: datiNotifiche.conteggi.totale,
    });
  } catch (err) {
    console.error('Errore caricamento dashboard:', err.message);
    res.status(500).json({ errore: 'Errore interno nel caricamento della dashboard.' });
  }
});

module.exports = router;
