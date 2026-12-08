import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DOMAIN_DESC,
  DOMAIN_LABELS,
  FORMULAS,
  KNOWLEDGE_CARDS,
  KNOWLEDGE_QUESTIONS,
  OPERATION_QUESTIONS,
  pickQuestions,
  questionStats,
  shuffle,
  shuffleQuestionOptions,
  type AnswerRecord,
  type Category,
  type Domain,
  type KnowledgeCard,
  type Question,
  type Session,
} from './data';
import { analyzeSession, formatSeconds, isClozeCorrect, localStudyAdvice, type SessionAnalysis } from './lib/analysis';
import { generateClozeQuestions, generateKnowledgeCards, parseStudyFile, type ParsedDocument } from './lib/import';
import { applyCardResult, cardMastery, dueCards, dueLabel, loadCardProgress, type CardProgressMap, type CardResult } from './lib/cards';
import { DEFAULT_AI, generateAIAdvice, generateAIQuestions, loadAIConfig, saveAIConfig, type AIConfig } from './lib/ai';

type View = 'home' | 'library' | 'favorites' | 'setup' | 'quiz' | 'result' | 'import' | 'settings' | 'history' | 'wrongbook' | 'learn' | 'cards' | 'graph' | 'formulas' | 'visual' | 'mock';

interface HistoryEntry {
  at: number;
  accuracy: number;
  total: number;
  correct?: number;
  seconds?: number;
  wrongCount?: number;
  category: Category;
  title: string;
}

interface WrongBookEntry {
  question: Question;
  wrongCount: number;
  lastWrongAt: number;
  nextReviewAt?: number;
}

interface CardSession {
  cards: KnowledgeCard[];
  index: number;
  title: string;
  results: Record<string, CardResult>;
  startedAt: number;
}

const HISTORY_KEY = 'geo-drill-history';
const FAVORITES_KEY = 'geo-drill-favorites';
const WRONG_BOOK_KEY = 'geo-drill-wrong-book';
interface DomainGroup {
  label: string;
  hint: string;
  domains: Domain[];
}

const DOMAIN_GROUPS: DomainGroup[] = [
  { label: '基础地质', hint: '先建立岩层、构造与地球系统概念', domains: ['geology', 'earth'] },
  { label: '物探方法', hint: '按物理场理解观测、反演与现场质控', domains: ['magnetic', 'electrical', 'electromagnetic', 'gravity', 'seismic'] },
  { label: '应用与数据', hint: '把方法用于岩石、工程、数据与科研', domains: ['petrophysics', 'engineering', 'data', 'general', 'ai'] },
];
const DOMAINS: Domain[] = DOMAIN_GROUPS.flatMap((group) => group.domains);
const OPERATION_DOMAINS: Domain[] = ['magnetic', 'electrical', 'electromagnetic', 'gravity', 'seismic', 'engineering', 'general'];
const DOMAIN_CODES: Record<Domain, string> = {
  geology: 'GEO', earth: 'EAR', magnetic: 'MAG', electrical: 'ERT', electromagnetic: 'EM',
  gravity: 'GRA', seismic: 'SEI', petrophysics: 'PET', engineering: 'ENG', general: 'GEN', data: 'DAT', ai: 'AI',
};
interface KnowledgeNode {
  id: string;
  label: string;
  x: number;
  y: number;
  group: 'core' | 'foundation' | 'method' | 'application';
  domain?: Domain;
  detail: string;
}

const GRAPH_NODES: KnowledgeNode[] = [
  { id: 'root', label: '地球物理', x: 360, y: 48, group: 'core', detail: '利用重力、磁场、电场、电磁场和地震波等物理场认识地球内部与近地表结构。' },
  { id: 'geology', label: '地质基础', x: 85, y: 126, group: 'foundation', domain: 'geology', detail: '岩层、构造、矿物和地层关系是物探资料解释的地质约束。' },
  { id: 'earth', label: '地球系统', x: 192, y: 120, group: 'foundation', domain: 'earth', detail: '板块、圈层、地磁场和地球内热构成地球物理研究的宏观背景。' },
  { id: 'gravity', label: '重力勘探', x: 70, y: 222, group: 'method', domain: 'gravity', detail: '通过重力异常推断密度分布，广泛用于资源、构造与工程调查。' },
  { id: 'magnetic', label: '磁法勘探', x: 178, y: 215, group: 'method', domain: 'magnetic', detail: '观测地磁场异常，研究磁性体分布；日变改正和探头控制是关键。' },
  { id: 'electrical', label: '电法勘探', x: 292, y: 210, group: 'method', domain: 'electrical', detail: '利用电阻率、极化等电性差异研究地下结构与含水条件。' },
  { id: 'electromagnetic', label: '电磁法', x: 405, y: 204, group: 'method', domain: 'electromagnetic', detail: '利用电磁感应探测导电结构，包括 GPR、TEM、MT 与 CSAMT。' },
  { id: 'seismic', label: '地震勘探', x: 532, y: 218, group: 'method', domain: 'seismic', detail: '利用地震波走时与振幅研究界面、速度和地下结构。' },
  { id: 'gravity-anomaly', label: '重力异常', x: 35, y: 320, group: 'method', domain: 'gravity', detail: '实测重力经漂移、潮汐、高度和中间层等改正后得到的异常。' },
  { id: 'bouguer', label: '布格改正', x: 126, y: 315, group: 'method', domain: 'gravity', detail: '补偿测点与基准面之间岩石板质量造成的重力影响。' },
  { id: 'mag-anomaly', label: '磁异常', x: 214, y: 314, group: 'method', domain: 'magnetic', detail: '实测总场扣除正常场与日变后的异常，受磁性、埋深和磁化方向影响。' },
  { id: 'diurnal', label: '日变改正', x: 292, y: 303, group: 'method', domain: 'magnetic', detail: '用日变站同步记录改正地磁场随时间变化。' },
  { id: 'resistivity', label: '视电阻率', x: 355, y: 310, group: 'method', domain: 'electrical', detail: '按均匀介质公式换算的等效电阻率，依赖装置与极距。' },
  { id: 'gpr', label: '探地雷达', x: 451, y: 303, group: 'method', domain: 'electromagnetic', detail: '高频电磁波反射用于浅部管线、空洞和分层探测。' },
  { id: 'reflection', label: '反射波', x: 552, y: 310, group: 'method', domain: 'seismic', detail: '声阻抗界面产生反射，是反射地震勘探的核心信号。' },
  { id: 'engineering', label: '工程物探', x: 600, y: 196, group: 'application', domain: 'engineering', detail: '面向岩土、管线、空洞、渗漏等工程与环境问题的多方法探测。' },
  { id: 'petrophysics', label: '岩石物理', x: 520, y: 110, group: 'application', domain: 'petrophysics', detail: '连接物性、测井响应与地质解释的桥梁。' },
  { id: 'inversion', label: '数据处理与反演', x: 355, y: 395, group: 'application', domain: 'data', detail: '从观测数据估计地下模型，必须考虑噪声、先验与不确定性。' },
  { id: 'uncertainty', label: '不确定性', x: 445, y: 401, group: 'application', domain: 'data', detail: '多解性和观测误差决定了物探结论需要多源约束与验证。' },
  { id: 'ai', label: 'AI 辅助', x: 530, y: 394, group: 'application', domain: 'ai', detail: '用于结构化整理、异常归因和学情分析，但必须保留证据链与人工复核。' },
];

const GRAPH_EDGES: Array<[string, string]> = [
  ['root', 'geology'], ['root', 'earth'], ['root', 'gravity'], ['root', 'magnetic'], ['root', 'electrical'], ['root', 'electromagnetic'], ['root', 'seismic'],
  ['gravity', 'gravity-anomaly'], ['gravity', 'bouguer'], ['magnetic', 'mag-anomaly'], ['magnetic', 'diurnal'], ['electrical', 'resistivity'], ['electromagnetic', 'gpr'], ['seismic', 'reflection'],
  ['electromagnetic', 'engineering'], ['seismic', 'engineering'], ['gravity', 'petrophysics'], ['electrical', 'inversion'], ['seismic', 'inversion'], ['electromagnetic', 'inversion'],
  ['inversion', 'uncertainty'], ['inversion', 'ai'],
];

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as HistoryEntry[]).slice(0, 15) : [];
  } catch {
    return [];
  }
}

function saveHistory(history: HistoryEntry[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 15)));
}

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveFavorites(favorites: string[]) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
}

function loadQuestionNote(questionId: string): string {
  try {
    const raw = localStorage.getItem('geo-drill-question-notes');
    const notes = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    return notes[questionId] ?? '';
  } catch {
    return '';
  }
}

function saveQuestionNote(questionId: string, note: string) {
  try {
    const raw = localStorage.getItem('geo-drill-question-notes');
    const notes = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    if (note.trim()) notes[questionId] = note;
    else delete notes[questionId];
    localStorage.setItem('geo-drill-question-notes', JSON.stringify(notes));
  } catch {
    // 本地存储不可用时仍允许继续答题。
  }
}

function loadWrongBook(): WrongBookEntry[] {
  try {
    const raw = localStorage.getItem(WRONG_BOOK_KEY);
    return raw ? (JSON.parse(raw) as WrongBookEntry[]).slice(0, 100) : [];
  } catch {
    return [];
  }
}

function saveWrongBook(entries: WrongBookEntry[]) {
  localStorage.setItem(WRONG_BOOK_KEY, JSON.stringify(entries.slice(0, 100)));
}

