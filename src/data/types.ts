export type Category = 'knowledge' | 'operation';
export type Domain =
  | 'geology'
  | 'earth'
  | 'magnetic'
  | 'electrical'
  | 'electromagnetic'
  | 'gravity'
  | 'seismic'
  | 'petrophysics'
  | 'engineering'
  | 'general'
  | 'data'
  | 'ai';
export type QuestionType = 'single' | 'judge' | 'cloze';
export type QuestionFigure = 'fold' | 'fault' | 'seismic-wave' | 'gravity-profile' | 'magnetic-profile' | 'resistivity-section' | 'radar-profile' | 'well-log' | 'plate-boundary' | 'topographic-contour' | 'seismic-section' | 'pipeline-grid' | 'earthquake-map';

export interface Question {
  id: string;
  category: Category;
  domain: Domain;
  topic: string;
  type: QuestionType;
  difficulty: 1 | 2 | 3;
  stem: string;
  caseData?: string[];
  figure?: QuestionFigure;
  figureCaption?: string;
  options?: string[];
  answer?: number;
  answerText?: string[];
  explanation: string;
  source?: string;
  sourceQuote?: string;
  tags: string[];
  imported?: boolean;
}

export interface AnswerRecord {
  questionId: string;
  selected?: number;
  text?: string;
  correct: boolean;
  seconds: number;
}

export interface Session {
  id: string;
  category: Category;
  domain: Domain | 'all';
  source: 'bank' | 'import' | 'blindbox' | 'wrongbook' | 'favorites' | 'mock';
  questions: Question[];
  answers: AnswerRecord[];
  index: number;
  startedAt: number;
  title: string;
}

export const DOMAIN_LABELS: Record<Domain, string> = {
  geology: '地质学',
  earth: '地球科学概论',
  magnetic: '磁法',
  electrical: '电法',
  electromagnetic: '电磁法',
  gravity: '重力',
  seismic: '地震学与勘探',
  petrophysics: '岩石物理与测井',
  engineering: '工程与环境物探',
  general: '野外规范与安全',
  data: '数据处理与反演',
  ai: 'AI 与科研方法',
};

export const DOMAIN_DESC: Record<Domain, string> = {
  geology: '岩石、地层、构造、矿物与地质作用',
  earth: '地球圈层、板块构造、地磁场、重力场与地震波',
  magnetic: '日变站、探头定向、磁异常、磁化率与质量检查',
  electrical: 'AB/MN 接线、接地电阻、视电阻率、激电与采集',
  electromagnetic: '电磁感应、GPR、MT、TEM、CSAMT 与天线选择',
  gravity: '调平、松锁、空程回差、重力改正与仪器漂移',
  seismic: '反射/折射、检波器、排列几何、速度分析与分辨率',
  petrophysics: '孔隙度、渗透率、密度、速度与测井响应',
  engineering: '岩土、管线、空洞、渗漏与城市环境探测',
  general: '班报、原始数据、数据质量、单位与安全规范',
  data: '坐标系、预处理、反演、不确定性、可复现流程',
  ai: '规则引擎、RAG、证据链、人工复核与 AI 使用边界',
};

export interface KnowledgeCard {
  id: string;
  domain: Domain;
  topic: string;
  title: string;
  summary: string;
  points: string[];
  source: string;
  tags: string[];
}