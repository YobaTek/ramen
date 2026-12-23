import React, { useEffect, useId } from 'react';
import { ArrowRight, Award, ChevronRight, X } from 'lucide-react';
import type { CollectionEntry, SeriesGroup } from '../types';
import { pluralRu, resolveAssetUrl } from '../utils/manga';

export interface SeriesMedalAsset {
  id: string;
  defaultSeriesName: string;
  match: (seriesName: string) => boolean;
  src: string;
  alt: string;
  title: string;
  subtitle: string;
}

export interface MilestoneMedalAsset {
  id: string;
  rankName: string;
  threshold: number;
  src: string;
  alt: string;
  title: string;
  subtitle: string;
}

export type SeriesMedalPreview = {
  kind?: 'series';
  asset: SeriesMedalAsset;
  seriesName: string;
  totalCount: number;
  ownedCount?: number;
  unlocked?: boolean;
  seriesStatus?: string;
  earnedAt?: number;
};

export type MilestoneMedalPreview = {
  kind: 'milestone';
  asset: MilestoneMedalAsset;
  completedCount: number;
  unlocked: boolean;
  earnedAt?: number;
};

export type MedalPreviewState = SeriesMedalPreview | MilestoneMedalPreview;

export const MILESTONE_MEDALS: MilestoneMedalAsset[] = [];

/**
 * Series medals (any series with a `medal` field in series.json is loaded automatically unless superseded).
 * Metal tiers by series volume count:
 * - 2–9 volumes: Bronze
 * - 10–19 volumes: Silver
 * - 20–29 volumes: Gold
 * - 30+ volumes: Platinum
 */
