# Manuale Utente — Flatly

Guida pratica all'uso di **Flatly**, la web application mobile-first per la gestione condivisa di spese, saldi, rimborsi, inventario, lista della spesa, faccende domestiche e sondaggi tra coinquilini.

- **Applicazione online:** [https://flatly-webapp.onrender.com](https://flatly-webapp.onrender.com)
- **Nota sul primo avvio (*cold start*):** sul piano gratuito di Render il server entra in sospensione dopo 15 minuti di inattività. Il primo caricamento dopo una pausa può richiedere alcuni secondi.

---

## Indice
1. [Requisiti di sistema](#1-requisiti-di-sistema)
2. [Registrazione, accesso e privacy](#2-registrazione-accesso-e-privacy)
3. [Creazione o ingresso in un appartamento](#3-creazione-o-ingresso-in-un-appartamento)
4. [Dashboard, navigazione e notifiche](#4-dashboard-navigazione-e-notifiche)
5. [Spese, saldi netti e rimborsi](#5-spese-saldi-netti-e-rimborsi)
6. [Inventario e lista "Da Comprare"](#6-inventario-e-lista-da-comprare)
7. [Faccende domestiche e turni](#7-faccende-domestiche-e-turni)
8. [Sondaggi decisionali](#8-sondaggi-decisionali)
9. [Profilo, gestione casa e cancellazione account (GDPR)](#9-profilo-gestione-casa-e-cancellazione-account-gdpr)
10. [Risoluzione dei problemi frequenti](#10-risoluzione-dei-problemi-frequenti)

---

## 1. Requisiti di sistema
- **Connessione Internet** attiva (comunicazione cifrata tramite HTTPS).
- **Browser aggiornato:** ultime due versioni stabili di **Google Chrome**, **Apple Safari**, **Mozilla Firefox** o **Microsoft Edge**.
- **Dispositivi supportati:** smartphone, tablet e computer con larghezza schermo compresa tra **360 px** e **1920 px**, senza scorrimento orizzontale e senza perdita di funzionalità.

---

## 2. Registrazione, accesso e privacy
Pagine coinvolte: `register.html`, `index.html`, `privacy.html`.

### Creare un nuovo account
1. Apri la pagina di accesso (`index.html`) e vai su **Registrati** (`register.html`).
2. Inserisci nome, cognome, indirizzo e-mail e password.
3. Leggi l'**Informativa sulla privacy** (`privacy.html`) e spunta la casella di consenso obbligatoria (la data e l'ora del consenso vengono salvate nel database).
4. Conferma la registrazione: verrai reindirizzato automaticamente alla configurazione dell'appartamento (`setup-casa.html`).

### Accedere e recuperare la password
- Inserisci e-mail e password in `index.html` e premi **Accedi**.
- Se hai dimenticato la password, usa la funzione di recupero password per ricevere l'e-mail di reimpostazione gestita da **Firebase Authentication**.
- Tutte le sezioni interne dell'app sono protette: chi non è autenticato viene riportato alla schermata di login.

---

## 3. Creazione o ingresso in un appartamento
Pagina coinvolta: `setup-casa.html`. Ogni utente può appartenere **al massimo a un appartamento** alla volta.

- **Creare una nuova casa:** inserisci il nome dell'appartamento (e l'indirizzo facoltativo) e conferma. Diventerai automaticamente l'**Amministratore** e verrà generato un **codice invito nel formato `FLT-XXXXXX`** da condividere con i coinquilini.
- **Unirsi a una casa esistente:** inserisci il codice invito fornito dall'Amministratore e conferma.
  - *Sicurezza:* per impedire tentativi ripetuti di indovinare il codice, sono consentiti al massimo **10 tentativi ogni 15 minuti**.

---

## 4. Dashboard, navigazione e notifiche
Pagina coinvolta: `dashboard.html` (+ barra di navigazione condivisa su tutte le pagine).

- **Riepilogo casa (Dashboard):** mostra in un'unica schermata il tuo saldo personale, i dettagli della casa, il riquadro **I tuoi turni** (con possibilità di completamento rapido), i prodotti da comprare, i sondaggi attivi e gli avvisi.
- **Barra di navigazione:** consente di spostarsi rapidamente tra *Home*, *Spese*, *Inventario*, *Faccende*, *Sondaggi* e *Profilo*, con badge numerici sulle voci che richiedono attenzione.
- **Campanella notifiche:** situata in alto nelle schermate interne.
  - Un **pallino rosso** indica la presenza di avvisi attivi (prodotti esauriti, turni scaduti o turni in scadenza entro 24 ore).
  - Cliccando la campanella si apre il menu a tendina con gli avvisi cliccabili e il link **Vedi tutte** verso `profilo.html`. Per chiuderlo, clicca fuori dal riquadro o premi `Esc`.
- **Aggiornamento automatico:** la pagina esegue un controllo periodico (*polling*) ogni **20 secondi** per mostrare le modifiche effettuate dagli altri coinquilini senza dover ricaricare manualmente.

---

## 5. Spese, saldi netti e rimborsi
Pagina coinvolta: `spese.html`. Tutti gli importi sono gestiti in **centesimi interi** per evitare errori di arrotondamento; la **somma dei saldi netti** dell'appartamento è sempre pari a **0,00 €**.

### Inserire una nuova spesa
1. Apri `spese.html` e premi il pulsante per aggiungere una spesa.
2. Compila i campi obbligatori: **titolo**, **importo**, **data**, **pagatore** e **partecipanti (beneficiari)**.
3. Scegli la modalità di divisione:
   - **Equa:** l'importo viene diviso in parti uguali tra i beneficiari selezionati (eventuali centesimi di resto vengono assegnati in modo deterministico).
   - **Personalizzata:** inserisci la quota esatta spettante a ciascun beneficiario; la somma delle quote deve coincidere con l'importo totale della spesa.
4. Conferma l'inserimento. Ogni invio è protetto da una chiave univoca anti-duplicato: un doppio clic o un ritardo di rete non crea record doppi.

### Leggere i saldi e registrare un rimborso
- Le card dei **Saldi** mostrano la posizione netta di ciascun coinquilino:
  - **Verde (`+`):** sei in credito (devi ricevere denaro).
  - **Rosso (`-`):** sei in debito (devi restituire denaro).
  - **Grigio (`0,00 €`):** sei in pari.
- Per saldare un debito, usa la funzione **Registra rimborso**, indicando chi paga, chi riceve, l'importo (positivo) e la data. I saldi si aggiornano immediatamente.
- **Eliminare una spesa:** consentito solo al creatore della spesa o all'Amministratore dell'appartamento.

---

## 6. Inventario e lista "Da Comprare"
Pagina coinvolta: `inventario.html`.

- **Aggiungere un articolo:** inserisci il nome del prodotto comune. Non è possibile creare due articoli con lo stesso nome nello stesso appartamento (il controllo ignora maiuscole e minuscole).
- **Cambiare stato:** ogni articolo può essere impostato su:
  - **Disponibile**
  - **In esaurimento**
  - **Esaurito**
- **Integrazione con la lista "Da Comprare":** quando segni un prodotto come **Esaurito**, viene automaticamente inserito nella lista della spesa condivisa e viene generato un avviso in-app per tutti i coinquilini.
- **Confermare un acquisto:** spuntando un articolo come **Acquistato** (ripristino), lo stato torna **Disponibile**, l'articolo esce dalla lista "Da Comprare" e l'app ti propone di registrare subito la relativa spesa in `spese.html` con il titolo già precompilato.
- È inoltre possibile modificare nome/stato di un prodotto o eliminarlo definitivamente dall'inventario.

---

## 7. Faccende domestiche e turni
Pagina coinvolta: `faccende.html`.

- **Creare una faccenda ricorrente:** inserisci **nome**, **descrizione** (opzionale), **ricorrenza** (*giornaliera*, *settimanale* o *mensile*) e scadenza iniziale.
- **Di turno oggi:** ogni faccenda evidenzia in modo chiaro la persona assegnata:
  - sfondo **verde** se il turno spetta a te;
  - sfondo **rosso** se la scadenza è superata.
- **Completare un turno:** solo il coinquilino attualmente di turno può premere **Completato** (anche direttamente dal riquadro *I tuoi turni* in `dashboard.html`). Il completamento registra data e ora nello storico (ultimi 30 completamenti), assegna automaticamente il turno al membro successivo in ordine di ingresso (rotazione *Round-Robin*) e ricalcola la prossima scadenza gestendo correttamente fine mese e anni bisestili.
- **Promemoria automatici:** 24 ore prima della scadenza di un turno non completato compare una notifica in-app nella campanella e nella dashboard dell'incaricato.
- **Eliminare una faccenda:** rimuove la faccenda e lo storico completamenti associato.

---

## 8. Sondaggi decisionali
Pagina coinvolta: `sondaggi.html`.

- **Creare un sondaggio:** inserisci la **domanda**, almeno **due opzioni di risposta** e una **data/ora di chiusura**.
- **Votare:** ciascun coinquilino può esprimere **un solo voto** per sondaggio attivo.
- **Chiusura automatica e storico:** il sondaggio si chiude automaticamente al raggiungimento della scadenza **oppure** quando tutti i membri hanno votato. Una volta chiuso, viene spostato nello storico consultabile da tutti con l'esito finale (inclusa l'eventuale parità).

---

## 9. Profilo, gestione casa e cancellazione account (GDPR)
Pagina coinvolta: `profilo.html`.

### Dati personali e dell'appartamento
- Visualizza nome, e-mail, ruolo (**Amministratore** o **Membro**), dettagli della casa, data di creazione ed elenco dei coinquilini con il rispettivo saldo attuale.
- Premi **Copia codice** per copiare negli appunti il codice invito da condividere.
- Premi **Esci dall'account** in alto a destra per effettuare il logout.

### Impostazioni riservate all'Amministratore
Visibili solo a chi ha ruolo `admin`:
- **Rinomina appartamento:** aggiorna il nome visibile a tutti i coinquilini (massimo 100 caratteri).
- **Rigenera codice:** genera un nuovo codice invito invalidando immediatamente quello precedente.
- **Rimuovi coinquilino:** nella lista *Coinquilini*, accanto agli altri membri compare il pulsante **Rimuovi** **solo se il loro saldo è esattamente `0,00 €`** (altrimenti compare la nota `Saldo ≠ 0 €`). Le eventuali faccende assegnate al membro rimosso vengono riassegnate automaticamente.

### Uscire dall'appartamento
Nella sezione **Gestione appartamento e account**, premi **Esci dall'Appartamento**:
- L'uscita è consentita **solo se il tuo saldo netto è `0,00 €`**. In caso contrario compare un avviso con il saldo attuale e un link rapido a `spese.html`.
- Confermando l'uscita vieni reindirizzato a `setup-casa.html` e le tue eventuali faccende passano al coinquilino successivo.
- Se sei l'**ultimo amministratore**, il ruolo passa automaticamente al membro entrato per primo.
- Se sei l'**ultimo membro rimasto**, l'appartamento e tutti i suoi dati vengono eliminati.

### Richiedere la cancellazione dell'account (GDPR)
1. Premi **Richiedi cancellazione account** e conferma nella finestra di dialogo.
2. Il sistema registra la richiesta (notificando gli amministratori via e-mail tramite Resend/SMTP) e mostra il messaggio di presa in carico entro **30 giorni**.
3. Il pulsante resta disabilitato per evitare invii duplicati. Gli amministratori procedono poi manualmente alla rimozione del profilo e all'anonimizzazione dei dati personali nello storico delle spese senza alterare i saldi.

---

## 10. Risoluzione dei problemi frequenti
- **La pagina impiega diversi secondi ad aprirsi:** sul piano gratuito di Render è normale dopo 15 minuti di inattività (*cold start*). Attendi il completamento del caricamento e, se necessario, aggiorna la pagina.
- **Il codice invito non viene accettato:** verifica di aver inserito correttamente l'intero codice invito nel formato **`FLT-XXXXXX`** e che l'Amministratore non abbia rigenerato il codice. Dopo 10 tentativi errati, attendi 15 minuti prima di riprovare.
- **Impossibile uscire dalla casa o rimuovere un coinquilino:** controlla `spese.html` e registra i rimborsi necessari per portare il saldo esattamente a `0,00 €`.
- **Assenza di connessione o errore del server:** verifica la tua rete e riprova. In caso di doppio invio accidentale di spese, rimborsi, voti o completamenti, l'app riconosce la chiave univoca e non duplica i dati.