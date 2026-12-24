/**
 * MAZZO DI ESEMPIO - tre flashcard di testo.
 *
 * Non viene salvato in data/mazzi.json: è un mazzo "di servizio", sempre
 * disponibile e in sola lettura, utile per provare l'app anche senza chiave
 * API.
 */

export const MAZZO_ESEMPIO = {
  id: 'esempio-cellula',
  titolo: 'La cellula',
  argomento: 'Biologia · La cellula',
  descrizione: 'Tre carte di esempio per provare il ripasso senza chiave API.',
  fonte: 'esempio',
  solaLettura: true,
  creatoIl: '2026-12-22T09:00:00.000Z',
  carte: [
    {
      id: 'cellula-nucleo',
      domanda: 'Qual è la funzione principale del nucleo cellulare?',
      risposta:
        "Conserva il DNA e dirige l'attività della cellula: regola la trascrizione e la replicazione degli acidi nucleici.",
      suggerimento: 'Pensa al nucleo come alla "biblioteca" delle istruzioni cellulari.',
    },
    {
      id: 'cellula-mitocondrio',
      domanda: 'In quale organulo avviene la maggior parte della produzione di ATP?',
      risposta:
        'Nel mitocondrio, grazie alla respirazione cellulare: ciclo di Krebs nella matrice e fosforilazione ossidativa sulle creste della membrana interna.',
      suggerimento: 'Segui il percorso: matrice → creste → ATP.',
    },
    {
      id: 'cellula-membrana',
      domanda: 'Che cosa significa che la membrana plasmatica è un «mosaico fluido»?',
      risposta:
        'Che i fosfolipidi formano un doppio strato fluido nel quale sono immerse proteine e colesterolo, libere di spostarsi lateralmente.',
      suggerimento: 'Pensa a un doppio strato di fosfolipidi con proteine e colesterolo.',
    },
  ],
};

/** Restituisce una copia indipendente del mazzo di esempio. */
export function copiaMazzoEsempio() {
  return structuredClone(MAZZO_ESEMPIO);
}