export const SERIES_MEDALS: SeriesMedalAsset[] = [
  {
    id: 'attack-on-titan',
    defaultSeriesName: 'Атака на титанов',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'атака на титанов' || lower === 'attack on titan';
    },
    src: '/medals/ataka-na-titanov.webp',
    alt: 'Серебряная коллекционная медаль «Атака на титанов»',
    title: 'Медаль «Атака на титанов»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (17 томов)',
  },
  {
    id: 'beastars',
    defaultSeriesName: 'Выдающиеся звери',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'выдающиеся звери' || lower === 'beastars';
    },
    src: '/medals/vydayushchiesya-zveri.webp',
    alt: 'Серебряная коллекционная медаль «Выдающиеся звери»',
    title: 'Медаль «Выдающиеся звери»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (11 томов)',
  },
  {
    id: 'fire-punch',
    defaultSeriesName: 'Огненный удар',
    match: (name) => {
      const lower = name.toLowerCase();
      return lower.includes('огненный удар') || lower.includes('fire punch');
    },
    src: '/medals/fire-punch.webp',
    alt: 'Бронзовая коллекционная медаль «Огненный удар»',
    title: 'Медаль «Огненный удар»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (4 тома)',
  },
  {
    id: 'po-veleniyu-vysshih-sil',
    defaultSeriesName: 'По велению высших сил',
    match: (name) => {
      const lower = name.toLowerCase();
      return (
        lower.includes('по велению высших сил') ||
        lower.includes('велению высших') ||
        lower.includes('as the gods will') ||
        lower.includes('kamisama no iutoori')
      );
    },
    src: '/medals/po-veleniyu-vysshih-sil.webp',
    alt: 'Бронзовая коллекционная медаль «По велению высших сил»',
    title: 'Медаль «По велению высших сил»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии',
  },
  {
    id: 'istrebitel-demonov',
    defaultSeriesName: 'Истребитель демонов',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'истребитель демонов' ||
        lower === 'demon slayer' ||
        lower === 'kimetsu no yaiba'
      );
    },
    src: '/medals/istrebitel-demonov.webp',
    alt: 'Золотая коллекционная медаль «Истребитель демонов»',
    title: 'Медаль «Истребитель демонов»',
    subtitle: 'золотая коллекционная медаль за полное собрание серии (23 тома)',
  },
  {
    id: 'gospozha-faust',
    defaultSeriesName: 'Госпожа Фауст',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'госпожа фауст' || lower === 'frau faust';
    },
    src: '/medals/gospozha-faust.webp',
    alt: 'Бронзовая коллекционная медаль «Госпожа Фауст»',
    title: 'Медаль «Госпожа Фауст»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (2 тома)',
  },
  {
    id: 'akva',
    defaultSeriesName: 'Аква',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'аква' || lower === 'aqua';
    },
    src: '/medals/akva.webp',
    alt: 'Бронзовая коллекционная медаль «Аква»',
    title: 'Медаль «Аква»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (2 тома)',
  },
  {
    id: 'alyj-fruktovyj-vzryv',
    defaultSeriesName: 'Алый фруктовый взрыв',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'алый фруктовый взрыв' || lower.includes('фруктовый взрыв');
    },
    src: '/medals/alyj-fruktovyj-vzryv.webp',
    alt: 'Бронзовая коллекционная медаль «Алый фруктовый взрыв»',
    title: 'Медаль «Алый фруктовый взрыв»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (2 тома)',
  },
  {
    id: 'krutoj-uchitel-onidzuka',
    defaultSeriesName: 'Крутой учитель Онидзука',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'крутой учитель онидзука' ||
        lower === 'great teacher onizuka' ||
        lower === 'gto'
      );
    },
    src: '/medals/krutoj-uchitel-onidzuka.webp',
    alt: 'Бронзовая коллекционная медаль «Крутой учитель Онидзука»',
    title: 'Медаль «Крутой учитель Онидзука»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (9 томов)',
  },
  {
    id: 'apatiya-idzumi-sumi',
    defaultSeriesName: 'Апатия Идзуми Суми',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'апатия идзуми суми' || lower.includes('апатия идзуми');
    },
    src: '/medals/apatiya-idzumi-sumi.webp',
    alt: 'Бронзовая коллекционная медаль «Апатия Идзуми Суми»',
    title: 'Медаль «Апатия Идзуми Суми»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (2 тома)',
  },
  {
    id: 'ariya',
    defaultSeriesName: 'Ария',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'ария' || lower === 'aria';
    },
    src: '/medals/ariya.webp',
    alt: 'Бронзовая коллекционная медаль «Ария»',
    title: 'Медаль «Ария»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (7 томов)',
  },
  {
    id: 'atele-paradise-kiss',
    defaultSeriesName: 'Ателье «Paradise Kiss»',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower.includes('paradise kiss');
    },
    src: '/medals/atele-paradise-kiss.webp',
    alt: 'Бронзовая коллекционная медаль «Ателье «Paradise Kiss»»',
    title: 'Медаль «Ателье «Paradise Kiss»»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (5 томов)',
  },
  {
    id: 'bakuman',
    defaultSeriesName: 'Бакуман',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'бакуман' || lower === 'bakuman';
    },
    src: '/medals/bakuman.webp?v=2',
    alt: 'Серебряная коллекционная медаль «Бакуман»',
    title: 'Медаль «Бакуман»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (10 томов)',
  },
  {
    id: 'banket-monstrov',
    defaultSeriesName: 'Банкет монстров',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'банкет монстров' || lower.includes('банкет монстров');
    },
    src: '/medals/banket-monstrov.webp?v=3',
    alt: 'Бронзовая коллекционная медаль «Банкет монстров»',
    title: 'Медаль «Банкет монстров»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (2 тома)',
  },
  {
    id: 'chelovek-benzopila',
    defaultSeriesName: 'Человек-бензопила',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'человек-бензопила' ||
        lower.includes('человек-бензопила') ||
        lower.includes('chainsaw man')
      );
    },
    src: '/medals/chelovek-benzopila.webp',
    alt: 'Серебряная коллекционная медаль «Человек-бензопила»',
    title: 'Медаль «Человек-бензопила»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (19 томов)',
  },
  {
    id: 'inicial-d',
    defaultSeriesName: 'Инициал D',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'инициал d' ||
        lower === 'инициал д' ||
        lower === 'инициал ди' ||
        lower.includes('инициал d') ||
        lower.includes('инициал д') ||
        lower.includes('initial d')
      );
    },
    src: '/medals/inicial-d.webp',
    alt: 'Золотая коллекционная медаль «Инициал D»',
    title: 'Медаль «Инициал D»',
    subtitle: 'золотая коллекционная медаль за полное собрание серии (24 тома)',
  },
  {
    id: 'moya-gerojskaya-akademiya',
    defaultSeriesName: 'Моя геройская академия',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'моя геройская академия' || lower === 'my hero academia';
    },
    src: '/medals/moya-gerojskaya-akademiya.webp',
    alt: 'Золотая коллекционная медаль «Моя геройская академия»',
    title: 'Медаль «Моя геройская академия»',
    subtitle: 'золотая коллекционная медаль за полное собрание серии (21 том)',
  },
  {
    id: 'stalnoj-alhimik',
    defaultSeriesName: 'Стальной алхимик',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'стальной алхимик' || lower === 'fullmetal alchemist';
    },
    src: '/medals/stalnoj-alhimik.webp?v=3',
    alt: 'Серебряная коллекционная медаль «Стальной алхимик»',
    title: 'Медаль «Стальной алхимик»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (18 томов)',
  },
  {
    id: 'saga-o-vinlande',
    defaultSeriesName: 'Сага о Винланде',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'сага о винланде' || lower === 'vinland saga';
    },
    src: '/medals/saga-o-vinlande.webp',
    alt: 'Серебряная коллекционная медаль «Сага о Винланде»',
    title: 'Медаль «Сага о Винланде»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (15 томов)',
  },
  {
    id: 'novyj-vek-evangelion',
    defaultSeriesName: 'Новый век: Евангелион',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'новый век: евангелион' ||
        lower === 'евангелион' ||
        lower === 'neon genesis evangelion'
      );
    },
    src: '/medals/novyj-vek-evangelion.webp',
    alt: 'Бронзовая коллекционная медаль «Новый век: Евангелион»',
    title: 'Медаль «Новый век: Евангелион»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (7 томов)',
  },
  {
    id: 'death-note',
    defaultSeriesName: 'Death Note. Black Edition',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'death note. black edition' ||
        lower === 'death note' ||
        lower === 'тетрадь смерти'
      );
    },
    src: '/medals/death-note.webp?v=3',
    alt: 'Бронзовая коллекционная медаль «Death Note. Black Edition»',
    title: 'Медаль «Death Note. Black Edition»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (6 томов)',
  },
  {
    id: 'magicheskaya-bitva',
    defaultSeriesName: 'Магическая битва',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'магическая битва' || lower === 'jujutsu kaisen';
    },
    src: '/medals/magicheskaya-bitva.webp',
    alt: 'Серебряная коллекционная медаль «Магическая битва»',
    title: 'Медаль «Магическая битва»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (16 томов)',
  },
  {
    id: 'volchica-i-pryanosti',
    defaultSeriesName: 'Волчица и пряности',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'волчица и пряности' || lower === 'spice and wolf';
    },
    src: '/medals/volchica-i-pryanosti.webp',
    alt: 'Серебряная коллекционная медаль «Волчица и пряности»',
    title: 'Медаль «Волчица и пряности»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (16 томов)',
  },
  {
    id: 'obeshchannaya-strana-gryoz',
    defaultSeriesName: 'Обещанная страна грёз',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'обещанная страна грёз' ||
        lower === 'обещанная страна грез' ||
        lower === 'the promised neverland'
      );
    },
    src: '/medals/obeshchannaya-strana-gryoz.webp',
    alt: 'Серебряная коллекционная медаль «Обещанная страна грёз»',
    title: 'Медаль «Обещанная страна грёз»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (10 томов)',
  },
  {
    id: 'mob-psiho-100',
    defaultSeriesName: 'Моб Психо 100',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'моб психо 100' || lower === 'mob psycho 100';
    },
    src: '/medals/mob-psiho-100.webp',
    alt: 'Бронзовая коллекционная медаль «Моб Психо 100»',
    title: 'Медаль «Моб Психо 100»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (8 томов)',
  },
  {
    id: 'parazit',
    defaultSeriesName: 'Паразит',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'паразит' || lower === 'parasyte';
    },
    src: '/medals/parazit.webp',
    alt: 'Бронзовая коллекционная медаль «Паразит»',
    title: 'Медаль «Паразит»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (8 томов)',
  },
  {
    id: 'devochka-iz-chuzhezemya',
    defaultSeriesName: 'Девочка из Чужеземья',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'девочка из чужеземья' ||
        lower === 'the girl from the other side' ||
        lower.includes('siúil, a rún')
      );
    },
    src: '/medals/devochka-iz-chuzhezemya.webp',
    alt: 'Серебряная коллекционная медаль «Девочка из Чужеземья»',
    title: 'Медаль «Девочка из Чужеземья»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (11 томов)',
  },
  {
    id: 'znatok-musi',
    defaultSeriesName: 'Знаток муси',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'знаток муси' || lower === 'mushishi';
    },
    src: '/medals/znatok-musi.webp',
    alt: 'Серебряная коллекционная медаль «Знаток муси»',
    title: 'Медаль «Знаток муси»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (10 томов)',
  },
  {
    id: 'milyj-dom-chi',
    defaultSeriesName: 'Милый дом Чи',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'милый дом чи' || lower === "chi's sweet home";
    },
    src: '/medals/milyj-dom-chi.webp?v=3',
    alt: 'Серебряная коллекционная медаль «Милый дом Чи»',
    title: 'Медаль «Милый дом Чи»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (12 томов)',
  },
  {
    id: 'gorod-v-kotorom-menya-net',
    defaultSeriesName: 'Город, в котором меня нет',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'город, в котором меня нет' || lower === 'erased';
    },
    src: '/medals/gorod-v-kotorom-menya-net.webp',
    alt: 'Бронзовая коллекционная медаль «Город, в котором меня нет»',
    title: 'Медаль «Город, в котором меня нет»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (9 томов)',
  },
  {
    id: 'forma-golosa',
    defaultSeriesName: 'Форма голоса',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'форма голоса' || lower === 'a silent voice';
    },
    src: '/medals/forma-golosa.webp',
    alt: 'Бронзовая коллекционная медаль «Форма голоса»',
    title: 'Медаль «Форма голоса»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (7 томов)',
  },
  {
    id: 'klinok-bessmertnogo',
    defaultSeriesName: 'Клинок бессмертного',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'клинок бессмертного' || lower === 'blade of the immortal';
    },
    src: '/medals/klinok-bessmertnogo.webp',
    alt: 'Серебряная коллекционная медаль «Клинок бессмертного»',
    title: 'Медаль «Клинок бессмертного»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (15 томов)',
  },
  {
    id: 'gospozha-kaguya',
    defaultSeriesName: 'Госпожа Кагуя: В любви как на войне. Любовная битва двух гениев',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'госпожа кагуя: в любви как на войне. любовная битва двух гениев' ||
        lower === 'госпожа кагуя: в любви как на войне' ||
        lower === 'kaguya-sama: love is war'
      );
    },
    src: '/medals/gospozha-kaguya.webp',
    alt: 'Серебряная коллекционная медаль «Госпожа Кагуя: В любви как на войне»',
    title: 'Медаль «Госпожа Кагуя: В любви как на войне»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (14 томов)',
  },
  {
    id: 'tvoya-aprelskaya-lozh',
    defaultSeriesName: 'Твоя апрельская ложь',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'твоя апрельская ложь' || lower === 'your lie in april';
    },
    src: '/medals/tvoya-aprelskaya-lozh.webp',
    alt: 'Серебряная коллекционная медаль «Твоя апрельская ложь»',
    title: 'Медаль «Твоя апрельская ложь»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (11 томов)',
  },
  {
    id: 'tokijskij-gul',
    defaultSeriesName: 'Токийский гуль',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'токийский гуль' || lower === 'tokyo ghoul';
    },
    src: '/medals/tokijskij-gul.webp',
    alt: 'Бронзовая коллекционная медаль «Токийский гуль»',
    title: 'Медаль «Токийский гуль»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (7 томов)',
  },
  {
    id: 'strana-samocvetov',
    defaultSeriesName: 'Страна самоцветов',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'страна самоцветов' ||
        lower === 'land of the lustrous' ||
        lower === 'houseki no kuni'
      );
    },
    src: '/medals/strana-samocvetov.webp',
    alt: 'Бронзовая коллекционная медаль «Страна самоцветов»',
    title: 'Медаль «Страна самоцветов»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (7 томов)',
  },
  {
    id: 'serdca-pandory',
    defaultSeriesName: 'Сердца Пандоры',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'сердца пандоры' || lower === 'pandora hearts';
    },
    src: '/medals/serdca-pandory.webp',
    alt: 'Серебряная коллекционная медаль «Сердца Пандоры»',
    title: 'Медаль «Сердца Пандоры»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (12 томов)',
  },
  {
    id: 'dnevnik-budushchego',
    defaultSeriesName: 'Дневник будущего',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'дневник будущего' ||
        lower === 'future diary' ||
        lower === 'mirai nikki'
      );
    },
    src: '/medals/dnevnik-budushchego.webp?v=2',
    alt: 'Серебряная коллекционная медаль «Дневник будущего»',
    title: 'Медаль «Дневник будущего»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (12 томов)',
  },
  {
    id: 'tak-slozhno-lyubit-otaku',
    defaultSeriesName: 'Так сложно любить отаку',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'так сложно любить отаку' ||
        lower === 'wotakoi' ||
        lower.includes('wotaku ni koi')
      );
    },
    src: '/medals/tak-slozhno-lyubit-otaku.webp',
    alt: 'Серебряная коллекционная медаль «Так сложно любить отаку»',
    title: 'Медаль «Так сложно любить отаку»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (11 томов)',
  },
  {
    id: 'tokijskij-gul-re',
    defaultSeriesName: 'Токийский гуль: re',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'токийский гуль: re' ||
        lower === 'токийский гуль:re' ||
        lower === 'tokyo ghoul: re' ||
        lower === 'tokyo ghoul:re'
      );
    },
    src: '/medals/tokijskij-gul-re.webp',
    alt: 'Бронзовая коллекционная медаль «Токийский гуль: re»',
    title: 'Медаль «Токийский гуль: re»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (8 томов)',
  },
  {
    id: 'puteshestvie-kino',
    defaultSeriesName: 'Путешествие Кино',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'путешествие кино' ||
        lower.includes('путешествие кино') ||
        lower.includes("kino's journey")
      );
    },
    src: '/medals/puteshestvie-kino.webp?v=2',
    alt: 'Бронзовая коллекционная медаль «Путешествие Кино»',
    title: 'Медаль «Путешествие Кино»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (8 томов)',
  },
  {
    id: 'zadacha-trekh-tel',
    defaultSeriesName: 'Задача трех тел',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'задача трех тел' ||
        lower === 'задача трёх тел' ||
        lower.includes('three-body problem')
      );
    },
    src: '/medals/zadacha-trekh-tel.webp',
    alt: 'Серебряная коллекционная медаль «Задача трех тел»',
    title: 'Медаль «Задача трех тел»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (10 томов)',
  },
  {
    id: 'stranniki',
    defaultSeriesName: 'Странники',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'странники' || lower === 'planetes';
    },
    src: '/medals/stranniki.webp',
    alt: 'Бронзовая коллекционная медаль «Странники»',
    title: 'Медаль «Странники»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (4 тома)',
  },
  {
    id: 'poezdka-za-pokupkami-v-iokogamu',
    defaultSeriesName: 'Поездка за покупками в Иокогаму',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'поездка за покупками в иокогаму' ||
        lower.includes('поездка за покупками в иокогаму') ||
        lower.includes('yokohama kaidashi kikou')
      );
    },
    src: '/medals/poezdka-za-pokupkami-v-iokogamu.webp',
    alt: 'Бронзовая коллекционная медаль «Поездка за покупками в Иокогаму»',
    title: 'Медаль «Поездка за покупками в Иокогаму»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (5 томов)',
  },
  {
    id: 'psihopasport-inspektor-sinya-kogami',
    defaultSeriesName: 'Психопаспорт: Инспектор Синъя Когами',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'психопаспорт: инспектор синъя когами' ||
        lower === 'психопаспорт: инспектор синья когами' ||
        lower.includes('инспектор синъя когами') ||
        lower.includes('inspector shinya kogami')
      );
    },
    src: '/medals/psihopasport-inspektor-sinya-kogami.webp',
    alt: 'Бронзовая коллекционная медаль «Психопаспорт: Инспектор Синъя Когами»',
    title: 'Медаль «Психопаспорт: Инспектор Синъя Когами»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (6 томов)',
  },
  {
    id: 'volchi-deti-ame-i-yuki',
    defaultSeriesName: 'Волчьи дети Амэ и Юки',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'волчьи дети амэ и юки' ||
        lower.includes('волчьи дети амэ и юки') ||
        lower.includes('wolf children')
      );
    },
    src: '/medals/volchi-deti-ame-i-yuki.webp',
    alt: 'Бронзовая коллекционная медаль «Волчьи дети Амэ и Юки»',
    title: 'Медаль «Волчьи дети Амэ и Юки»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (3 тома)',
  },
  {
    id: 'zheleznyj-mirotvorec',
    defaultSeriesName: 'Железный миротворец',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'железный миротворец' ||
        lower.includes('peace maker') ||
        lower.includes('peacemaker kurogane')
      );
    },
    src: '/medals/zheleznyj-mirotvorec.webp?v=2',
    alt: 'Серебряная коллекционная медаль «Железный миротворец»',
    title: 'Медаль «Железный миротворец»',
    subtitle: 'серебряная коллекционная медаль за полное собрание серии (10 томов)',
  },
  {
    id: 'tvoyo-imya',
    defaultSeriesName: 'Твоё имя',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'твоё имя' ||
        lower === 'твое имя' ||
        lower === 'your name' ||
        lower === 'your name.' ||
        lower.includes('kimi no na wa')
      );
    },
    src: '/medals/tvoyo-imya.webp',
    alt: 'Бронзовая коллекционная медаль «Твоё имя»',
    title: 'Медаль «Твоё имя»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (3 тома)',
  },
  {
    id: 'poslednee-puteshestvie-devochek',
    defaultSeriesName: 'Последнее путешествие девочек',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'последнее путешествие девочек' ||
        lower.includes('последнее путешествие девочек') ||
        lower.includes("girls' last tour") ||
        lower.includes('shoujo shuumatsu ryokou')
      );
    },
    src: '/medals/poslednee-puteshestvie-devochek.webp',
    alt: 'Бронзовая коллекционная медаль «Последнее путешествие девочек»',
    title: 'Медаль «Последнее путешествие девочек»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (3 тома)',
  },
  {
    id: 'tomie',
    defaultSeriesName: 'Томиэ',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return lower === 'томиэ' || lower === 'tomie';
    },
    src: '/medals/tomie.webp',
    alt: 'Бронзовая коллекционная медаль «Томиэ»',
    title: 'Медаль «Томиэ»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (2 тома)',
  },
  {
    id: 'pervorodnyj-grekh-takopi',
    defaultSeriesName: 'Первородный грех Такопи',
    match: (name) => {
      const lower = name.trim().toLowerCase();
      return (
        lower === 'первородный грех такопи' ||
        lower.includes('первородный грех такопи') ||
        lower.includes("takopi's original sin") ||
        lower.includes('takopii no genzai')
      );
    },
    src: '/medals/pervorodnyj-grekh-takopi.webp',
    alt: 'Бронзовая коллекционная медаль «Первородный грех Такопи»',
    title: 'Медаль «Первородный грех Такопи»',
    subtitle: 'бронзовая коллекционная медаль за полное собрание серии (2 тома)',
  },
];

