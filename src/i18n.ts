import type { Grade } from './core/bot';
import type { StageId } from './core/campaign';
import type { WorldId } from './render/worlds';
import type { Tuning } from './tuning';

/** Every text the player can read, for one language. */
export interface Texts {
  settings: string;
  freePlay: string;
  levelSeed: string;
  copyLevel: string;
  copyPosition: string;
  copied: string;
  selectAndCopy: string;
  apply: string;
  defaults: string;
  close: string;
  keys: string;
  groups: Record<'level' | 'machine' | 'constraints' | 'pace' | 'looks', string>;
  fields: Record<keyof Tuning, { label: string; hint?: string }>;
  /** The names of the options of a setting chosen from a list: the worlds. */
  choices: Record<WorldId, string>;
  stages: Record<StageId, { name: string; intro: string }>;
  grades: Record<Grade, string>;
  /** Home screen. */
  tagline: string;
  continueAt(stage: number, level: number): string;
  levels: string;
  soundOn: string;
  soundOff: string;
  musicOn: string;
  musicOff: string;
  totalStars(stars: number, of: number): string;
  /** Level list. */
  stageTitle(number: number, name: string): string;
  stageStars(stars: number, of: number): string;
  stageLocked(wins: number): string;
  /** Top bar. */
  menu: string;
  restart: string;
  barCampaign(stage: number, level: number, levels: number): string;
  barSeed(seed: number): string;
  barSample(sample: number): string;
  barRating(grade: string, wins: number, games: number): string;
  barPicks(picks: number, target: number | undefined): string;
  barBelt(used: number, capacity: number): string;
  fillOrder: string;
  /** Messages over the board. */
  start: string;
  paused: string;
  resume: string;
  home: string;
  next: string;
  replay: string;
  retry: string;
  won: string;
  jammed: string;
  tooManyLaps: string;
  result(picks: number, target: number): string;
  campaignComplete: { title: string; text: string };
  cannotMakeLevel: string;
  tooManyContainers(beltSize: number, containers: number): string;
}

