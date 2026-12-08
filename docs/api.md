# Documentazione API – Flatly

Tutte le rotte protette richiedono l'header HTTP:
`Authorization: Bearer <FIREBASE_ID_TOKEN>`

---

## 1. Verifica stato server
Controlla che il server Express e il database PostgreSQL siano attivi.

- **Metodo e URL:** `GET /api/health`
- **Autenticazione:** No
- **Risposta `200 OK`:**
```json
{
  "status": "ok",
  "database": "connesso"
}
```
- **Errori possibili:**
  - `500 Internal Server Error`: il database non è raggiungibile.

---

## 2. Registrazione / salvataggio profilo utente
Salva nome, cognome, email e data/ora del consenso alla privacy subito dopo la registrazione su Firebase.

- **Metodo e URL:** `POST /api/utenti`
- **Autenticazione:** Sì (Token Firebase)
- **Dati in ingresso (Body JSON):**
```json
{
  "nome": "Mario",
  "cognome": "Rossi",
  "consenso_privacy": true
}
```
- **Risposta `201 Created`:**
```json
{
  "firebase_uid": "abc123xyz",
  "nome": "Mario",
  "cognome": "Rossi",
  "email": "mario.rossi@example.com",
  "consenso_privacy_il": "2026-11-25T12:00:00.000Z"
}
```
- **Errori possibili:**
  - `400 Bad Request`: mancano nome, cognome o consenso alla privacy.
  - `401 Unauthorized`: token mancante, scaduto o non valido.
  - `500 Internal Server Error`: errore interno del server.

---

## 3. Profilo utente corrente
Restituisce i dati dell'utente autenticato e indica se appartiene già a una casa.

- **Metodo e URL:** `GET /api/me`
- **Autenticazione:** Sì (Token Firebase)
- **Risposta `200 OK`:**
```json
{
  "firebase_uid": "abc123xyz",
  "nome": "Mario",
  "cognome": "Rossi",
  "email": "mario.rossi@example.com",
  "consenso_privacy_il": "2026-11-25T12:00:00.000Z",
  "ha_casa": true,
  "appartamento_id": 1,
  "ruolo": "admin"
}
```
*(Se `ha_casa` è `false`, `appartamento_id` e `ruolo` valgono `null`.)*
- **Errori possibili:**
  - `401 Unauthorized`: token mancante, scaduto o non valido.
  - `404 Not Found`: profilo non ancora salvato in PostgreSQL.
  - `500 Internal Server Error`: errore interno del server.

---

## 4. Crea un nuovo appartamento
Crea una casa, genera un codice invito univoco (`FLT-XXXXXX`) e registra il creatore come `admin`.

- **Metodo e URL:** `POST /api/appartamenti`
- **Autenticazione:** Sì (Token Firebase)
- **Dati in ingresso (Body JSON):**
```json
{
  "nome": "Casa Via Roma",
  "indirizzo": "Via Roma 10, Torino"
}
```
*(Il campo `indirizzo` è facoltativo.)*
- **Risposta `201 Created`:**
```json
{
  "id": 1,
  "nome": "Casa Via Roma",
  "indirizzo": "Via Roma 10, Torino",
  "codice_invito": "FLT-8K2P9Q",
  "creato_da": "abc123xyz",
  "creato_il": "2026-12-06T09:00:00.000Z",
  "ruolo": "admin"
}
```
- **Errori possibili:**
  - `400 Bad Request`: nome dell'appartamento mancante.
  - `401 Unauthorized`: token mancante o non valido.
  - `404 Not Found`: profilo utente non presente in PostgreSQL.
  - `409 Conflict`: l'utente fa già parte di un appartamento.
  - `500 Internal Server Error`: errore interno del server.

---

## 5. Entra in un appartamento tramite codice invito
Aggiunge l'utente come `membro` a un appartamento esistente. Protetto da rate limiting (max 10 tentativi ogni 15 minuti per IP).