const SUPERSEDED_LEGACY_MEDALS = new Set([
  'medals/image_fc72ac9c.webp',
  'medals/image_31428cf0.webp',
  'medals/image_1b24f0d9.webp',
  'medals/image_542d30a4.webp',
  'medals/image_dbdba392.webp',
]);

function buildDynamicSeriesMedalAsset(series: SeriesGroup): SeriesMedalAsset | undefined {
  if (!series.medal) return undefined;
  if (SUPERSEDED_LEGACY_MEDALS.has(series.medal.trim().toLowerCase())) return undefined;
  const resolvedSrc = resolveAssetUrl(series.medal);
  if (!resolvedSrc) return undefined;
  const normalizedName = series.name.trim().toLowerCase();
  return {
    id: series.id || `series-${series.key}`,
    defaultSeriesName: series.name,
    match: (name) => name.trim().toLowerCase() === normalizedName,
    src: resolvedSrc,
    alt: `Коллекционная медаль «${series.name}»`,
    title: `Медаль «${series.name}»`,
    subtitle: 'коллекционная медаль за полное собрание серии',
  };
}

export function getSeriesMedal(seriesOrName: SeriesGroup | string): SeriesMedalAsset | undefined {
  if (typeof seriesOrName !== 'string') {
    const dynamicAsset = buildDynamicSeriesMedalAsset(seriesOrName);
    if (dynamicAsset) return dynamicAsset;
    return SERIES_MEDALS.find((item) => item.match(seriesOrName.name));
  }
  return SERIES_MEDALS.find((item) => item.match(seriesOrName));
}

