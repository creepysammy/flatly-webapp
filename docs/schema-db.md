# Schema del Database – Flatly (PostgreSQL)

Schema relazionale aggiornato alla Settimana 6 – Schema completo (`backend/db/schema.sql`, **13 tabelle**).

## Diagramma ER

```mermaid
erDiagram
    utenti {
        varchar firebase_uid PK
        varchar nome
        varchar cognome
        varchar email UK
        timestamptz consenso_privacy_il
    }

    appartamenti {
        serial id PK
        varchar nome
        varchar indirizzo
        varchar codice_invito UK
        varchar creato_da FK
        timestamptz creato_il
    }

    membri_appartamento {
        serial id PK
        int appartamento_id FK
        varchar utente_uid UK,FK
        varchar ruolo
        timestamptz entrato_il
    }

    spese {
        serial id PK
        int appartamento_id FK
        varchar titolo
        int importo_centesimi
        date data
        varchar pagatore_uid FK
        varchar creato_da FK
        varchar tipo_divisione
        varchar chiave_richiesta UK
        timestamptz creato_il
    }

    spese_beneficiari {
        int spesa_id PK,FK
        varchar utente_uid PK,FK
        int quota_centesimi
    }

    rimborsi {
        serial id PK
        int appartamento_id FK
        varchar da_uid FK
        varchar a_uid FK
        int importo_centesimi
        date data
        varchar chiave_richiesta UK
        timestamptz creato_il
    }

    inventario {
        serial id PK
        int appartamento_id FK
        varchar nome_prodotto
        varchar stato
        timestamptz creato_il
        timestamptz aggiornato_il
    }

    sondaggi {
        serial id PK
        int appartamento_id FK
        varchar domanda
        varchar creato_da FK
        timestamptz scade_il
        varchar stato
        timestamptz chiuso_il
        timestamptz creato_il
    }

    sondaggi_opzioni {
        serial id PK
        int sondaggio_id FK
        varchar testo
    }

    voti {
        int sondaggio_id PK,FK
        varchar utente_uid PK,FK
        int opzione_id FK
        varchar chiave_richiesta UK
        timestamptz votato_il
    }

    faccende {
        serial id PK
        int appartamento_id FK
        varchar nome
        text descrizione
        varchar ricorrenza
        varchar assegnatario_uid FK
        timestamptz data_scadenza
        varchar creato_da FK
        timestamptz creato_il
    }

    faccende_completamenti {
        serial id PK
        int faccenda_id FK
        varchar utente_uid FK
        timestamptz completato_il
        varchar chiave_richiesta UK
    }

    richieste_cancellazione {
        serial id PK
        varchar utente_uid FK
        timestamptz richiesta_il
        varchar stato
    }

    utenti ||--o| membri_appartamento : "appartiene a (max 1 casa)"
    appartamenti ||--o{ membri_appartamento : "contiene"
    utenti ||--o{ appartamenti : "crea"

    appartamenti ||--o{ spese : "registra"
    utenti ||--o{ spese : "paga / inserisce"
    spese ||--|{ spese_beneficiari : "ripartisce"
    utenti ||--o{ spese_beneficiari : "deve quota"

    appartamenti ||--o{ rimborsi : "contiene"
    utenti ||--o{ rimborsi : "invia / riceve"

    appartamenti ||--o{ inventario : "possiede"

    appartamenti ||--o{ sondaggi : "ospita"
    utenti ||--o{ sondaggi : "crea"
    sondaggi ||--|{ sondaggi_opzioni : "offre"
    sondaggi ||--o{ voti : "raccoglie"
    sondaggi_opzioni ||--o{ voti : "riceve"
    utenti ||--o{ voti : "esprime (max 1 per sondaggio)"

    appartamenti ||--o{ faccende : "programma"
    utenti ||--o{ faccende : "ha turno / crea"
    faccende ||--o{ faccende_completamenti : "registra storico"
    utenti ||--o{ faccende_completamenti : "completa"

    utenti ||--o{ richieste_cancellazione : "richiede cancellazione"
```

## Scelte progettuali e vincoli principali
- **Importi in centesimi interi:** `spese.importo_centesimi` (`> 0`), `spese_beneficiari.quota_centesimi` (`>= 0`) e `rimborsi.importo_centesimi` (`> 0`) usano `INTEGER` con vincoli `CHECK` per evitare errori di arrotondamento; su `rimborsi` il vincolo `CHECK (da_uid <> a_uid)` impedisce rimborsi verso se stessi.
- **Saldi calcolati, non salvati:** non esiste una colonna `saldo`; viene ricavato via query da `spese`, `spese_beneficiari` e `rimborsi`.
- **Un utente = una casa:** `membri_appartamento.utente_uid` è `UNIQUE`.
- **Uscita ed eliminazione a cascata (`RF1.4`):** tutte le tabelle figlie di `appartamenti` (`membri_appartamento`, `spese`, `rimborsi`, `inventario`, `sondaggi`, `faccende` e relative tabelle collegate) usano `ON DELETE CASCADE`, quindi all'uscita dell'ultimo membro la rimozione della riga in `appartamenti` pulisce automaticamente l'intera casa. Se restano altri membri, viene eliminata solo la riga in `membri_appartamento` preservando lo storico.
- **Idempotenza (`RNF3.2`):** `chiave_richiesta` è `UNIQUE` su `spese`, `rimborsi`, `voti` e `faccende_completamenti` (`NOT NULL` su `spese`, `rimborsi` e `faccende_completamenti`) per evitare duplicazioni e doppi passaggi di turno in caso di ritentativi di rete.
- **Lista della spesa integrata:** i prodotti "Da Comprare" sono le righe di `inventario` con `stato = 'esaurito'`; l'indice univoco su `(appartamento_id, LOWER(TRIM(nome_prodotto)))` impedisce duplicati case-insensitive nella stessa casa.
- **Voto unico garantito dal DB:** la chiave primaria composta `(sondaggio_id, utente_uid)` su `voti` impedisce il doppio voto.
- **Richieste di cancellazione e anonimizzazione (`RNF4.3`):** la tabella `richieste_cancellazione` traccia le richieste (`stato` vincolato a `'in_attesa'`, `'completata'` o `'annullata'`); l'indice univoco parziale `idx_richieste_canc_in_attesa` su `(utente_uid) WHERE stato = 'in_attesa'` impedisce richieste duplicate aperte. Lo storico finanziario e collaborativo non usa `ON DELETE CASCADE` verso `utenti`: con `backend/db/anonimizza_utente.sql` la riga in `utenti` viene anonimizzata (`nome = 'Utente eliminato'`, `cognome = ''`, `email` impostata al segnaposto univoco `'eliminato-' || firebase_uid || '@anonimizzato.invalid'` per rispettare `UNIQUE NOT NULL`) senza rompere l'integrità dei conti dei coinquilini.
- **Indici prestazionali (`RNF2.1`):** indici dedicati su `appartamento_id`, `utente_uid`, `assegnatario_uid` e `faccenda_id` per velocizzare le query aggregate di dashboard, notifiche e saldi.
