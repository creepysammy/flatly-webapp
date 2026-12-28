const crypto = require('node:crypto');

// Formato unico FLT-XXXXXX, senza caratteri ambigui (0/O, 1/I)
function generaCodiceInvito() {
  const caratteri = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let codice = 'FLT-';
  for (let i = 0; i < 6; i++) {
    codice += caratteri[crypto.randomInt(0, caratteri.length)];
  }
  return codice;
}

module.exports = { generaCodiceInvito };