export function isSeriesEligibleForMedal(series: SeriesGroup): boolean {
  const isFinished = (series.status || '').trim().toLowerCase() === 'завершена';
  return isFinished && series.totalCount > 0 && series.ownedCount >= series.totalCount;
}

export function countCompletedFinishedSeries(seriesGroups: SeriesGroup[]): number {
  let count = 0;
  for (const series of seriesGroups) {
    if (isSeriesEligibleForMedal(series)) count++;
  }
  return count;
}

function getSeriesCompletionTimestamp(
  series: SeriesGroup,
  collection?: Record<string, CollectionEntry>
): number {
  if (!collection) return 0;
  let latest = 0;
  for (const vol of series.volumes) {
    const entry = collection[vol.id];
    if (!entry?.owned) continue;
    const ts = entry.ownedAt || entry.updatedAt || 0;
    if (ts > latest) latest = ts;
  }
  return latest;
}

export function getAllSeriesMedalStates(
  seriesGroups: SeriesGroup[],
  collection?: Record<string, CollectionEntry>
): SeriesMedalPreview[] {
  const states: SeriesMedalPreview[] = [];
  const seenSeriesKeys = new Set<string>();

  // 1. Dynamic medals configured via `medal` field in series.json
  for (const series of seriesGroups) {
    const dynamicAsset = buildDynamicSeriesMedalAsset(series);
    if (!dynamicAsset) continue;
    seenSeriesKeys.add(series.key);
    const unlocked = isSeriesEligibleForMedal(series);
    const earnedAt = unlocked ? getSeriesCompletionTimestamp(series, collection) : 0;
    states.push({
      kind: 'series',
      asset: dynamicAsset,
      seriesName: series.name,
      totalCount: series.totalCount,
      ownedCount: series.ownedCount,
      unlocked,
      seriesStatus: series.status,
      earnedAt,
    });
  }

  // 2. Fallback registry for medals uploaded to GitHub before series.json is updated
  for (const asset of SERIES_MEDALS) {
    const matched = seriesGroups.find((s) => asset.match(s.name));
    if (matched) {
      if (seenSeriesKeys.has(matched.key)) continue;
      seenSeriesKeys.add(matched.key);
      const unlocked = isSeriesEligibleForMedal(matched);
      const earnedAt = unlocked ? getSeriesCompletionTimestamp(matched, collection) : 0;
      states.push({
        kind: 'series',
        asset,
        seriesName: matched.name,
        totalCount: matched.totalCount,
        ownedCount: matched.ownedCount,
        unlocked,
        seriesStatus: matched.status,
        earnedAt,
      });
    } else {
      states.push({
        kind: 'series',
        asset,
        seriesName: asset.defaultSeriesName,
        totalCount: 0,
        ownedCount: 0,
        unlocked: false,
        seriesStatus: '',
        earnedAt: 0,
      });
    }
  }

  return states.sort((a, b) => {
    const aUnlocked = a.unlocked ? 1 : 0;
    const bUnlocked = b.unlocked ? 1 : 0;
    if (bUnlocked !== aUnlocked) return bUnlocked - aUnlocked;
    if (a.unlocked && b.unlocked) {
      const tsDiff = (b.earnedAt || 0) - (a.earnedAt || 0);
      if (tsDiff !== 0) return tsDiff;
      return a.seriesName.localeCompare(b.seriesName, 'ru');
    }
    const aRatio = a.totalCount > 0 ? (a.ownedCount || 0) / a.totalCount : 0;
    const bRatio = b.totalCount > 0 ? (b.ownedCount || 0) / b.totalCount : 0;
    if (bRatio !== aRatio) return bRatio - aRatio;
    if ((b.ownedCount || 0) !== (a.ownedCount || 0)) {
      return (b.ownedCount || 0) - (a.ownedCount || 0);
    }
    return a.seriesName.localeCompare(b.seriesName, 'ru');
  });
}