const en: Texts = {
  settings: 'Settings',
  freePlay: 'Free play',
  levelSeed: 'Level seed',
  copyLevel: 'Copy level',
  copyPosition: 'Copy position',
  copied: 'Copied',
  selectAndCopy: 'Select and copy',
  apply: 'Apply and restart',
  defaults: 'Defaults',
  close: 'Close',
  keys: 'Keys: R restart, N next level, B previous, Space pause, +/- speed',
  groups: { level: 'Level', machine: 'Machine', constraints: 'Constraints', pace: 'Pace', looks: 'Looks' },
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
    reverseEvery: { label: 'Belt reverses every', hint: 'belt steps, give or take; 0 = never' },
    bridgeEvery: {
      label: 'Bridge comes down every',
      hint: 'belt steps, give or take; it cuts the belt into two loops for a while; 0 = never',
    },
    maxLaps: { label: 'Max laps', hint: '0 = no limit' },
    beltLimit: { label: 'Max blocks on belt', hint: '0 = as many as cells' },
    hiddenBlocks: { label: 'Hidden blocks', hint: 'a color shows when the block above is removed' },
    hiddenRatio: { label: 'Hidden share', hint: 'of the blocks below the top ones' },
    fillOrder: { label: 'Fill in a given order' },
    surpriseEvery: { label: 'Surprise dump every', hint: 'belt steps; 0 = never' },
    ticksPerSecond: { label: 'Belt speed', hint: 'cells per second' },
    world: { label: 'World', hint: 'the place a level is played in; the game stays the same' },
  },
  choices: {
    studio: 'Studio',
    tundra: 'Tundra',
    forge: 'Forge',
    voyage: 'Voyage',
    blackout: 'Blackout, in the dark',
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
    reverse: {
      name: 'Reverse',
      intro:
        'Now and then the belt reverses by itself. The ring around the wheel in the middle fills up just before it does. A block goes into the first container that takes it, so the way round matters.',
    },
    tighter: {
      name: 'Tighter belt',
      intro: 'More colors, fewer laps, and the belt now carries 7 blocks at most. Plan two picks ahead.',
    },
    hidden: {
      name: 'Hidden blocks',
      intro: 'Some blocks only show their color once the block above is removed.',
    },
    sizes: {
      name: 'Odd sizes',
      intro: 'Containers no longer have the same size. Each color fills exactly one of them: count before you pour.',
    },
    noRoom: {
      name: 'No room to spare',
      intro: 'Everything so far, with a single empty container.',
    },
    keys: {
      name: 'Lock and key',
      intro: 'A locked container opens when its key reaches it. Empty the container hiding the key.',
    },
    bridge: {
      name: 'The bridge',
      intro:
        'Now and then the bridge comes down by itself and cuts the belt into two loops, then goes back up. While it is down, blocks stay in their own loop. Its ring fills up before it moves.',
    },
    surprise: {
      name: 'Surprise',
      intro: 'Now and then, a filled container empties itself back onto the belt. Keep room for it.',
    },
    sequences: {
      name: 'Sequences',
      intro:
        'Some containers expect colors in a set order, from the far end to the belt. The bridge still comes down now and then.',
    },
    order: {
      name: 'Fill order',
      intro: 'Reserved containers must be filled in the order shown. Only the starred one can be completed.',
    },
    everything: {
      name: 'Everything',
      intro: 'Locks, sequences, the fill order, a belt that reverses and a bridge that comes down, all at once.',
    },
  },
  grades: {
    veryEasy: 'Very easy',
    easy: 'Easy',
    medium: 'Medium',
    hard: 'Hard',
    veryHard: 'Very hard',
    noWin: 'No win found',
  },
  tagline: 'Sort the blocks. Play the loop.',
  continueAt: (stage, level) => `Play · Stage ${stage}, level ${level}`,
  levels: 'Levels',
  soundOn: 'Sound: on',
  soundOff: 'Sound: off',
  musicOn: 'Music: on',
  musicOff: 'Music: off',
  totalStars: (stars, of) => `${stars} of ${of} stars`,
  stageTitle: (number, name) => `Stage ${number}: ${name}`,
  stageStars: (stars, of) => `${stars}/${of} stars`,
  stageLocked: (wins) => `Win ${wins} levels of the stage before`,
  menu: 'Menu',
  restart: 'Restart',
  barCampaign: (stage, level, levels) => `Stage ${stage} · Level ${level}/${levels}`,
  barSeed: (seed) => `Seed ${seed}`,
  barSample: (sample) => `Sample ${sample}`,
  barRating: (grade, wins, games) => `${grade} (bots won ${wins}/${games})`,
  barPicks: (picks, target) => `Picks ${picks}${target === undefined ? '' : `/${target}`}`,
  barBelt: (used, capacity) => `Belt ${used}/${capacity}`,
  fillOrder: 'Fill order',
  start: 'Start',
  paused: 'Paused',
  resume: 'Resume',
  home: 'Home',
  next: 'Next level',
  replay: 'Play again',
  retry: 'Try again',
  won: 'Sorted!',
  jammed: 'Jammed',
  tooManyLaps: 'Too many laps',
  result: (picks, target) => `${picks} picks, target ${target}`,
  campaignComplete: {
    title: 'Campaign complete',
    text: 'You have cleared every stage. Replay levels for more stars, or build your own in free play.',
  },
  cannotMakeLevel: 'These settings cannot make a level',
  tooManyContainers: (beltSize, containers) => `A belt of ${beltSize} cells cannot hold ${containers} containers`,
};

