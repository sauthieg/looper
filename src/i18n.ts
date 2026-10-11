import type { Grade } from './core/bot';
import type { StageId } from './core/campaign';
import type { Tuning } from './tuning';

/** Every text the player can read, for one language. */
export interface Texts {
  settings: string;
  campaign: string;
  freePlay: string;
  play: string;
  resume: string;
  levelSeed: string;
  copyLevel: string;
  copyPosition: string;
  copied: string;
  selectAndCopy: string;
  apply: string;
  defaults: string;
  close: string;
  keys: string;
  groups: Record<'level' | 'constraints' | 'pace', string>;
  fields: Record<keyof Tuning, { label: string; hint?: string }>;
  stages: Record<StageId, { name: string; intro: string }>;
  grades: Record<Grade, string>;
  stageTitle(number: number, name: string): string;
  stageLine(number: number, name: string, stars: number, of: number): string;
  totalStars(stars: number, of: number): string;
  hudCampaign(stage: number, stages: number, name: string, level: number, levels: number): string;
  hudSeed(seed: number): string;
  hudSample(sample: number): string;
  hudRating(grade: string, wins: number, games: number): string;
  hudPicks(picks: number, target: number | undefined): string;
  hudBelt(used: number, capacity: number): string;
  paused: string;
  fillOrder: string;
  tapToContinue: string;
  won: string;
  jammed: string;
  tooManyLaps: string;
  tapNext: string;
  tapRetry: string;
  result(picks: number, target: number): string;
  campaignComplete: { title: string; text: string };
  cannotMakeLevel: string;
  tooManyContainers(beltSize: number, containers: number): string;
}

const en: Texts = {
  settings: 'Settings',
  campaign: 'Campaign',
  freePlay: 'Free play',
  play: 'Play',
  resume: 'Continue where I left off',
  levelSeed: 'Level seed',
  copyLevel: 'Copy level',
  copyPosition: 'Copy position',
  copied: 'Copied',
  selectAndCopy: 'Select and copy',
  apply: 'Apply and restart',
  defaults: 'Defaults',
  close: 'Close',
  keys: 'Keys: R restart, N next level, B previous, Space pause, +/- speed',
  groups: { level: 'Level', constraints: 'Constraints', pace: 'Pace' },
  fields: {
    colors: { label: 'Colors' },
    capacity: { label: 'Blocks per color' },
    emptyContainers: { label: 'Empty containers' },
    coloredRatio: { label: 'Reserved containers', hint: 'share of containers that accept one color only' },
    beltSize: { label: 'Belt cells' },
    variedSizes: { label: 'Varied container sizes', hint: 'each color fills one size exactly' },
    sequences: {
      label: 'Sequence containers',
      hint: 'containers expecting colors in a set order; 2 or more to mix colors',
    },
    keyLocks: { label: 'Key locks', hint: 'extra containers hiding blocks, each opened by its own buried key' },
    maxLaps: { label: 'Max laps', hint: '0 = no limit' },
    beltLimit: { label: 'Max blocks on belt', hint: '0 = as many as cells' },
    hiddenBlocks: { label: 'Hidden blocks', hint: 'a color shows when the block above is removed' },
    hiddenRatio: { label: 'Hidden share', hint: 'of the blocks below the top ones' },
    fillOrder: { label: 'Fill in a given order' },
    surpriseEvery: { label: 'Surprise dump every', hint: 'belt steps; 0 = never' },
    ticksPerSecond: { label: 'Belt speed', hint: 'cells per second' },
  },
  stages: {
    belt: {
      name: 'The belt',
      intro:
        'Tap the top block of a container to send it onto the belt, with the same color under it if you like. Blocks sort themselves.',
    },
    reserved: {
      name: 'Reserved containers',
      intro: 'An outlined container only takes its own color, and must be filled with it.',
    },
    laps: {
      name: 'Lap limit',
      intro: 'A block may only ride the belt for a few laps. Give it a home before you release it.',
    },
    tighter: { name: 'Tighter belt', intro: 'More colors, fewer laps. Plan two picks ahead.' },
    hidden: {
      name: 'Hidden blocks',
      intro: 'Some blocks only show their color once the block above is removed.',
    },
    noRoom: { name: 'No room to spare', intro: 'Everything so far, with a single empty container.' },
    keys: {
      name: 'Lock and key',
      intro: 'A locked container opens when its key reaches it. Empty the container hiding the key.',
    },
    sequences: {
      name: 'Sequences',
      intro: 'Some containers expect colors in a set order, from the far end to the belt.',
    },
    order: {
      name: 'Fill order',
      intro: 'Reserved containers must be filled in the order shown. Only the starred one can be completed.',
    },
    everything: { name: 'Everything', intro: 'Locks, sequences and the fill order, all at once.' },
  },
  grades: {
    veryEasy: 'Very easy',
    easy: 'Easy',
    medium: 'Medium',
    hard: 'Hard',
    veryHard: 'Very hard',
    noWin: 'No win found',
  },
  stageTitle: (number, name) => `Stage ${number}: ${name}`,
  stageLine: (number, name, stars, of) => `Stage ${number}: ${name} (${stars}/${of} stars)`,
  totalStars: (stars, of) => `${stars} of ${of} stars`,
  hudCampaign: (stage, stages, name, level, levels) => `Stage ${stage}/${stages} · ${name} · Level ${level}/${levels}`,
  hudSeed: (seed) => `Seed ${seed}`,
  hudSample: (sample) => `Sample ${sample}`,
  hudRating: (grade, wins, games) => `${grade} (bots won ${wins}/${games})`,
  hudPicks: (picks, target) => `Picks ${picks}${target === undefined ? '' : ` (target ${target})`}`,
  hudBelt: (used, capacity) => `Belt ${used}/${capacity}`,
  paused: 'Paused',
  fillOrder: 'Fill order',
  tapToContinue: 'Tap to continue',
  won: 'Sorted!',
  jammed: 'Jammed',
  tooManyLaps: 'Too many laps',
  tapNext: 'Tap for the next level',
  tapRetry: 'Tap to retry',
  result: (picks, target) => `${picks} picks, target ${target}`,
  campaignComplete: {
    title: 'Campaign complete',
    text: 'You have cleared every stage. Open Settings to build your own levels.',
  },
  cannotMakeLevel: 'These settings cannot make a level',
  tooManyContainers: (beltSize, containers) => `A belt of ${beltSize} cells cannot hold ${containers} containers`,
};

