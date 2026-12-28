const nodemailer = require('nodemailer');

function creaTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    return null;
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    secure: String(SMTP_SECURE).toLowerCase() === 'true',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 5000,
  });
}

async function inviaNotificaCancellazione({ utente, richiesta }) {
  const destinatari = process.env.ADMIN_NOTIFY_EMAIL;
  const transporter = creaTransporter();
  const apiKey = process.env.RESEND_API_KEY;

  if ((!apiKey && !transporter) || !destinatari) {
    console.warn(
      '[MAILER] Configurazione SMTP o ADMIN_NOTIFY_EMAIL mancante: richiesta salvata solo su DB.',
      { richiestaId: richiesta.id, utenteUid: utente.firebase_uid }
    );
    return { inviata: false };
  }

  const mittente = process.env.SMTP_FROM || process.env.SMTP_USER;
  const testo = [
    'Nuova richiesta di cancellazione account su Flatly.',
    '',
    `ID richiesta: ${richiesta.id}`,
    `Data richiesta: ${new Date(richiesta.richiesta_il).toISOString()}`,
    `Firebase UID: ${utente.firebase_uid}`,
    `Nome: ${utente.nome} ${utente.cognome}`,
    `Email: ${utente.email}`,
    '',
    'Seguire docs/procedura-cancellazione.md entro 30 giorni.',
  ].join('\n');

  const oggetto = `[Flatly] Richiesta cancellazione account - ID ${richiesta.id}`;

  // Il piano gratuito di Render blocca le porte SMTP: in produzione si usa un'API HTTPS
  if (apiKey) {
    const risposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || 'onboarding@resend.dev',
        to: destinatari.split(',').map((d) => d.trim()),
        subject: oggetto,
        text: testo,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!risposta.ok) {
      throw new Error(`Invio email fallito (HTTP ${risposta.status})`);
    }
  } else {
    await transporter.sendMail({ from: mittente, to: destinatari, subject: oggetto, text: testo });
  }

  return { inviata: true };
}

module.exports = { inviaNotificaCancellazione };
