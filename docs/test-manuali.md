# Report Test Manuali, Usabilità e Requisiti Non Funzionali — Flatly

Resoconto delle verifiche manuali, di usabilità, responsività, prestazioni e sicurezza eseguite sul Front-End di **Flatly** (Sezione 6 della Relazione Finale di Progetto).

- **Ambiente principale testato:** [https://flatly-webapp.onrender.com](https://flatly-webapp.onrender.com) (HTTPS, Render) e ambiente locale Docker (`http://localhost:3000`).
- **Responsabile verifiche manuali:** Alessandro Piepoli (Utente A).
- **Complemento automatico:** test `node:test` eseguiti sul server (`backend/tests/`).

---

## 1. Test funzionali manuali (RF1.1–RF5.3)

I flussi principali sono stati verificati manualmente da smartphone e computer usando account separati (ruolo `admin`, ruolo `membro` e account temporanei per le prove di rimozione/uscita/cancellazione).

| ID | Area / Requisito | Scenario verificato | Pagine coinvolte | Esito |
| --- | --- | --- | --- | --- |
| TM-01 | RF1.1 | Registrazione con consenso privacy obbligatorio, login, logout e recupero password con Firebase Auth + salvataggio su PostgreSQL | `register.html`, `privacy.html`, `index.html` | Superato |
| TM-02 | RF1.2 | Creazione appartamento, assegnazione ruolo `admin`, generazione codice invito di 6 caratteri e copia negli appunti | `setup-casa.html`, `profilo.html` | Superato |
| TM-03 | RF1.3 | Ingresso in casa da secondo account tramite codice invito; controllo visibilità membri e blocco in caso di codice errato / troppi tentativi | `setup-casa.html`, `dashboard.html` | Superato |
| TM-04 | RF1.4 | Blocco uscita con saldo ≠ 0 (`409 Conflict` e link a `spese.html`); uscita reale a saldo `0,00 €` con redirect a `setup-casa.html` su account di prova | `profilo.html`, `spese.html` | Superato |
| TM-05 | Privilegi Admin | Rinomina appartamento, rigenerazione codice invito (invalida il precedente), visibilità `Rimuovi` solo per `admin` su membri con saldo `0,00 €`; assenza controlli admin per `membro` | `profilo.html` | Superato |
| TM-06 | RF2.1–RF2.4 | Inserimento spesa con divisione equa e personalizzata; verifica saldi netti (verde credito, rosso debito) e somma sempre pari a `0,00 €` | `spese.html`, `dashboard.html` | Superato |
| TM-07 | RF2.4–RF2.5 | Registrazione rimborso tra due coinquilini, aggiornamento immediato saldi ed eliminazione spesa (creatore/admin) | `spese.html` | Superato |
| TM-08 | RF4.1–RF4.3, RF4.5 | Aggiunta/modifica/eliminazione prodotti, rifiuto duplicati (case-insensitive), stato `Esaurito` → comparsa in lista "Da Comprare" e alert nella campanella | `inventario.html`, `dashboard.html` | Superato |
| TM-09 | RF4.4 | Conferma acquisto → stato ripristinato a `Disponibile` e proposta apertura inserimento spesa precompilata | `inventario.html`, `spese.html` | Superato |
| TM-10 | RF3.1–RF3.4 | Creazione faccenda ricorrente, evidenziazione *Di turno oggi*, completamento turno (rotazione Round-Robin e ricalcolo scadenza), avviso entro 24 h | `faccende.html`, `dashboard.html` | Superato |
| TM-11 | RF5.1–RF5.3 | Creazione sondaggio (≥ 2 opzioni e scadenza), voto singolo per membro, chiusura automatica e consultazione storico esiti | `sondaggi.html`, `dashboard.html` | Superato |
| TM-12 | Notifiche in-app | Campanella nell'header: apertura/chiusura (click esterno/`Esc`), spazio tra *Notifiche* e *Vedi tutte*, chiamata singola `GET /api/notifiche` su `profilo.html`, spegnimento pallino rosso | Tutte le pagine autenticate | Superato |
| TM-13 | RNF4.3 (GDPR) | Richiesta cancellazione account con conferma esplicita, risposta presa in carico entro 30 gg e disabilitazione persistente del pulsante contro doppi invii | `profilo.html` | Superato |

---

## 2. Test di usabilità ed efficienza (`RNF1.1` e `RNF1.2`)

### `RNF1.1` — Curva di apprendimento (< 3 minuti)
- **Metodo:** prova cronometrata su **4 utenti di prova** al primo utilizzo dell'app, senza fornire istruzioni esterne.
- **Percorso misurato:** registrazione → ingresso in appartamento con codice invito → inserimento prima spesa condivisa.
- **Risultato:** tempo medio rilevato **2 min 16 s** (entro il limite di 3 minuti).
- **Esito:** **Superato**.

### `RNF1.2` — Efficienza d'uso quotidiano (≤ 4 tocchi dalla Home)
- **Metodo:** conteggio delle interazioni necessarie a partire da `dashboard.html` su smartphone.
- **Risultati misurati:**
  - Segnalazione prodotto **esaurito** (articolo già registrato): **2 tocchi**.
  - Segnalazione prodotto **esaurito** (articolo nuovo da registrare): **4 tocchi**.
  - Completamento di un **turno di faccenda**: **3 tocchi**.
- **Esito:** **Superato** (tutte le operazioni ≤ 4 interazioni).

---

## 3. Verifica responsività (`RNF1.3`)
- **Obiettivo:** adattamento corretto tra **360 px** (smartphone) e **1920 px** (desktop) senza scorrimento orizzontale né perdita di funzionalità.
- **Metodo:** ispezione visiva su diversi smartphone e modalità responsive Chrome DevTools a `360 px` e `1920 px`, controllando `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.
- **Esito:** **Superato**.

---

## 4. Prestazioni, disponibilità e integrità (`RNF2.1`, `RNF2.2`, `RNF3.1`, `RNF3.2`)

- **`RNF2.1` (Caricamento Home < 2 s nel 95% dei casi):** tempo osservato manualmente **pari a 1.3057 s** (grazie all'endpoint aggregato `GET /api/dashboard` e compressione HTTP) — **Superato**.
- **`RNF2.2` (Salvataggio < 2 s e aggiornamento 15–30 s):** persistenza e sincronizzazione periodica via *polling* ogni **20 s** verificate manualmente. Misura puntuale su `POST /api/spese` (28/12/2026, 23:04 GMT): **`201 Created`**, TTFB **`155,76 ms`**, totale **`158,01 ms`** — **Superato**.
- **`RNF3.1` (Disponibilità ≥ 99% mensile):** monitoraggio **UptimeRobot** sul servizio pubblicato:
  - Incidente rilevato: **`502 Bad Gateway`** dal 14 al 23 dicembre 2026 (9 giorni, 6h 32m).
  - Ultime 24 ore: **99,292%** (1 incidente di 10m 12s).
  - Consumo **Neon**: **72,74 CU-ore** dal 7 dicembre su 100 mensili gratuite. Il monitor è stato spostato da `/api/health` alla pagina iniziale (`/`) per permettere la sospensione del database in assenza di traffico.
  - **Esito:** **Non superato**.
- **`RNF3.2` (Integrità transazionale su caduta di rete):**
  - Verificato (con suite automatica `node:test`) che il doppio invio con la stessa `chiave_richiesta` non duplica spese, rimborsi, voti o completamenti e mantiene la somma dei saldi sempre pari a `0`.
  - **Limite del test:** la caduta improvvisa di rete durante una richiesta reale non è stata simulata direttamente.
  - **Esito:** **Parzialmente superato**.

---

## 5. Sicurezza e conformità normativa (`RNF4.1`–`RNF4.3`)
- **`RNF4.1` (HTTPS e password cifrate):** applicazione servita su HTTPS tramite Render; credenziali gestite interamente da Firebase Authentication — **Superato**.
- **`RNF4.2` (Isolamento tra appartamenti):** verificato tramite test automatici `node:test` che tentativi di accesso a risorse di altre case restituiscono `403 Forbidden` — **Superato**.
- **`RNF4.3` (Diritto all'oblio GDPR ≤ 30 giorni):** consenso salvato con timestamp alla registrazione e richiesta di cancellazione/anonimizzazione manuale entro 30 giorni documentata in `docs/procedura-cancellazione.md` — **Superato**.

---

## 6. Riepilogo esiti Requisiti Non Funzionali

| Requisito | Obiettivo | Esito rilevato | Stato |
| --- | --- | --- | --- |
| RNF1.1 | Registrazione + casa + prima spesa < 3 min | Media **2 min 16 s** (4 utenti) | Superato |
| RNF1.2 | Esaurito / turno completato ≤ 4 tocchi | **2–4 tocchi** (esaurito), **3 tocchi** (turno) | Superato |
| RNF1.3 | Layout 360–1920 px senza scroll orizzontale | Visualizzazione corretta su smartphone e desktop | Superato |
| RNF2.1 | Home < 2 s (95% dei casi) | Caricamento osservato pari a **1.3057 s** | Superato |
| RNF2.2 | Salvataggio < 2 s; polling 15–30 s | `POST /api/spese` in **158,01 ms** (TTFB 155,76 ms); polling **20 s** | Superato |
| RNF3.1 | Disponibilità ≥ 99% mensile | `502` dal 14 al 23 dic; **99,292%** ultime 24h; **72,74 CU-h** Neon | Non superato |
| RNF3.2 | Nessun duplicato / errore saldi se cade la rete | Idempotenza verificata; caduta rete non simulata direttamente | Parzialmente superato |
| RNF4.1 | HTTPS e password cifrate | Render HTTPS + Firebase Authentication | Superato |
| RNF4.2 | Isolamento dati tra appartamenti | Accessi esterni bloccati (`403`) | Superato |
| RNF4.3 | Cancellazione GDPR ≤ 30 gg | Richiesta implementata + procedura manuale entro 30 gg | Superato |
| RNF5.1 | Chrome, Safari, Firefox, Edge (ultime 2 versioni) | Vedi `docs/test-browser.md` | Superato |