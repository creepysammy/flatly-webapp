# Flatly – WebApp per la gestione di appartamenti condivisi

Applicazione web mobile-first per coordinare spese, saldi, rimborsi, inventario, lista della spesa, sondaggi decisionali e faccende tra coinquilini.

- **Demo online:** [https://flatly-webapp.onrender.com](https://flatly-webapp.onrender.com)
- **Nota sul piano gratuito:** se il server è inattivo (*cold start*), il primo caricamento può richiedere alcuni secondi.

## Stack Tecnologico
- **Front-End:** HTML5, CSS3 (Mobile-First), JavaScript Vanilla (`frontend/`)
- **Back-End:** Node.js + Express 5 (`backend/`), con compressione HTTP (`compression`), rate limiting (`express-rate-limit`) e invio e-mail tramite `nodemailer` (SMTP); serve anche i file statici del Front-End
- **Database:** PostgreSQL (`backend/db/schema.sql`, **13 tabelle** e indici applicati automaticamente al primo avvio), in Docker in locale e su **Neon** in produzione
- **Autenticazione:** Firebase Authentication (provider Email/Password; verifica token lato server con `firebase-admin`)
- **Deploy:** Docker + **Render** (HTTPS) + **Neon** (PostgreSQL)

## Prerequisiti
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- [Node.js LTS](https://nodejs.org/) (per eventuali comandi locali)
- Un progetto Firebase con provider **Email/Password** attivo e chiave di servizio (`firebase-admin`)
- *(Opzionale)* Credenziali SMTP per l'invio reale delle notifiche e-mail di richiesta cancellazione account (`RNF4.3`)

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
│   │   └── mailer.js                               # Invio notifiche SMTP resiliente (nodemailer)
│   ├── Dockerfile
│   ├── index.js                                    # Entrypoint Express (con compressione HTTP)
│   └── package.json
├── frontend/                                       # Pagine HTML, CSS (css/style.css) e JS (js/)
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
│   └── requisiti.md                                # Tracciamento requisiti RF/RNF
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

> Se le variabili `SMTP_*` o `ADMIN_NOTIFY_EMAIL` non sono configurate (o il server SMTP non risponde), la richiesta di cancellazione viene comunque salvata su PostgreSQL e l'errore viene registrato nei log del server.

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

## Documentazione
- **Contratto API (33 endpoint):** [`docs/api.md`](docs/api.md)
- **Schema Database (ER):** [`docs/schema-db.md`](docs/schema-db.md)
- **Procedura cancellazione account:** [`docs/procedura-cancellazione.md`](docs/procedura-cancellazione.md)
- **Matrice requisiti:** [`docs/requisiti.md`](docs/requisiti.md)

## Team
- **Pisellk (Utente A):** Front-End (`frontend/`), UX, test manuali, manuale utente e casi d'uso
- **Samuel (Utente B):** Back-End (`backend/`), Database, Firebase Admin, sicurezza, Docker, deploy e test automatici