// French puts a space before ":" "!" and ";": a no-break one, so the mark never starts a line.
const fr: Texts = {
  settings: 'Réglages',
  freePlay: 'Jeu libre',
  levelSeed: 'Numéro du niveau',
  copyLevel: 'Copier le niveau',
  copyPosition: 'Copier la position',
  copied: 'Copié',
  selectAndCopy: 'Sélectionnez et copiez',
  apply: 'Appliquer et relancer',
  defaults: 'Par défaut',
  close: 'Fermer',
  keys: 'Touches : R relancer, N niveau suivant, B précédent, Espace pause, +/- vitesse',
  groups: { level: 'Niveau', machine: 'Machine', constraints: 'Contraintes', pace: 'Rythme', looks: 'Apparence' },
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
    reverseEvery: { label: 'Le tapis s’inverse tous les', hint: 'pas de tapis, à peu près ; 0 = jamais' },
    bridgeEvery: {
      label: 'Le pont descend tous les',
      hint: 'pas de tapis, à peu près ; il coupe le tapis en deux boucles un moment ; 0 = jamais',
    },
    maxLaps: { label: 'Tours maximum', hint: '0 = sans limite' },
    beltLimit: { label: 'Blocs maximum sur le tapis', hint: '0 = autant que de cases' },
    hiddenBlocks: { label: 'Blocs cachés', hint: 'une couleur apparaît quand le bloc du dessus est retiré' },
    hiddenRatio: { label: 'Part cachée', hint: 'des blocs situés sous ceux du dessus' },
    fillOrder: { label: 'Remplir dans un ordre donné' },
    surpriseEvery: { label: 'Vidage surprise tous les', hint: 'pas de tapis ; 0 = jamais' },
    ticksPerSecond: { label: 'Vitesse du tapis', hint: 'cases par seconde' },
    world: { label: 'Monde', hint: 'le décor dans lequel se joue un niveau ; le jeu ne change pas' },
  },
  choices: {
    studio: 'Atelier',
    tundra: 'Toundra',
    forge: 'Forge',
    voyage: 'Voyage',
    blackout: 'Panne, dans le noir',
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
    reverse: {
      name: 'Marche arrière',
      intro:
        'De temps en temps, le tapis s’inverse tout seul. L’anneau autour de la roue du milieu se remplit juste avant. Un bloc entre dans le premier conteneur qui l’accepte : le sens du trajet compte.',
    },
    tighter: {
      name: 'Tapis plus serré',
      intro: 'Plus de couleurs, moins de tours, et le tapis ne porte plus que 7 blocs. Prévoyez deux coups à l’avance.',
    },
    hidden: {
      name: 'Blocs cachés',
      intro: 'Certains blocs ne montrent leur couleur qu’une fois le bloc du dessus retiré.',
    },
    sizes: {
      name: 'Tailles inégales',
      intro: 'Les conteneurs n’ont plus tous la même taille. Chaque couleur en remplit exactement un : comptez avant de verser.',
    },
    noRoom: {
      name: 'Plus de place',
      intro: 'Tout ce qui précède, avec un seul conteneur vide.',
    },
    keys: {
      name: 'Clé et cadenas',
      intro: 'Un conteneur verrouillé s’ouvre quand sa clé l’atteint. Videz le conteneur qui cache la clé.',
    },
    bridge: {
      name: 'Le pont',
      intro:
        'De temps en temps, le pont descend tout seul et coupe le tapis en deux boucles, puis remonte. Tant qu’il est baissé, les blocs restent dans leur boucle. Son anneau se remplit avant qu’il bouge.',
    },
    surprise: {
      name: 'Surprise',
      intro: 'De temps en temps, un conteneur plein se vide tout seul sur le tapis. Gardez-lui de la place.',
    },
    sequences: {
      name: 'Séquences',
      intro:
        'Certains conteneurs attendent les couleurs dans un ordre précis, du fond vers le tapis. Le pont descend toujours de temps en temps.',
    },
    order: {
      name: 'Ordre de remplissage',
      intro:
        'Les conteneurs réservés doivent être remplis dans l’ordre indiqué. Seul celui marqué d’une étoile peut être terminé.',
    },
    everything: {
      name: 'Tout à la fois',
      intro: 'Cadenas, séquences, ordre de remplissage, un tapis qui s’inverse et un pont qui descend, tous ensemble.',
    },
  },
  grades: {
    veryEasy: 'Très facile',
    easy: 'Facile',
    medium: 'Moyen',
    hard: 'Difficile',
    veryHard: 'Très difficile',
    noWin: 'Aucune victoire trouvée',
  },
  tagline: 'Triez les blocs. Jouez la boucle.',
  continueAt: (stage, level) => `Jouer · Étape ${stage}, niveau ${level}`,
  levels: 'Niveaux',
  soundOn: 'Son : activé',
  soundOff: 'Son : coupé',
  musicOn: 'Musique : activée',
  musicOff: 'Musique : coupée',
  totalStars: (stars, of) => `${stars} étoiles sur ${of}`,
  stageTitle: (number, name) => `Étape ${number} : ${name}`,
  stageStars: (stars, of) => `${stars}/${of} étoiles`,
  stageLocked: (wins) => `Gagnez ${wins} niveaux de l’étape précédente`,
  menu: 'Menu',
  restart: 'Recommencer',
  barCampaign: (stage, level, levels) => `Étape ${stage} · Niveau ${level}/${levels}`,
  barSeed: (seed) => `Niveau n° ${seed}`,
  barSample: (sample) => `Exemple ${sample}`,
  barRating: (grade, wins, games) => `${grade} (robots : ${wins}/${games} victoires)`,
  barPicks: (picks, target) => `Coups ${picks}${target === undefined ? '' : `/${target}`}`,
  barBelt: (used, capacity) => `Tapis ${used}/${capacity}`,
  fillOrder: 'Ordre de remplissage',
  start: 'Commencer',
  paused: 'En pause',
  resume: 'Reprendre',
  home: 'Accueil',
  next: 'Niveau suivant',
  replay: 'Rejouer',
  retry: 'Réessayer',
  won: 'Trié !',
  jammed: 'Bloqué',
  tooManyLaps: 'Trop de tours',
  result: (picks, target) => `${picks} coups, objectif ${target}`,
  campaignComplete: {
    title: 'Campagne terminée',
    text: 'Vous avez terminé toutes les étapes. Rejouez des niveaux pour gagner des étoiles, ou créez les vôtres en jeu libre.',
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
