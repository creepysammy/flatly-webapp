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