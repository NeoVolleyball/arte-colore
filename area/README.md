# Archivio Arte Colore

Web app privata per i file del negozio (Word, Excel, PDF, foto), usata da 3 persone
da PC e telefono. Stesso stile del sito.

## Cosa fa

- Accesso con email e password (account creati a mano, niente registrazione libera).
- Cartelle e sottocartelle: crea, rinomina, sposta, elimina.
- Carica file (anche più insieme; sul PC anche trascinandoli).
- **Versioni**: se carichi un file con lo stesso nome nella stessa cartella, diventa la
  versione successiva. Le vecchie restano in "Cronologia" e si possono scaricare o ripristinare.
- Ricerca in tutto l'archivio, "Modificati di recente", chi ha modificato e quando.
- PDF e foto si aprono nel browser; Word ed Excel si scaricano e si aprono con Office.
  Modifica: scarica → modifica sul PC → "Carica nuova versione".
- Sul telefono: "Aggiungi a schermata Home" e si apre come un'app.

Non fa: modifica dei documenti dentro il browser (servirebbe un editor tipo OnlyOffice/Collabora
su un server a pagamento). Il negozio ha confermato che modifica solo da PC.

## Due modalità

| | Quando | Dove stanno i file |
|---|---|---|
| **Prova** | build senza variabili Supabase | solo nel browser di chi la usa (IndexedDB) |
| **Vera** | build con `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` | Supabase (database + storage privato) |

La versione di prova è online su `…/arte-colore/area/` (GitHub Pages).

## Accendere la versione vera (una volta)

1. Crea un progetto su supabase.com (piano Free, regione Europa, es. Frankfurt), intestato al negozio.
2. **SQL Editor → New query**: incolla `supabase/schema.sql` → **Run**.
   Crea tabelle, regole di accesso, il bucket privato `archivio` e 4 cartelle iniziali.
3. **Authentication → Sign In / Providers → Email**: disattiva **Allow new users to sign up**.
4. **Authentication → Users → Add user**: crea i 3 account (email + password, "Auto confirm").
5. **Project Settings → API**: copia *Project URL* e la chiave *anon / publishable*.
6. Pubblica la cartella `area/` (es. Cloudflare Pages, root directory `area`,
   build `npm run build`, output `dist`) con le variabili:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = chiave anon
   - `NODE_VERSION` = `22`
   La chiave anon può stare nel sito: senza login non si vede niente (regole RLS).
7. Indirizzo consigliato: `archivio.<dominio del negozio>` (Custom domains su Cloudflare).

Limiti piano Free: 1 GB di file in totale, 50 MB per file. Oltre: piano Pro (circa 25 $/mese).
Un progetto Free resta in pausa dopo 7 giorni senza uso: con 3 persone che lo usano ogni giorno non succede.

## Sviluppo

```bash
cd area
npm install
npm run dev      # versione di prova su http://localhost:5173
npm test         # test delle funzioni (cartelle, versioni, ricerca)
npm run build
```

File principali: `src/Archive.tsx` (schermata), `src/sheets.tsx` (scheda file, sposta),
`src/store/demo.ts` e `src/store/supabase.ts` (dove salva), `supabase/schema.sql`.
