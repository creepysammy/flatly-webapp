CREATE TABLE IF NOT EXISTS utenti (
    firebase_uid VARCHAR(128) PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    cognome VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    consenso_privacy_il TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appartamenti (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    indirizzo VARCHAR(255),
    codice_invito VARCHAR(12) UNIQUE NOT NULL,
    creato_da VARCHAR(128) REFERENCES utenti(firebase_uid) ON DELETE SET NULL,
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS membri_appartamento (
    id SERIAL PRIMARY KEY,
    appartamento_id INTEGER NOT NULL REFERENCES appartamenti(id) ON DELETE CASCADE,
    utente_uid VARCHAR(128) UNIQUE NOT NULL REFERENCES utenti(firebase_uid) ON DELETE CASCADE,
    ruolo VARCHAR(20) NOT NULL DEFAULT 'membro' CHECK (ruolo IN ('admin', 'membro')),
    entrato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spese (
    id SERIAL PRIMARY KEY,
    appartamento_id INTEGER NOT NULL REFERENCES appartamenti(id) ON DELETE CASCADE,
    titolo VARCHAR(150) NOT NULL,
    importo_centesimi INTEGER NOT NULL CHECK (importo_centesimi > 0),
    data DATE NOT NULL,
    pagatore_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    creato_da VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    tipo_divisione VARCHAR(20) NOT NULL CHECK (tipo_divisione IN ('equa', 'personalizzata')),
    chiave_richiesta VARCHAR(64) UNIQUE NOT NULL,
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spese_beneficiari (
    spesa_id INTEGER NOT NULL REFERENCES spese(id) ON DELETE CASCADE,
    utente_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    quota_centesimi INTEGER NOT NULL CHECK (quota_centesimi >= 0),
    PRIMARY KEY (spesa_id, utente_uid)
);

CREATE TABLE IF NOT EXISTS rimborsi (
    id SERIAL PRIMARY KEY,
    appartamento_id INTEGER NOT NULL REFERENCES appartamenti(id) ON DELETE CASCADE,
    da_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    a_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    importo_centesimi INTEGER NOT NULL CHECK (importo_centesimi > 0),
    data DATE NOT NULL,
    chiave_richiesta VARCHAR(64) UNIQUE NOT NULL,
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CHECK (da_uid <> a_uid)
);

CREATE TABLE IF NOT EXISTS inventario (
    id SERIAL PRIMARY KEY,
    appartamento_id INTEGER NOT NULL REFERENCES appartamenti(id) ON DELETE CASCADE,
    nome_prodotto VARCHAR(150) NOT NULL CHECK (LENGTH(TRIM(nome_prodotto)) > 0),
    stato VARCHAR(20) NOT NULL DEFAULT 'disponibile' CHECK (stato IN ('disponibile', 'in_esaurimento', 'esaurito')),
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    aggiornato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventario_nome_unico
    ON inventario (appartamento_id, LOWER(TRIM(nome_prodotto)));

CREATE TABLE IF NOT EXISTS sondaggi (
    id SERIAL PRIMARY KEY,
    appartamento_id INTEGER NOT NULL REFERENCES appartamenti(id) ON DELETE CASCADE,
    domanda VARCHAR(300) NOT NULL CHECK (LENGTH(TRIM(domanda)) > 0),
    creato_da VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    scade_il TIMESTAMP WITH TIME ZONE NOT NULL,
    stato VARCHAR(20) NOT NULL DEFAULT 'attivo' CHECK (stato IN ('attivo', 'chiuso')),
    chiuso_il TIMESTAMP WITH TIME ZONE,
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sondaggi_opzioni (
    id SERIAL PRIMARY KEY,
    sondaggio_id INTEGER NOT NULL REFERENCES sondaggi(id) ON DELETE CASCADE,
    testo VARCHAR(200) NOT NULL CHECK (LENGTH(TRIM(testo)) > 0)
);

CREATE TABLE IF NOT EXISTS voti (
    sondaggio_id INTEGER NOT NULL REFERENCES sondaggi(id) ON DELETE CASCADE,
    utente_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    opzione_id INTEGER NOT NULL REFERENCES sondaggi_opzioni(id) ON DELETE CASCADE,
    chiave_richiesta VARCHAR(64) UNIQUE,
    votato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    PRIMARY KEY (sondaggio_id, utente_uid)
);

CREATE TABLE IF NOT EXISTS faccende (
    id SERIAL PRIMARY KEY,
    appartamento_id INTEGER NOT NULL REFERENCES appartamenti(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL CHECK (LENGTH(TRIM(nome)) > 0),
    descrizione TEXT NOT NULL DEFAULT '',
    ricorrenza VARCHAR(20) NOT NULL CHECK (ricorrenza IN ('giornaliera', 'settimanale', 'mensile')),
    assegnatario_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    data_scadenza TIMESTAMP WITH TIME ZONE NOT NULL,
    creato_da VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    creato_il TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS faccende_completamenti (
    id SERIAL PRIMARY KEY,
    faccenda_id INTEGER NOT NULL REFERENCES faccende(id) ON DELETE CASCADE,
    utente_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    completato_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    chiave_richiesta VARCHAR(64) UNIQUE NOT NULL
);

-- Richieste di cancellazione account (RNF4.3)
CREATE TABLE IF NOT EXISTS richieste_cancellazione (
    id SERIAL PRIMARY KEY,
    utente_uid VARCHAR(128) NOT NULL REFERENCES utenti(firebase_uid),
    richiesta_il TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    stato VARCHAR(30) NOT NULL DEFAULT 'in_attesa'
        CHECK (stato IN ('in_attesa', 'completata', 'annullata'))
);

-- Impedisce doppie richieste aperte per lo stesso utente
CREATE UNIQUE INDEX IF NOT EXISTS idx_richieste_canc_in_attesa
    ON richieste_cancellazione (utente_uid)
    WHERE stato = 'in_attesa';


-- Indici SQL su appartamento_id e utente_uid per rispettare i tempi di caricamento (RNF2.1)
CREATE INDEX IF NOT EXISTS idx_membri_appartamento_id ON membri_appartamento (appartamento_id);
CREATE INDEX IF NOT EXISTS idx_spese_appartamento_id ON spese (appartamento_id);
CREATE INDEX IF NOT EXISTS idx_spese_beneficiari_utente_uid ON spese_beneficiari (utente_uid);
CREATE INDEX IF NOT EXISTS idx_rimborsi_appartamento_id ON rimborsi (appartamento_id);
CREATE INDEX IF NOT EXISTS idx_inventario_appartamento_id ON inventario (appartamento_id);
CREATE INDEX IF NOT EXISTS idx_sondaggi_appartamento_id ON sondaggi (appartamento_id);
CREATE INDEX IF NOT EXISTS idx_voti_utente_uid ON voti (utente_uid);
CREATE INDEX IF NOT EXISTS idx_faccende_appartamento_id ON faccende (appartamento_id);
CREATE INDEX IF NOT EXISTS idx_faccende_assegnatario_uid ON faccende (assegnatario_uid);
CREATE INDEX IF NOT EXISTS idx_faccende_completamenti_faccenda_id ON faccende_completamenti (faccenda_id);
CREATE INDEX IF NOT EXISTS idx_faccende_completamenti_utente_uid ON faccende_completamenti (utente_uid);
