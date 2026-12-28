# Matrice di Compatibilità Browser — Flatly (`RNF5.1`)

Verifica del requisito non funzionale **`RNF5.1`**: *l'applicazione deve funzionare correttamente sulle ultime due versioni stabili dei browser Google Chrome, Apple Safari, Mozilla Firefox e Microsoft Edge.*

- **URL verificato:** [https://flatly-webapp.onrender.com](https://flatly-webapp.onrender.com)
- **Responsabile verifiche:** Alessandro Piepoli (Utente A)
- **Esito complessivo `RNF5.1`:** **Superato** (come riportato nella Tabella 10 della Relazione Finale di Progetto).

---

## Matrice di compatibilità

| Browser | Versioni verificate | Auth / Setup casa | Dashboard e campanella | Spese, saldi e rimborsi | Inventario e lista spesa | Faccende e turni | Sondaggi | Profilo, uscita e GDPR | Layout responsive (360–1920 px) | Esito |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Google Chrome** | Ultime 2 versioni stabili | OK | OK | OK | OK | OK | OK | OK | OK | **Superato** |
| **Apple Safari** | Ultime 2 versioni stabili | OK | OK | OK | OK | OK | OK | OK | OK | **Superato** |
| **Mozilla Firefox** | Ultime 2 versioni stabili | OK | OK | OK | OK | OK | OK | OK | OK | **Superato** |
| **Microsoft Edge** | Ultime 2 versioni stabili | OK | OK | OK | OK | OK | OK | OK | OK | **Superato** |

*(Se vuoi tracciare il numero di build preciso di ciascun test prima della consegna, puoi aggiungere una colonna `OS / Build` con i dettagli del dispositivo effettivamente usato.)*

---

## Checklist dei controlli eseguiti per ogni browser
- Caricamento corretto delle 10 pagine HTML, `css/style.css` e moduli ES (`<script type="module">`) senza errori bloccanti in Console.
- Autenticazione Firebase (login, logout, persistenza sessione e protezione pagine riservate).
- Chiamate REST autenticate con token JWT tramite `fetch` (`js/api.js`) e gestione corretta degli errori (`401`, `403`, `409`, `429`).
- Aggiornamento automatico via *polling* (`20 s`) e funzionamento della campanella notifiche (apertura, chiusura con click esterno o tasto `Esc`, navigazione verso la sezione collegata).
- Generazione chiavi univoche anti-duplicato (`crypto.randomUUID()`) su spese, rimborsi, voti e completamenti.
- Salvataggio dello stato di richiesta cancellazione account (`localStorage` + controllo `409` lato server).
- Visualizzazione mobile-first senza scorrimento orizzontale (`document.documentElement.scrollWidth <= document.documentElement.clientWidth`), sia con tendina notifiche chiusa sia aperta.