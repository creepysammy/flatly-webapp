# Matrice Requisiti e Verifiche – Flatly

- **Corso:** Ingegneria del Software – Corso di Laurea triennale in Ingegneria Informatica (DEI), Politecnico di Bari (A.A. 2026-2027)
- **Team:** Piepoli Alessandro (Utente A – Front-End e UX), Tamburrano Samuele (Utente B – Back-End e Database)
- **Repository GitHub:** [https://github.com/creepysammy/flatly-webapp](https://github.com/creepysammy/flatly-webapp)
- **WebApp online (Render):** [https://flatly-webapp.onrender.com](https://flatly-webapp.onrender.com)
- **Versione:** `v1.0` (dicembre 2026)

---

## 1. Requisiti Funzionali (RF)

| ID | Requisito e descrizione | API coinvolte | Schermate | Verifica ed esito | Stato |
| --- | --- | --- | --- | --- | --- |
| `RF1.1` | Registrazione e accesso tramite e-mail e password | `POST /api/utenti`, `GET /api/me` (Firebase Auth) | `index.html`, `register.html`, `privacy.html` | Test manuale completo con Firebase e PostgreSQL | Superato |
| `RF1.2` | Creazione appartamento con assegnazione automatica del ruolo `admin` | `POST /api/appartamenti`, `GET /api/appartamenti/mio`, `PATCH /api/appartamenti/mio` | `setup-casa.html`, `dashboard.html`, `profilo.html` | Test automatico permessi `admin` + test manuale | Superato |
| `RF1.3` | Generazione codice invito univoco e associazione nuovi coinquilini | `POST /api/appartamenti/entra`, `POST /api/appartamenti/mio/rigenera-codice` | `setup-casa.html`, `dashboard.html`, `profilo.html` | Test automatico permessi `admin` + test manuale codice invito | Superato |
| `RF1.4` | Uscita dall'appartamento e rimozione membri consentite solo con saldo netto pari a `0` | `POST /api/appartamenti/mio/esci`, `DELETE /api/membri/:uid` | `profilo.html` | Suite `uscita-cancellazione.test.js` + test manuale su account demo con saldo nullo | Superato |
| `RF2.1` | Inserimento spesa condivisa (importo, titolo, data, pagatore, partecipanti) | `GET /api/spese`, `POST /api/spese`, `DELETE /api/spese/:id` | `spese.html`, `dashboard.html` | Suite `finanze.test.js` (7/7) + test manuale | Superato |
| `RF2.2` | Divisione equa automatica in centesimi interi con resto deterministico | `POST /api/spese` (`tipo_divisione: "equa"`) | `spese.html` | Suite `finanze.test.js` (7/7) + test manuale | Superato |
| `RF2.3` | Divisione personalizzata con quote specifiche in valore assoluto | `POST /api/spese` (`tipo_divisione: "personalizzata"`) | `spese.html` | Suite `finanze.test.js` (7/7) + test manuale | Superato |
| `RF2.4` | Calcolo e tracciamento dinamico dei saldi netti per coinquilino | `GET /api/saldi`, `GET /api/dashboard` | `spese.html`, `dashboard.html` | Suite `finanze.test.js` (7/7, somma saldi `0`) + test manuale | Superato |
| `RF2.5` | Registrazione rimborsi tra due coinquilini | `GET /api/rimborsi`, `POST /api/rimborsi` | `spese.html` | Suite `finanze.test.js` (7/7) + test manuale | Superato |
| `RF3.1` | Creazione faccende domestiche periodiche (giornaliera, settimanale, mensile) | `GET /api/faccende`, `POST /api/faccende`, `DELETE /api/faccende/:id` | `faccende.html` | Suite `faccende-notifiche-sicurezza.test.js` (7/7) + test manuale | Superato |
| `RF3.2` | Turnazione automatica ciclica sequenziale (Round-Robin) tra i membri attivi | `POST /api/faccende/:id/completa` | `faccende.html`, `dashboard.html` | Suite `faccende-notifiche-sicurezza.test.js` (7/7) + test manuale | Superato |
| `RF3.3` | Conferma esecuzione turno con salvataggio data/ora e ricalcolo scadenza | `POST /api/faccende/:id/completa` | `faccende.html` | Suite `faccende-notifiche-sicurezza.test.js` (7/7, inclusi fine mese e bisestili) + test manuale | Superato |
| `RF3.4` | Promemoria visivo in-app 24 ore prima della scadenza del turno assegnato | `GET /api/notifiche`, `GET /api/dashboard` | `dashboard.html`, `profilo.html` | Suite `faccende-notifiche-sicurezza.test.js` (7/7) + test manuale | Superato |
| `RF4.1` | Catalogo inventario condiviso (aggiunta, modifica, rimozione beni) | `GET /api/inventario`, `POST /api/inventario`, `PUT /api/inventario/:id`, `DELETE /api/inventario/:id` | `inventario.html` | Suite `inventario-sondaggi.test.js` + test manuale | Superato |
| `RF4.2` | Segnalazione rapida bene "In esaurimento" o "Esaurito" | `PATCH /api/inventario/:id/stato` | `inventario.html` | Suite `inventario-sondaggi.test.js` + test manuale | Superato |
| `RF4.3` | Trasferimento automatico dei beni "Esaurito" nella lista della spesa condivisa | `GET /api/inventario?stato=esaurito` | `inventario.html`, `dashboard.html` | Suite `inventario-sondaggi.test.js` + test manuale | Superato |
| `RF4.4` | Conferma acquisto con ripristino a "Disponibile" e proposta inserimento spesa | `POST /api/inventario/:id/ripristina` | `inventario.html`, `spese.html` | Suite `inventario-sondaggi.test.js` + test manuale collegamento spesa | Superato |
| `RF4.5` | Alert visivo in-app a tutti i membri per beni segnalati come esauriti | `GET /api/notifiche`, `GET /api/dashboard` | `dashboard.html`, `profilo.html` | Suite `faccende-notifiche-sicurezza.test.js` + test manuale | Superato |
| `RF5.1` | Creazione sondaggio con domanda, almeno 2 opzioni e data/ora di chiusura | `GET /api/sondaggi`, `GET /api/sondaggi/:id`, `POST /api/sondaggi` | `sondaggi.html` | Suite `inventario-sondaggi.test.js` + test manuale | Superato |
| `RF5.2` | Votazione univoca (massimo un voto per membro per sondaggio attivo) | `POST /api/sondaggi/:id/vota` | `sondaggi.html` | Suite `inventario-sondaggi.test.js` (blocco doppio voto `409` vs ritentativo `200`) + test manuale | Superato |
| `RF5.3` | Chiusura automatica a scadenza o al voto di tutti e storico degli esiti | `GET /api/sondaggi`, `GET /api/sondaggi/:id`, `POST /api/sondaggi/:id/vota` | `sondaggi.html`, `dashboard.html` | Suite `inventario-sondaggi.test.js` (scadenza, unanimità, parità) + test manuale | Superato |

---

## 2. Requisiti Non Funzionali (ISO/IEC 25010)

| ID | Categoria e obiettivo | Metodo di verifica | Esito rilevato in validazione | Stato |
| --- | --- | --- | --- | --- |
| `RNF1.1` | **Usabilità:** registrazione, ingresso casa e prima spesa in `< 3 min` senza istruzioni esterne | Prova cronometrata su 4 utenti di prova | Tempo medio rilevato: **2 min 16 s**, entro il limite di 3 minuti. | Superato |
| `RNF1.2` | **Efficienza d'uso:** segnalazione esaurito o completamento turno in `<= 4` tocchi dalla Home | Conteggio manuale da smartphone | Prodotto esaurito: **2 tocchi** (già registrato) o **4 tocchi** (da registrare). Turno completato: **3 tocchi**. | Superato |
| `RNF1.3` | **Mobile-first:** adattamento `360–1920 px` senza scorrimento orizzontale | Prova manuale su smartphone | Interfaccia visualizzata correttamente su diversi smartphone. Verifica esplicita su desktop `1920 px` non riportata nella relazione finale. | Superato |
| `RNF2.1` | **Prestazioni caricamento:** dashboard `< 2 s` nel 95% delle richieste (4G / Wi-Fi) | Prova manuale su `GET /api/dashboard` (aggregata + indici SQL + compressione HTTP) | Caricamento osservato di **poco superiore a 1 s**, entro il limite di 2 s (campionamento formale di 20 ricariche su Fast 4G non allegato). | Superato |
| `RNF2.2` | **Persistenza e sincronizzazione:** salvataggio `< 2 s` nel 95% dei casi; visibilità in `15–30 s` | Prova manuale su `POST /api/spese` e `polling.js` ogni `20 s` | Salvataggio e aggiornamento periodico verificati: `POST /api/spese` ha restituito `201 Created` in **158,01 ms** totali (**155,76 ms** TTFB) il 28/12/2026 (23:04 GMT). | Superato |
| `RNF3.1` | **Disponibilità:** uptime almeno `99%` su base mensile | Monitoraggio UptimeRobot (spostato da `GET /api/health` alla pagina iniziale) e log Neon | Dai log di UptimeRobot risulta un incidente `502 Bad Gateway` dal 14 al 23 dicembre; nelle ultime 24 ore disponibilità del **99,292%** (1 incidente di 10m 12s). Su Neon consumo di **72,74 CU-ore** dal 7 dicembre (su 100 mensili gratuite), motivo per cui il monitor è stato spostato sulla pagina iniziale. | Non superato |
| `RNF3.2` | **Integrità transazionale:** nessun duplicato né corruzione dei saldi se cade la rete | Test automatici `node:test` su PostgreSQL | Doppio invio con stessa `chiave_richiesta` riconosciuto e non duplicato; somma dei saldi pari a `0`. Caduta di rete reale non simulata direttamente. | Parzialmente superato |
| `RNF4.1` | **Sicurezza credenziali e trasporto:** HTTPS obbligatorio e password cifrate | Verifica deploy Render e Firebase Auth | Sito pubblicato in HTTPS (`https://flatly-webapp.onrender.com`); password gestite esclusivamente da Firebase Authentication. Scansione `git log` e verifica header di redirect `HTTP→HTTPS` non allegate nella relazione. | Superato |
| `RNF4.2` | **Isolamento dati:** accesso ai dati di una casa consentito ai soli membri autenticati | Test automatici `node:test` (`verificaToken.js`, `appartenenza.js`, `ratelimit.js`) | Accessi a risorse di altre case e senza appartamento bloccati con `403`; rate limiting sul codice invito (`10 tentativi / 15 min`). | Superato |
| `RNF4.3` | **Diritto all'oblio (GDPR):** richiesta cancellazione, notifica email e anonimizzazione entro `30 gg` | Ispezione codice, `docs/procedura-cancellazione.md` e test `uscita-cancellazione.test.js` | Gestita da `POST /api/utenti/me/cancellazione` su `richieste_cancellazione`, invio email via API HTTPS di Resend (`RESEND_API_KEY`) o SMTP, e anonimizzazione manuale tramite `backend/db/anonimizza_utente.sql` entro 30 giorni. | Superato |
| `RNF5.1` | **Compatibilità browser:** ultime 2 versioni stabili di Chrome, Safari, Firefox ed Edge | Test manuale sui 4 browser | Prove manuali sui 4 browser previsti superate. | Superato |

> **Nota su `RNF3.1`:** il mancato raggiungimento del 99% non dipende dal codice applicativo, ma dai limiti del piano gratuito di Render adottato per lo sviluppo (messa in pausa dopo 15 minuti di inattività). Il passaggio ai piani base a pagamento (circa `7 $/mese` per web service e `6 $/mese` per database nella relazione) mitiga il problema in esercizio continuativo.

---

## 3. Misure Prestazionali e Controlli di Sicurezza (`RNF2.1`, `RNF2.2`, `RNF4.1`)

- **Ambiente di riferimento:** `https://flatly-webapp.onrender.com` (server attivo su Render, piano gratuito; `NODE_ENV=production` attiva SSL verso Neon in `backend/db/pool.js` e disabilita il CORS di sviluppo in `backend/index.js`).
- **Dashboard (`GET /api/dashboard`):** caricamento osservato poco superiore a `1 s` (`< 2 s`). Il dettaglio tabellare di 20 ricariche consecutive su Fast 4G (minimo / media / massimo in ms, conteggio `< 2 s` e stato cache) non è presente nella relazione finale e può essere allegato separatamente se eseguito in DevTools.
- **Salvataggio spesa (`POST /api/spese`):** misurato il 28/12/2026 alle 23:04 GMT tramite DevTools (Network → Timing): stato **`201 Created`**, attesa server (TTFB) **`155,76 ms`**, tempo totale **`158,01 ms`**. Aggiornamento verso gli altri membri gestito tramite polling ogni `20 s`.
- **Disponibilità e DB (`RNF3.1`):** consumo database Neon pari a **`72,74 CU-ore`** dal 7 dicembre su `100` mensili gratuite. Monitor UptimeRobot spostato da `/api/health` alla pagina iniziale (`/`) per consentire la sospensione di Neon in assenza di traffico.
- **Scansione segreti e redirect (`RNF4.1`):** verifica `git log` su eventuali segreti/file `.env` e controllo `curl.exe -I http://flatly-webapp.onrender.com/api/health` non allegati nella relazione finale; da eseguire in locale prima della release definitiva se richiesti come evidenza.
- **Idempotenza (`RNF3.2`):** vincolo `UNIQUE` su `chiave_richiesta` in `spese`, `rimborsi`, `voti` e `faccende_completamenti` (`NOT NULL` su `spese`, `rimborsi` e `faccende_completamenti`).

---

## 4. Riepilogo Test Automatici (`backend/tests/`)

- **Comando:** `docker exec -it flatly-backend npm test` (runner nativo `node:test` su PostgreSQL reale con mock del solo middleware token Firebase e pulizia automatica a fine suite).
- **Totale sul ramo `main`:** **26 test** in 4 file (7 unitari + 19 di integrazione).

| File di test | Casi | Tipologia | Copertura principale |
| --- | --- | --- | --- |
| `finanze.test.js` | 7 | 5 unitari + 2 integrazione | Divisione equa con resto deterministico (`10,00 €` in 3, `0,01 €` in 2, 1 persona), rifiuto importi `<= 0`, divisione personalizzata, idempotenza spese e rimborsi, somma saldi `0`. |
| `inventario-sondaggi.test.js` | 6 | 6 integrazione | Rifiuto nomi vuoti e duplicati case-insensitive (`409`), lista "Da Comprare" e ripristino, chiusura sondaggi a scadenza e unanimità, parità, blocco doppio voto (`409`) vs ritentativo (`200`), isolamento `403`. |
| `faccende-notifiche-sicurezza.test.js` | 7 | 2 unitari + 5 integrazione | Ricorrenze (fine mese e bisestili), rotazione turni (3 e 1 membro), idempotenza completamenti, `403` per non assegnatario, notifiche (scadute, 24 h, esauriti), dashboard aggregata, permessi `admin` e isolamento `403`. |
| `uscita-cancellazione.test.js` | 6 | 6 integrazione | Blocco `409` all'uscita con saldo `!= 0`, uscita a saldo `0` con riassegnazione faccende e storico integro, passaggio ruolo `admin`, eliminazione casa (`CASCADE`) ultimo membro, sicurezza e flusso `DELETE /api/membri/:uid`, richiesta cancellazione (`201`, blocco `409` duplicati, resilienza SMTP). |
| **Totale** | **26** | **7 unitari + 19 integrazione** | **26/26 test superati su PostgreSQL (inclusi i 6 casi di `uscita-cancellazione.test.js`).** |

---

## 5. Riepilogo Stime, Effort e Consuntivo (`MRE` / `MMRE`)

- **Dimensione funzionale:** `145 UFP`, `TDI = 35`, `VAF = 1,00` → **`145 AFP`** (`~6.815 SLOC` / `6,82 KSLOC`).
- **Stima di riferimento (COCOMO II Application Composition):** `NAP = 40`, riuso `15%`, `PROD = 13 NAP/PM` → **`2,62 PM` (`398 ore`)**; intervallo del cono dell'incertezza (`0,67x–1,5x`): `1,75–3,9 PM` (`266–596 ore`).
- **Confronto di controllo (COCOMO II Early Design):** `18,3 PM` (`2.784 ore`, `TDEV ≈ 9,1 mesi`).
- **Consuntivo effettivo:** **`350 ore`** (`175 ore` a testa), scostamento **`-48 ore` (`-12,1%`)**, entro il cono dell'incertezza.

| Settimana | Ore stimate | Ore reali | Scostamento (h) | `MRE` |
| --- | ---: | ---: | ---: | ---: |
| S1 (16–22 nov) | 70 | 48 | -22 | 0,458 |
| S2 (23–29 nov) | 66 | 52 | -14 | 0,269 |
| S3 (30 nov–6 dic) | 72 | 50 | -22 | 0,440 |
| S4 (7–13 dic) | 72 | 66 | -6 | 0,091 |
| S5 (14–20 dic) | 55 | 62 | +7 | 0,113 |
| S6 (21–27 dic) | 39 | 44 | +5 | 0,114 |
| Chiusura (28–31 dic) | 24 | 28 | +4 | 0,143 |
| **Totale / Media** | **398** | **350** | **-48** | **`MMRE = 0,233`** |

Il valore **`MMRE = 0,233`** rimane sotto la soglia di accettabilità di `0,25` (Conte–Dunsmore–Shen).
