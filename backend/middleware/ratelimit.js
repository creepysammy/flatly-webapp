const rateLimit = require('express-rate-limit');

const limiterInvito = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minuti
  limit: 10, // massimo 10 tentativi per IP ogni 15 minuti
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    errore: 'Troppi tentativi con il codice invito. Riprova tra 15 minuti.',
  },
});

module.exports = { limiterInvito };