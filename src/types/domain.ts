/** Shared domain contracts for the ISOTHERM winter travel experience. */

export type MoodId = 'snow' | 'warm' | 'slow' | 'food' | 'photo';

export type AtmosphereId = 'snow' | 'steam' | 'sun' | 'sea' | 'ember' | 'mist';

export type AccentId = 'ice' | 'cobalt' | 'gold' | 'ember' | 'jade' | 'rose';

export type MomentKey = 'morning' | 'afternoon' | 'night';

export type TransportMode = 'flight' | 'rail' | 'road';

export type Score = 1 | 2 | 3 | 4 | 5;

/** Line icons that may be attached to an experience tag. */
export type ExperienceIcon =
  | 'snow'
  | 'ice'
  | 'mountain'
  | 'sun'
  | 'sea'
  | 'bowl'
  | 'tea'
  | 'camera'
  | 'walk'
  | 'spring'
  | 'star'
  | 'lantern'
  | 'flower'
  | 'forest'
  | 'boat'
  | 'ski'
  | 'city'
  | 'fire';

/** Interface icons supplied by the shared Icon component. */
export type InterfaceIcon =
  | 'compass'
  | 'dice'
  | 'arrow-left'
  | 'arrow-right'
  | 'arrow-up'
  | 'arrow-down'
  | 'close'
  | 'swap'
  | 'plus'
  | 'minus'
  | 'check'
  | 'copy'
  | 'download'
  | 'info'
  | 'grip'
  | 'calendar'
  | 'wallet'
  | 'thermo'
  | 'crowd'
  | 'calm'
  | 'sparkle'
  | 'plane'
  | 'train'
  | 'road';

export type IconName = ExperienceIcon | InterfaceIcon;

export interface MoodOption {
  id: MoodId;
  label: string;
  blurb: string;
  icon: ExperienceIcon;
}

export interface AtmosphereOption {
  id: AtmosphereId;
  label: string;
}

export interface AccentTheme {
  id: AccentId;
  label: string;
  /** Luminous signal colour on dark ink. */
  color: string;
  /** Deep tint for tinted surfaces and photo scrims. */
  deep: string;
  /** Near-black ink mixed with this accent. */
  ink: string;
  /** Soft tint for paper / light surfaces. */
  soft: string;
}

export interface TempRange {
  /** Typical daytime high, °C. */
  high: number;
  /** Typical night / early-morning low, °C. */
  low: number;
}

export interface BudgetRange {
  /** Per person per day, RMB, lower bound. */
  low: number;
  /** Per person per day, RMB, upper bound. */
  high: number;
}

export interface TendencyScores {
  /** Higher means busier in winter. */
  crowd: Score;
  /** Higher means a slower, calmer stay. */
  calm: Score;
  /** Higher means more photogenic in editorial judgement. */
  photo: Score;
  /** Higher means richer food and street-life options. */
  food: Score;
}

export interface MomentCopy {
  /** Short present-tense caption shown over the photograph, <= 8 Chinese characters. */
  caption: string;
  /** Brief for the photo editor describing the required real-world subject. */
  photoBrief: string;
}

export interface ExperienceTag {
  label: string;
  icon: ExperienceIcon;
}

export interface Destination {
  id: string;
  /** Full display name, e.g. 阿勒泰·禾木. */
  name: string;
  /** Compact name for pins and narrow spaces, e.g. 禾木. */
  shortName: string;
  region: string;
  /** Single-character seal collected in the winter passport. */
  seal: string;
  /** [longitude, latitude] in WGS84 degrees. */
  coordinates: readonly [number, number];
  accent: AccentId;
  atmosphere: AtmosphereId;
  moods: MoodId[];
  /** One short invitation line, <= 16 Chinese characters. */
  invite: string;
  winter: TempRange;
  dailyBudget: BudgetRange;
  recommendedDays: number;
  access: TransportMode[];
  scores: TendencyScores;
  moments: Record<MomentKey, MomentCopy>;
  experiences: ExperienceTag[];
  packing: string[];
  /** Optional short practical note, e.g. 高原慢行. */
  advisory?: string;
  /** Source label for the climate reference values. Full citations live in docs/content-sources.md. */
  climateSource: string;
}

export interface ImageVariant {
  /** Path relative to the deployed page, e.g. media/harbin/morning-640.avif. */
  src: string;
  width: number;
}

export interface ImageCredit {
  author: string;
  /** Short licence label, e.g. CC BY-SA 4.0. */
  license: string;
  licenseUrl?: string;
  sourceUrl: string;
  title?: string;
  /** Description of edits, e.g. 裁切、压缩为 AVIF/WebP. */
  modifications?: string;
}

export interface ResponsiveImage {
  avif: ImageVariant[];
  webp: ImageVariant[];
  /** Natural dimensions of the processed master. */
  width: number;
  height: number;
  /** Dominant colour used while loading or when the image fails. */
  color: string;
  /** Optional tiny data-URI preview. */
  lqip?: string;
}

export interface MediaEntry extends ResponsiveImage {
  key: string;
  destinationId: string;
  moment: MomentKey;
  alt: string;
  credit: ImageCredit;
}

export interface MediaManifest {
  generatedAt: string;
  images: Record<string, MediaEntry>;
}

export interface TripStop {
  id: string;
  days: number;
}

/** Route state reflected in the address bar. */
export interface RouteState {
  place: string | null;
  versus: [string, string];
  trip: TripStop[] | null;
}
