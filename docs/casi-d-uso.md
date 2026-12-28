# Casi d'Uso — Flatly (UC1–UC13)

Documentazione dei **13 casi d'uso principali** del sistema **Flatly**, coerente con il Diagramma dei Casi d'Uso (Sezione 4.5, Figura 2) della Relazione Finale di Progetto e con i requisiti funzionali (`RF1.1`–`RF5.3`) e non funzionali (`RNF`).

- **Corso:** Ingegneria del Software — CdL triennale in Ingegneria Informatica (DEI), Politecnico di Bari (A.A. 2026-2027)
- **Autori:** Alessandro Piepoli (Utente A), Samuele Tamburrano (Utente B)

---

## Attori del Sistema
| Attore | Tipo | Descrizione |
| --- | --- | --- |
| **Utente (Coinquilino)** | Primario | Persona registrata e associata a un appartamento. Inserisce spese e rimborsi, gestisce inventario e lista spesa, completa turni, vota nei sondaggi, gestisce il proprio profilo e può uscire dalla casa o richiedere la cancellazione GDPR. |
| **Amministratore dell'Appartamento** | Primario (eredita da *Utente*) | Coinquilino che crea la casa (o subentra come membro più anziano all'uscita dell'ultimo admin). Oltre alle funzioni di *Utente*, rinomina la casa, rigenera i codici invito e rimuove i membri con saldo `0,00 €`. |
| **Firebase Authentication** | Secondario (esterno) | Gestisce identità, registrazione, autenticazione Email/Password, recupero password ed emissione dei token JWT verificati dal back-end. |

---

## Riepilogo UC1–UC13

| ID | Caso d'uso | Macro-area | Attori | Requisiti | Relazioni UML |
| --- | --- | --- | --- | --- | --- |
| UC1 | Accesso / Login | Account e Appartamento | Utente, Firebase Auth | RF1.1, RNF4.1 | Esteso da UC2 |
| UC2 | Registrazione | Account e Appartamento | Utente, Firebase Auth | RF1.1, RNF4.3 | `<<extend>>` di UC1 |
| UC3 | Profilo e Cancellazione GDPR | Account e Appartamento | Utente | RNF4.3 | — |
| UC4 | Crea / Entra / Esci da Casa | Account e Appartamento | Utente | RF1.2–RF1.4 | — |
| UC5 | Gestione Membri e Inviti | Account e Appartamento | Amministratore | RF1.3, privilegi admin | — |
| UC6 | Inserimento Spesa | Gestione Finanziaria | Utente | RF2.1–RF2.3, RNF2.2, RNF3.2 | Specializzazioni: Equa / Personalizzata; `<<include>>` UC8; può estendere UC9 |
| UC7 | Registrazione Rimborso | Gestione Finanziaria | Utente | RF2.5, RNF3.2 | `<<include>>` UC8 |
| UC8 | Calcolo e Vista Saldi Netti | Gestione Finanziaria | Utente | RF2.4 | Incluso da UC6 e UC7 |
| UC9 | Conferma Acquisto | Inventario e Lista Spesa | Utente | RF4.4 | Esteso opzionalmente da UC6 |
| UC10 | Gestione Inventario | Inventario e Lista Spesa | Utente | RF4.1, RF4.2 | Esteso da UC11 |
| UC11 | Lista Spesa e Alert Scorte | Inventario e Lista Spesa | Utente | RF4.3, RF4.5 | `<<extend>>` di UC10 |
| UC12 | Gestione Faccende e Turni | Faccende Domestiche | Utente | RF3.1–RF3.4, RNF3.2 | — |
| UC13 | Sondaggi e Votazioni | Sondaggi e Decisioni | Utente | RF5.1–RF5.3, RNF3.2 | — |

---

## Schede dettagliate dei Casi d'Uso

