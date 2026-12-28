-- Eseguire SOLO dopo:
-- 1) uscita dell'utente dalla casa (saldo 0)
-- 2) eliminazione account da Firebase Console -> Authentication -> Users
-- Sostituire INSERISCI_FIREBASE_UID prima di eseguire.

DO $$
DECLARE
    v_uid CONSTANT VARCHAR(128) := 'INSERISCI_FIREBASE_UID';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM utenti WHERE firebase_uid = v_uid) THEN
        RAISE EXCEPTION 'Utente % non trovato nella tabella utenti.', v_uid;
    END IF;

    IF EXISTS (SELECT 1 FROM membri_appartamento WHERE utente_uid = v_uid) THEN
        RAISE EXCEPTION 'Impossibile anonimizzare: % appartiene ancora a una casa (deve prima uscire con saldo 0).', v_uid;
    END IF;

    -- email usa un valore univoco non instradabile per rispettare il vincolo UNIQUE NOT NULL
    UPDATE utenti
    SET nome = 'Utente eliminato',
        cognome = '',
        email = 'eliminato-' || firebase_uid || '@anonimizzato.invalid'
    WHERE firebase_uid = v_uid;

    UPDATE richieste_cancellazione
    SET stato = 'completata'
    WHERE utente_uid = v_uid
      AND stato = 'in_attesa';
END $$;
