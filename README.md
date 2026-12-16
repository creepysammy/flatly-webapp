# Flatly – WebApp per la gestione di appartamenti condivisi

Applicazione web mobile-first per coordinare spese, saldi, rimborsi, inventario, lista della spesa, sondaggi e faccende tra coinquilini.

## Stack Tecnologico
- **Front-End:** HTML5, CSS3 (Mobile-First), JavaScript Vanilla (`frontend/`)
- **Back-End:** Node.js + Express (`backend/`), serve anche i file statici del Front-End
- **Database:** PostgreSQL in container Docker (schema inizializzato automaticamente da `backend/db/schema.sql`)
- **Autenticazione:** Firebase Authentication (solo registrazione/login; verifica token lato server con `firebase-admin`)

## Prerequisiti
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- [Node.js LTS](https://nodejs.org/) (per strumenti locali e lint)
- Un progetto Firebase con provider **Email/Password** attivo e relativa chiave di servizio (`serviceAccount`)

## Struttura delle cartelle
```text
flatly-webapp/
├── backend/
│   ├── db/
│   │   ├── pool.js                                 # Connessione PostgreSQL
│   │   └── schema.sql                              # Schema tabelle e indici applicato al primo avvio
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
│   │   └── gestioneCasa.js                         # Rinomina casa e rigenerazione codice (solo Admin)
│   ├── tests/
│   │   ├── finanze.test.js                         # Test divisioni, saldi e idempotenza finanze
│   │   ├── inventario-sondaggi.test.js             # Test inventario, duplicati e chiusura sondaggi
│   │   └── faccende-notifiche-sicurezza.test.js    # Test turni, notifiche, admin e sicurezza 403
│   ├── utils/
│   │   ├── spese.js                                # Divisione equa (resto deterministico) e personalizzata
│   │   └── faccende.js                             # Calcolo scadenze e rotazione membri
│   ├── Dockerfile
│   ├── index.js                                    # Entrypoint Express (con compressione HTTP)
│   └── package.json
├── frontend/                                       # Pagine HTML, CSS e JS lato browser
├── docs/
│   ├── api.md                                      # Contratto completo delle API REST
│   ├── schema-db.md                                # Diagramma ER e vincoli PostgreSQL
│   └── requisiti.md                                # Tracciamento requisiti RF/RNF
├── docker-compose.yml
└── .env.example                                    # Elenco variabili richieste (senza segreti)
```


## Configurazione variabili d'ambiente
Copia `.env.example` in `.env` nella root del progetto (il file `.env` è escluso da Git):

| Variabile | Descrizione |
| --- | --- |
| `DATABASE_URL` | Stringa di connessione PostgreSQL (usata in locale da Docker e in produzione da Neon/Render) |
| `PORT` | Porta HTTP del server Express (predefinita `3000`) |
| `NODE_ENV` | Ambiente di esecuzione (`development` o `production`) |
| `FIREBASE_PROJECT_ID` | ID del progetto Firebase (o variabile JSON della service account secondo il tuo `.env.example`) |
| `FIREBASE_CLIENT_EMAIL` | E-mail del service account Firebase Admin |
| `FIREBASE_PRIVATE_KEY` | Chiave privata del service account Firebase Admin |

*(Adatta le ultime tre righe se nel tuo `.env.example` usi un'unica variabile `FIREBASE_SERVICE_ACCOUNT`.)*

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
Con i container avviati, lancia l'intera suite (`node:test`) dentro il container Back-End:

```bash
docker exec -it flatly-backend node --test /app/backend/tests
```

Copertura attuale: **20 test** (divisione equa/personalizzata, saldi a somma zero, idempotenza spese/rimborsi/voti/completamenti, inventario e duplicati, chiusura automatica sondaggi, turnazione faccende, notifiche, dashboard aggregata, permessi admin e controllo accessi `403`).


## Documentazione
- **Contratto API:** [`docs/api.md`](docs/api.md)
- **Schema Database (ER):** [`docs/schema-db.md`](docs/schema-db.md)
- **Requisiti:** [`docs/requisiti.md`](docs/requisiti.md)