- **Metodo e URL:** `POST /api/appartamenti/entra`
- **Autenticazione:** Sì (Token Firebase)
- **Dati in ingresso (Body JSON):**
```json
{
  "codice_invito": "FLT-8K2P9Q"
}
```
- **Risposta `200 OK`:**
```json
{
  "id": 1,
  "nome": "Casa Via Roma",
  "indirizzo": "Via Roma 10, Torino",
  "codice_invito": "FLT-8K2P9Q",
  "creato_da": "abc123xyz",
  "creato_il": "2026-12-06T09:00:00.000Z",
  "ruolo": "membro"
}
```
- **Errori possibili:**
  - `400 Bad Request`: codice invito mancante.
  - `401 Unauthorized`: token mancante o non valido.
  - `404 Not Found`: codice invito inesistente oppure profilo utente non registrato.
  - `409 Conflict`: l'utente fa già parte di un appartamento.
  - `429 Too Many Requests`: troppi tentativi ravvicinati.
  - `500 Internal Server Error`: errore interno del server.

---

## 6. Dettagli del proprio appartamento e coinquilini
Restituisce i dati della casa dell'utente autenticato e l'elenco ordinato dei membri.

- **Metodo e URL:** `GET /api/appartamenti/mio`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "id": 1,
  "nome": "Casa Via Roma",
  "indirizzo": "Via Roma 10, Torino",
  "codice_invito": "FLT-8K2P9Q",
  "creato_da": "abc123xyz",
  "creato_il": "2026-12-06T09:00:00.000Z",
  "ruolo_utente": "admin",
  "membri": [
    {
      "firebase_uid": "abc123xyz",
      "nome": "Mario",
      "cognome": "Rossi",
      "email": "mario.rossi@example.com",
      "ruolo": "admin",
      "entrato_il": "2026-12-06T09:00:00.000Z"
    }
  ]  
}
```
  - **Errori possibili:**
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: l'utente non appartiene ancora a nessun appartamento.
  - `500 Internal Server Error`: errore interno del server.
---

## 7. Saldi dei coinquilini
Calcola dinamicamente il saldo netto di ogni membro dell'appartamento in centesimi interi (`spese pagate - quote dovute + rimborsi inviati - rimborsi ricevuti`). Saldo positivo = credito, negativo = debito.

- **Metodo e URL:** `GET /api/saldi`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "appartamento_id": 1,
  "saldi": [
    {
      "firebase_uid": "abc123xyz",
      "nome": "Mario",
      "cognome": "Rossi",
      "email": "mario.rossi@example.com",
      "ruolo": "admin",
      "totale_pagato_centesimi": 1000,
      "totale_dovuto_centesimi": 334,
      "rimborsi_inviati_centesimi": 0,
      "rimborsi_ricevuti_centesimi": 333,
      "saldo_centesimi": 333
    }
  ]
}
```
- **Errori possibili:**
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: l'utente non appartiene a nessun appartamento.
  - `500 Internal Server Error`: errore interno del server.

---

## 8. Storico spese dell'appartamento
Restituisce l'elenco delle spese della casa ordinate dalla più recente, complete di quote dei beneficiari e flag `puo_eliminare` (vero per chi ha inserito la spesa o per l'admin).

