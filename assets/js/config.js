// Configurazione pubblica di StructuRad Sketch.
//
// Qui vanno SOLO valori pubblici, che finiscono comunque nel browser:
//   - l'URL del progetto Supabase (lo stesso di MRInsight)
//   - la chiave PUBLISHABLE (sb_publishable_...)
// MAI la chiave secret né una chiave di Anthropic.
// La sicurezza delle note dipende dalla RLS (solo le proprie righe, solo con un accesso valido), non da questi valori.

export const SUPABASE_URL = 'https://dtciqxgfewjgtbsgfmsh.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_AQsLs05zBJt1h9anRyaHDQ_p98taGfC';

export const APP = {
  nome: 'StructuRad Sketch',
  versione: '0.2.1',
};

// Dove si incolla il testo preparato per Claude (sul telefono apre l'app Claude, se installata).
export const CLAUDE_URL = 'https://claude.ai/new';

// Metodiche e distretti. Per la RM sono gli stessi di MRInsight (assets/js/zone.js):
// cambiarli lì e qui insieme. Per TC, US e RX sono provvisori, da rivedere quando nasceranno le loro app.
export const METODICHE = [
  {
    id: 'rm', sigla: 'RM', nome: 'Risonanza magnetica',
    distretti: [
      ['neuro', 'Neuro'], ['rachide', 'Rachide'], ['spalla', 'Spalla'], ['gomito-polso', 'Gomito, polso e mano'],
      ['seno', 'Seno'], ['cuore', 'Cuore'], ['fegato', 'Fegato e vie biliari'], ['pancreas', 'Pancreas'], ['reni', 'Reni'],
      ['pelvi', 'Pelvi'], ['anca', 'Anca'], ['ginocchio', 'Ginocchio'], ['caviglia', 'Caviglia e piede'],
    ],
  },
  {
    id: 'tc', sigla: 'TC', nome: 'Tomografia computerizzata',
    distretti: [
      ['encefalo', 'Encefalo'], ['collo', 'Collo'], ['torace', 'Torace'], ['addome', 'Addome'],
      ['pelvi', 'Pelvi'], ['rachide', 'Rachide'], ['muscoloscheletrico', 'Muscoloscheletrico'], ['vascolare', 'Vascolare (angio-TC)'],
    ],
  },
  {
    id: 'us', sigla: 'US', nome: 'Ecografia',
    distretti: [
      ['addome', 'Addome'], ['collo-tiroide', 'Collo e tiroide'], ['mammella', 'Mammella'], ['muscoloscheletrico', 'Muscoloscheletrico'],
      ['vascolare', 'Vascolare e Doppler'], ['pelvi', 'Pelvi'], ['scroto', 'Scroto'], ['pediatrica', 'Pediatrica'],
    ],
  },
  {
    id: 'rx', sigla: 'RX', nome: 'Radiologia tradizionale',
    distretti: [
      ['torace', 'Torace'], ['addome', 'Addome'], ['rachide', 'Rachide'], ['arto-superiore', 'Arto superiore'],
      ['arto-inferiore', 'Arto inferiore'], ['bacino', 'Bacino'], ['cranio', 'Cranio e massiccio facciale'], ['pediatrica', 'Pediatrica'],
    ],
  },
];

export const TIPI = [
  ['anatomia', 'Anatomia'],
  ['protocollo', 'Protocollo'],
  ['segno', 'Segno'],
  ['pitfall', 'Pitfall'],
  ['referto', 'Frase da referto'],
];

export const MAX_TESTO = 4000;
export const MAX_NOTE_BOZZA = 10;
