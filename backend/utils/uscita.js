const { calcolaProssimoAssegnatario } = require('./faccende');

function creaErroreHttp(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

async function calcolaSaldoUtente(client, appartamentoId, utenteUid) {
  const { rows } = await client.query(
    `SELECT (
       COALESCE((
         SELECT SUM(importo_centesimi)
         FROM spese
         WHERE appartamento_id = $1 AND pagatore_uid = $2
       ), 0)
       - COALESCE((
         SELECT SUM(sb.quota_centesimi)
         FROM spese_beneficiari sb
         JOIN spese s ON s.id = sb.spesa_id
         WHERE s.appartamento_id = $1 AND sb.utente_uid = $2
       ), 0)
       + COALESCE((
         SELECT SUM(importo_centesimi)
         FROM rimborsi
         WHERE appartamento_id = $1 AND da_uid = $2
       ), 0)
       - COALESCE((
         SELECT SUM(importo_centesimi)
         FROM rimborsi
         WHERE appartamento_id = $1 AND a_uid = $2
       ), 0)
     )::BIGINT AS saldo_centesimi`,
    [appartamentoId, utenteUid]
  );

  return BigInt(rows[0].saldo_centesimi);
}

/**
 * RF1.4 - Rimuove un membro dall'appartamento applicando tutte le regole:
 * - saldo esattamente 0 (interi con BigInt), altrimenti 409 Conflict
 * - se era l'ultimo membro, elimina la casa (ON DELETE CASCADE elimina i dati collegati)
 * - riassegna le faccende del membro uscente al successivo in ordine di entrato_il
 * - se esce l'unico admin, promuove il membro rimasto entrato per primo
 */
async function rimuoviMembroConRegole(pool, { appartamentoId, targetUid }) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Serializza operazioni concorrenti di uscita/rimozione sullo stesso appartamento
    await client.query('SELECT id FROM appartamenti WHERE id = $1 FOR UPDATE', [
      appartamentoId,
    ]);

    const { rows: membri } = await client.query(
      `SELECT utente_uid, ruolo
       FROM membri_appartamento
       WHERE appartamento_id = $1
       ORDER BY entrato_il ASC, utente_uid ASC
       FOR UPDATE`,
      [appartamentoId]
    );

    const target = membri.find((m) => m.utente_uid === targetUid);
    if (!target) {
      throw creaErroreHttp(404, 'Membro non trovato in questo appartamento.');
    }

    const saldoCentesimi = await calcolaSaldoUtente(client, appartamentoId, targetUid);
    if (saldoCentesimi !== 0n) {
      throw creaErroreHttp(
        409,
        'Impossibile uscire: salda prima i tuoi debiti (o incassa i crediti) con i coinquilini.',
        { saldo_centesimi: Number(saldoCentesimi) }
      );
    }

    // Caso 1: ultimo membro -> DELETE su appartamenti attiva ON DELETE CASCADE su tutte le tabelle figlie
    if (membri.length === 1) {
      await client.query('DELETE FROM appartamenti WHERE id = $1', [appartamentoId]);
      await client.query('COMMIT');
      return {
        casa_eliminata: true,
        nuovo_admin_uid: null,
        faccende_riassegnate: 0,
      };
    }

    // Caso 2: riassegna le faccende al membro successivo usando la utility già esistente
    const membriOrdinatiUid = membri.map((m) => m.utente_uid);
    const prossimoUid = calcolaProssimoAssegnatario(membriOrdinatiUid, targetUid);

    const faccendeRes = await client.query(
      `UPDATE faccende
       SET assegnatario_uid = $1
       WHERE appartamento_id = $2
         AND assegnatario_uid = $3`,
      [prossimoUid, appartamentoId, targetUid]
    );

    // Caso 3: se esce l'ultimo admin, promuove il membro rimasto entrato per primo
    const membriRimasti = membri.filter((m) => m.utente_uid !== targetUid);
    let nuovoAdminUid = null;

    if (target.ruolo === 'admin' && !membriRimasti.some((m) => m.ruolo === 'admin')) {
      nuovoAdminUid = membriRimasti[0].utente_uid;
      await client.query(
        `UPDATE membri_appartamento
         SET ruolo = 'admin'
         WHERE appartamento_id = $1 AND utente_uid = $2`,
        [appartamentoId, nuovoAdminUid]
      );
    }

    // Rimuove solo l'appartenenza: storico spese, rimborsi, voti e completamenti resta integro
    await client.query(
      `DELETE FROM membri_appartamento
       WHERE appartamento_id = $1 AND utente_uid = $2`,
      [appartamentoId, targetUid]
    );

    await client.query('COMMIT');
    return {
      casa_eliminata: false,
      nuovo_admin_uid: nuovoAdminUid,
      faccende_riassegnate: faccendeRes.rowCount,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { rimuoviMembroConRegole, calcolaSaldoUtente };
