# Flatly – WebApp per la gestione di appartamenti condivisi

Applicazione web mobile-first per coordinare spese, saldi, rimborsi, inventario, lista della spesa, sondaggi decisionali e faccende tra coinquilini.

- **Demo online:** [https://flatly-webapp.onrender.com](https://flatly-webapp.onrender.com)
- **Nota sul piano gratuito:** se il server è inattivo (*cold start*), il primo caricamento può richiedere alcuni secondi.

## Funzionalità principali
- **Account e accesso:** registrazione con consenso privacy (`privacy.html`), login e recupero password tramite Firebase Authentication, guardie di accesso sulle pagine protette e richiesta di cancellazione account (`RNF4.3`).
- **Gestione appartamento:** creazione di una nuova casa o ingresso tramite codice invito di 6 caratteri; impostazioni riservate all'Amministratore (rinomina appartamento, rigenerazione codice invito, rimozione coinquilini con saldo `0,00 €`) e uscita volontaria dalla casa (`RF1.4`) con riassegnazione faccende, eventuale successione admin ed eliminazione casa se ultimo membro.
- **Spese, saldi e rimborsi:** importi gestiti in centesimi interi, divisione equa o personalizzata, saldi netti a somma zero e registrazione rimborsi con chiave univoca anti-duplicato (`chiave_richiesta`).
- **Inventario e lista "Da Comprare":** gestione della dispensa, segnalazione rapida di prodotti *In esaurimento* o *Esaurito* con trasferimento automatico in lista della spesa e proposta di registrazione spesa al ripristino.
- **Sondaggi decisionali:** creazione sondaggi con almeno 2 opzioni e scadenza, voto singolo per membro, chiusura automatica (a scadenza o al voto di tutti) e storico esiti.
- **Faccende e turni:** turnazione sequenziale automatica (*Round-Robin*), riquadro *Di turno oggi* in `faccende.html`, riepilogo *I tuoi turni* in Home e completamento con storico e ricalcolo scadenze.
- **Dashboard e notifiche in-app:** vista aggregata della casa, barra di navigazione mobile-first con badge e campanella notifiche con aggiornamento periodico (*polling* ogni 20 secondi).

## Stack Tecnologico
- **Front-End:** HTML5, CSS3 (Mobile-First), JavaScript Vanilla (`frontend/`)
- **Back-End:** Node.js + Express 5 (`backend/`), con compressione HTTP (`compression`), rate limiting (`express-rate-limit`) e invio e-mail tramite `nodemailer` (SMTP); serve anche i file statici del Front-End
- **Database:** PostgreSQL (`backend/db/schema.sql`, **13 tabelle** e indici applicati automaticamente al primo avvio), in Docker in locale e su **Neon** in produzione
- **Autenticazione:** Firebase Authentication (provider Email/Password; verifica token lato server con `firebase-admin`)
- **Deploy:** Docker + **Render** (HTTPS) + **Neon** (PostgreSQL)
- **Email:** Nodemailer (SMTP in locale) e [Resend](https://resend.com) (API HTTPS in produzione su Render)

## Prerequisiti
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- [Node.js LTS](https://nodejs.org/) (per eventuali comandi locali)
- Un progetto Firebase con provider **Email/Password** attivo e chiave di servizio (`firebase-admin`)
- *(Opzionale)* Credenziali SMTP per l'invio reale delle notifiche e-mail di richiesta cancellazione account (`RNF4.3`)
- Un account **Resend** (con relativa API key) se si vuole attivare l'invio delle email di cancellazione account in produzione su Render.

## Struttura delle cartelle
```text
flatly-webapp/
├── backend/
│   ├── db/
│   │   ├── pool.js                                 # Connessione PostgreSQL (locale o DATABASE_URL)
│   │   ├── schema.sql                              # Schema 13 tabelle e indici applicato al primo avvio
│   │   └── anonimizza_utente.sql                   # Script SQL di anonimizzazione GDPR (RNF4.3)
│   ├── middleware/
│   │   ├── verificaToken.js                        # Verifica token Firebase (401)
│   │   ├── appartenenza.js                         # Verifica appartenenza alla casa (403)
│   │   └── ratelimit.js                            # Rate limiting sul codice invito
│   ├── routes/
│   │   ├── finanze.js                              # Spese, saldi e rimborsi
│   │   ├── inventario.js                           # Inventario e lista "Da Comprare"
│   │   ├── sondaggi.js                             # Sondaggi, voti e chiusura automatica
│   │   ├── faccende.js                             # Faccende ricorrenti e turnazione sequenziale
│   │   ├── dashboard.js                            # Notifiche in-app e dashboard aggregata
│   │   ├── gestioneCasa.js                         # Rinomina casa e rigenerazione codice (solo Admin)
│   │   └── account.js                              # Uscita casa, rimozione membri e richiesta cancellazione
│   ├── tests/
│   │   ├── finanze.test.js                         # Test divisioni, saldi e idempotenza finanze
│   │   ├── inventario-sondaggi.test.js             # Test inventario, duplicati e chiusura sondaggi
│   │   ├── faccende-notifiche-sicurezza.test.js    # Test turni, notifiche, admin e sicurezza 403
│   │   └── uscita-cancellazione.test.js            # Test uscita/rimozione (RF1.4) e cancellazione (RNF4.3)
│   ├── utils/
│   │   ├── spese.js                                # Divisione equa (resto deterministico) e personalizzata
│   │   ├── faccende.js                             # Calcolo scadenze e rotazione membri
│   │   ├── uscita.js                               # Logica transazionale condivisa di uscita/rimozione
│   │   ├── mailer.js                               # Invio notifiche SMTP resiliente (nodemailer)
|   |   └── codiceInvito.js                         # Genera il codice invito per coinquilini
│   ├── Dockerfile
│   ├── index.js                                    # Entrypoint Express (con compressione HTTP)
│   └── package.json
├── frontend/                                       # Pagine HTML, CSS (css/style.css) e JS (js/)
│   ├── css/
│   │   └── style.css                               # Stili mobile-first (360 px → desktop)
│   ├── js/
│   │   ├── api.js                                  # Wrapper centralizzato fetch, token e gestione errori
│   │   ├── auth-guard.js                           # Protezione rotte e verifica sessione/casa
│   │   ├── auth.js                                 # Logica login, registrazione e recupero password
│   │   ├── casa.js                                 # Creazione appartamento e ingresso con codice invito
│   │   ├── chores.js                               # Turni, scadenze e riquadro "Di turno oggi"
│   │   ├── dashboard.js                            # Dashboard aggregata e riquadro "I tuoi turni"
│   │   ├── expenses.js                             # Spese, saldi netti e rimborsi
│   │   ├── firebase-config.js                      # Configurazione client Firebase Authentication
│   │   ├── inventory.js                            # Dispensa e lista "Da Comprare"
│   │   ├── nav.js                                  # Barra di navigazione inferiore e badge
│   │   ├── notifications.js                        # Campanella e dropdown notifiche in-app
│   │   ├── polling.js                              # Aggiornamento periodico (20 s)
│   │   ├── polls.js                                # Sondaggi attivi, voto e storico esiti
│   │   └── profile.js                              # Profilo, admin, uscita casa e cancellazione account
│   ├── index.html                                  # Login e recupero password
│   ├── register.html                               # Registrazione e consenso privacy
│   ├── privacy.html                                # Informativa sulla privacy
│   ├── setup-casa.html                             # Creazione o ingresso tramite codice invito
│   ├── dashboard.html                              # Riepilogo casa, KPI e notifiche
│   ├── spese.html                                  # Card saldi, spese e rimborsi
│   ├── inventario.html                             # Dispensa e lista "Da Comprare"
│   ├── sondaggi.html                               # Sondaggi attivi e storico esiti
│   ├── faccende.html                               # Turni, scadenze e storico completamenti
│   └── profilo.html                                # Profilo utente, gestione casa, uscita e cancellazione
├── docs/
│   ├── api.md                                      # Contratto completo delle API REST (33 endpoint)
│   ├── schema-db.md                                # Diagramma ER e vincoli PostgreSQL
│   ├── procedura-cancellazione.md                  # Procedura manuale cancellazione account (30 giorni)
│   ├── requisiti.md                                # Tracciamento requisiti RF/RNF
│   ├── manuale-utente.md                           # Guida d'uso per i coinquilini
│   ├── casi-d-uso.md                               # Casi d'uso principali (UC1–UC13)
│   ├── test-manuali.md                             # Report test manuali, responsività e usabilità
│   └── test-browser.md                             # Matrice compatibilità browser (RNF5.1)
├── docker-compose.yml
└── .env.example                                    # Elenco variabili richieste (senza segreti)
```

## Configurazione variabili d'ambiente
Copia `.env.example` in `.env` nella root del progetto (`.env` è escluso da Git):

| Variabile | Descrizione |
| --- | --- |
| `POSTGRES_USER` | Utente PostgreSQL locale (Docker) |
| `POSTGRES_PASSWORD` | Password PostgreSQL locale (Docker) |
| `POSTGRES_DB` | Nome database PostgreSQL locale (`flatly_db`) |
| `PGADMIN_EMAIL` | E-mail di accesso a pgAdmin in locale |
| `PGADMIN_PASSWORD` | Password di accesso a pgAdmin in locale |
| `PORT` | Porta HTTP del server Express (predefinita `3000`) |
| `NODE_ENV` | Ambiente di esecuzione (`development` o `production`; in produzione attiva SSL verso Neon e disabilita CORS di Live Server) |
| `DB_HOST` | Host PostgreSQL locale (es. `localhost`) |
| `DB_PORT` | Porta PostgreSQL locale (`5432`) |
| `DATABASE_URL` | Stringa di connessione PostgreSQL usata in produzione (Neon/Render); se presente, sostituisce `DB_HOST`/`DB_PORT`/`POSTGRES_*` |
| `FIREBASE_PROJECT_ID` | ID del progetto Firebase |
| `FIREBASE_CLIENT_EMAIL` | E-mail del service account Firebase Admin |
| `FIREBASE_PRIVATE_KEY` | Chiave privata del service account Firebase Admin |
| `SMTP_HOST` | Host del server SMTP (es. `smtp.gmail.com`) |
| `SMTP_PORT` | Porta SMTP (`465` per SSL/TLS, `587` per STARTTLS) |
| `SMTP_SECURE` | `true` se usi la porta `465`, `false` altrimenti |
| `SMTP_USER` | Indirizzo e-mail dell'account mittente SMTP |
| `SMTP_PASS` | Password SMTP / Password per le app del mittente |
| `SMTP_FROM` | Mittente visibile nelle notifiche (facoltativo; se vuoto usa `SMTP_USER`) |
| `ADMIN_NOTIFY_EMAIL` | Uno o più indirizzi (separati da virgola) che ricevono le richieste di cancellazione |
| `RESEND_API_KEY` | Chiave API di Resend per inviare email via HTTPS su Render (dove le porte SMTP sono bloccate) | Sì (in produzione su Render) |
| `RESEND_FROM` | Mittente email personalizzato per Resend (es. `Flatly <noreply@tuodominio.it>`) | Facoltativa |


> Se le variabili `SMTP_*` o `ADMIN_NOTIFY_EMAIL` non sono configurate (o il server SMTP non risponde), la richiesta di cancellazione viene comunque salvata su PostgreSQL e l'errore viene registrato nei log del server.

> **Nota Front-End:** per collegare il client a un proprio progetto Firebase in locale, aggiorna le credenziali pubbliche della Web App in `frontend/js/firebase-config.js`.

## Avvio rapido con Docker
Dalla cartella principale del repository:

```bash
docker compose up --build
```

- L'app e le API rispondono su `http://localhost:3000`
- Verifica stato server e database: `http://localhost:3000/api/health`
- Per ripartire da un database vuoto e riapplicare `schema.sql`:
  ```bash
  docker compose down -v
  docker compose up --build -d
  ```

## Test automatici
Con i container avviati, esegui l'intera suite (`node:test`) dentro il container Back-End:

```bash
docker exec -it flatly-backend npm test
```

Copertura attuale: **26 test** (divisione equa/personalizzata, saldi a somma zero, idempotenza spese/rimborsi/voti/completamenti, inventario e duplicati, chiusura automatica sondaggi, turnazione faccende, notifiche, dashboard aggregata, permessi admin, controllo accessi `403`, uscita/rimozione membri con saldo `0`, passaggio ruolo admin, eliminazione casa dell'ultimo membro, richiesta cancellazione account e resilienza SMTP).

## Test manuali e usabilità
Oltre ai test automatici lato server, la validazione Front-End documentata in [`docs/test-manuali.md`](docs/test-manuali.md) e [`docs/test-browser.md`](docs/test-browser.md) copre:
- **Usabilità (`RNF1.1`):** prova cronometrata su 4 utenti al primo utilizzo senza istruzioni esterne — tempo medio **2 min 16 s** per registrazione, ingresso in casa e prima spesa (< 3 minuti).
- **Efficienza d'uso (`RNF1.2`):** prodotto esaurito segnalato in **2 tocchi** (già registrato) o **4 tocchi** (nuovo); completamento turno in **3 tocchi** dalla schermata principale (≤ 4 interazioni).
- **Responsività (`RNF1.3`):** verifica layout tra `360 px` e `1920 px` senza scorrimento orizzontale e senza perdita di funzionalità.
- **Compatibilità browser (`RNF5.1`):** test manuali superati sulle ultime due versioni stabili di Google Chrome, Apple Safari, Mozilla Firefox e Microsoft Edge.
- **Nota su `RNF3.1` (disponibilità):** la soglia del 99% non è raggiunta, principalmente per un incidente `502 Bad Gateway` registrato dal 14 al 23 dicembre 2026. Il monitor UptimeRobot punta ora alla pagina iniziale (`/`) e non a `/api/health`, così il database Neon può sospendersi nei periodi di inattività (di conseguenza il monitor non controlla più direttamente il database).

## Documentazione
- **Contratto API (33 endpoint):** [`docs/api.md`](docs/api.md)
- **Schema Database (ER):** [`docs/schema-db.md`](docs/schema-db.md)
- **Procedura cancellazione account:** [`docs/procedura-cancellazione.md`](docs/procedura-cancellazione.md)
- **Matrice requisiti:** [`docs/requisiti.md`](docs/requisiti.md)
- **Manuale utente:** [`docs/manuale-utente.md`](docs/manuale-utente.md)
- **Casi d'uso (UC1–UC13):** [`docs/casi-d-uso.md`](docs/casi-d-uso.md)
- **Report test manuali e usabilità:** [`docs/test-manuali.md`](docs/test-manuali.md)
- **Compatibilità browser (`RNF5.1`):** [`docs/test-browser.md`](docs/test-browser.md)

## Team
- **Piepoli Alessandro (Utente A):** Front-End (`frontend/`), UX, test manuali, manuale utente e casi d'uso
- **Tamburrano Samuele (Utente B):** Back-End (`backend/`), Database, Firebase Admin, sicurezza, Docker, deploy e test automatici