export function getEarnedSeriesMedals(
  seriesGroups: SeriesGroup[],
  collection?: Record<string, CollectionEntry>
): SeriesMedalPreview[] {
  return getAllSeriesMedalStates(seriesGroups, collection).filter((item) => item.unlocked);
}

/** Returns all earned medals (both milestone ranks and series medals) sorted newest-earned first. */
export function getRecentEarnedMedals(
  seriesGroups: SeriesGroup[],
  collection?: Record<string, CollectionEntry>
): MedalPreviewState[] {
  const completedTimestamps: number[] = [];
  for (const series of seriesGroups) {
    if (isSeriesEligibleForMedal(series)) {
      completedTimestamps.push(getSeriesCompletionTimestamp(series, collection));
    }
  }
  completedTimestamps.sort((a, b) => a - b);
  const completedCount = completedTimestamps.length;

  const earnedMilestones: MilestoneMedalPreview[] = MILESTONE_MEDALS.filter(
    (asset) => completedCount >= asset.threshold
  ).map((asset) => ({
    kind: 'milestone',
    asset,
    completedCount,
    unlocked: true,
    earnedAt: completedTimestamps[asset.threshold - 1] || 0,
  }));

  const earnedSeries = getEarnedSeriesMedals(seriesGroups, collection);

  return [...earnedMilestones, ...earnedSeries].sort((a, b) => {
    const tsDiff = (b.earnedAt || 0) - (a.earnedAt || 0);
    if (tsDiff !== 0) return tsDiff;
    const aRank = a.kind === 'milestone' ? a.asset.threshold : -1;
    const bRank = b.kind === 'milestone' ? b.asset.threshold : -1;
    if (bRank !== aRank) return bRank - aRank;
    return a.asset.title.localeCompare(b.asset.title, 'ru');
  });
}