- **Metodo e URL:** `GET /api/spese`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "spese": [
    {
      "id": 12,
      "appartamento_id": 1,
      "titolo": "Bolletta Luce",
      "importo_centesimi": 1000,
      "data": "2026-12-08",
      "pagatore_uid": "abc123xyz",
      "pagatore_nome": "Mario",
      "pagatore_cognome": "Rossi",
      "creato_da": "abc123xyz",
      "tipo_divisione": "equa",
      "chiave_richiesta": "550e8400-e29b-41d4-a716-446655440000",
      "creato_il": "2026-12-08T16:30:00.000Z",
      "puo_eliminare": true,
      "quote": [
        {
          "utente_uid": "abc123xyz",
          "nome": "Mario",
          "cognome": "Rossi",
          "quota_centesimi": 334
        }
      ]
    }
  ]
}
```
- **Errori possibili:**
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: l'utente non appartiene a nessun appartamento.
  - `500 Internal Server Error`: errore interno del server.

---

## 9. Inserisci una nuova spesa (equa o personalizzata)
Salva la spesa e le relative quote in un'unica transazione SQL. Tutti gli importi sono in centesimi interi. È obbligatorio inviare una `chiave_richiesta` univoca (generata con `crypto.randomUUID()`): se la stessa chiave viene reinviata per errore di rete, non viene creato un duplicato e viene restituita la spesa già salvata (`200 OK`).

- **Metodo e URL:** `POST /api/spese`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Dati in ingresso — Divisione equa (`tipo_divisione: "equa"`):**
```json
{
  "titolo": "Bolletta Luce",
  "importo_centesimi": 1000,
  "data": "2026-12-08",
  "pagatore_uid": "abc123xyz",
  "tipo_divisione": "equa",
  "beneficiari": ["abc123xyz", "def456uvw", "ghi789rst"],
  "chiave_richiesta": "550e8400-e29b-41d4-a716-446655440000"
}
```
- **Dati in ingresso — Divisione personalizzata (`tipo_divisione: "personalizzata"`):**
```json
{
  "titolo": "Spesa supermercato",
  "importo_centesimi": 1500,
  "data": "2026-12-08",
  "pagatore_uid": "abc123xyz",
  "tipo_divisione": "personalizzata",
  "quote": [
    { "utente_uid": "abc123xyz", "quota_centesimi": 1000 },
    { "utente_uid": "def456uvw", "quota_centesimi": 500 }
  ],
  "chiave_richiesta": "770e8400-e29b-41d4-a716-446655440111"
}
```
- **Risposte di successo:**
  - `201 Created`: spesa creata (restituisce l'oggetto spesa completo con l'array `quote`).
  - `200 OK`: richiesta duplicata con `chiave_richiesta` già presente nella stessa casa (restituisce la spesa esistente senza duplicarla).
- **Errori possibili:**
  - `400 Bad Request`: campi mancanti, data non valida, importo <= 0 o non intero, somma quote diversa dall'importo, quote negative, oppure pagatore/beneficiari esterni alla casa.
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: l'utente non appartiene a nessun appartamento.
  - `409 Conflict`: `chiave_richiesta` già usata in un altro appartamento.
  - `500 Internal Server Error`: errore interno del server.

---

## 10. Elimina una spesa
Elimina una spesa e le relative quote. Consentito solo a chi ha inserito la spesa o all'Amministratore della casa.

- **Metodo e URL:** `DELETE /api/spese/:id`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "messaggio": "Spesa eliminata con successo.",
  "id": 12
}
```
- **Errori possibili:**
  - `400 Bad Request`: ID spesa non valido.
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: utente senza casa oppure non autorizzato a eliminare quella spesa.
  - `404 Not Found`: spesa inesistente o appartenente a un'altra casa.
  - `500 Internal Server Error`: errore interno del server.

---

## 11. Storico rimborsi dell'appartamento
Restituisce l'elenco dei rimborsi registrati tra i coinquilini della casa.

- **Metodo e URL:** `GET /api/rimborsi`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "rimborsi": [
    {
      "id": 3,
      "appartamento_id": 1,
      "da_uid": "def456uvw",
      "da_nome": "Luca",
      "da_cognome": "Bianchi",
      "a_uid": "abc123xyz",
      "a_nome": "Mario",
      "a_cognome": "Rossi",
      "importo_centesimi": 333,
      "data": "2026-12-08",
      "chiave_richiesta": "990e8400-e29b-41d4-a716-446655440222",
      "creato_il": "2026-12-08T17:00:00.000Z"
    }
  ]
}

---

