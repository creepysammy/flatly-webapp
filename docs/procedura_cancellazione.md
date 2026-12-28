# Procedura manuale di cancellazione account (entro 30 giorni)

Procedura per evadere le richieste salvate da `POST /api/utenti/me/cancellazione` (`RNF4.3`).

1. **Verifica la richiesta:** interroga `richieste_cancellazione` su PostgreSQL (o Neon → SQL Editor) cercando `stato = 'in_attesa'` e annota `utente_uid`.
2. **Verifica l'uscita dalla casa (saldo 0):** controlla che non ci siano righe in `membri_appartamento` per quel `utente_uid`. Se è ancora in una casa, invitalo a saldare il saldo e usare "Esci dall'Appartamento" (`RF1.4`).
3. **Elimina l'account su Firebase:** apri **Firebase Console → Authentication → Users**, individua l'utente ed esegui **Delete account**.
4. **Anonimizza su PostgreSQL:** apri `backend/db/anonimizza_utente.sql`, sostituisci `INSERISCI_FIREBASE_UID` con l'UID reale ed eseguilo su Neon → SQL Editor (o con `psql`).
   - *Nota tecnica:* `utenti.email` ha vincolo `UNIQUE NOT NULL`, quindi al posto di una stringa vuota viene impostato `'eliminato-' || firebase_uid || '@anonimizzato.invalid'` (dominio riservato non instradabile), evitando conflitti quando vengono anonimizzati più utenti.
5. **Verifica finale:** controlla che in `utenti` risultino `nome = 'Utente eliminato'` e `cognome = ''`, che `richieste_cancellazione.stato` sia `'completata'` e che lo storico spese/rimborsi dei coinquilini sia rimasto coerente.