### UC1 — Accesso / Login
- **Attori:** Utente, Firebase Authentication.
- **Requisiti:** RF1.1, RNF4.1.
- **Pagina / API:** `index.html` → `GET /api/me`.
- **Precondizioni:** l'utente possiede già un account registrato su Firebase Authentication.
- **Flusso principale:**
  1. L'utente inserisce e-mail e password in `index.html` su connessione HTTPS.
  2. Firebase Authentication verifica le credenziali e rilascia un token JWT.
  3. Il client invoca `GET /api/me` con il token JWT.
  4. Il sistema reindirizza a `dashboard.html` (se l'utente ha già una casa) o a `setup-casa.html` (se non appartiene a nessuna casa).
- **Flussi alternativi / eccezioni:**
  - *Credenziali errate:* Firebase rifiuta l'accesso e l'interfaccia mostra un errore leggibile.
  - *Utente non registrato:* estensione verso **UC2 (Registrazione)**.
  - *Password dimenticata:* avvio flusso di recupero password tramite Firebase.
- **Postcondizioni:** sessione utente autenticata attiva.

### UC2 — Registrazione
- **Attori:** Utente, Firebase Authentication.
- **Requisiti:** RF1.1, RNF4.3.
- **Pagina / API:** `register.html`, `privacy.html` → `POST /api/utenti`.
- **Precondizioni:** indirizzo e-mail non ancora registrato.
- **Flusso principale:**
  1. L'utente apre `register.html`, compila nome, cognome, e-mail e password.
  2. L'utente legge l'informativa (`privacy.html`) e accetta il consenso privacy.
  3. Firebase crea l'account e rilascia il token JWT.
  4. Il client invia `POST /api/utenti` per salvare il profilo e il timestamp del consenso (`consenso_privacy_il`) su PostgreSQL.
- **Eccezioni:** e-mail già in uso, password troppo debole o consenso privacy non spuntato bloccano la registrazione.
- **Postcondizioni:** profilo creato su Firebase e PostgreSQL; utente pronto per UC4.

### UC3 — Profilo e Cancellazione GDPR
- **Attori:** Utente.
- **Requisiti:** RNF4.3.
- **Pagina / API:** `profilo.html` → `POST /api/utenti/me/cancellazione` *(nella relazione preliminare era indicato come `DELETE /api/me`)*.
- **Precondizioni:** utente autenticato.
- **Flusso principale:**
  1. L'utente visualizza i propri dati anagrafici, il ruolo e lo stato dell'appartamento su `profilo.html`.
  2. Nella sezione di gestione account seleziona **Richiedi cancellazione account** e conferma esplicitamente.
  3. Il server registra la richiesta in `richieste_cancellazione` (`stato: "in_attesa"`) e tenta l'invio della notifica e-mail agli amministratori via API HTTPS di Resend (o SMTP se `RESEND_API_KEY` non è impostata).
  4. L'interfaccia mostra il messaggio *"Richiesta inviata: sarà evasa entro 30 giorni."* e disabilita il pulsante.
- **Eccezioni:**
  - *Richiesta già presente:* risposta `409 Conflict`, il pulsante resta bloccato.
  - *Errore SMTP:* la richiesta resta comunque salvata su database.
- **Postcondizioni:** richiesta GDPR registrata; rimozione profilo e anonimizzazione dei dati personali eseguite manualmente dagli amministratori entro 30 giorni.

### UC4 — Crea / Entra / Esci da Casa
- **Attori:** Utente.
- **Requisiti:** RF1.2, RF1.3, RF1.4.
- **Pagine / API:** `setup-casa.html`, `profilo.html` → `POST /api/appartamenti`, `POST /api/appartamenti/entra`, `POST /api/appartamenti/mio/esci`.
- **Precondizioni:** utente autenticato (`Crea`/`Entra`: privo di casa; `Esci`: membro di una casa).
- **Flusso principale:**
  - *Creazione:* l'utente inserisce nome (e indirizzo opzionale); il server crea la casa, genera un codice invito univoco di 6 caratteri e assegna il ruolo `admin`.
  - *Ingresso:* l'utente inserisce il codice invito di 6 caratteri e viene associato come `membro`.
  - *Uscita:* da `profilo.html` l'utente conferma l'uscita; se il saldo netto è esattamente `0`, il server lo rimuove, riassegna le eventuali faccende al membro successivo, promuove il membro entrato per primo se era l'ultimo `admin` ed elimina la casa se era l'ultimo membro.
- **Eccezioni:**
  - *Codice errato o tentativi eccessivi:* `404` oppure `429 Too Many Requests` (limite 10 tentativi ogni 15 minuti).
  - *Uscita con saldo ≠ 0:* `409 Conflict` con `saldo_centesimi` e indicazione a saldare in `spese.html`.
- **Postcondizioni:** stato di appartenenza aggiornato coerentemente su PostgreSQL.

### UC5 — Gestione Membri e Inviti
- **Attori:** Amministratore dell'Appartamento.
- **Requisiti:** RF1.3, privilegi di amministrazione.
- **Pagina / API:** `profilo.html` → `PATCH /api/appartamenti/mio`, `POST /api/appartamenti/mio/rigenera-codice`, `DELETE /api/membri/:uid` *(nella relazione indicato anche come `/api/appartamenti/mio/membri/:uid`)*.
- **Precondizioni:** utente autenticato con ruolo `admin` nella casa.
- **Flusso principale:**
  1. L'amministratore può rinominare l'appartamento.
  2. Può rigenerare il codice invito (invalidando immediatamente il vecchio).
  3. Può rimuovere un altro coinquilino con saldo esattamente `0,00 €` (con riassegnazione automatica delle faccende ed eventuale eliminazione casa se ultimo membro).
- **Eccezioni:**
  - *Utente non admin:* `403 Forbidden`.
  - *Auto-rimozione:* `400 Bad Request` (va usato UC4).
  - *Membro con saldo ≠ 0:* `409 Conflict` (il pulsante **Rimuovi** è inoltre nascosto/bloccato lato UI).
- **Postcondizioni:** configurazione appartamento e lista membri aggiornate.

### UC6 — Inserimento Spesa
- **Attori:** Utente.
- **Requisiti:** RF2.1, RF2.2, RF2.3, RNF2.2, RNF3.2.
- **Pagina / API:** `spese.html` → `POST /api/spese`.
- **Precondizioni:** utente appartenente all'appartamento.
- **Flusso principale:**
  1. L'utente inserisce titolo, importo positivo, data, pagatore e beneficiari.
  2. Seleziona **Divisione equa** (quote calcolate in centesimi interi con resto deterministico) oppure **Divisione personalizzata** (quote esplicite con somma pari al totale).
  3. Il client genera una `chiave_richiesta` univoca e invia `POST /api/spese`.
  4. Il back-end esegue il salvataggio in transazione atomica e **include UC8** per restituire/aggiornare i saldi netti.
- **Eccezioni:** importo ≤ 0, quote non coincidenti con il totale (`400`) o chiave duplicata (nessuna duplicazione di record).
- **Postcondizioni:** spesa e relative quote salvate; saldi ricalcolati con somma pari a `0`.

### UC7 — Registrazione Rimborso
- **Attori:** Utente.
- **Requisiti:** RF2.5, RNF3.2.
- **Pagina / API:** `spese.html` → `POST /api/rimborsi`.
- **Precondizioni:** utente appartenente all'appartamento; almeno due membri distinti (`da_uid <> a_uid`).
- **Flusso principale:**
  1. L'utente seleziona pagatore (debitore), beneficiario (creditore), importo positivo e data.
  2. Il client allega `chiave_richiesta` e invia `POST /api/rimborsi`.
  3. Il back-end salva il rimborso in transazione e **include UC8** per aggiornare i saldi.
- **Eccezioni:** importo ≤ 0, debitore uguale a creditore o chiave già usata.
- **Postcondizioni:** rimborso registrato e saldi aggiornati con somma pari a `0`.

### UC8 — Calcolo e Vista Saldi Netti
- **Attori:** Utente.
- **Requisiti:** RF2.4.
- **Pagine / API:** `spese.html`, `dashboard.html`, `profilo.html` → `GET /api/saldi`.
- **Precondizioni:** utente appartenente all'appartamento.
- **Flusso principale:** il sistema calcola per ciascun coinquilino il saldo netto in centesimi interi (crediti pagati meno quote dovute, aggiustati per i rimborsi) e lo mostra con indicatori visivi di credito, debito o pareggio.
- **Postcondizioni:** saldi sempre coerenti e a somma zero.

### UC9 — Conferma Acquisto
- **Attori:** Utente.
- **Requisiti:** RF4.4.
- **Pagina / API:** `inventario.html` → `POST /api/inventario/:id/ripristina` *(nella modellazione preliminare indicato come `/api/lista-spesa/{id}/acquistato`)*.
- **Precondizioni:** articolo presente nell'inventario/lista spesa dell'appartamento.
- **Flusso principale:**
  1. L'utente conferma l'acquisto dell'articolo.
  2. Il sistema ripristina lo stato dell'articolo a `disponibile`, rimuovendolo dalla lista "Da Comprare".
  3. Il client chiede all'utente se desidera registrare la spesa sostenuta (estensione opzionale verso **UC6** con titolo precompilato).
- **Postcondizioni:** scorta ripristinata e aggiornata per tutti i coinquilini.

### UC10 — Gestione Inventario
- **Attori:** Utente.
- **Requisiti:** RF4.1, RF4.2.
- **Pagina / API:** `inventario.html` → `GET/POST/PUT/DELETE /api/inventario`, `PATCH /api/inventario/:id/stato`.
- **Precondizioni:** utente appartenente all'appartamento.
- **Flusso principale:** l'utente aggiunge un bene comune, ne modifica il nome o cambia lo stato tra `disponibile`, `in_esaurimento` ed `esaurito`, oppure lo elimina. Se lo stato diventa `esaurito`, viene esteso da **UC11**.
- **Eccezioni:** nome vuoto o duplicato nella stessa casa (ignorando maiuscole/minuscole) → `409 Conflict`.
- **Postcondizioni:** catalogo inventario aggiornato su database.

### UC11 — Lista Spesa e Alert Scorte
- **Attori:** Utente.
- **Requisiti:** RF4.3, RF4.5.
- **Pagine / API:** `inventario.html`, `dashboard.html`, `profilo.html` → `GET /api/inventario?stato=esaurito`, `GET /api/notifiche`.
- **Precondizioni:** estensione attivata da UC10 quando lo stato di un articolo è `esaurito`.
- **Flusso principale:** l'articolo compare automaticamente nella lista "Da Comprare" e `GET /api/notifiche` espone un alert visivo in-app (campanella, dashboard e profilo) per tutti i membri della casa.
- **Postcondizioni:** visibilità condivisa entro 20 secondi (polling) o al caricamento pagina.

### UC12 — Gestione Faccende e Turni
- **Attori:** Utente.
- **Requisiti:** RF3.1–RF3.4, RNF3.2.
- **Pagine / API:** `faccende.html`, `dashboard.html` → `GET/POST /api/faccende`, `POST /api/faccende/:id/completa`, `DELETE /api/faccende/:id`, `GET /api/notifiche`.
- **Precondizioni:** utente appartenente all'appartamento.
- **Flusso principale:**
  1. Un membro crea una faccenda periodica (`giornaliera`, `settimanale` o `mensile`).
  2. Il sistema assegna i turni in modo ciclico sequenziale (*Round-Robin*).
  3. 24 ore prima della scadenza, il sistema genera una notifica in-app per l'incaricato.
  4. L'incaricato completa il turno (`POST /api/faccende/:id/completa` con `chiave_richiesta`); il sistema registra l'esecuzione nello storico, avanza al membro successivo e ricalcola la scadenza.
- **Eccezioni:** tentativo di completare un turno non assegnato a sé (`403 Forbidden`); doppio invio riconosciuto dalla chiave univoca.
- **Postcondizioni:** storico aggiornato e nuovo incaricato visibile a tutti.

### UC13 — Sondaggi e Votazioni
- **Attori:** Utente.
- **Requisiti:** RF5.1–RF5.3, RNF3.2.
- **Pagine / API:** `sondaggi.html`, `dashboard.html` → `GET/POST /api/sondaggi`, `GET /api/sondaggi/:id`, `POST /api/sondaggi/:id/vota`.
- **Precondizioni:** utente appartenente all'appartamento.
- **Flusso principale:**
  1. Un membro crea un sondaggio con domanda, almeno 2 opzioni e scadenza.
  2. Ogni membro esprime un solo voto (`chiave_richiesta`).
  3. Al raggiungimento della scadenza o al voto di tutti i membri, il sondaggio si chiude automaticamente e l'esito viene archiviato nello storico consultabile da tutti.
- **Eccezioni:** doppio voto dello stesso utente (`409 Conflict`) vs ritentativo valido con stessa chiave (`200 OK`).
- **Postcondizioni:** voto univoco registrato; sondaggio chiuso e risultati disponibili.

---

## Vincoli di integrità (V1–V4)
- **V1 (Casa e Uscita — RF1.4):** un utente appartiene al massimo a un appartamento e può uscirne solo con `saldo_centesimi = 0`.
- **V2 (Spese — RF2.2–RF2.4):** importi in centesimi interi positivi; somma delle quote uguale all'importo della spesa; somma dei saldi dell'appartamento sempre uguale a `0`.
- **V3 (Inventario — RF4.3, RF4.5):** lo stato `esaurito` include automaticamente l'articolo nella lista "Da Comprare" e genera un alert per tutti i membri.
- **V4 (Sondaggi — RF5.1–RF5.3):** almeno 2 opzioni, massimo 1 voto per membro e chiusura automatica alla scadenza o al voto di tutti i membri.

---

## Nota di allineamento implementativo
Rispetto ai nomi preliminari comparsi nei diagrammi UML della Relazione Finale, il repository implementa gli endpoint effettivi documentati in `docs/api.md`:
- ingresso casa: `POST /api/appartamenti/entra` (invece di `/join`);
- ripristino articolo acquistato: `POST /api/inventario/:id/ripristina` (invece di `/api/lista-spesa/{id}/acquistato`);
- rimozione membro: `DELETE /api/membri/:uid`;
- richiesta cancellazione GDPR: `POST /api/utenti/me/cancellazione` salvata su `richieste_cancellazione` con notifica via Resend/SMTP (invece di `DELETE /api/me`).