// French puts a space before ":" "!" and ";": a no-break one, so the mark never starts a line.
const fr: Texts = {
  settings: 'Réglages',
  campaign: 'Campagne',
  freePlay: 'Jeu libre',
  play: 'Jouer',
  resume: 'Reprendre où j’en étais',
  levelSeed: 'Numéro du niveau',
  copyLevel: 'Copier le niveau',
  copyPosition: 'Copier la position',
  copied: 'Copié',
  selectAndCopy: 'Sélectionnez et copiez',
  apply: 'Appliquer et relancer',
  defaults: 'Par défaut',
  close: 'Fermer',
  keys: 'Touches : R relancer, N niveau suivant, B précédent, Espace pause, +/- vitesse',
  groups: { level: 'Niveau', constraints: 'Contraintes', pace: 'Rythme' },
  fields: {
    colors: { label: 'Couleurs' },
    capacity: { label: 'Blocs par couleur' },
    emptyContainers: { label: 'Conteneurs vides' },
    coloredRatio: { label: 'Conteneurs réservés', hint: 'part des conteneurs n’acceptant qu’une couleur' },
    beltSize: { label: 'Cases du tapis' },
    variedSizes: { label: 'Tailles de conteneurs variées', hint: 'chaque couleur remplit exactement une taille' },
    sequences: {
      label: 'Conteneurs à séquence',
      hint: 'conteneurs attendant les couleurs dans un ordre précis ; 2 ou plus pour mélanger les couleurs',
    },
    keyLocks: {
      label: 'Cadenas à clé',
      hint: 'conteneurs supplémentaires cachant des blocs, chacun ouvert par sa propre clé enfouie',
    },
    maxLaps: { label: 'Tours maximum', hint: '0 = sans limite' },
    beltLimit: { label: 'Blocs maximum sur le tapis', hint: '0 = autant que de cases' },
    hiddenBlocks: { label: 'Blocs cachés', hint: 'une couleur apparaît quand le bloc du dessus est retiré' },
    hiddenRatio: { label: 'Part cachée', hint: 'des blocs situés sous ceux du dessus' },
    fillOrder: { label: 'Remplir dans un ordre donné' },
    surpriseEvery: { label: 'Vidage surprise tous les', hint: 'pas de tapis ; 0 = jamais' },
    ticksPerSecond: { label: 'Vitesse du tapis', hint: 'cases par seconde' },
  },
  stages: {
    belt: {
      name: 'Le tapis',
      intro:
        'Touchez le bloc du dessus d’un conteneur pour l’envoyer sur le tapis, avec ceux de la même couleur juste en dessous si vous voulez. Les blocs se trient tout seuls.',
    },
    reserved: {
      name: 'Conteneurs réservés',
      intro: 'Un conteneur au contour coloré n’accepte que sa couleur, et doit en être rempli.',
    },
    laps: {
      name: 'Limite de tours',
      intro: 'Un bloc ne peut faire que quelques tours de tapis. Trouvez-lui une place avant de le lâcher.',
    },
    tighter: { name: 'Tapis plus serré', intro: 'Plus de couleurs, moins de tours. Prévoyez deux coups à l’avance.' },
    hidden: {
      name: 'Blocs cachés',
      intro: 'Certains blocs ne montrent leur couleur qu’une fois le bloc du dessus retiré.',
    },
    noRoom: { name: 'Plus de place', intro: 'Tout ce qui précède, avec un seul conteneur vide.' },
    keys: {
      name: 'Clé et cadenas',
      intro: 'Un conteneur verrouillé s’ouvre quand sa clé l’atteint. Videz le conteneur qui cache la clé.',
    },
    sequences: {
      name: 'Séquences',
      intro: 'Certains conteneurs attendent les couleurs dans un ordre précis, du fond vers le tapis.',
    },
    order: {
      name: 'Ordre de remplissage',
      intro:
        'Les conteneurs réservés doivent être remplis dans l’ordre indiqué. Seul celui marqué d’une étoile peut être terminé.',
    },
    everything: { name: 'Tout à la fois', intro: 'Cadenas, séquences et ordre de remplissage, tous ensemble.' },
  },
  grades: {
    veryEasy: 'Très facile',
    easy: 'Facile',
    medium: 'Moyen',
    hard: 'Difficile',
    veryHard: 'Très difficile',
    noWin: 'Aucune victoire trouvée',
  },
  stageTitle: (number, name) => `Étape ${number} : ${name}`,
  stageLine: (number, name, stars, of) => `Étape ${number} : ${name} (${stars}/${of} étoiles)`,
  totalStars: (stars, of) => `${stars} étoiles sur ${of}`,
  hudCampaign: (stage, stages, name, level, levels) => `Étape ${stage}/${stages} · ${name} · Niveau ${level}/${levels}`,
  hudSeed: (seed) => `Niveau n° ${seed}`,
  hudSample: (sample) => `Exemple ${sample}`,
  hudRating: (grade, wins, games) => `${grade} (robots : ${wins}/${games} victoires)`,
  hudPicks: (picks, target) => `Coups ${picks}${target === undefined ? '' : ` (objectif ${target})`}`,
  hudBelt: (used, capacity) => `Tapis ${used}/${capacity}`,
  paused: 'En pause',
  fillOrder: 'Ordre de remplissage',
  tapToContinue: 'Touchez pour continuer',
  won: 'Trié !',
  jammed: 'Bloqué',
  tooManyLaps: 'Trop de tours',
  tapNext: 'Touchez pour le niveau suivant',
  tapRetry: 'Touchez pour réessayer',
  result: (picks, target) => `${picks} coups, objectif ${target}`,
  campaignComplete: {
    title: 'Campagne terminée',
    text: 'Vous avez terminé toutes les étapes. Ouvrez les réglages pour créer vos propres niveaux.',
  },
  cannotMakeLevel: 'Ces réglages ne permettent pas de créer un niveau',
  tooManyContainers: (beltSize, containers) =>
    `Un tapis de ${beltSize} cases ne peut pas accueillir ${containers} conteneurs`,
};

const languages = { en, fr };
export type Language = keyof typeof languages;

/** The language to use: the one asked for if it is known, else the first known one the browser offers, else English. */
export function chooseLanguage(asked: string | null, browser: string[]): Language {
  const known = (code: string): Language | null => {
    const base = code.toLowerCase().split('-')[0] ?? '';
    return base in languages ? (base as Language) : null;
  };
  for (const code of [asked ?? '', ...browser]) {
    const language = known(code);
    if (language) return language;
  }
  return 'en';
}

/**
 * `?lang=fr` forces a language. Otherwise the browser's own locale decides, the one it formats
 * numbers and dates with, and only then its list of preferred page languages: a French browser
 * often lists English first there, and should still be greeted in French.
 */
export const language = chooseLanguage(new URLSearchParams(location.search).get('lang'), [
  new Intl.DateTimeFormat().resolvedOptions().locale,
  ...(navigator.languages ?? []),
  navigator.language,
]);
document.documentElement.lang = language;

export const t: Texts = languages[language];
