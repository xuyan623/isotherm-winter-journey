import type {
  AccentId,
  AccentTheme,
  AtmosphereOption,
  MomentKey,
  MoodId,
  MoodOption,
  TransportMode,
} from '../types/domain';

/** Editorial site chrome and methodological notes. */
export const SITE = {
  name: '等温线',
  latin: 'ISOTHERM',
  tagline: '这个寒假，去 0℃ 的哪一边？',
  defaultVersus: ['harbin', 'sanya'] as [string, string],
  totalDestinations: 14,
} as const;

export const STORAGE_KEY = 'isotherm:trip:v1';
export const MAX_TRIP_STOPS = 4;
export const MIN_STOP_DAYS = 1;
export const MAX_STOP_DAYS = 8;

export const MOODS: readonly MoodOption[] = [
  { id: 'snow', label: '追雪', blurb: '看雪、玩雪、住进雪里', icon: 'snow' },
  { id: 'warm', label: '避寒', blurb: '去暖阳里过个冬', icon: 'sun' },
  { id: 'slow', label: '慢住', blurb: '温泉、古城、发会儿呆', icon: 'tea' },
  { id: 'food', label: '逛吃', blurb: '小吃、年味、人间烟火', icon: 'bowl' },
  { id: 'photo', label: '出片', blurb: '雪山、海岸、电影光线', icon: 'camera' },
] as const;

export const MOOD_LABEL: Record<MoodId, string> = {
  snow: '追雪',
  warm: '避寒',
  slow: '慢住',
  food: '逛吃',
  photo: '出片',
};

export const MOMENTS: readonly { key: MomentKey; label: string; longLabel: string }[] = [
  { key: 'morning', label: '晨', longLabel: '清晨' },
  { key: 'afternoon', label: '昼', longLabel: '午后' },
  { key: 'night', label: '夜', longLabel: '入夜' },
] as const;

export const MOMENT_LABEL: Record<MomentKey, string> = {
  morning: '清晨',
  afternoon: '午后',
  night: '入夜',
};

export const ATMOSPHERES: readonly AtmosphereOption[] = [
  { id: 'snow', label: '落雪' },
  { id: 'steam', label: '蒸汽' },
  { id: 'sun', label: '日光微尘' },
  { id: 'sea', label: '海面碎光' },
  { id: 'ember', label: '灯火星屑' },
  { id: 'mist', label: '林间雾光' },
] as const;

export const ACCENTS: Record<AccentId, AccentTheme> = {
  ice: { id: 'ice', label: '冰芯青', color: '#B8F1EC', deep: '#0C3A48', ink: '#04151B', soft: '#E6FBFA' },
  cobalt: { id: 'cobalt', label: '极夜蓝', color: '#82B8FF', deep: '#122D59', ink: '#061224', soft: '#E8F1FF' },
  gold: { id: 'gold', label: '日光金', color: '#FFD27A', deep: '#4A350E', ink: '#1A1204', soft: '#FFF3D6' },
  ember: { id: 'ember', label: '余烬橙', color: '#FF7448', deep: '#4B1D11', ink: '#1B0905', soft: '#FFE7DD' },
  jade: { id: 'jade', label: '松石绿', color: '#7ADAB6', deep: '#0E3B2C', ink: '#041611', soft: '#E5FAF2' },
  rose: { id: 'rose', label: '山茶粉', color: '#F59AA7', deep: '#481C26', ink: '#1C080D', soft: '#FFE9ED' },
};

export const ACCENT_ORDER: readonly AccentId[] = ['ice', 'cobalt', 'gold', 'ember', 'jade', 'rose'];

export const TRANSPORT_LABEL: Record<TransportMode, string> = {
  flight: '飞机',
  rail: '铁路',
  road: '公路',
};

/** Method notes are deliberately excluded from the main visual narrative. */
export const SITE_NOTES = {
  weather: '温区为 1–2 月气候参考范围，不是实时天气预报。',
  budget: '人均每日估算，按两人同行、舒适型住宿、常规餐饮、当地交通与门票计；不含出发地往返大交通，不是报价。',
  scores: '人流、松弛、出片、逛吃为编辑倾向分值（1–5），不是统计数据；人流分值越高越热闹。',
  map: '写意轮廓仅作旅行灵感示意，非标准地图，不作导航使用。',
  photos: '照片来自 Wikimedia Commons / Unsplash 等开放许可来源，已裁切、调色并转换为 AVIF/WebP；署名与许可详见影像来源。',
  noBooking: '本作品不提供预订、支付或实时价格服务。',
} as const;