/** Sleek slotted matte-black & brass collector coin display stand on the oak bookcase shelf. */
export const MedalShelfStand: React.FC<{ size?: 'shelf' | 'modal' }> = ({
  size = 'shelf',
}) => {
  const uid = useId();
  const baseGradId = `medal-stand-side-${uid}`;
  const topGradId = `medal-stand-top-${uid}`;

  const sizeClass = size === 'modal' ? 'h-[26px] w-[144px]' : 'h-[12px] w-[64px]';

  const shadowClass =
    size === 'modal'
      ? 'bottom-[-3px] h-[14px] w-[96%] blur-[4px]'
      : 'bottom-[-1px] h-[7px] w-[94%] blur-[2px]';

  return (
    <span aria-hidden="true" className={`relative z-0 block shrink-0 ${sizeClass}`}>
      <span
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-[50%] bg-[#3A2009]/45 dark:bg-black/80 ${shadowClass}`}
      />
      <svg
        viewBox="0 0 160 32"
        className="relative h-full w-full overflow-visible"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={baseGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#131418" />
            <stop offset="30%" stopColor="#2B2E36" />
            <stop offset="55%" stopColor="#1B1D23" />
            <stop offset="82%" stopColor="#282B33" />
            <stop offset="100%" stopColor="#101115" />
          </linearGradient>
          <linearGradient id={topGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3E424D" />
            <stop offset="100%" stopColor="#22242B" />
          </linearGradient>
        </defs>
        <path
          d="M 8 12 L 4 24 A 76 7 0 0 0 156 24 L 152 12 Z"
          fill={`url(#${baseGradId})`}
        />
        <ellipse
          cx="80"
          cy="12"
          rx="72"
          ry="8"
          fill={`url(#${topGradId})`}
          stroke="#555A68"
          strokeOpacity="0.55"
          strokeWidth="1"
        />
        <rect x="30" y="9.5" width="100" height="4.5" rx="2.2" fill="#0A0B0E" />
        <rect x="60" y="21" width="40" height="2.4" rx="1.2" fill="#C9A060" fillOpacity="0.65" />
      </svg>
    </span>
  );
};

interface ShelfMedalDisplayProps {
  asset: SeriesMedalAsset;
  onImageLoad?: () => void;
}

/** Renders the series commemorative medal seated in a uniform slotted collector stand (84px medal). */
export const ShelfMedalDisplay: React.FC<ShelfMedalDisplayProps> = ({ asset, onImageLoad }) => {
  return (
    <span className="relative inline-flex w-[84px] flex-col items-center justify-end select-none">
      <span className="relative z-10 -mb-[5px] flex h-[84px] w-[84px] items-end justify-center overflow-visible">
        <img
          src={resolveAssetUrl(asset.src)}
          alt={asset.alt}
          referrerPolicy="no-referrer"
          onLoad={onImageLoad}
          className="block h-[90px] w-[90px] max-w-none shrink-0 origin-bottom scale-[0.9333] transform-gpu will-change-transform [backface-visibility:hidden] object-contain drop-shadow-[0_3px_5px_rgba(45,25,8,0.34)] transition-[scale,transform] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-100 dark:drop-shadow-[0_4px_8px_rgba(0,0,0,0.72)]"
        />
      </span>
      <MedalShelfStand />
    </span>
  );
};

interface MedalInspectModalProps {
  preview: MedalPreviewState;
  onClose: () => void;
  onOpenSeries?: (seriesName: string) => void;
}

/** Lightweight static medal showcase modal (non-rotatable). */
export const MedalInspectModal: React.FC<MedalInspectModalProps> = ({
  preview,
  onClose,
  onOpenSeries,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isMilestone = preview.kind === 'milestone';
  const isSeriesUnlocked = !isMilestone && preview.unlocked !== false;
  const seriesOwned = !isMilestone ? (preview.ownedCount ?? preview.totalCount) : 0;
  const seriesIsFinished =
    !isMilestone && (preview.seriesStatus || 'завершена').trim().toLowerCase() === 'завершена';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={preview.asset.title}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-[#CFAF85]/60 bg-white shadow-2xl dark:border-[#4A3828] dark:bg-[#1A1511]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть просмотр медали"
          className="absolute top-3 right-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-[#5C4128] transition-colors hover:bg-white hover:text-[#2B1C0E] dark:bg-[#2A2018]/85 dark:text-[#C9B39A] dark:hover:bg-[#3A2C21] dark:hover:text-[#F8EFE2]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Static Wooden Showcase Stage */}
        <div className="shelf-cabinet-back relative flex flex-col items-center justify-end px-8 pt-10 pb-0 select-none">
          <div
            aria-hidden="true"
            className="shelf-surface-wood pointer-events-none absolute inset-x-0 bottom-[12px] h-[54px]"
          />

          <div className="relative z-10 mb-[20px] flex flex-col items-center justify-end">
            <img
              src={resolveAssetUrl(preview.asset.src)}
              alt={preview.asset.alt}
              draggable={false}
              referrerPolicy="no-referrer"
              className="relative z-10 -mb-[10px] h-[220px] w-[220px] object-contain drop-shadow-[0_10px_18px_rgba(45,25,8,0.34)] dark:drop-shadow-[0_12px_22px_rgba(0,0,0,0.72)]"
            />
            <MedalShelfStand size="modal" />
          </div>

          <div
            aria-hidden="true"
            className="shelf-plank-wood relative z-10 -mx-8 h-[12px] w-[calc(100%+4rem)]"
          />
        </div>

        {/* Caption */}
        <div className="px-5 py-4">
          {isMilestone ? (
            <>
              <p className="text-[11px] font-semibold tracking-wider text-[#9A6A3B] uppercase dark:text-[#C89B6B]">
                {preview.unlocked ? 'Медаль коллекционера · Получена' : 'Медаль коллекционера'}
              </p>
              <h3 className="mt-0.5 text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                {preview.asset.rankName} — {preview.asset.threshold}{' '}
                {pluralRu(preview.asset.threshold, 'серия', 'серии', 'серий')}
              </h3>
              <p className="mt-1 text-xs text-[#646B7A] dark:text-[#949BA8]">
                {preview.unlocked
                  ? `Собрано ${preview.completedCount} ${pluralRu(preview.completedCount, 'завершённая серия', 'завершённые серии', 'завершённых серий')} · ${preview.asset.subtitle}`
                  : `Прогресс: ${preview.completedCount} из ${preview.asset.threshold} ${pluralRu(preview.asset.threshold, 'серии', 'серий', 'серий')} · осталось ${preview.asset.threshold - preview.completedCount}`}
              </p>
            </>
          ) : (
            <>
              <p className="text-[11px] font-semibold tracking-wider text-[#9A6A3B] uppercase dark:text-[#C89B6B]">
                {isSeriesUnlocked
                  ? 'Медаль за собранную серию · Получена'
                  : 'Медаль за собранную серию'}
              </p>
              <h3 className="mt-0.5 text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                {preview.seriesName}
              </h3>
              <p className="mt-1 text-xs text-[#646B7A] dark:text-[#949BA8]">
                {isSeriesUnlocked
                  ? `Собраны все ${preview.totalCount} ${pluralRu(preview.totalCount, 'том', 'тома', 'томов')} серии · ${preview.asset.subtitle}`
                  : preview.totalCount > 0
                    ? seriesIsFinished
                      ? `Собрано ${seriesOwned} из ${preview.totalCount} ${pluralRu(preview.totalCount, 'тома', 'томов', 'томов')} · осталось ${Math.max(0, preview.totalCount - seriesOwned)}`
                      : `Собрано ${seriesOwned} из ${preview.totalCount} ${pluralRu(preview.totalCount, 'тома', 'томов', 'томов')} · выдаётся после завершения и полного сбора серии`
                    : preview.asset.subtitle}
              </p>

              {onOpenSeries && preview.totalCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSeries(preview.seriesName);
                  }}
                  className="mt-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
                >
                  <span>Перейти к серии</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface ProfileRecentMedalsBarProps {
  recentMedals: MedalPreviewState[];
  totalMedalsCount: number;
  onInspectMedal: (medal: MedalPreviewState) => void;
  onOpenAllMedals: () => void;
}

/** Compact full-width recent earned medals strip displayed under the profile bio (from avatar to activity feed). */
export const ProfileRecentMedalsBar: React.FC<ProfileRecentMedalsBarProps> = ({
  recentMedals,
  totalMedalsCount,
  onInspectMedal,
  onOpenAllMedals,
}) => {
  return (
    <div className="mt-3 flex w-full items-center justify-between gap-2.5 border-t border-[#ECEEF2] pt-2.5 dark:border-[#232832]">
      {recentMedals.length > 0 ? (
        <div className="no-scrollbar -mx-1.5 -my-1.5 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-1.5 py-1.5">
          {recentMedals.slice(0, 12).map((item) => {
            const key =
              item.kind === 'milestone'
                ? `recent-${item.asset.id}`
                : `recent-series-${item.asset.id}`;
            const label =
              item.kind === 'milestone'
                ? `${item.asset.rankName} · ${item.asset.threshold} ${pluralRu(item.asset.threshold, 'серия', 'серии', 'серий')}`
                : item.seriesName;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onInspectMedal(item)}
                title={label}
                aria-label={label}
                className="group relative z-0 flex h-[56px] w-[56px] shrink-0 items-center justify-center overflow-visible rounded-full border-0 bg-transparent p-0 hover:z-10 focus:outline-none"
              >
                <img
                  src={resolveAssetUrl(item.asset.src)}
                  alt={item.asset.alt}
                  draggable={false}
                  referrerPolicy="no-referrer"
                  className="block h-[60px] w-[60px] max-w-none shrink-0 scale-[0.9333] transform-gpu will-change-transform [backface-visibility:hidden] object-contain transition-[scale,transform] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-100"
                />
              </button>
            );
          })}
        </div>
      ) : (
        <button
          type="button"
          onClick={onOpenAllMedals}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-[#646B7A] transition-colors hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]"
        >
          <Award className="h-4 w-4 shrink-0 text-[#9A6A3B] dark:text-[#C89B6B]" aria-hidden="true" />
          <span className="truncate">
            Медали появятся после сбора завершённых серий
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={onOpenAllMedals}
        title={
          totalMedalsCount > 0
            ? `Все медали (${recentMedals.length} из ${totalMedalsCount})`
            : 'Все медали'
        }
        aria-label="Перейти ко всем медалям"
        className="group inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[#E4E7EC] bg-[#FAFBFD] px-2.5 text-xs font-semibold text-[#525866] transition-colors hover:border-[#C5CBD6] hover:bg-[#F2F4F7] hover:text-[#111318] dark:border-[#262B35] dark:bg-[#101318] dark:text-[#949BA8] dark:hover:border-[#38404F] dark:hover:bg-[#1B1F27] dark:hover:text-[#F3F5F8]"
      >
        {totalMedalsCount > 0 && (
          <span className="font-mono text-[11px] tabular-nums">
            {recentMedals.length}/{totalMedalsCount}
          </span>
        )}
        <ChevronRight
          className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </button>
    </div>
  );
};

interface ProfileMedalsShowcaseProps {
  seriesMedals: SeriesMedalPreview[];
  completedFinishedCount: number;
  onInspectMedal: (medal: MedalPreviewState) => void;
  onOpenSeriesMap: () => void;
}

/** Clean collector medals showcase displayed inside the Medals tab & mobile profile without stands or shelf. */
export const ProfileMedalsShowcase: React.FC<ProfileMedalsShowcaseProps> = ({
  seriesMedals,
  completedFinishedCount,
  onInspectMedal,
  onOpenSeriesMap,
}) => {
  const milestoneStates: MilestoneMedalPreview[] = MILESTONE_MEDALS.map((asset) => ({
    kind: 'milestone',
    asset,
    completedCount: completedFinishedCount,
    unlocked: completedFinishedCount >= asset.threshold,
  }));

  const visibleSeriesMedals = seriesMedals.filter(
    (m) => m.unlocked || (m.ownedCount ?? 0) > 0
  );

  const earnedMilestoneCount = milestoneStates.filter((m) => m.unlocked).length;
  const earnedSeriesCount = visibleSeriesMedals.filter((m) => m.unlocked).length;
  const totalEarnedCount = earnedMilestoneCount + earnedSeriesCount;
  const totalVisibleCount = milestoneStates.length + visibleSeriesMedals.length;

  return (
    <section className="rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:p-6 dark:border-[#232832] dark:bg-[#15181E]">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#ECEEF2] pb-3.5 dark:border-[#232832]">
        <div className="flex min-w-0 items-center gap-2.5">
          <Award
            className="h-4 w-4 shrink-0 text-[#9A6A3B] dark:text-[#C89B6B]"
            aria-hidden="true"
          />
          <h2 className="truncate text-[15px] font-bold tracking-tight text-[#111318] sm:text-base dark:text-[#F3F5F8]">
            Все медали
          </h2>
          {totalVisibleCount > 0 && (
            <span className="shrink-0 font-mono text-xs font-semibold text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
              {totalEarnedCount} / {totalVisibleCount}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSeriesMap}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#D93829] hover:underline whitespace-nowrap dark:text-[#F05243]"
        >
          <span>Карта серий</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Collector Milestone Medals (rendered only if configured) */}
      {milestoneStates.length > 0 && (
        <div className="mt-4">
          <p className="text-[11px] font-semibold tracking-wide text-[#646B7A] uppercase dark:text-[#8B93A3]">
            Медаль коллекционера
          </p>
          <div className="no-scrollbar mt-3 flex flex-nowrap items-start gap-3 overflow-x-auto pb-1 sm:flex-wrap sm:gap-4 sm:overflow-visible sm:pb-0">
            {milestoneStates.map((item) => (
              <button
                key={item.asset.id}
                type="button"
                onClick={() => onInspectMedal(item)}
                title={item.asset.title}
                aria-label={item.asset.title}
                className="group flex w-[104px] shrink-0 flex-col items-center text-center focus:outline-none sm:w-[128px]"
              >
                <span className="flex h-[84px] w-[84px] items-center justify-center overflow-visible sm:h-[108px] sm:w-[108px]">
                  <img
                    src={resolveAssetUrl(item.asset.src)}
                    alt={item.asset.alt}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className={`block h-[90px] w-[90px] max-w-none shrink-0 scale-[0.931] transform-gpu will-change-transform [backface-visibility:hidden] object-contain transition-[scale,transform,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-100 sm:h-[116px] sm:w-[116px] ${
                      item.unlocked
                        ? 'drop-shadow-[0_3px_8px_rgba(17,19,24,0.12)] dark:drop-shadow-[0_4px_10px_rgba(0,0,0,0.4)]'
                        : 'opacity-40 grayscale group-hover:opacity-70'
                    }`}
                  />
                </span>
                <span className="mt-2 flex h-8 w-full items-center justify-center">
                  <span
                    className={`line-clamp-2 w-full text-xs leading-4 font-semibold text-balance transition-colors ${
                      item.unlocked
                        ? 'text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]'
                        : 'text-[#646B7A] group-hover:text-[#111318] dark:text-[#8B93A3] dark:group-hover:text-[#F3F5F8]'
                    }`}
                  >
                    {item.asset.rankName}
                  </span>
                </span>
                <span
                  className={`mt-1 block font-mono text-[10px] tabular-nums ${
                    item.unlocked
                      ? 'font-semibold text-[#15803D] dark:text-[#4ADE80]'
                      : 'text-[#646B7A] dark:text-[#8B93A3]'
                  }`}
                >
                  {item.unlocked
                    ? `${item.asset.threshold} ${pluralRu(item.asset.threshold, 'серия', 'серии', 'серий')}`
                    : `${completedFinishedCount} / ${item.asset.threshold} сер.`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Earned & Started-In-Progress Series Medals (unstarted series are hidden) */}
      {visibleSeriesMedals.length > 0 ? (
        <div
          className={
            milestoneStates.length > 0
              ? 'mt-5 border-t border-[#ECEEF2] pt-4 dark:border-[#232832]'
              : 'mt-4'
          }
        >
          <p className="text-[11px] font-semibold tracking-wide text-[#646B7A] uppercase dark:text-[#8B93A3]">
            Медали серий
          </p>
          <div className="no-scrollbar mt-3 flex flex-nowrap items-start gap-3 overflow-x-auto pb-1 sm:flex-wrap sm:gap-4 sm:overflow-visible sm:pb-0">
            {visibleSeriesMedals.map((item) => {
              const isUnlocked = item.unlocked !== false;
              const owned = item.ownedCount ?? 0;
              return (
                <button
                  key={item.asset.id}
                  type="button"
                  onClick={() => onInspectMedal(item)}
                  title={item.asset.title}
                  aria-label={item.asset.title}
                  className="group flex w-[104px] shrink-0 flex-col items-center text-center focus:outline-none sm:w-[128px]"
                >
                  <span className="flex h-[84px] w-[84px] items-center justify-center overflow-visible sm:h-[108px] sm:w-[108px]">
                    <img
                      src={resolveAssetUrl(item.asset.src)}
                      alt={item.asset.alt}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className={`block h-[90px] w-[90px] max-w-none shrink-0 scale-[0.931] transform-gpu will-change-transform [backface-visibility:hidden] object-contain transition-[scale,transform,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-100 sm:h-[116px] sm:w-[116px] ${
                        isUnlocked
                          ? 'drop-shadow-[0_3px_8px_rgba(17,19,24,0.12)] dark:drop-shadow-[0_4px_10px_rgba(0,0,0,0.4)]'
                          : 'opacity-40 grayscale group-hover:opacity-70'
                      }`}
                    />
                  </span>
                  <span className="mt-2 flex h-8 w-full items-center justify-center">
                    <span
                      className={`line-clamp-2 w-full text-xs leading-4 font-semibold text-balance transition-colors ${
                        isUnlocked
                          ? 'text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]'
                          : 'text-[#646B7A] group-hover:text-[#111318] dark:text-[#8B93A3] dark:group-hover:text-[#F3F5F8]'
                      }`}
                    >
                      {item.seriesName}
                    </span>
                  </span>
                  <span
                    className={`mt-1 block font-mono text-[10px] tabular-nums ${
                      isUnlocked
                        ? 'font-semibold text-[#15803D] dark:text-[#4ADE80]'
                        : 'text-[#646B7A] dark:text-[#8B93A3]'
                    }`}
                  >
                    {isUnlocked
                      ? `${item.totalCount} ${pluralRu(item.totalCount, 'том', 'тома', 'томов')} · 100%`
                      : item.totalCount > 0
                        ? `${owned} / ${item.totalCount} т.`
                        : 'Не собрана'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : milestoneStates.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
            Медалей пока нет
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-[#646B7A] dark:text-[#8B93A3]">
            Начните собирать серии из каталога — здесь появятся медали начатых и полностью собранных завершённых серий.
          </p>
        </div>
      ) : null}
    </section>
  );
};