function uid(prefix = 'session') {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function Difficulty({ value }: { value: number }) {
  return <span className="difficulty" title={`难度 ${value}/3`}>{'●'.repeat(value)}{'○'.repeat(3 - value)}</span>;
}

function Icon({ name, size = 18 }: { name: 'book' | 'wrench' | 'spark' | 'upload' | 'chart' | 'arrow' | 'shuffle' | 'check' | 'x' | 'settings' | 'target' | 'clock' | 'home' | 'refresh' | 'star' | 'grid' | 'left' | 'search'; size?: number }) {
  const paths: Record<string, ReactNode> = {
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 5.5v16M8 7h8M8 11h6" /></>,
    wrench: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-3 3-2-2z" />,
    spark: <><path d="m12 2 2.1 6.1L20 10l-5.9 1.9L12 18l-2.1-6.1L4 10l5.9-1.9z" /><path d="M19 17v4M17 19h4" /></>,
    upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v4h16v-4" /></>,
    chart: <><path d="M4 20V6M4 20h17" /><path d="M7 16l4-5 3 3 5-7" /></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5" /></>,
    shuffle: <><path d="M3 7h3c5 0 7 10 12 10h3M18 4l3 3-3 3M3 17h3c2 0 3.5-1.5 5-3.5M18 14l3 3-3 3" /></>,
    check: <path d="m4.5 12.5 5 5L20 6.5" />,
    x: <path d="m6 6 12 12M18 6 6 18" />,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a7 7 0 0 0-1.7-1L14.5 3h-5l-.3 3.1a7 7 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 3.1h5l.3-3.1a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2-1.5a7 7 0 0 0 .1-1Z" /></>,
    target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    home: <><path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10M9 20v-6h6v6" /></>,
    refresh: <><path d="M20 7v5h-5" /><path d="M19 12a7 7 0 1 1-2-5" /></>,
    star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9z" />,
    grid: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
    left: <path d="m15 5-7 7 7 7" />,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function GeoMascot({ compact = false }: { compact?: boolean }) {
  return (
    <svg className={`geo-mascot${compact ? ' geo-mascot--compact' : ''}`} viewBox="0 0 280 200" role="img" aria-label="地学探测员卡通插画">
      <path className="mascot-contour" d="M16 151c27-18 50-15 72 3 24 19 47 17 71-4 29-26 59-22 101 6" />
      <path className="mascot-contour mascot-contour--soft" d="M14 169c36-21 62-16 87 4 24 19 50 16 77-5 29-23 55-18 83 2" />
      <ellipse className="mascot-shadow" cx="144" cy="177" rx="74" ry="10" />
      <path className="mascot-body" d="M102 111c13-9 29-13 46-11 21 2 36 10 45 24 9 14 14 31 15 49H84c1-24 7-45 18-62Z" />
      <path className="mascot-vest" d="M119 104h57l-8 67h-41Z" />
      <path className="mascot-arm" d="M105 121c-17 11-27 25-32 43" />
      <path className="mascot-arm mascot-arm--right" d="M188 117c14 8 23 18 29 30" />
      <circle className="mascot-hand" cx="73" cy="164" r="8" />
      <circle className="mascot-hand" cx="217" cy="147" r="8" />
      <circle className="mascot-face" cx="146" cy="80" r="35" />
      <path className="mascot-ear" d="M113 79c-8 1-12 7-9 14 2 5 7 8 13 7M179 78c8 1 12 7 9 14-2 5-7 8-13 7" />
      <path className="mascot-hair" d="M113 67c5-18 18-29 35-29 18 0 32 11 36 31-21-7-46-8-71-2Z" />
      <path className="mascot-helmet" d="M104 63c8-25 23-38 44-38 22 0 37 13 44 38-27-9-58-9-88 0Z" />
      <path className="mascot-helmet-band" d="M111 60c23-7 47-7 71 0" />
      <circle className="mascot-eye" cx="134" cy="82" r="3.2" />
      <circle className="mascot-eye" cx="160" cy="82" r="3.2" />
      <path className="mascot-smile" d="M137 94c6 6 13 6 19 0" />
      <circle className="mascot-cheek" cx="126" cy="92" r="4" />
      <circle className="mascot-cheek" cx="168" cy="92" r="4" />
      <path className="mascot-glasses" d="M118 77h22l5 7-5 7h-22l-5-7 5-7Zm33 0h22l5 7-5 7h-22l-5-7 5-7Zm-11 7h11" />
      <g className="mascot-field-note">
        <rect x="183" y="73" width="60" height="45" rx="7" />
        <path d="M192 85h22M192 94h34M192 103h27" />
        <path className="mascot-wave" d="M191 111h6l5-7 7 12 7-17 7 13 6-8h11" />
      </g>
      <g className="mascot-marker">
        <path d="M49 81c0-9 7-16 16-16s16 7 16 16c0 12-16 29-16 29S49 93 49 81Z" />
        <circle cx="65" cy="81" r="5" />
      </g>
    </svg>
  );
}

function DomainMotif({ domain, size = 72 }: { domain: Domain; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 80 80', className: 'domain-motif', 'aria-hidden': true as const };
  if (domain === 'geology') return <svg {...common}><path d="M8 22c16-8 30 8 46 0s18 2 18 2v14c-16 8-30-8-46 0S8 38 8 38Z" /><path d="M8 43c16-8 30 8 46 0s18 2 18 2v14c-16 8-30-8-46 0S8 59 8 59Z" /><path d="M8 64c16-8 30 8 46 0s18 2 18 2" /></svg>;
  if (domain === 'earth') return <svg {...common}><circle cx="40" cy="40" r="27" /><path d="M13 40h54M18 26c14 7 30 7 44 0M18 54c14-7 30-7 44 0M40 13c-10 10-10 44 0 54M40 13c10 10 10 44 0 54" /></svg>;
  if (domain === 'magnetic') return <svg {...common}><path d="M19 54c0-19 8-29 21-29s21 10 21 29" /><path d="M29 54c0-12 4-19 11-19s11 7 11 19" /><path d="M15 54h50" /><circle cx="19" cy="59" r="4" /><circle cx="61" cy="59" r="4" /></svg>;
  if (domain === 'electrical') return <svg {...common}><path d="M13 57c8-24 16-24 24 0s16 24 24 0 14-17 16-11M13 26c8 24 16 24 24 0s16-24 24 0 14 17 16 11" /><circle cx="13" cy="26" r="4" /><circle cx="67" cy="26" r="4" /></svg>;
  if (domain === 'electromagnetic') return <svg {...common}><path d="M16 57c0-20 8-34 24-34s24 14 24 34" /><path d="M24 57c0-14 5-24 16-24s16 10 16 24M32 57c0-8 2-14 8-14s8 6 8 14" /><circle cx="40" cy="60" r="4" /><path d="M8 68h64" /></svg>;
  if (domain === 'gravity') return <svg {...common}><path d="M40 12v28M22 44c2 14 8 22 18 22s16-8 18-22Z" /><path d="M32 20h16M40 12l-5 8M40 12l5 8" /></svg>;
  if (domain === 'seismic') return <svg {...common}><path d="M8 43h9l7-22 9 42 8-31 8 22 8-11h15" /><path d="M8 63h64" /></svg>;
  if (domain === 'petrophysics') return <svg {...common}><rect x="14" y="15" width="52" height="50" rx="7" /><circle cx="29" cy="31" r="6" /><circle cx="48" cy="27" r="4" /><circle cx="51" cy="47" r="8" /><circle cx="31" cy="53" r="4" /><path d="M23 31h12M45 47l7-13" /></svg>;
  if (domain === 'engineering') return <svg {...common}><path d="M13 53h24V27h30v26M13 63h54" /><circle cx="23" cy="27" r="5" /><circle cx="58" cy="53" r="5" /><path d="M29 53h24M18 15l12 12M62 15 50 27" /></svg>;
  if (domain === 'data') return <svg {...common}><path d="M18 60 34 43l11 9 18-30" /><circle cx="18" cy="60" r="4" /><circle cx="34" cy="43" r="4" /><circle cx="45" cy="52" r="4" /><circle cx="63" cy="22" r="4" /><path d="M12 68h56M12 68V12" /></svg>;
  if (domain === 'ai') return <svg {...common}><circle cx="40" cy="19" r="6" /><circle cx="18" cy="45" r="6" /><circle cx="62" cy="45" r="6" /><circle cx="31" cy="65" r="6" /><circle cx="56" cy="65" r="6" /><path d="m35 24-12 15m22-15 12 15M22 49l6 11m30-11-6 11M37 24l-2 35m8-35 2 35" /></svg>;
  return <svg {...common}><rect x="18" y="12" width="44" height="56" rx="6" /><path d="M28 27h24M28 38h24M28 49h15" /></svg>;
}

function QuestionFigure({ kind, caption }: { kind: NonNullable<Question['figure']>; caption?: string }) {
  let content: ReactNode;
  if (kind === 'fold') content = (
    <>
      <path className="fig-bed fig-bed--1" d="M35 196c70-108 150-108 220 0" /><path className="fig-bed fig-bed--2" d="M20 216c78-118 172-118 250 0" /><path className="fig-bed fig-bed--3" d="M5 238c88-128 194-128 280 0" />
      <path className="fig-axis" d="M285 46v146" /><path className="fig-axis" d="m271 60 14-14 14 14" /><text className="fig-label" x="300" y="78">老地层</text><text className="fig-label" x="300" y="112">新地层</text><text className="fig-label" x="300" y="150">向上拱起</text>
    </>
  ); else if (kind === 'fault') content = (
    <>
      <path className="fig-block fig-block--a" d="M40 58h185v150H40z" /><path className="fig-block fig-block--b" d="M315 78h210v130H315z" />
      <path className="fig-bed fig-bed--light" d="M40 112h185M40 155h185M315 128h210M315 175h210" />
      <path className="fig-fault" d="M235 35 325 225" /><path className="fig-arrow" d="M154 70v55m-9-12 9 12 9-12" /><path className="fig-arrow" d="M403 167v-55m-9 12 9-12 9 12" />
      <text className="fig-label" x="69" y="42">上盘</text><text className="fig-label" x="430" y="65">下盘</text><text className="fig-label" x="248" y="235">断层面</text>
    </>
  ); else if (kind === 'seismic-wave') content = (
    <>
      <path className="fig-ground" d="M18 166h554" /><path className="fig-wave fig-wave--p" d="M55 166h24c7 0 7-34 14-34s7 34 14 34h26c7 0 7-18 14-18s7 18 14 18h31" /><path className="fig-wave fig-wave--s" d="M55 196h32c7 0 7-14 14-14s7 14 14 14h30c7 0 7-26 14-26s7 26 14 26h38" />
      <path className="fig-station" d="m490 128 22 38h-44Z" /><text className="fig-label" x="75" y="128">P 波先到</text><text className="fig-label" x="75" y="230">S 波后到</text><text className="fig-label" x="454" y="116">台站</text>
    </>
  ); else if (kind === 'gravity-profile') content = (
    <>
      <path className="fig-axis" d="M55 40v170h500M55 190h500" /><path className="fig-curve" d="M55 185c88 0 120-6 160-9 35-3 48-75 87-92 47-20 57 98 111 99 57 1 83-1 142-2" />
      <path className="fig-target" d="M218 210h145l-18 26h-109Z" /><text className="fig-label" x="86" y="34">剩余重力异常</text><text className="fig-label" x="216" y="253">高密度体</text>
    </>
  ); else if (kind === 'magnetic-profile') content = (
    <>
      <path className="fig-axis" d="M55 40v170h500M55 190h500" /><path className="fig-curve fig-curve--mag" d="M55 188h156c26 0 30-3 42-50 8-32 22-65 36 1 12 57 27 51 48 51h211" />
      <rect className="fig-target" x="246" y="218" width="50" height="22" rx="4" /><text className="fig-label" x="82" y="34">磁异常 ΔT</text><text className="fig-label" x="225" y="257">浅埋磁性体</text>
    </>
  ); else if (kind === 'resistivity-section') content = (
    <>
      <rect className="fig-section-bg" x="45" y="38" width="510" height="170" rx="8" /><path className="fig-layer" d="M45 95h510M45 145h510M45 185h510" /><path className="fig-lowzone" d="M236 62c35-8 67 22 61 44-7 27-38 40-28 67 9 24 45 15 75 20" /><circle className="fig-electrode" cx="70" cy="28" r="4" /><circle className="fig-electrode" cx="160" cy="28" r="4" /><circle className="fig-electrode" cx="250" cy="28" r="4" /><circle className="fig-electrode" cx="340" cy="28" r="4" /><circle className="fig-electrode" cx="430" cy="28" r="4" /><circle className="fig-electrode" cx="520" cy="28" r="4" />
      <text className="fig-label" x="258" y="116">低阻异常</text><text className="fig-label" x="63" y="235">电阻率反演剖面</text>
    </>
  ); else if (kind === 'radar-profile') content = (
    <>
      <rect className="fig-section-bg" x="35" y="38" width="530" height="175" rx="8" /><path className="fig-radar-line" d="M35 90h530M35 135h530M35 180h530" /><path className="fig-hyperbola" d="M170 62c30 56 30 104 0 140M185 64c52 54 52 102 0 137M200 67c78 51 78 96 0 132" /><path className="fig-target-pipe" d="M360 150h155" />
      <text className="fig-label" x="145" y="235">双曲线反射</text><text className="fig-label" x="382" y="142">管状目标</text>
    </>
  ); else if (kind === 'well-log') content = (
    <>
      <rect className="fig-section-bg" x="42" y="32" width="516" height="185" rx="8" /><path className="fig-axis" d="M182 32v185M382 32v185" /><path className="fig-log-curve fig-log-curve--gr" d="M90 48c-12 20 17 35 2 56-17 23 19 35 4 58-14 23 17 33 3 52" /><path className="fig-log-curve fig-log-curve--res" d="M438 48c20 20-14 34 2 54 18 22-20 31-2 56 16 23-17 35-2 54" /><rect className="fig-mud" x="182" y="96" width="200" height="68" /><text className="fig-label" x="65" y="25">自然伽马</text><text className="fig-label" x="405" y="25">电阻率</text><text className="fig-label" x="255" y="88">目标层</text>
    </>
  ); else if (kind === 'topographic-contour') content = (
    <>
      <path className="fig-contour" d="M32 220c92-130 164-144 254-64 52 46 96 58 142 35 57-29 96-20 140 20" /><path className="fig-contour" d="M52 238c90-122 156-127 235-58 53 45 101 62 151 37 47-23 78-17 112 8" /><path className="fig-contour" d="M18 185c84-119 158-133 257-51 55 46 104 58 151 31 42-24 77-22 131 19" /><path className="fig-contour fig-contour--accent" d="M241 253c-20-33-17-65 5-96 14-19 14-49 3-78" /><path className="fig-river" d="M258 251c-8-36 6-69 20-103 10-25 7-47-7-68" /><text className="fig-label" x="66" y="94">100 m</text><text className="fig-label" x="179" y="80">150 m</text><text className="fig-label" x="510" y="83">200 m</text><text className="fig-label" x="278" y="235">河谷</text>
    </>
  ); else if (kind === 'seismic-section') content = (
    <>
      <rect className="fig-section-bg" x="34" y="40" width="532" height="180" rx="8" /><path className="fig-reflection" d="M34 92h208l14 24h310M34 128h206l18 21h308M34 168h204l21-18h309M34 205h202l24-14h310" /><path className="fig-fault" d="M258 52 281 218" /><text className="fig-label" x="54" y="28">反射同相轴</text><text className="fig-label" x="292" y="246">断层错断反射界面</text>
    </>
  ); else if (kind === 'pipeline-grid') content = (
    <>
      <rect className="fig-section-bg" x="38" y="42" width="524" height="175" rx="8" /><path className="fig-pipe" d="M74 202c91-95 189-119 294-73 47 21 94 24 153 8" /><path className="fig-survey-line" d="M62 84h476M62 146h476M62 208h476" /><circle className="fig-target-point" cx="285" cy="136" r="9" /><text className="fig-label" x="299" y="129">目标管线</text><text className="fig-label" x="68" y="30">东西向测线</text>
    </>
  ); else if (kind === 'earthquake-map') content = (
    <>
      <rect className="fig-section-bg" x="35" y="35" width="530" height="186" rx="8" /><path className="fig-boundary" d="M95 56c40 41 37 76 17 111-16 29-8 37 16 44" /><path className="fig-boundary fig-boundary--soft" d="M105 54c46 42 41 80 20 113-15 25-7 35 15 44" /><circle className="fig-quake" cx="102" cy="72" r="5" /><circle className="fig-quake" cx="107" cy="101" r="5" /><circle className="fig-quake" cx="112" cy="128" r="5" /><circle className="fig-quake" cx="105" cy="153" r="5" /><circle className="fig-quake" cx="116" cy="180" r="5" /><text className="fig-label" x="130" y="72">震中集中带</text><text className="fig-label" x="50" y="244">板块边界分布示意</text>
    </>
  ); else content = (
    <>
      <path className="fig-mantle" d="M12 205c80-38 169-38 288 0s208 38 288 0v33H12Z" /><path className="fig-ridge" d="M238 205c14-45 32-74 62-102 30 28 48 57 62 102" /><path className="fig-arrow" d="M64 82h105m-13-11 13 11-13 11M431 82H536m-13-11 13 11-13 11" /><path className="fig-magma" d="M300 220c-15-35-8-61 0-86 8 25 15 51 0 86Z" /><text className="fig-label" x="264" y="52">新洋壳</text><text className="fig-label" x="81" y="61">板块</text><text className="fig-label" x="444" y="61">板块</text>
    </>
  );
  return <figure className="question-figure"><svg viewBox="0 0 600 280" role="img" aria-label={caption ?? '地学判读示意图'}>{content}</svg>{caption && <figcaption>{caption}</figcaption>}</figure>;
}

function TopBar({ view, onHome, onLibrary, onSettings, onImport, onLearn, onHistory, onWrongBook, wrongCount }: { view: View; onHome: () => void; onLibrary: () => void; onSettings: () => void; onImport: () => void; onLearn: () => void; onHistory: () => void; onWrongBook: () => void; wrongCount: number }) {
  return (
    <header className="topbar">
      <button className="brand" onClick={onHome} aria-label="返回首页">
        <span className="brand-mark"><Icon name="target" size={19} /></span>
        <span><strong>GEODRILL</strong><small>地学题场</small></span>
      </button>
      <nav>
        <button className={view === 'home' ? 'active' : ''} onClick={onHome}>首页</button>
        <button className={`nav-library ${view === 'library' || view === 'favorites' ? 'active' : ''}`} onClick={onLibrary}>题库</button>
        <button className={`nav-learn ${view === 'learn' || view === 'cards' ? 'active' : ''}`} onClick={onLearn}>学习</button>
        <button className={`nav-history ${view === 'history' ? 'active' : ''}`} onClick={onHistory}>数据</button>
        <button className={`nav-wrong ${view === 'wrongbook' ? 'active' : ''}`} onClick={onWrongBook}>错题本{wrongCount > 0 && <span className="nav-badge">{wrongCount}</span>}</button>
        <button className="nav-import" onClick={onImport}>导入</button>
        <button className="nav-settings" onClick={onSettings}><Icon name="settings" size={15} /> AI 设置</button>
      </nav>
    </header>
  );
}

type SidebarAction = View | 'settings';

function Sidebar({ view, open, wrongCount, onClose, onNavigate, onSettings }: { view: View; open: boolean; wrongCount: number; onClose: () => void; onNavigate: (action: SidebarAction) => void; onSettings: () => void }) {
  const groups: Array<{ title: string; items: Array<{ action: SidebarAction; label: string; icon: 'home' | 'grid' | 'book' | 'target' | 'chart' | 'x' | 'star' | 'spark' | 'upload' | 'settings' | 'clock' }> }> = [
    { title: '学习中心', items: [
      { action: 'home', label: '学习工作台', icon: 'home' },
      { action: 'library', label: '知识题库', icon: 'grid' },
      { action: 'learn', label: '知识卡片', icon: 'book' },
    ] },
    { title: '练习中心', items: [
      { action: 'setup', label: '专项练习', icon: 'target' },
      { action: 'visual', label: '图表判读', icon: 'chart' },
      { action: 'mock', label: '综合模拟', icon: 'clock' },
      { action: 'wrongbook', label: '错题本', icon: 'x' },
      { action: 'favorites', label: '收藏与笔记', icon: 'star' },
    ] },
    { title: '学习分析', items: [
      { action: 'history', label: '学习报告', icon: 'chart' },
      { action: 'graph', label: '知识图谱', icon: 'grid' },
    ] },
    { title: '学习工具', items: [
      { action: 'formulas', label: '公式工具箱', icon: 'spark' },
      { action: 'import', label: '资料导入', icon: 'upload' },
    ] },
  ];
  const active = (action: SidebarAction) => action === view || (action === 'learn' && view === 'cards');
  return (
    <>
      <button className={`sidebar-backdrop ${open ? 'is-open' : ''}`} aria-label="关闭导航" onClick={onClose} />
      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <button className="sidebar-brand" onClick={() => onNavigate('home')}>
          <span className="brand-mark"><Icon name="target" size={21} /></span>
          <span><strong>GeoLearn</strong><small>地学学习平台</small></span>
        </button>
        <div className="sidebar-course"><span>当前课程</span><strong>地球物理与地质基础</strong><small>12 个知识领域 · 图表判读专区</small></div>
        <nav className="sidebar-nav" aria-label="主导航">
          {groups.map((group) => (
            <section key={group.title}>
              <h3>{group.title}</h3>
              {group.items.map((item) => (
                <button key={item.action} className={active(item.action) ? 'active' : ''} onClick={() => onNavigate(item.action)}>
                  <Icon name={item.icon} size={18} /><span>{item.label}</span>{item.action === 'wrongbook' && wrongCount > 0 && <b>{wrongCount}</b>}
                </button>
              ))}
            </section>
          ))}
        </nav>
        <button className="sidebar-settings" onClick={onSettings}><Icon name="settings" size={18} /><span>系统与 AI 设置</span></button>
      </aside>
    </>
  );
}

function MobileHeader({ onMenu, onHome }: { onMenu: () => void; onHome: () => void }) {
  return (
    <header className="mobile-header">
      <button className="mobile-brand" onClick={onHome}><span className="brand-mark"><Icon name="target" size={18} /></span><span><strong>GeoLearn</strong><small>地学学习平台</small></span></button>
      <button className="mobile-menu-btn" onClick={onMenu} aria-label="打开导航"><Icon name="grid" size={19} /></button>
    </header>
  );
}

function HistoryPage({ history, onBack }: { history: HistoryEntry[]; onBack: () => void }) {
  const total = history.reduce((sum, item) => sum + item.total, 0);
  const correct = history.reduce((sum, item) => sum + (item.correct ?? Math.round(item.total * item.accuracy / 100)), 0);
  return (
    <main className="setup-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回首页</button>
      <div className="page-head">
        <div><span className="page-kicker">PRACTICE HISTORY</span><h1>历史答题记录</h1><p>最多保留最近 15 次练习，方便回看正确率和练习主题。</p></div>
        <div className="page-head-stats"><div><span>记录</span><strong>{history.length}</strong><small>/ 15 次</small></div><div><span>累计题数</span><strong>{total}</strong><small>道</small></div><div><span>累计正确率</span><strong>{total ? Math.round((correct / total) * 100) : 0}%</strong><small>本地记录</small></div></div>
      </div>
      {history.length ? (
        <div className="history-list">
          {history.map((item) => (
            <article className="history-row" key={`${item.at}-${item.title}`}>
              <div className="history-date"><strong>{new Date(item.at).toLocaleDateString('zh-CN')}</strong><span>{new Date(item.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span></div>
              <div className="history-title"><strong>{item.title}</strong><span>{item.category === 'knowledge' ? '知识类' : '操作类'}</span></div>
              <div className="history-metric"><span>正确</span><strong>{item.correct ?? Math.round(item.total * item.accuracy / 100)} / {item.total}</strong></div>
              <div className="history-metric"><span>用时</span><strong>{item.seconds ? formatSeconds(item.seconds) : '—'}</strong></div>
              <div className={`history-accuracy ${item.accuracy >= 75 ? 'is-good' : 'is-warn'}`}>{item.accuracy}%</div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-page"><Icon name="chart" size={30} /><strong>还没有答题记录</strong><span>完成一组知识题或操作题后，这里会保留最近 15 次成绩。</span></div>
      )}
    </main>
  );
}

function WrongBookPage({ entries, onStart, onRemove, onClear, onBack }: { entries: WrongBookEntry[]; onStart: () => void; onRemove: (id: string) => void; onClear: () => void; onBack: () => void }) {
  const domains = new Set(entries.map((entry) => entry.question.domain));
  return (
    <main className="setup-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回首页</button>
      <div className="page-head">
        <div><span className="page-kicker">WRONG ANSWER BOOK</span><h1>错题本</h1><p>答错的题会自动收录，按原题重复练习；在错题本里答对后自动移出。</p></div>
        <div className="page-head-stats"><div><span>错题</span><strong>{entries.length}</strong><small>道</small></div><div><span>涉及领域</span><strong>{domains.size}</strong><small>个</small></div></div>
      </div>
      <div className="wrongbook-toolbar">
        <button className="btn primary" onClick={onStart} disabled={!entries.length}>开始练错题本 <Icon name="arrow" size={16} /></button>
        <button className="btn secondary" onClick={onClear} disabled={!entries.length}>清空错题本</button>
      </div>
      {entries.length ? (
        <div className="wrongbook-list">
          {entries.map((entry) => (
            <article className="wrongbook-item" key={entry.question.id}>
              <div className="wrongbook-head"><span className={`badge domain-${entry.question.domain}`}>{DOMAIN_LABELS[entry.question.domain]}</span><span className="badge">{entry.question.topic}</span><small>错 {entry.wrongCount} 次 · {new Date(entry.lastWrongAt).toLocaleDateString('zh-CN')}</small></div>
              <h3>{entry.question.stem}</h3>
              <div className="wrongbook-foot"><span>{entry.question.source ?? '题库'}</span><button className="text-btn" onClick={() => onRemove(entry.question.id)}>移出错题本</button></div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-page"><Icon name="check" size={32} /><strong>错题本是空的</strong><span>答错的题会自动出现在这里，练对后自动移出。</span></div>
      )}
    </main>
  );
}

function LearnCenterPage({
  cardProgress,
  wrongBook,
  onStartCards,
  onStartWrong,
  onDashboard,
  onImport,
  onBack,
}: {
  cardProgress: CardProgressMap;
  wrongBook: WrongBookEntry[];
  onStartCards: (cards: KnowledgeCard[], title: string) => void;
  onStartWrong: (entries: WrongBookEntry[]) => void;
  onDashboard: () => void;
  onImport: () => void;
  onBack: () => void;
}) {
  const due = dueCards(KNOWLEDGE_CARDS, cardProgress);
  const dueWrong = wrongBook.filter((entry) => !entry.nextReviewAt || entry.nextReviewAt <= Date.now());
  const mastery = cardMastery(KNOWLEDGE_CARDS, cardProgress);
  return (
    <main className="setup-page learning-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回首页</button>
      <div className="page-head">
        <div><span className="page-kicker">LEARNING CENTER</span><h1>学习中心</h1><p>先学知识卡，再练题；答错和模糊的内容会自动进入复习队列。</p></div>
        <div className="page-head-stats"><div><span>已掌握</span><strong>{mastery.mastered}</strong><small>张</small></div><div><span>待复习卡</span><strong>{due.length}</strong><small>张</small></div><div><span>待复习错题</span><strong>{dueWrong.length}</strong><small>道</small></div></div>
      </div>
      <section className="review-launch-grid">
        <article className="review-launch-card">
          <span className="mode-icon"><Icon name="book" size={22} /></span>
          <div><span className="page-kicker">DAILY CARDS</span><h2>今日知识卡</h2><p>{due.length ? `有 ${due.length} 张卡待复习，覆盖 ${new Set(due.map((card) => card.domain)).size} 个领域。` : '今天的知识卡已经复习完，可以去练一组题。'}</p></div>
          <button className="btn primary" onClick={() => onStartCards(due.slice(0, 12), '今日知识卡')} disabled={!due.length}>开始复习</button>
        </article>
        <article className="review-launch-card review-launch-card--wrong">
          <span className="mode-icon"><Icon name="wrench" size={22} /></span>
          <div><span className="page-kicker">WRONG REVIEW</span><h2>今日错题</h2><p>{dueWrong.length ? `有 ${dueWrong.length} 道错题到复习时间，答对后会移出错题本。` : '暂无到期的错题，可以去错题本查看全部。'}</p></div>
          <button className="btn primary" onClick={() => onStartWrong(dueWrong)} disabled={!dueWrong.length}>开始重练</button>
        </article>
      </section>
      <div className="learning-section-head"><div><span className="page-kicker">KNOWLEDGE CARDS</span><h2>按领域学习知识卡</h2></div><button className="text-btn" onClick={onDashboard}>查看学习数据</button></div>
      <div className="learning-domain-grid">
        {DOMAINS.map((domain) => {
          const cards = KNOWLEDGE_CARDS.filter((card) => card.domain === domain);
          const domainMastery = cards.filter((card) => (cardProgress[card.id]?.stage ?? 0) >= 1).length;
          return (
            <article className="learning-domain-card" key={domain}>
              <div className="learning-domain-head"><span className={`badge domain-${domain}`}>{DOMAIN_LABELS[domain]}</span><small>{domainMastery}/{cards.length} 已掌握</small></div>
              <p>{DOMAIN_DESC[domain]}</p>
              <button className="btn secondary block" onClick={() => onStartCards(cards, `${DOMAIN_LABELS[domain]} · 知识卡`)} disabled={!cards.length}>学习这组卡</button>
            </article>
          );
        })}
      </div>
      <div className="learning-actions"><button className="btn secondary" onClick={onImport}><Icon name="upload" size={16} /> 导入 PDF / Office / 网页生成知识卡</button></div>
    </main>
  );
}

function CardStudyPage({ session, onMark, onExit, onRestart }: { session: CardSession; onMark: (result: CardResult) => void; onExit: () => void; onRestart: () => void }) {
  const card = session.cards[session.index];
  if (!card) {
    const counts = { known: 0, fuzzy: 0, unknown: 0 };
    for (const result of Object.values(session.results)) counts[result] += 1;
    return (
      <main className="setup-page card-finish-page">
        <button className="back-link" onClick={onExit}><Icon name="left" size={15} /> 返回学习中心</button>
        <div className="card-finish">
          <span className="finish-icon"><Icon name="check" size={30} /></span>
          <span className="page-kicker">CARDS COMPLETE</span>
          <h1>这一组知识卡学完了。</h1>
          <p>已掌握 {counts.known} 张 · 有点模糊 {counts.fuzzy} 张 · 不会 {counts.unknown} 张。模糊和不会的卡会自动进入下一次复习。</p>
          <div className="finish-actions"><button className="btn primary" onClick={onRestart}>再学一轮</button><button className="btn secondary" onClick={onExit}>返回学习中心</button></div>
        </div>
      </main>
    );
  }
  return (
    <main className="setup-page card-study-page">
      <button className="back-link" onClick={onExit}><Icon name="left" size={15} /> 返回学习中心</button>
      <div className="card-study-top"><div><span className="page-kicker">KNOWLEDGE CARD</span><h1>{session.title}</h1></div><div className="card-counter">{session.index + 1}/{session.cards.length}</div></div>
      <div className="card-progress"><i style={{ width: `${((session.index + 1) / session.cards.length) * 100}%` }} /></div>
      <article className="knowledge-card">
        <div className={`knowledge-visual knowledge-visual--${card.domain}`}><DomainMotif domain={card.domain} size={108} /><span>{card.topic}</span></div>
        <div className="question-meta"><span className={`badge domain-${card.domain}`}>{DOMAIN_LABELS[card.domain]}</span><span className="badge">{card.topic}</span><span className="difficulty">知识卡</span></div>
        <h2>{card.title}</h2>
        <p className="knowledge-summary">{card.summary}</p>
        <div className="knowledge-points">{card.points.map((point, index) => <div key={point}><span>{String(index + 1).padStart(2, '0')}</span><p>{point}</p></div>)}</div>
        <div className="knowledge-source"><span>来源 · {card.source}</span><div>{card.tags.map((tag) => <span className="badge" key={tag}>{tag}</span>)}</div></div>
      </article>
      <div className="card-mark-row">
        <button className="mark-btn mark-unknown" onClick={() => onMark('unknown')}><Icon name="x" size={17} /><span>不会</span><small>明天再复习</small></button>
        <button className="mark-btn mark-fuzzy" onClick={() => onMark('fuzzy')}><Icon name="spark" size={17} /><span>有点模糊</span><small>明天再复习</small></button>
        <button className="mark-btn mark-known" onClick={() => onMark('known')}><Icon name="check" size={17} /><span>已掌握</span><small>间隔逐渐拉长</small></button>
      </div>
    </main>
  );
}

function DashboardPage({ history, cardProgress, wrongBook, onLearn, onBack }: { history: HistoryEntry[]; cardProgress: CardProgressMap; wrongBook: WrongBookEntry[]; onLearn: () => void; onBack: () => void }) {
  const mastery = cardMastery(KNOWLEDGE_CARDS, cardProgress);
  const due = dueCards(KNOWLEDGE_CARDS, cardProgress);
  const dueWrong = wrongBook.filter((entry) => !entry.nextReviewAt || entry.nextReviewAt <= Date.now());
  const totalQuestions = history.reduce((sum, item) => sum + item.total, 0);
  const correctQuestions = history.reduce((sum, item) => sum + (item.correct ?? Math.round(item.total * item.accuracy / 100)), 0);
  const weakTags = new Map<string, number>();
  for (const entry of wrongBook) for (const tag of entry.question.tags.slice(0, 4)) weakTags.set(tag, (weakTags.get(tag) ?? 0) + 1);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = date.toDateString();
    const items = history.filter((item) => new Date(item.at).toDateString() === key);
    return { label: `${date.getMonth() + 1}/${date.getDate()}`, count: items.reduce((sum, item) => sum + item.total, 0) };
  });
  const maxDay = Math.max(1, ...days.map((day) => day.count));
  const exportReport = () => {
    const today = new Date().toLocaleString('zh-CN');
    const domainLines = DOMAINS.map((domain) => {
      const cards = KNOWLEDGE_CARDS.filter((card) => card.domain === domain);
      const mastered = cards.filter((card) => (cardProgress[card.id]?.stage ?? 0) >= 1).length;
      return `- ${DOMAIN_LABELS[domain]}：${mastered}/${cards.length} 张知识卡已掌握`;
    });
    const tagLines = Array.from(weakTags.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag, count]) => `- ${tag}：出现 ${count} 次`);
    const historyLines = history.map((item) => `- ${new Date(item.at).toLocaleString('zh-CN')}｜${item.title}｜正确率 ${item.accuracy}%｜${item.total} 题`);
    const report = [
      '# GeoLearn 地学学习报告',
      '',
      `导出时间：${today}`,
      '',
      '## 学习概况',
      `- 累计答题：${totalQuestions} 道`,
      `- 累计正确率：${totalQuestions ? Math.round((correctQuestions / totalQuestions) * 100) : 0}%`,
      `- 已掌握知识卡：${mastery.mastered}/${mastery.total}`,
      `- 当前错题：${wrongBook.length} 道`,
      `- 今日待复习：知识卡 ${due.length} 张，错题 ${dueWrong.length} 道`,
      '',
      '## 领域掌握度',
      ...domainLines,
      '',
      '## 高频错题标签',
      ...(tagLines.length ? tagLines : ['- 暂无错题标签']),
      '',
      '## 最近练习记录',
      ...(historyLines.length ? historyLines : ['- 暂无练习记录']),
      '',
      '> 本报告由 GeoLearn 本地学习数据生成。物探解释结论仍需结合原始资料和人工复核。',
    ].join('\n');
    const blob = new Blob([report], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `GeoLearn学习报告_${new Date().toISOString().slice(0, 10)}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="setup-page dashboard-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回首页</button>
      <div className="page-head report-head">
        <div><span className="page-kicker">LEARNING REPORT</span><h1>学习报告</h1><p>查看练习记录、知识卡掌握度、复习计划和薄弱标签，并导出可提交的学习成果。</p></div>
        <div className="report-head-actions"><button className="btn secondary" onClick={exportReport}><Icon name="upload" size={16} /> 导出报告</button><div className="page-head-stats"><div><span>累计题数</span><strong>{totalQuestions}</strong><small>道</small></div><div><span>累计正确率</span><strong>{totalQuestions ? Math.round((correctQuestions / totalQuestions) * 100) : 0}%</strong><small>历史</small></div><div><span>已掌握卡</span><strong>{mastery.mastered}</strong><small>/ {mastery.total}</small></div></div></div>
      </div>
      <div className="learning-data-grid">
        <section className="result-card">
          <div className="result-card-head"><div><span className="page-kicker">LAST 7 DAYS</span><h2>最近 7 天练习量</h2></div><span>{days.reduce((sum, day) => sum + day.count, 0)} 道</span></div>
          <div className="activity-bars">{days.map((day) => <div key={day.label}><span>{day.count || ''}</span><i style={{ height: `${day.count ? Math.max(8, (day.count / maxDay) * 100) : 0}%` }} /><small>{day.label}</small></div>)}</div>
        </section>
        <section className="result-card">
          <div className="result-card-head"><div><span className="page-kicker">TODAY</span><h2>今日待办</h2></div><button className="text-btn" onClick={onLearn}>去学习</button></div>
          <div className="today-list"><div><span>知识卡</span><strong>{due.length}</strong><small>张待复习</small></div><div><span>错题</span><strong>{dueWrong.length}</strong><small>道待复习</small></div><div><span>未掌握卡</span><strong>{mastery.total - mastery.mastered}</strong><small>张</small></div></div>
        </section>
      </div>
      <section className="result-card domain-mastery-card">
        <div className="result-card-head"><div><span className="page-kicker">MASTERY BY DOMAIN</span><h2>各领域知识卡掌握度</h2></div><span>按已掌握 / 总数</span></div>
        <div className="domain-bars">
          {DOMAINS.map((domain) => {
            const cards = KNOWLEDGE_CARDS.filter((card) => card.domain === domain);
            const mastered = cards.filter((card) => (cardProgress[card.id]?.stage ?? 0) >= 1).length;
            const percent = cards.length ? Math.round((mastered / cards.length) * 100) : 0;
            return <div className="domain-bar" key={domain}><span>{DOMAIN_LABELS[domain]}</span><div><i className={percent >= 75 ? 'good' : percent >= 40 ? 'warn' : 'bad'} style={{ width: `${percent}%` }} /></div><strong>{percent}%</strong><small>{mastered}/{cards.length}</small></div>;
          })}
        </div>
      </section>
      <div className="learning-data-grid">
        <section className="result-card">
          <div className="result-card-head"><div><span className="page-kicker">WEAK TAGS</span><h2>错题标签</h2></div><span>{wrongBook.length} 道</span></div>
          <div className="weak-tags">{Array.from(weakTags.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag, count]) => <div key={tag}><strong>{tag}</strong><span>出现 {count} 次</span></div>)}{!weakTags.size && <p className="empty-text">暂无错题标签。</p>}</div>
        </section>
        <section className="result-card recent-card">
          <div className="result-card-head"><div><span className="page-kicker">RECENT HISTORY</span><h2>答题记录</h2></div><span>{history.length} / 15</span></div>
          {history.length ? <div className="recent-list">{history.map((item) => <div key={`${item.at}-${item.title}`}><span>{new Date(item.at).toLocaleDateString('zh-CN')}</span><strong>{item.title}</strong><b className={item.accuracy >= 75 ? 'is-good' : 'is-warn'}>{item.accuracy}%</b></div>)}</div> : <div className="empty-state"><Icon name="chart" size={24} /><strong>还没有答题记录</strong><span>完成一组题后，这里会显示学习数据。</span></div>}
        </section>
      </div>
    </main>
  );
}

function Home({
  history,
  cardProgress,
  wrongBook,
  onStart,
  onImport,
  onBlindbox,
  onLearn,
  onLibrary,
  onPractice,
  onMock,
  onVisual,
  onGraph,
  onFormulas,
  onReport,
}: {
  history: HistoryEntry[];
  cardProgress: CardProgressMap;
  wrongBook: WrongBookEntry[];
  onStart: (category: Category) => void;
  onImport: () => void;
  onBlindbox: () => void;
  onLearn: () => void;
  onLibrary: () => void;
  onPractice: () => void;
  onMock: () => void;
  onVisual: () => void;
  onGraph: () => void;
  onFormulas: () => void;
  onReport: () => void;
}) {
  const stats = questionStats();
  const now = new Date();
  const todayKey = now.toDateString();
  const todayDone = history.filter((item) => new Date(item.at).toDateString() === todayKey).reduce((sum, item) => sum + item.total, 0);
  const goal = Math.min(100, Math.round((todayDone / 20) * 100));
  const dueCardCount = dueCards(KNOWLEDGE_CARDS, cardProgress).length;
  const dueWrongCount = wrongBook.filter((entry) => !entry.nextReviewAt || entry.nextReviewAt <= Date.now()).length;
  const dueCount = dueCardCount + dueWrongCount;
  const mastery = cardMastery(KNOWLEDGE_CARDS, cardProgress);
  const studyDays = new Set(history.map((item) => new Date(item.at).toDateString()));
  let streak = 0;
  const cursor = new Date(now);
  if (!studyDays.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1);
  while (studyDays.has(cursor.toDateString())) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  const latest = history[0];
  const weekday = now.toLocaleDateString('zh-CN', { weekday: 'long' });
  return (
    <main className="dashboard-page workbench-page">
      <section className="workbench-head">
        <div>
          <span className="page-kicker">LEARNING WORKBENCH</span>
          <p className="workbench-date">{now.getFullYear()} 年 {now.getMonth() + 1} 月 {now.getDate()} 日 · {weekday}</p>
          <h1>今天也来探索地球吧。</h1>
          <p className="workbench-subtitle">把知识、练习、复习和图表判读连成一条学习路径。</p>
        </div>
        <div className="workbench-mascot"><GeoMascot compact /><span className="doodle-chip">保持好奇，先看证据</span></div>
      </section>

      <section className="workbench-overview">
        <article className="goal-card">
          <div className="goal-ring"><svg viewBox="0 0 100 100"><circle className="goal-ring-track" cx="50" cy="50" r="40" pathLength="100" /><circle className="goal-ring-progress" cx="50" cy="50" r="40" pathLength="100" strokeDasharray={`${goal} 100`} /></svg><strong>{goal}%</strong></div>
          <div><span>今日学习目标</span><h2>{todayDone} / 20 道题</h2><p>{goal >= 100 ? '今日目标已完成，继续保持复盘习惯。' : `再完成 ${Math.max(0, 20 - todayDone)} 道题即可达标。`}</p></div>
        </article>
        <article className="workbench-stat-card">
          <span className="workbench-stat-icon"><Icon name="refresh" size={21} /></span>
          <div><span>今日待复习</span><strong>{dueCount}</strong><small>知识卡 {dueCardCount} · 错题 {dueWrongCount}</small></div>
        </article>
        <article className="workbench-stat-card">
          <span className="workbench-stat-icon workbench-stat-icon--warn"><Icon name="clock" size={21} /></span>
          <div><span>连续学习</span><strong>{streak} 天</strong><small>掌握知识卡 {mastery.mastered} / {mastery.total}</small></div>
        </article>
      </section>

      <section className="continue-card">
        <div className="continue-mark"><Icon name="book" size={28} /></div>
        <div className="continue-copy"><span>继续上次的学习</span>{latest ? <><h2>{latest.title}</h2><p>最近完成于 {new Date(latest.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · 正确率 {latest.accuracy}%</p></> : <><h2>从一组基础知识题开始</h2><p>还没有练习记录，先完成 10 道题建立学习轨迹。</p></>}</div>
        <button className="btn primary" onClick={onPractice}>继续学习 <Icon name="arrow" size={17} /></button>
      </section>

      <div className="workbench-section-head"><div><span className="page-kicker">LEARNING PATH</span><h2>学习入口</h2></div><button className="text-btn" onClick={onLibrary}>浏览全部题库</button></div>
      <section className="learning-path-grid">
        <button onClick={onLearn}><span className="path-index">01</span><span className="path-icon"><Icon name="book" size={24} /></span><strong>知识学习</strong><p>知识卡与概念讲解，先理解再练习。</p><small>{mastery.reviewed} 张已进入复习</small></button>
        <button onClick={onPractice}><span className="path-index">02</span><span className="path-icon"><Icon name="target" size={24} /></span><strong>专项练习</strong><p>按学科、领域和题量进行针对性训练。</p><small>{stats.knowledge} 道知识题可选</small></button>
        <button onClick={onLearn}><span className="path-index">03</span><span className="path-icon"><Icon name="refresh" size={24} /></span><strong>今日复习</strong><p>集中处理到期知识卡和错题。</p><small>{dueCount} 项待复习</small></button>
        <button onClick={onMock}><span className="path-index">04</span><span className="path-icon"><Icon name="clock" size={24} /></span><strong>综合模拟</strong><p>知识题与操作案例混合，检验学习成果。</p><small>{stats.operation} 个操作案例</small></button>
      </section>

      <div className="workbench-section-head"><div><span className="page-kicker">GEOSCIENCE TOOLS</span><h2>地学学习工具</h2></div><span>为地球科学专门设计</span></div>
      <section className="geo-tool-grid">
        <button onClick={onGraph}><DomainMotif domain="data" size={58} /><div><strong>知识图谱</strong><p>查看重磁电震、反演与工程物探之间的关系。</p></div><Icon name="arrow" size={17} /></button>
        <button onClick={onFormulas}><DomainMotif domain="gravity" size={58} /><div><strong>公式工具箱</strong><p>公式、变量、单位、适用条件和典型例子。</p></div><Icon name="arrow" size={17} /></button>
        <button onClick={onVisual}><DomainMotif domain="seismic" size={58} /><div><strong>图表判读</strong><p>剖面、波形、异常曲线、雷达与测井图。</p></div><Icon name="arrow" size={17} /></button>
        <button onClick={onReport}><DomainMotif domain="ai" size={58} /><div><strong>学习报告</strong><p>掌握度、薄弱标签、历史记录与报告导出。</p></div><Icon name="arrow" size={17} /></button>
      </section>

      <div className="workbench-bottom">
        <section className="home-card"><div className="home-card-head"><div><span className="page-kicker">RECENT ACTIVITY</span><h2>最近学习动态</h2></div><button onClick={onReport}>查看报告 <Icon name="arrow" size={15} /></button></div>{history.length ? <div className="recent-list">{history.slice(0, 5).map((item) => <div key={`${item.at}-${item.title}`}><span>{new Date(item.at).toLocaleDateString('zh-CN')}</span><strong>{item.title}</strong><b className={item.accuracy >= 75 ? 'is-good' : 'is-warn'}>{item.accuracy}%</b></div>)}</div> : <div className="empty-state"><Icon name="chart" size={28} /><strong>还没有学习动态</strong><span>完成一组练习后，这里会显示记录。</span></div>}</section>
        <section className="home-card quick-entry-card"><div className="home-card-head"><div><span className="page-kicker">QUICK START</span><h2>快速开始</h2></div></div><button onClick={() => onStart('knowledge')}><Icon name="book" size={19} /><span><strong>知识题练习</strong><small>选择领域与题量</small></span><Icon name="arrow" size={16} /></button><button onClick={onBlindbox}><Icon name="shuffle" size={19} /><span><strong>外业操作盲盒</strong><small>现场读数与故障判断</small></span><Icon name="arrow" size={16} /></button><button onClick={onImport}><Icon name="upload" size={19} /><span><strong>导入学习资料</strong><small>PDF、Office、网页和文本自动生成知识卡</small></span><Icon name="arrow" size={16} /></button></section>
      </div>
    </main>
  );
}

function LibraryPage({
  favoriteCount,
  onOpenSetup,
  onQuickStart,
  onStartSearch,
  onFavorites,
  onBack,
}: {
  favoriteCount: number;
  onOpenSetup: (category: Category, domain: Domain | 'all') => void;
  onQuickStart: (category: Category, domain: Domain | 'all') => void;
  onStartSearch: (questions: Question[], title: string, category: Category) => void;
  onFavorites: () => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<Category>('knowledge');
  const [query, setQuery] = useState('');
  const pool = tab === 'knowledge' ? KNOWLEDGE_QUESTIONS : OPERATION_QUESTIONS;
  const normalizedQuery = query.trim().toLowerCase();
  const matches = normalizedQuery
    ? pool.filter((question) => [question.stem, question.topic, question.domain, ...question.tags].join(' ').toLowerCase().includes(normalizedQuery))
    : [];
  const groups = DOMAIN_GROUPS
    .map((group) => ({ ...group, domains: group.domains.filter((domain) => pool.some((question) => question.domain === domain)) }))
    .filter((group) => group.domains.length > 0);

  return (
    <main className="setup-page library-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回首页</button>
      <section className="library-hero">
        <div>
          <span className="page-kicker">QUESTION LIBRARY</span>
          <h1>题库中心</h1>
          <p>按知识领域浏览题库，或搜索关键词直接组一组题。知识题和操作案例分页管理，找题更快。</p>
        </div>
        <div className="library-hero-art"><GeoMascot compact /></div>
      </section>

      <div className="library-toolbar">
        <div className="library-tabs" role="tablist" aria-label="题库类型">
          <button role="tab" aria-selected={tab === 'knowledge'} className={tab === 'knowledge' ? 'active' : ''} onClick={() => { setTab('knowledge'); setQuery(''); }}>
            知识题库 <span>{KNOWLEDGE_QUESTIONS.length}</span>
          </button>
          <button role="tab" aria-selected={tab === 'operation'} className={tab === 'operation' ? 'active' : ''} onClick={() => { setTab('operation'); setQuery(''); }}>
            操作盲盒 <span>{OPERATION_QUESTIONS.length}</span>
          </button>
        </div>
        <button className="favorites-entry" onClick={onFavorites}><Icon name="star" size={17} /> 收藏夹 <b>{favoriteCount}</b></button>
      </div>

      <div className="library-search">
        <span><Icon name="search" size={19} /></span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索日变站、GPR、重力改正、空洞、断层……"
          aria-label="搜索题库"
        />
        {query && <button onClick={() => setQuery('')} aria-label="清空搜索"><Icon name="x" size={16} /></button>}
      </div>

      {normalizedQuery ? (
        <section className="library-search-window">
          <div className="library-result-head">
            <div><span className="page-kicker">SEARCH RESULT</span><h2>“{query.trim()}” 找到 {matches.length} 道题</h2></div>
            <button className="btn primary" disabled={!matches.length} onClick={() => onStartSearch(matches.slice(0, 20), `题库搜索 · ${query.trim()}`, tab)}>练习这组题 <Icon name="arrow" size={16} /></button>
          </div>
          {matches.length ? (
            <div className="question-preview-list">
              {matches.slice(0, 8).map((question) => (
                <article className="question-preview" key={question.id}>
                  <div className="question-meta"><span className={`badge domain-${question.domain}`}>{DOMAIN_LABELS[question.domain]}</span><span className="badge">{question.topic}</span><Difficulty value={question.difficulty} /></div>
                  <h3>{question.stem}</h3>
                  <p>{question.explanation}</p>
                </article>
              ))}
            </div>
          ) : <div className="empty-state"><Icon name="search" size={30} /><strong>没有找到相关题目</strong><span>试试更短的关键词，例如“磁法”“重力”或“管线”。</span></div>}
        </section>
      ) : (
        <div className="library-groups">
          {groups.map((group) => (
            <section className="library-group" key={group.label}>
              <div className="library-group-head">
                <div><h2>{group.label}</h2><p>{group.hint}</p></div>
                <button className="text-btn" onClick={() => onQuickStart(tab, 'all')}>综合随机 10 题 <Icon name="arrow" size={14} /></button>
              </div>
              <div className="library-domain-grid">
                {group.domains.map((domain) => {
                  const knowledgeCount = KNOWLEDGE_QUESTIONS.filter((question) => question.domain === domain).length;
                  const operationCount = OPERATION_QUESTIONS.filter((question) => question.domain === domain).length;
                  return (
                    <button className={`library-domain-card domain-${domain}`} key={domain} onClick={() => onOpenSetup(tab, domain)}>
                      <span className="library-domain-motif"><DomainMotif domain={domain} size={64} /></span>
                      <div className="library-domain-top"><span className={`badge domain-${domain}`}>{DOMAIN_CODES[domain]}</span><span>{DOMAIN_LABELS[domain]}</span><Icon name="arrow" size={17} /></div>
                      <p>{DOMAIN_DESC[domain]}</p>
                      <div className="library-domain-counts"><span>{knowledgeCount} 知识题</span><span>{operationCount} 操作案例</span></div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

function FavoritesPage({ questions, onStart, onRemove, onBack }: { questions: Question[]; onStart: (questions: Question[]) => void; onRemove: (id: string) => void; onBack: () => void }) {
  return (
    <main className="setup-page favorites-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回题库中心</button>
      <section className="page-head favorites-head">
        <div><span className="page-kicker">FAVORITE QUESTIONS</span><h1>收藏夹</h1><p>把值得回看的题集中起来，可以一次练完整组收藏。</p></div>
        <div className="page-head-stats"><div><span>已收藏</span><strong>{questions.length}</strong><small>道题</small></div><div><span>知识题</span><strong>{questions.filter((question) => question.category === 'knowledge').length}</strong><small>道</small></div><div><span>操作题</span><strong>{questions.filter((question) => question.category === 'operation').length}</strong><small>道</small></div></div>
      </section>
      <div className="favorites-toolbar"><button className="btn primary" disabled={!questions.length} onClick={() => onStart(questions)}>练习全部收藏 <Icon name="arrow" size={16} /></button><span>收藏只保存在当前浏览器</span></div>
      {questions.length ? (
        <div className="favorite-list">
          {questions.map((question) => (
            <article className="favorite-item" key={question.id}>
              <div className="question-meta"><span className={`badge domain-${question.domain}`}>{DOMAIN_LABELS[question.domain]}</span><span className="badge">{question.topic}</span><Difficulty value={question.difficulty} /></div>
              <h3>{question.stem}</h3>
              {loadQuestionNote(question.id) && <p className="favorite-note">我的笔记：{loadQuestionNote(question.id)}</p>}
              <div className="favorite-foot"><span>{question.source ?? '题库'}</span><button className="text-btn" onClick={() => onRemove(question.id)}>取消收藏</button></div>
            </article>
          ))}
        </div>
      ) : <div className="empty-page favorites-empty"><GeoMascot compact /><strong>收藏夹还是空的</strong><span>答题时点击底部的收藏按钮，题目就会出现在这里。</span></div>}
    </main>
  );
}

function KnowledgeGraphPage({ onPractice, onBack }: { onPractice: (domain: Domain) => void; onBack: () => void }) {
  const [selectedId, setSelectedId] = useState('root');
  const selected = GRAPH_NODES.find((node) => node.id === selectedId) ?? GRAPH_NODES[0];
  const related = GRAPH_EDGES
    .filter(([from, to]) => from === selected.id || to === selected.id)
    .map(([from, to]) => GRAPH_NODES.find((node) => node.id === (from === selected.id ? to : from)))
    .filter((node): node is KnowledgeNode => Boolean(node));
  const nodeMap = new Map(GRAPH_NODES.map((node) => [node.id, node]));
  return (
    <main className="setup-page graph-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回工作台</button>
      <div className="page-head"><div><span className="page-kicker">KNOWLEDGE MAP</span><h1>知识图谱</h1><p>从地球物理总览向下查看方法、概念和应用，点击节点可查看关系与实践入口。</p></div><div className="page-head-stats"><div><span>知识节点</span><strong>{GRAPH_NODES.length}</strong><small>个</small></div><div><span>关联边</span><strong>{GRAPH_EDGES.length}</strong><small>条</small></div><div><span>领域</span><strong>{DOMAINS.length}</strong><small>个</small></div></div></div>
      <div className="knowledge-graph-layout">
        <div className="graph-canvas">
          <svg viewBox="0 0 720 460" role="img" aria-label="地球物理知识关系图">
            <defs><marker id="graph-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs>
            {GRAPH_EDGES.map(([from, to]) => {
              const a = nodeMap.get(from); const b = nodeMap.get(to);
              if (!a || !b) return null;
              return <line key={`${from}-${to}`} className={`graph-edge ${selected.id === from || selected.id === to ? 'is-active' : ''}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} markerEnd="url(#graph-arrow)" />;
            })}
            {GRAPH_NODES.map((node) => (
              <g key={node.id} className={`graph-node graph-node--${node.group} ${selected.id === node.id ? 'is-selected' : ''}`} onClick={() => setSelectedId(node.id)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelectedId(node.id); }} aria-label={node.label}>
                <circle cx={node.x} cy={node.y} r={node.group === 'core' ? 28 : node.group === 'foundation' ? 23 : 20} />
                <text x={node.x} y={node.y + 4}>{node.label}</text>
              </g>
            ))}
          </svg>
        </div>
        <aside className="graph-detail">
          <span className={`badge graph-detail-badge graph-detail-badge--${selected.group}`}>{selected.group === 'core' ? '核心' : selected.group === 'foundation' ? '基础' : selected.group === 'method' ? '方法' : '应用'}</span>
          <h2>{selected.label}</h2>
          <p>{selected.detail}</p>
          <div className="graph-related"><span>关联节点</span><div>{related.length ? related.map((node) => <button key={node.id} className="badge" onClick={() => setSelectedId(node.id)}>{node.label}</button>) : <small>该节点暂无直接关联。</small>}</div></div>
          {selected.domain && <button className="btn primary block" onClick={() => onPractice(selected.domain!)}>练习该领域 <Icon name="arrow" size={16} /></button>}
          <div className="graph-legend"><span><i className="graph-legend-dot core" />核心</span><span><i className="graph-legend-dot foundation" />基础</span><span><i className="graph-legend-dot method" />方法</span><span><i className="graph-legend-dot application" />应用</span></div>
        </aside>
      </div>
    </main>
  );
}

function FormulaToolboxPage({ onBack }: { onBack: () => void }) {
  const [filter, setFilter] = useState<Domain | 'all'>('all');
  const formulas = filter === 'all' ? FORMULAS : FORMULAS.filter((item) => item.domain === filter);
  return (
    <main className="setup-page formula-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回工作台</button>
      <section className="formula-hero"><div><span className="page-kicker">FORMULA TOOLBOX</span><h1>地学公式工具箱</h1><p>集中查看常用公式、变量意义、单位、适用条件和典型例子。公式不是结论，使用前要先核对假设与量纲。</p></div><DomainMotif domain="gravity" size={104} /></section>
      <div className="formula-filters"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>全部</button>{Array.from(new Set(FORMULAS.map((item) => item.domain))).map((domain) => <button key={domain} className={filter === domain ? 'active' : ''} onClick={() => setFilter(domain)}>{DOMAIN_LABELS[domain]}</button>)}</div>
      <div className="formula-grid">
        {formulas.map((item) => (
          <article className="formula-card" key={item.id}>
            <div className="formula-card-head"><span className={`badge domain-${item.domain}`}>{DOMAIN_LABELS[item.domain]}</span><span className="formula-index">FORMULA</span></div>
            <h2>{item.title}</h2>
            <div className="formula-expression">{item.expression}</div>
            <dl className="formula-vars">{item.variables.map((variable) => <div key={variable.symbol}><dt>{variable.symbol}</dt><dd>{variable.meaning}<small>{variable.unit}</small></dd></div>)}</dl>
            <div className="formula-note"><strong>适用条件</strong><p>{item.condition}</p></div>
            <div className="formula-example"><strong>典型例子</strong><p>{item.example}</p></div>
          </article>
        ))}
      </div>
    </main>
  );
}

function VisualPracticePage({ questions, onStart, onBack }: { questions: Question[]; onStart: (questions: Question[]) => void; onBack: () => void }) {
  return (
    <main className="setup-page visual-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回工作台</button>
      <section className="visual-hero"><div><span className="page-kicker">VISUAL INTERPRETATION</span><h1>地学图表判读</h1><p>阅读地质剖面、地震波形、重力与磁异常、电阻率剖面、雷达双曲线和测井曲线，再完成判断。</p></div><div className="visual-hero-badge"><strong>{questions.length}</strong><span>道图解题</span></div></section>
      <div className="visual-toolbar"><button className="btn primary" onClick={() => onStart(questions)} disabled={!questions.length}>开始图表训练 <Icon name="arrow" size={16} /></button><span>图形由内联 SVG 绘制，可离线使用</span></div>
      <div className="visual-grid">
        {questions.map((question) => (
          <article className="visual-card" key={question.id}>
            <div className="visual-card-meta"><span className={`badge domain-${question.domain}`}>{DOMAIN_LABELS[question.domain]}</span><Difficulty value={question.difficulty} /></div>
            {question.figure && <QuestionFigure kind={question.figure} />}
            <h2>{question.topic}</h2>
            <p>{question.stem}</p>
          </article>
        ))}
      </div>
    </main>
  );
}

function MockExamPage({ onStart, onBack }: { onStart: (count: number) => void; onBack: () => void }) {
  const [count, setCount] = useState(20);
  return (
    <main className="setup-page mock-page">
      <button className="back-link" onClick={onBack}><Icon name="left" size={15} /> 返回工作台</button>
      <section className="mock-hero">
        <div><span className="page-kicker">MIXED EXAM</span><h1>综合模拟</h1><p>把知识题与外业操作案例混合起来，检查能否在不同情境中快速判断。当前版本保留即时反馈，适合作为综合自测。</p></div>
        <div className="mock-clock"><Icon name="clock" size={30} /><strong>{count}</strong><span>道综合题</span></div>
      </section>
      <div className="mock-layout">
        <section className="mock-options"><h2>选择本次题量</h2><div className="mock-counts">{[10, 20, 30].map((value) => <button key={value} className={count === value ? 'active' : ''} onClick={() => setCount(value)}><strong>{value}</strong><span>道题</span></button>)}</div><button className="btn primary large block" onClick={() => onStart(count)}>开始综合模拟 <Icon name="arrow" size={17} /></button></section>
        <section className="mock-rules"><h2>模拟说明</h2><ul><li>约 65% 知识题、35% 外业操作案例。</li><li>覆盖 12 个领域并随机打乱顺序。</li><li>答题后显示解析，结果页给出领域和标签分析。</li><li>成绩自动计入学习报告，错误题进入错题本。</li></ul></section>
      </div>
    </main>
  );
}

function SetupPage({
  category,
  domain,
  count,
  blindbox,
  onDomain,
  onCount,
  onBlindbox,
  onBack,
  onStart,
  onImport,
}: {
  category: Category;
  domain: Domain | 'all';
  count: number;
  blindbox: boolean;
  onDomain: (value: Domain | 'all') => void;
  onCount: (value: number) => void;
  onBlindbox: (value: boolean) => void;
  onBack: () => void;
  onStart: () => void;
  onImport: () => void;
}) {
  const isKnowledge = category === 'knowledge';
  const pool = isKnowledge ? KNOWLEDGE_QUESTIONS : OPERATION_QUESTIONS;
  const available = domain === 'all' ? pool.length : pool.filter((question) => question.domain === domain).length;
  const domainGroups: DomainGroup[] = isKnowledge ? DOMAIN_GROUPS : [{ label: '外业操作', hint: '按仪器方法与现场任务选择', domains: OPERATION_DOMAINS }];
  return (
    <main className="setup-page">
      <button className="back-link" onClick={onBack}><Icon name="arrow" size={15} /> 返回首页</button>
      <div className="setup-head">
        <span className="kicker">{isKnowledge ? 'KNOWLEDGE BANK' : 'FIELD BLIND BOX'}</span>
        <h1>{isKnowledge ? '今天先练哪一块知识？' : '抽一个外业盲盒，看看你能不能破案。'}</h1>
        <p>{isKnowledge ? '选领域、题量，系统从题库中随机抽题。也可以导入 PDF、Office、网页或文本自动挖空。' : '每题都会给出仪表读数、现场状态或班报信息，你要判断问题原因并选择处置。'}</p>
      </div>
      {isKnowledge && (
        <button className="import-banner" onClick={onImport}>
          <span className="mode-icon"><Icon name="upload" size={22} /></span>
          <span><strong>导入 PDF / Office / 网页出题</strong><small>支持 PDF、Word、PPT、网页、EPUB 与文本，答案保留原文出处</small></span>
          <Icon name="arrow" size={18} />
        </button>
      )}
      <section className="setup-block">
        <div className="setup-block-head"><span>01</span><h2>选择领域</h2><small>可用 {available} 题</small></div>
        <div className="domain-grid domain-grid--all">
          <button className={`domain-card ${domain === 'all' ? 'active' : ''}`} onClick={() => onDomain('all')}>
            <span className="domain-code">ALL</span><strong>综合随机</strong><small>跨领域混合练习</small>
          </button>
        </div>
        <div className="domain-group-list">
          {domainGroups.map((group) => (
            <div className="domain-group" key={group.label}>
              <div className="domain-group-head"><span>{group.label}</span><small>{group.hint}</small></div>
              <div className="domain-grid">
                {group.domains.map((item) => (
                  <button className={`domain-card ${domain === item ? 'active' : ''}`} key={item} onClick={() => onDomain(item)}>
                    <span className="domain-code">{DOMAIN_CODES[item]}</span>
                    <strong>{DOMAIN_LABELS[item]}</strong><small>{DOMAIN_DESC[item]}</small>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="setup-block">
        <div className="setup-block-head"><span>02</span><h2>本次题量</h2></div>
        <div className="count-row">
          {[5, 8, 10, 15].map((value) => <button key={value} className={count === value ? 'active' : ''} onClick={() => onCount(value)}>{value} 题</button>)}
        </div>
      </section>
      {!isKnowledge && (
        <section className="setup-block blindbox-block">
          <div className="setup-block-head"><span>03</span><h2>盲盒模式</h2></div>
          <button className={`blindbox-toggle ${blindbox ? 'on' : ''}`} onClick={() => onBlindbox(!blindbox)}>
            <span className="toggle"><i /></span>
            <span><strong>跨领域随机抽题</strong><small>不固定方法，模拟“到现场才知道遇到什么”</small></span>
          </button>
        </section>
      )}
      <div className="setup-footer">
        <div><span>本次题量</span><strong>{count} 题</strong><small>{available < count ? `当前领域只有 ${available} 题` : isKnowledge ? '将随机抽题' : blindbox ? '随机外业案例' : '将随机抽题'}</small></div>
        <button className="btn primary large" onClick={onStart} disabled={!available}>开始答题 <Icon name="arrow" size={17} /></button>
      </div>
    </main>
  );
}

function ImportPage({ aiConfig, onStart, onStartCards, onBack }: { aiConfig: AIConfig; onStart: (questions: Question[]) => void; onStartCards: (cards: KnowledgeCard[]) => void; onBack: () => void }) {
  const [doc, setDoc] = useState<ParsedDocument | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [useAI, setUseAI] = useState(false);
  const [count, setCount] = useState(10);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [cards, setCards] = useState<KnowledgeCard[]>([]);
  const [note, setNote] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setBusy(true); setError(''); setQuestions([]); setCards([]); setNote('');
    try {
      const parsed = await parseStudyFile(file);
      setDoc(parsed);
    } catch (err) {
      setDoc(null);
      setError(err instanceof Error ? err.message : '文件解析失败');
    } finally {
      setBusy(false);
    }
  };

  const generate = async () => {
    if (!doc) return;
    setBusy(true); setError(''); setNote('');
    try {
      let generated: Question[];
      if (useAI && aiConfig.enabled) {
        try {
          generated = await generateAIQuestions(aiConfig, doc.sections.map((section) => `${section.ref}: ${section.text}`).join('\n'), count);
          setNote('本次题目由大模型生成；来源句子由模型回填，请以原文为准。');
        } catch (err) {
          generated = generateClozeQuestions(doc, count);
          setNote(`大模型出题失败，已自动切换本地挖空：${err instanceof Error ? err.message : '接口异常'}`);
        }
      } else {
        generated = generateClozeQuestions(doc, count);
        setNote('本次题目由本地规则挖空生成，可离线使用。');
      }
      const generatedCards = generateKnowledgeCards(doc);
      setQuestions(generated);
      setCards(generatedCards);
      setNote((prev) => `${prev} 同时整理了 ${generatedCards.length} 张知识卡。`);
      if (generated.length < count) setNote((prev) => `${prev} 原文只识别到 ${generated.length} 个可挖空点，因此实际生成 ${generated.length} 题。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成题目失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="setup-page import-page">
      <button className="back-link" onClick={onBack}><Icon name="arrow" size={15} /> 返回</button>
      <div className="setup-head">
        <span className="kicker">IMPORT YOUR MATERIAL</span>
        <h1>把自己的资料变成练习题。</h1>
        <p>导入 PDF、Office、网页、电子书或文本资料，系统识别正文术语并生成挖空题与知识卡；答案保留页码、段落或条目出处。</p>
      </div>
      <div className="import-layout">
        <section className="import-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void handleFile(event.dataTransfer.files[0]); }}>
          <input ref={inputRef} type="file" accept=".pdf,.pptx,.docx,.odt,.epub,.html,.htm,.xhtml,.xml,.txt,.md,.csv,.tsv,.json,.rtf,.log,.tex,.yaml,.yml" hidden onChange={(event) => void handleFile(event.target.files?.[0])} />
          <span className="drop-icon"><Icon name="upload" size={30} /></span>
          <h2>拖入 PDF / Office / 网页 / 文本</h2>
          <p>支持 PDF、PPTX、DOCX、ODT、EPUB、HTML/XHTML/XML、TXT、MD、CSV、TSV、JSON、RTF 等常用格式。</p>
          <div className="format-chips"><span>PDF</span><span>Word</span><span>PPT</span><span>EPUB</span><span>ODT</span><span>HTML</span><span>CSV / JSON</span><span>TXT / MD</span></div>
          <button className="btn primary" onClick={() => inputRef.current?.click()} disabled={busy}>选择文件</button>
          {busy && <small className="busy-text">正在解析文件…</small>}
          {error && <div className="error-box">{error}</div>}
        </section>
        <section className="import-options">
          <div className="option-row"><span>生成题量</span><div>{[5, 10, 15, 20].map((value) => <button key={value} className={count === value ? 'active' : ''} onClick={() => setCount(value)}>{value}</button>)}</div></div>
          <button className={`blindbox-toggle ${useAI ? 'on' : ''}`} onClick={() => setUseAI(!useAI)}>
            <span className="toggle"><i /></span>
            <span><strong>使用大模型增强出题</strong><small>{aiConfig.enabled ? '已配置 API；失败时自动回退本地规则' : '当前未配置 API，仍可用本地挖空'}</small></span>
          </button>
          <button className="btn primary block" onClick={() => void generate()} disabled={!doc || busy}>生成挖空题（目标 {count} 题）</button>
          {note && <div className="note-box">{note}</div>}
        </section>
      </div>
      {doc && (
        <section className="parsed-panel">
          <div className="parsed-head"><div><span className="kicker">PARSED MATERIAL</span><h2>{doc.fileName}</h2></div><span>{doc.sections.length} 个{ doc.kind === 'pptx' ? '页面' : '段落'} · {doc.rawLength} 字</span></div>
          <div className="parsed-preview">
            {doc.sections.slice(0, 4).map((section) => <div key={section.ref}><span>{section.ref}</span><p>{section.text.slice(0, 180)}{section.text.length > 180 ? '…' : ''}</p></div>)}
          </div>
          {(questions.length > 0 || cards.length > 0) && (
            <div className="generated-outputs">
              {questions.length > 0 && (
                <div className="generated-strip">
                  <span><Icon name="check" size={17} /> 目标 {count} 题 · 已生成 {questions.length} 道原文挖空题</span>
                  <button className="btn primary" onClick={() => onStart(questions)}>开始练习 <Icon name="arrow" size={16} /></button>
                </div>
              )}
              {cards.length > 0 && (
                <div className="generated-strip generated-strip--cards">
                  <span><Icon name="book" size={17} /> 已整理 {cards.length} 张知识卡，保留文件名与页码/段落</span>
                  <button className="btn secondary" onClick={() => onStartCards(cards)}>学习知识卡 <Icon name="arrow" size={16} /></button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function formatClock(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function QuizPage({
  session,
  favorites,
  onToggleFavorite,
  onAnswer,
  onPrevious,
  onNext,
  onNavigate,
  onSubmit,
  onExit,
}: {
  session: Session;
  favorites: Set<string>;
  onToggleFavorite: (id: string) => void;
  onAnswer: (record: AnswerRecord) => void;
  onPrevious: () => void;
  onNext: () => void;
  onNavigate: (index: number) => void;
  onSubmit: () => void;
  onExit: () => void;
}) {
  const question = session.questions[session.index];
  const [selected, setSelected] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [startedAt, setStartedAt] = useState(Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [answerSheetOpen, setAnswerSheetOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [note, setNote] = useState(() => loadQuestionNote(question.id));
  const answer = session.answers.find((item) => item.questionId === question.id);
  const answered = Boolean(answer);
  const isLast = session.index === session.questions.length - 1;
  const progress = ((session.index + 1) / session.questions.length) * 100;
  const unanswered = session.questions.length - session.answers.length;
  const isFavorite = favorites.has(question.id);
  const quizKind = session.source === 'mock' ? '综合模拟' : session.title.includes('图表判读') ? '图表判读' : session.title.includes('题库搜索') ? '题库搜索' : session.source === 'wrongbook' ? '错题本' : session.source === 'favorites' ? '收藏夹练习' : session.category === 'knowledge' ? '知识练习' : '外业操作盲盒';

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - session.startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [session.startedAt]);

  useEffect(() => {
    setSelected(answer?.selected ?? null);
    setText(answer?.text ?? '');
    setStartedAt(Date.now());
    setAnalysisOpen(false);
    setAnswerSheetOpen(false);
    setNote(loadQuestionNote(question.id));
  }, [question.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (event.key === 'Escape') {
        setAnswerSheetOpen(false);
        setSubmitOpen(false);
        return;
      }
      if (typing) return;
      if (event.key === 'ArrowLeft' && session.index > 0) { onPrevious(); return; }
      if (event.key === 'ArrowRight') { if (isLast) setSubmitOpen(true); else onNext(); return; }
      if (question.type === 'cloze' || answered) return;
      const key = event.key.toUpperCase();
      const index = key >= '1' && key <= '4' ? Number(key) - 1 : ['A', 'B', 'C', 'D'].indexOf(key);
      if (index >= 0 && index < (question.options?.length ?? 0)) submitChoice(index);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answered, isLast, onNext, onPrevious, question.id, question.options, question.type, session.index]);

  const submitChoice = (index: number) => {
    if (answered) return;
    setSelected(index);
    setAnalysisOpen(false);
    onAnswer({ questionId: question.id, selected: index, correct: index === question.answer, seconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)) });
  };

  const submitCloze = () => {
    if (answered || !text.trim()) return;
    setAnalysisOpen(false);
    onAnswer({ questionId: question.id, text, correct: isClozeCorrect(question, text), seconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)) });
  };

  const handleNext = () => {
    if (isLast) setSubmitOpen(true);
    else onNext();
  };

  return (
    <div className="quiz-shell">
      <header className="quiz-topbar">
        <button className="qb-back" onClick={onExit}><Icon name="left" size={18} /> 返回</button>
        <div className="qb-title">
          <strong>{quizKind}</strong>
          <small>{question.topic}</small>
        </div>
        <div className="qb-meta">
          <span className="qb-timer"><Icon name="clock" size={15} /> {formatClock(elapsed)}</span>
          <span className="qb-count">{session.index + 1}/{session.questions.length}</span>
          <button className="qb-sheet-btn" onClick={() => setAnswerSheetOpen(true)}><Icon name="grid" size={16} /> 答题卡</button>
        </div>
      </header>
      <div className="progress-bar"><i style={{ width: `${progress}%` }} /></div>

      <div className="quiz-workspace">
        <aside className="quiz-rail">
          <div className="rail-progress-card"><span>本次练习</span><strong>{session.index + 1}<small> / {session.questions.length}</small></strong><div className="rail-progress"><i style={{ width: `${progress}%` }} /></div></div>
          <button className="rail-sheet-btn" onClick={() => setAnswerSheetOpen(true)}><Icon name="grid" size={17} /> 打开答题卡</button>
          <div className="rail-question-grid">
            {session.questions.map((item, index) => {
              const record = session.answers.find((entry) => entry.questionId === item.id);
              const classes = [index === session.index ? "is-current" : "", record ? (record.correct ? "is-correct" : "is-wrong") : ""].filter(Boolean).join(" ");
              return <button key={item.id} className={classes} onClick={() => onNavigate(index)}>{index + 1}{favorites.has(item.id) && <span>★</span>}</button>;
            })}
          </div>
          <div className="rail-foot"><span>已答 {session.answers.length} / {session.questions.length}</span><button onClick={() => setSubmitOpen(true)}>交卷</button></div>
        </aside>
        <main className="quiz-main">
        <section className="question-card">
          <div className="question-meta">
            <span className={`badge domain-${question.domain}`}>{DOMAIN_LABELS[question.domain]}</span>
            <span className="badge">{question.topic}</span>
            <Difficulty value={question.difficulty} />
            {question.imported && <span className="badge badge-imported">原文挖空</span>}
            {session.source === 'blindbox' && <span className="badge badge-blind">盲盒</span>}
            {session.source === 'wrongbook' && <span className="badge badge-wrongbook">错题本</span>}
            {session.source === 'favorites' && <span className="badge badge-favorite">收藏夹</span>}
            {session.source === 'mock' && <span className="badge badge-mock">综合模拟</span>}
          </div>
          {question.caseData && question.caseData.length > 0 && (
            <div className="case-panel">
              <div className="case-head"><span><Icon name="chart" size={15} /> 现场读数 / 班报</span><small>先读数据，再判断</small></div>
              <div className="case-lines">
                {question.caseData.map((line, index) => <div className="case-line" key={`${line}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><code>{line}</code></div>)}
              </div>
            </div>
          )}
          {question.figure && <QuestionFigure kind={question.figure} caption={question.figureCaption} />}
          <h1 className="question-stem">{question.stem}</h1>
          {question.type !== 'cloze' ? (
            <div className="options" role="listbox" aria-label="选项">
              {(question.options ?? []).map((option, index) => {
                const isCorrect = answered && index === question.answer;
                const isWrong = answered && index === (answer?.selected ?? selected) && index !== question.answer;
                const isSelected = !answered && index === selected;
                return (
                  <button
                    key={`${question.id}-${index}`}
                    className={`option ${isSelected ? 'option--selected' : ''} ${isCorrect ? 'option--correct' : ''} ${isWrong ? 'option--wrong' : ''} ${answered ? 'option--disabled' : ''}`}
                    onClick={() => submitChoice(index)}
                    disabled={answered}
                    role="option"
                    aria-selected={isCorrect || isWrong || isSelected}
                  >
                    <span className="option-key">{String.fromCharCode(65 + index)}</span>
                    <span className="option-text">{option}</span>
                    {(isCorrect || isWrong) && <span className="option-state">{isCorrect ? '正确' : '错误'}</span>}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="cloze-box">
              <label htmlFor="cloze-answer">填空答案</label>
              <div className="cloze-row">
                <input id="cloze-answer" value={text} onChange={(event) => setText(event.target.value)} placeholder="输入原文中的关键词" disabled={answered} onKeyDown={(event) => { if (event.key === 'Enter') submitCloze(); }} />
                <button className="btn btn-primary" onClick={submitCloze} disabled={answered || !text.trim()}>提交</button>
              </div>
              {answered && <div className={`cloze-result ${answer?.correct ? 'is-correct' : 'is-wrong'}`}>你的答案：{answer?.text || '（空）'} · 正确答案：{question.answerText?.join(' / ')}</div>}
            </div>
          )}
          {answered && (
            <>
              <div className={`answer-feedback ${answer?.correct ? 'is-correct' : 'is-wrong'}`}>
                <span className="feedback-icon"><Icon name={answer?.correct ? 'check' : 'x'} size={17} /></span>
                <strong>{answer?.correct ? '回答正确' : '回答错误'}</strong>
                <span>{answer?.correct ? '已记录本题成绩' : '建议展开解析核对依据'}</span>
              </div>
              <button className="analysis-toggle" onClick={() => setAnalysisOpen(!analysisOpen)} aria-expanded={analysisOpen}>
                <span><Icon name="book" size={16} /> 解析与原文出处</span>
                <span>{analysisOpen ? '收起' : '展开'}</span>
              </button>
              {analysisOpen && (
                <div className="analysis-panel">
                  <p>{question.explanation}</p>
                  {(question.source || question.sourceQuote) && (
                    <div className="source-box">
                      <span className="source-label">来源 · {question.source ?? '题库'}</span>
                      {question.sourceQuote && <blockquote>{question.sourceQuote}</blockquote>}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
        </main>
        <aside className="quiz-support">
          <section className="support-card"><span className="page-kicker">KNOWLEDGE LINK</span><h3>关联知识点</h3><div className="support-tags">{question.tags.map((tag) => <span className="badge" key={tag}>{tag}</span>)}</div><p>所属领域：{DOMAIN_LABELS[question.domain]}</p></section>
          <section className="support-card"><span className="page-kicker">STUDY HINT</span><h3>判读提示</h3><p>{question.figure ? "先读图例和坐标轴，再定位异常或结构，最后结合题目条件排除不可能的选项。" : question.caseData ? "先按顺序阅读仪表读数、班报和环境状态，再从异常现象反推检查步骤。" : "先判断题目考查的概念边界，再比较选项中的绝对化表述。"}</p></section>
          <section className="support-card support-note"><span className="page-kicker">MY NOTE</span><h3>我的笔记</h3><textarea value={note} onChange={(event) => { setNote(event.target.value); saveQuestionNote(question.id, event.target.value); }} placeholder="记录疑问、公式或复习提醒……" aria-label="本题笔记" /><small>笔记自动保存在当前浏览器</small></section>
          <section className="support-card support-source"><span className="page-kicker">SOURCE</span><h3>资料来源</h3><p>{question.source ?? "GeoLearn 内置题库"}</p></section>
        </aside>
      </div>

      <div className="bottom-bar">
        <div className="bottom-side">
          <button className={`bottom-icon-btn ${isFavorite ? 'is-favorite' : ''}`} onClick={() => onToggleFavorite(question.id)} aria-pressed={isFavorite} title="收藏本题">
            <Icon name="star" size={18} /> <span>{isFavorite ? '已收藏' : '收藏'}</span>
          </button>
          <button className="btn btn-secondary" onClick={onPrevious} disabled={session.index === 0}><Icon name="left" size={16} /> 上一题</button>
        </div>
        <div className="bottom-side">
          <button className="bottom-icon-btn sheet-only-mobile" onClick={() => setAnswerSheetOpen(true)}><Icon name="grid" size={17} /> 答题卡</button>
          <button className="btn btn-primary" onClick={handleNext}>{isLast ? '交卷' : '下一题'} <Icon name="arrow" size={16} /></button>
        </div>
      </div>

      {answerSheetOpen && (
        <div className="sheet-backdrop" onClick={() => setAnswerSheetOpen(false)}>
          <aside className="answer-sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="答题卡">
            <div className="sheet-head"><div><strong>答题卡</strong><small>点击题号跳到对应题目</small></div><button className="icon-close" onClick={() => setAnswerSheetOpen(false)}><Icon name="x" size={18} /></button></div>
            <div className="sheet-legend"><span><i className="dot current" />当前</span><span><i className="dot answered" />已答</span><span><i className="dot correct" />正确</span><span><i className="dot wrong" />错误</span><span><i className="dot favorite" />收藏</span></div>
            <div className="answer-grid">
              {session.questions.map((item, index) => {
                const record = session.answers.find((entry) => entry.questionId === item.id);
                const classes = ['answer-cell'];
                if (record) classes.push(record.correct ? 'is-correct' : 'is-wrong');
                if (index === session.index) classes.push('is-current');
                return (
                  <button key={item.id} className={classes.join(' ')} onClick={() => { onNavigate(index); setAnswerSheetOpen(false); }} aria-label={`第 ${index + 1} 题${record ? record.correct ? '，正确' : '，错误' : '，未答'}`}>
                    {index + 1}
                    {favorites.has(item.id) && <span className="cell-star">★</span>}
                  </button>
                );
              })}
            </div>
            <div className="sheet-foot">
              <span>已答 {session.answers.length} / {session.questions.length}{unanswered ? ` · 未答 ${unanswered}` : ' · 全部完成'}</span>
              <button className="btn btn-primary" onClick={() => { setAnswerSheetOpen(false); setSubmitOpen(true); }}>交卷</button>
            </div>
          </aside>
        </div>
      )}

      {submitOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="确认交卷">
          <div className="confirm-modal">
            <div className="confirm-icon"><Icon name="check" size={22} /></div>
            <h2>确认交卷？</h2>
            <p>{unanswered > 0 ? `还有 ${unanswered} 道题未作答，交卷后将按未答计入本次结果。` : '所有题目都已作答，交卷后生成成绩分析。'}</p>
            <div className="confirm-actions"><button className="btn btn-secondary" onClick={() => setSubmitOpen(false)}>继续答题</button><button className="btn btn-primary" onClick={onSubmit}>确认交卷</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultPage({ session, aiConfig, onRetryWrong, onNew, onHome }: { session: Session; aiConfig: AIConfig; onRetryWrong: (questions: Question[]) => void; onNew: () => void; onHome: () => void }) {
  const analysis = useMemo(() => analyzeSession(session), [session]);
  const [advice, setAdvice] = useState<string[]>(() => localStudyAdvice(analysis));
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const wrongQuestions = analysis.wrong.map((item) => item.question);

  const askAI = async () => {
    if (!aiConfig.enabled) {
      setAiNote('当前未启用 AI 配置；下面是本地诊断引擎给出的建议。');
      return;
    }
    setAiBusy(true); setAiNote('');
    try {
      const next = await generateAIAdvice(aiConfig, analysis);
      setAdvice(next);
      setAiNote('本次建议由 AI 基于测验统计生成。');
    } catch (err) {
      setAiNote(`AI 分析失败，保留本地建议：${err instanceof Error ? err.message : '接口异常'}`);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <main className="result-page">
      <div className="result-head">
        <div>
          <span className="kicker">SESSION REVIEW</span>
          <h1>{analysis.accuracy >= 80 ? '这次判断很稳。' : analysis.accuracy >= 60 ? '基本能判断，但还有几处短板。' : '先别急着刷新题，回看错题。'}</h1>
          <p>{session.title} · 已完成 {analysis.total} 题，用时 {formatSeconds(analysis.seconds)}</p>
        </div>
        <div className={`score-ring ${analysis.accuracy >= 80 ? 'is-good' : analysis.accuracy >= 60 ? 'is-warn' : 'is-bad'}`}><div><strong>{analysis.accuracy}</strong><span>%</span><small>总正确率</small></div></div>
      </div>
      <div className="result-kpis">
        <div><span>答对</span><strong>{analysis.correct}</strong><small>/ {analysis.total} 题</small></div>
        <div><span>薄弱领域</span><strong>{analysis.byDomain.filter((row) => row.accuracy < 75).length}</strong><small>个</small></div>
        <div><span>薄弱标签</span><strong>{analysis.weakTags.length}</strong><small>个</small></div>
        <div><span>错题</span><strong>{analysis.wrong.length}</strong><small>道</small></div>
      </div>
      <div className="result-grid">
        <section className="result-main">
          <div className="result-card">
            <div className="result-card-head"><div><span className="kicker">WEAKNESS MAP</span><h2>领域正确率</h2></div><span>按正确率从低到高</span></div>
            <div className="domain-bars">
              {analysis.byDomain.map((row) => (
                <div className="domain-bar" key={row.key}>
                  <span>{row.label}</span>
                  <div><i className={row.accuracy < 60 ? 'bad' : row.accuracy < 80 ? 'warn' : 'good'} style={{ width: `${row.accuracy}%` }} /></div>
                  <strong>{row.accuracy}%</strong><small>{row.correct}/{row.total}</small>
                </div>
              ))}
              {!analysis.byDomain.length && <p className="empty-text">还没有作答记录。</p>}
            </div>
          </div>
          <div className="result-card">
            <div className="result-card-head"><div><span className="kicker">PRIORITY TAGS</span><h2>最该补的几个点</h2></div><span>{analysis.weakTags.length ? '正确率低于 75%' : '暂无'}</span></div>
            <div className="weak-tags">
              {analysis.weakTags.map((tag) => <div key={tag.key}><strong>{tag.label}</strong><span>{tag.correct}/{tag.total} · {tag.accuracy}%</span></div>)}
              {!analysis.weakTags.length && <p className="empty-text">本次没有明显薄弱标签，可以换一组随机题复测。</p>}
            </div>
          </div>
          <div className="result-card">
            <div className="result-card-head"><div><span className="kicker">WRONG QUESTIONS</span><h2>错题复盘</h2></div><span>{analysis.wrong.length} 道</span></div>
            <div className="wrong-list">
              {analysis.wrong.map(({ question, answer }) => {
                const correctText = question.type === 'cloze' ? question.answerText?.join(' / ') : question.options?.[question.answer ?? 0];
                const yourText = question.type === 'cloze' ? answer.text : question.options?.[answer.selected ?? -1];
                return (
                  <div className="wrong-item" key={question.id}>
                    <div className="wrong-head"><span>{DOMAIN_LABELS[question.domain]}</span><small>{question.topic}</small></div>
                    <h3>{question.stem}</h3>
                    <div className="wrong-answer-row"><span>你的答案：<b>{yourText || '（未作答）'}</b></span><span>正确答案：<strong>{correctText}</strong></span></div>
                    <p>{question.explanation}</p>
                    {(question.source || question.sourceQuote) && <div className="source-inline"><span>来源：{question.source ?? '题库'}</span>{question.sourceQuote && <small>“{question.sourceQuote}”</small>}</div>}
                  </div>
                );
              })}
              {!analysis.wrong.length && <p className="empty-text">全对，没有错题。</p>}
            </div>
          </div>
        </section>
        <aside className="result-side">
          <div className="result-card advice-card">
            <div className="result-card-head"><div><span className="kicker">NEXT STEP</span><h2>学情建议</h2></div><button className="text-btn" onClick={() => void askAI()} disabled={aiBusy}>{aiBusy ? '分析中…' : 'AI 细化'}</button></div>
            <ol className="advice-list">{advice.map((item, index) => <li key={`${item}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span>{item}</li>)}</ol>
            {aiNote && <div className="note-box">{aiNote}</div>}
          </div>
          <div className="result-actions">
            {wrongQuestions.length > 0 && <button className="btn primary block" onClick={() => onRetryWrong(wrongQuestions)}>只练本次错题 <Icon name="refresh" size={16} /></button>}
            <button className="btn ghost block" onClick={onNew}>换一组题</button>
            <button className="btn ghost block" onClick={onHome}>回到首页</button>
          </div>
        </aside>
      </div>
    </main>
  );
}

function SettingsModal({ config, onClose, onSave }: { config: AIConfig; onClose: () => void; onSave: (config: AIConfig) => void }) {
  const [draft, setDraft] = useState(config);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="AI 设置">
      <div className="settings-modal">
        <div className="settings-head"><div><span className="kicker">AI SETTINGS</span><h2>大模型接口</h2><p>可选。不配置时，题库、导入挖空和本地学情分析都能正常使用。</p></div><button className="icon-close" onClick={onClose}><Icon name="x" /></button></div>
        <button className={`blindbox-toggle ${draft.enabled ? 'on' : ''}`} onClick={() => setDraft({ ...draft, enabled: !draft.enabled })}>
          <span className="toggle"><i /></span><span><strong>启用大模型增强</strong><small>用于导入出题和学情建议；失败自动回退本地</small></span>
        </button>
        <label>接口地址<input value={draft.baseUrl} onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })} placeholder="https://api.deepseek.com/v1" /></label>
        <label>模型名<input value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} placeholder="deepseek-chat" /></label>
        <label>API Key<input type="password" value={draft.apiKey} onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })} placeholder="sk-..." /></label>
        <div className="settings-note"><Icon name="spark" size={16} /> 浏览器直接请求需要接口允许跨域；若学校平台不允许，可先用本地模式。API Key 只保存在本机 localStorage。</div>
        <div className="settings-actions"><button className="btn ghost" onClick={onClose}>取消</button><button className="btn primary" onClick={() => onSave(draft)}>保存设置</button></div>
      </div>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<View>('home');
  const [category, setCategory] = useState<Category>('knowledge');
  const [domain, setDomain] = useState<Domain | 'all'>('all');
  const [count, setCount] = useState(8);
  const [blindbox, setBlindbox] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set(loadFavorites()));
  const [wrongBook, setWrongBook] = useState<WrongBookEntry[]>(() => loadWrongBook());
  const [cardProgress, setCardProgress] = useState<CardProgressMap>(() => loadCardProgress());
  const [cardSession, setCardSession] = useState<CardSession | null>(null);
  const [aiConfig, setAIConfig] = useState<AIConfig>(() => loadAIConfig());
  const [showSettings, setShowSettings] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const openCategory = (next: Category) => {
    setCategory(next);
    setDomain('all');
    setCount(8);
    setBlindbox(next === 'operation');
    setView('setup');
  };

  const openDomainPractice = (nextDomain: Domain) => {
    setCategory('knowledge');
    setDomain(nextDomain);
    setCount(8);
    setBlindbox(false);
    setView('setup');
  };

  const navigateSidebar = (action: SidebarAction) => {
    setSidebarOpen(false);
    if (action === 'settings') { setShowSettings(true); return; }
    if (action === 'setup') { openCategory('knowledge'); return; }
    setView(action);
  };

  const startBank = (overrides?: { category?: Category; domain?: Domain | 'all'; count?: number; blindbox?: boolean }) => {
    const nextCategory = overrides?.category ?? category;
    const nextDomain = overrides?.domain ?? domain;
    const nextCount = overrides?.count ?? count;
    const nextBlindbox = overrides?.blindbox ?? blindbox;
    const questions = pickQuestions(nextCategory, nextDomain, nextCount, nextBlindbox).map(shuffleQuestionOptions);
    if (!questions.length) return;
    const domainLabel = nextDomain === 'all' ? '综合' : DOMAIN_LABELS[nextDomain];
    const title = nextCategory === 'operation'
      ? nextBlindbox ? '外业操作盲盒' : `${domainLabel} · 操作案例`
      : `${domainLabel} · 知识练习`;
    setSession({
      id: uid(),
      category: nextCategory,
      domain: nextDomain,
      source: nextBlindbox && nextCategory === 'operation' ? 'blindbox' : 'bank',
      questions,
      answers: [],
      index: 0,
      startedAt: Date.now(),
      title,
    });
    setView('quiz');
  };

  const startQuestionSet = (questions: Question[], title: string, nextCategory: Category, source: Session['source'] = 'bank') => {
    if (!questions.length) return;
    setSession({
      id: uid(source),
      category: nextCategory,
      domain: 'all',
      source,
      questions: questions.map(shuffleQuestionOptions),
      answers: [],
      index: 0,
      startedAt: Date.now(),
      title,
    });
    setView('quiz');
  };

  const favoriteQuestions = useMemo(
    () => [...KNOWLEDGE_QUESTIONS, ...OPERATION_QUESTIONS].filter((question) => favorites.has(question.id)),
    [favorites],
  );

  const visualQuestions = useMemo(() => [...KNOWLEDGE_QUESTIONS, ...OPERATION_QUESTIONS].filter((question) => Boolean(question.figure)), []);

  const startMock = (count: number) => {
    const knowledgeCount = Math.ceil(count * 0.65);
    const operationCount = Math.max(0, count - knowledgeCount);
    const questions = [
      ...pickQuestions('knowledge', 'all', knowledgeCount),
      ...pickQuestions('operation', 'all', operationCount),
    ];
    startQuestionSet(shuffle(questions), `综合模拟 · ${count} 题`, 'knowledge', 'mock');
  };

  const startImported = (questions: Question[]) => {
    setSession({
      id: uid('import'),
      category: 'knowledge',
      domain: 'all',
      source: 'import',
      questions: questions.map(shuffleQuestionOptions),
      answers: [],
      index: 0,
      startedAt: Date.now(),
      title: `原文挖空 · ${questions.length} 题`,
    });
    setView('quiz');
  };

  const startWrong = (questions: Question[]) => {
    if (!session || !questions.length) return;
    setSession({
      id: uid('wrong'),
      category: session.category,
      domain: 'all',
      source: 'wrongbook',
      questions: questions.map(shuffleQuestionOptions),
      answers: [],
      index: 0,
      startedAt: Date.now(),
      title: `错题重练 · ${questions.length} 题`,
    });
    setView('quiz');
  };

  const recordWrong = (question: Question) => {
    setWrongBook((prev) => {
      const existing = prev.find((entry) => entry.question.id === question.id);
      const next = existing
        ? prev.map((entry) => entry.question.id === question.id ? { ...entry, question, wrongCount: entry.wrongCount + 1, lastWrongAt: Date.now(), nextReviewAt: Date.now() } : entry)
        : [{ question, wrongCount: 1, lastWrongAt: Date.now(), nextReviewAt: Date.now() }, ...prev];
      saveWrongBook(next);
      return next;
    });
  };

  const removeWrong = (id: string) => {
    setWrongBook((prev) => {
      const next = prev.filter((entry) => entry.question.id !== id);
      saveWrongBook(next);
      return next;
    });
  };

  const clearWrongBook = () => {
    setWrongBook([]);
    saveWrongBook([]);
  };

  const startWrongBook = (entries: WrongBookEntry[] = wrongBook) => {
    if (!entries.length) return;
    const questions = entries.map((entry) => entry.question);
    setSession({
      id: uid('wrongbook'),
      category: questions.every((question) => question.category === 'operation') ? 'operation' : 'knowledge',
      domain: 'all',
      source: 'wrongbook',
      questions: questions.map(shuffleQuestionOptions),
      answers: [],
      index: 0,
      startedAt: Date.now(),
      title: `错题本 · ${questions.length} 题`,
    });
    setView('quiz');
  };

  const handleAnswer = (record: AnswerRecord) => {
    const question = session?.questions.find((item) => item.id === record.questionId);
    if (question && !record.correct) recordWrong(question);
    if (question && record.correct && session?.source === 'wrongbook') removeWrong(question.id);
    setSession((prev) => {
      if (!prev) return prev;
      const answers = [...prev.answers.filter((answer) => answer.questionId !== record.questionId), record];
      return { ...prev, answers };
    });
  };

  const handlePrevious = () => {
    setSession((prev) => prev ? { ...prev, index: Math.max(0, prev.index - 1) } : prev);
  };

  const handleNext = () => {
    setSession((prev) => prev && prev.index < prev.questions.length - 1 ? { ...prev, index: prev.index + 1 } : prev);
  };

  const handleNavigate = (index: number) => {
    setSession((prev) => prev ? { ...prev, index: Math.max(0, Math.min(prev.questions.length - 1, index)) } : prev);
  };

  const startCards = (cards: KnowledgeCard[], title: string) => {
    if (!cards.length) return;
    setCardSession({ cards, index: 0, title, results: {}, startedAt: Date.now() });
    setView('cards');
  };

  const markCard = (result: CardResult) => {
    if (!cardSession) return;
    const card = cardSession.cards[cardSession.index];
    if (!card) return;
    setCardProgress((prev) => applyCardResult(prev, card.id, result));
    setCardSession({ ...cardSession, index: cardSession.index + 1, results: { ...cardSession.results, [card.id]: result } });
  };

  const handleSubmit = () => {
    if (!session) return;
    const analysis = analyzeSession(session);
    const entry: HistoryEntry = {
      at: Date.now(),
      accuracy: analysis.accuracy,
      total: analysis.total,
      correct: analysis.correct,
      seconds: analysis.seconds,
      wrongCount: analysis.wrong.length,
      category: session.category,
      title: session.title,
    };
    const nextHistory = [entry, ...history].slice(0, 30);
    setHistory(nextHistory);
    saveHistory(nextHistory);
    setView('result');
  };

  const toggleFavorite = (questionId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      saveFavorites(Array.from(next));
      return next;
    });
  };

  const handleSaveSettings = (next: AIConfig) => {
    setAIConfig(next);
    saveAIConfig(next);
    setShowSettings(false);
  };

  let content: ReactNode;
  if (view === 'library') {
    content = <LibraryPage favoriteCount={favoriteQuestions.length} onOpenSetup={(nextCategory, nextDomain) => { setCategory(nextCategory); setDomain(nextDomain); setCount(8); setBlindbox(false); setView('setup'); }} onQuickStart={(nextCategory, nextDomain) => startBank({ category: nextCategory, domain: nextDomain, count: 10, blindbox: false })} onStartSearch={(questions, title, nextCategory) => startQuestionSet(questions, title, nextCategory, 'bank')} onFavorites={() => setView('favorites')} onBack={() => setView('home')} />;
  } else if (view === 'favorites') {
    content = <FavoritesPage questions={favoriteQuestions} onStart={(questions) => startQuestionSet(questions, `收藏夹 · ${questions.length} 题`, questions.every((question) => question.category === 'operation') ? 'operation' : 'knowledge', 'favorites')} onRemove={toggleFavorite} onBack={() => setView('library')} />;
  } else if (view === 'graph') {
    content = <KnowledgeGraphPage onPractice={openDomainPractice} onBack={() => setView('home')} />;
  } else if (view === 'formulas') {
    content = <FormulaToolboxPage onBack={() => setView('home')} />;
  } else if (view === 'visual') {
    content = <VisualPracticePage questions={visualQuestions} onStart={(questions) => startQuestionSet(questions, `图表判读 · ${questions.length} 题`, 'knowledge', 'bank')} onBack={() => setView('home')} />;
  } else if (view === 'mock') {
    content = <MockExamPage onStart={startMock} onBack={() => setView('home')} />;
  } else if (view === 'setup') {
    content = <SetupPage category={category} domain={domain} count={count} blindbox={blindbox} onDomain={setDomain} onCount={setCount} onBlindbox={setBlindbox} onBack={() => setView('home')} onStart={() => startBank()} onImport={() => setView('import')} />;
  } else if (view === 'import') {
    content = <ImportPage aiConfig={aiConfig} onStart={startImported} onStartCards={(cards) => startCards(cards, '导入资料 · 知识卡')} onBack={() => setView('setup')} />;
  } else if (view === 'quiz' && session) {
    content = <QuizPage session={session} favorites={favorites} onToggleFavorite={toggleFavorite} onAnswer={handleAnswer} onPrevious={handlePrevious} onNext={handleNext} onNavigate={handleNavigate} onSubmit={handleSubmit} onExit={() => setView('home')} />;
  } else if (view === 'result' && session) {
    content = <ResultPage session={session} aiConfig={aiConfig} onRetryWrong={startWrong} onNew={() => { setCategory(session.category); setView('setup'); }} onHome={() => setView('home')} />;
  } else if (view === 'history') {
    content = <DashboardPage history={history} cardProgress={cardProgress} wrongBook={wrongBook} onLearn={() => setView('learn')} onBack={() => setView('home')} />;
  } else if (view === 'learn') {
    content = <LearnCenterPage cardProgress={cardProgress} wrongBook={wrongBook} onStartCards={startCards} onStartWrong={(entries) => startWrongBook(entries)} onDashboard={() => setView('history')} onImport={() => setView('import')} onBack={() => setView('home')} />;
  } else if (view === 'cards' && cardSession) {
    content = <CardStudyPage session={cardSession} onMark={markCard} onExit={() => setView('learn')} onRestart={() => startCards(cardSession.cards, cardSession.title)} />;
  } else if (view === 'wrongbook') {
    content = <WrongBookPage entries={wrongBook} onStart={() => startWrongBook()} onRemove={removeWrong} onClear={clearWrongBook} onBack={() => setView('home')} />;
  } else {
    content = <Home history={history} cardProgress={cardProgress} wrongBook={wrongBook} onStart={openCategory} onImport={() => setView('import')} onBlindbox={() => startBank({ category: 'operation', domain: 'all', count: 8, blindbox: true })} onLearn={() => setView('learn')} onLibrary={() => setView('library')} onPractice={() => openCategory('knowledge')} onMock={() => setView('mock')} onVisual={() => setView('visual')} onGraph={() => setView('graph')} onFormulas={() => setView('formulas')} onReport={() => setView('history')} />;
  }

  return (
    <div className={`app-shell ${view === 'quiz' ? 'is-quiz' : ''}`}>
      {view !== 'quiz' && <Sidebar view={view} open={sidebarOpen} wrongCount={wrongBook.length} onClose={() => setSidebarOpen(false)} onNavigate={navigateSidebar} onSettings={() => setShowSettings(true)} />}
      <div className="app-content">
        {view !== 'quiz' && <MobileHeader onMenu={() => setSidebarOpen(true)} onHome={() => setView('home')} />}
        {content}
        {view !== 'quiz' && <footer className="app-footer"><span>GeoLearn · 地学学习平台</span><span>知识学习 × 专项练习 × 图表判读 × 学习报告</span><span>本地优先 · AI 可选</span></footer>}
      </div>
      {showSettings && <SettingsModal config={aiConfig} onClose={() => setShowSettings(false)} onSave={handleSaveSettings} />}
    </div>
  );
}
