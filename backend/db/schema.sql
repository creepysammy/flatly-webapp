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