## 13. Elenco inventario e lista della spesa
Restituisce i prodotti dell'appartamento in ordine alfabetico e il conteggio dei prodotti esauriti (`da_comprare_count`). La lista "Da Comprare" corrisponde ai prodotti filtrati con `?stato=esaurito`.

- **Metodo e URL:** `GET /api/inventario` (opzionale: `?stato=disponibile|in_esaurimento|esaurito`)
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "prodotti": [
    {
      "id": 4,
      "appartamento_id": 1,
      "nome_prodotto": "Carta Igienica",
      "stato": "esaurito",
      "creato_il": "2026-12-08T17:10:00.000Z",
      "aggiornato_il": "2026-12-08T17:15:00.000Z"
    }
  ],
  "da_comprare_count": 1
}
```
- **Errori possibili:**
  - `400 Bad Request`: valore del parametro `stato` non valido.
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: l'utente non appartiene a nessun appartamento.

---

## 14. Aggiungi un prodotto all'inventario
Inserisce un nuovo prodotto nella casa (stato predefinito: `"disponibile"`). Rifiuta nomi vuoti e duplicati nella stessa casa senza distinguere maiuscole e minuscole.

- **Metodo e URL:** `POST /api/inventario`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Dati in ingresso (Body JSON):**
```json
{
  "nome_prodotto": "Carta Igienica",
  "stato": "disponibile"
}
```
- **Risposta `201 Created`:** restituisce l'oggetto prodotto creato.
- **Errori possibili:**
  - `400 Bad Request`: nome vuoto, oltre 150 caratteri o stato non valido.
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: l'utente non appartiene a nessun appartamento.
  - `409 Conflict`: prodotto già presente nell'inventario della casa.

---

## 15. Modifica un prodotto dell'inventario
Aggiorna il nome e/o lo stato di un prodotto esistente.

- **Metodo e URL:** `PUT /api/inventario/:id`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Dati in ingresso (Body JSON — almeno uno dei due campi):**
```json
{
  "nome_prodotto": "Carta Igienica (12 rotoli)",
  "stato": "in_esaurimento"
}
```
- **Risposta `200 OK`:** restituisce il prodotto aggiornato.
- **Errori possibili:**
  - `400 Bad Request`: ID non valido, nessun campo inviato, nome vuoto o stato non valido.
  - `403 Forbidden`: prodotto appartenente a un'altra casa.
  - `404 Not Found`: prodotto inesistente.
  - `409 Conflict`: esiste già un altro prodotto con lo stesso nome nella casa.

---

## 16. Cambia stato rapido di un prodotto
Aggiorna solo lo stato del prodotto con un solo tocco (`disponibile`, `in_esaurimento`, `esaurito`).

- **Metodo e URL:** `PATCH /api/inventario/:id/stato`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Dati in ingresso (Body JSON):**
```json
{
  "stato": "esaurito"
}
```
- **Risposta `200 OK`:** restituisce il prodotto aggiornato.
- **Errori possibili:** `400`, `401`, `403` (prodotto di un'altra casa), `404`.

---

## 17. Ripristina prodotto come acquistato
Riporta lo stato del prodotto a `"disponibile"` rimuovendolo dalla scheda "Da Comprare".

- **Metodo e URL:** `POST /api/inventario/:id/ripristina`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:** restituisce il prodotto con `stato: "disponibile"`.
- **Errori possibili:** `400`, `401`, `403` (prodotto di un'altra casa), `404`.

---

## 18. Elimina un prodotto dall'inventario
Rimuove definitivamente il prodotto dalla casa.

- **Metodo e URL:** `DELETE /api/inventario/:id`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "messaggio": "Prodotto eliminato con successo.",
  "id": 4
}
```
- **Errori possibili:** `400`, `401`, `403` (prodotto di un'altra casa), `404`.

---

## 19. Elenco sondaggi (attivi e storico)
Prima di leggere i dati, chiude automaticamente eventuali sondaggi scaduti o a cui hanno votato tutti i membri della casa. Per i sondaggi chiusi include il campo `esito` (`"vincitore"`, `"parita"` oppure `"nessun_voto"`).

- **Metodo e URL:** `GET /api/sondaggi` (opzionale: `?stato=attivo|chiuso`)
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:**
```json
{
  "sondaggi": [
    {
      "id": 2,
      "appartamento_id": 1,
      "domanda": "Pizza o sushi venerdì?",
      "creato_da": "abc123xyz",
      "creatore_nome": "Mario",
      "creatore_cognome": "Rossi",
      "scade_il": "2026-12-10T20:00:00.000Z",
      "stato": "chiuso",
      "chiuso_il": "2026-12-08T18:00:00.000Z",
      "creato_il": "2026-12-08T17:30:00.000Z",
      "opzioni": [
        { "id": 5, "testo": "Pizza", "voti": 1 },
        { "id": 6, "testo": "Sushi", "voti": 1 }
      ],
      "totale_voti": 2,
      "mio_voto": { "opzione_id": 5, "testo": "Pizza" },
      "esito": {
        "tipo": "parita",
        "opzioni_vincenti": [
          { "id": 5, "testo": "Pizza", "voti": 1 },
          { "id": 6, "testo": "Sushi", "voti": 1 }
        ],
        "max_voti": 1
      }
    }
  ]
}
```
- **Errori possibili:** `400` (stato non valido), `401`, `403`.

---

## 20. Dettaglio singolo sondaggio
Restituisce i dati aggiornati di un sondaggio della propria casa (eseguendo prima la chiusura automatica se necessaria).

- **Metodo e URL:** `GET /api/sondaggi/:id`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Risposta `200 OK`:** singolo oggetto sondaggio (stesso formato della sezione 19).
- **Errori possibili:** `400`, `401`, `403` (sondaggio di un'altra casa), `404`.

---

## 21. Crea un nuovo sondaggio
Crea un sondaggio in transazione SQL con almeno 2 opzioni distinte e scadenza nel futuro.

- **Metodo e URL:** `POST /api/sondaggi`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Dati in ingresso (Body JSON):**
```json
{
  "domanda": "Che film vediamo stasera?",
  "opzioni": ["Interstellar", "Inception"],
  "scade_il": "2026-12-10T20:00:00.000Z"
}
```
- **Risposta `201 Created`:** oggetto sondaggio appena creato con gli ID delle opzioni.
- **Errori possibili:**
  - `400 Bad Request`: domanda vuota, meno di 2 opzioni, opzioni vuote/duplicate o data di chiusura nel passato/non valida.
  - `401 Unauthorized`, `403 Forbidden`.

---

## 22. Vota a un sondaggio
Registra il voto dell'utente corrente (uno solo per sondaggio) con protezione anti-duplicato tramite `chiave_richiesta`. Se l'utente è l'ultimo membro della casa a votare, chiude immediatamente il sondaggio e restituisce l'esito finale.

- **Metodo e URL:** `POST /api/sondaggi/:id/vota`
- **Autenticazione:** Sì (Token Firebase + appartenenza alla casa)
- **Dati in ingresso (Body JSON):**
```json
{
  "opzione_id": 5,
  "chiave_richiesta": "660e8400-e29b-41d4-a716-446655440333"
}
```
- **Risposte di successo:**
  - `201 Created`: voto registrato (restituisce il sondaggio aggiornato).
  - `200 OK`: ritentativo con stessa `chiave_richiesta` già salvata dallo stesso utente (idempotente).
- **Errori possibili:**
  - `400 Bad Request`: sondaggio già chiuso, opzione non appartenente al sondaggio o chiave mancante.
  - `401 Unauthorized`: token mancante o non valido.
  - `403 Forbidden`: sondaggio appartenente a un'altra casa.
  - `404 Not Found`: sondaggio inesistente.
  - `409 Conflict`: l'utente ha già votato a questo sondaggio (oppure `chiave_richiesta` usata altrove).
```
