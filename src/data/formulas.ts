import type { Domain } from './types';

export interface FormulaCard {
  id: string;
  domain: Domain;
  title: string;
  expression: string;
  variables: Array<{ symbol: string; meaning: string; unit: string }>;
  condition: string;
  example: string;
}

export const FORMULAS: FormulaCard[] = [
  {
    id: 'f-gravity-newton', domain: 'gravity', title: '万有引力定律', expression: 'F = G · m₁m₂ / r²',
    variables: [{ symbol: 'F', meaning: '两质点间引力', unit: 'N' }, { symbol: 'G', meaning: '万有引力常数', unit: 'm³·kg⁻¹·s⁻²' }, { symbol: 'r', meaning: '质点间距', unit: 'm' }],
    condition: '适用于质点或球对称质量分布；距离远大于物体尺度。',
    example: '估算地球对地表物体的引力时，可把地球近似为球对称质量分布。',
  },
  {
    id: 'f-freeair', domain: 'gravity', title: '自由空气改正', expression: 'Δg_f ≈ 0.3086 · h',
    variables: [{ symbol: 'Δg_f', meaning: '自由空气改正值', unit: 'mGal' }, { symbol: 'h', meaning: '测点相对基准面的高差', unit: 'm' }],
    condition: '近地表小范围、球近似条件下的常用近似式；高差较大时需使用更严格公式。',
    example: '测点高出基准面 10 m，自由空气改正约为 3.086 mGal。',
  },
  {
    id: 'f-bouguer', domain: 'gravity', title: '布格改正', expression: 'Δg_B ≈ 0.0419 · ρ · h',
    variables: [{ symbol: 'Δg_B', meaning: '布格板改正值', unit: 'mGal' }, { symbol: 'ρ', meaning: '中间层密度', unit: 'g/cm³' }, { symbol: 'h', meaning: '中间层厚度', unit: 'm' }],
    condition: '把中间层近似为无限水平板；复杂地形还需进行地形改正。',
    example: '密度 2.67 g/cm³、厚度 10 m 时，板改正约为 1.12 mGal。',
  },
  {
    id: 'f-magnetic-anomaly', domain: 'magnetic', title: '磁异常', expression: 'ΔT = T_obs − T_normal − T_diurnal',
    variables: [{ symbol: 'ΔT', meaning: '磁异常', unit: 'nT' }, { symbol: 'T_obs', meaning: '实测总场', unit: 'nT' }, { symbol: 'T_normal', meaning: '正常场', unit: 'nT' }, { symbol: 'T_diurnal', meaning: '日变改正量', unit: 'nT' }],
    condition: '需保证观测时间、探头姿态和高度一致；必要时补充其他校正。',
    example: '实测 53 240 nT、正常场 53 190 nT、日变 +4 nT，则异常约 54 nT。',
  },
  {
    id: 'f-apparent-resistivity', domain: 'electrical', title: '视电阻率', expression: 'ρ_a = K · ΔV / I',
    variables: [{ symbol: 'ρ_a', meaning: '视电阻率', unit: 'Ω·m' }, { symbol: 'K', meaning: '装置系数', unit: 'm' }, { symbol: 'ΔV', meaning: '测量电位差', unit: 'mV 或 V' }, { symbol: 'I', meaning: '供电电流', unit: 'mA 或 A' }],
    condition: 'K、ΔV、I 必须使用一致单位制；装置几何必须与设计一致。',
    example: 'K=20 m、ΔV=100 mV、I=50 mA 时，ρ_a=40 Ω·m。',
  },
  {
    id: 'f-skin-depth', domain: 'electromagnetic', title: '电磁趋肤深度', expression: 'δ ≈ 503 · √(ρ / f)',
    variables: [{ symbol: 'δ', meaning: '趋肤深度', unit: 'm' }, { symbol: 'ρ', meaning: '介质电阻率', unit: 'Ω·m' }, { symbol: 'f', meaning: '频率', unit: 'Hz' }],
    condition: '准静态、均匀大地近似；用于判断量级，不代表精确探测深度。',
    example: 'ρ=100 Ω·m、f=100 Hz 时，δ 约 503 m。',
  },
  {
    id: 'f-gpr-depth', domain: 'electromagnetic', title: '探地雷达深度换算', expression: 'd = v · t / 2',
    variables: [{ symbol: 'd', meaning: '目标深度', unit: 'm' }, { symbol: 'v', meaning: '介质中电磁波速度', unit: 'm/ns' }, { symbol: 't', meaning: '双程走时', unit: 'ns' }],
    condition: '目标反射清晰且速度标定可靠；复杂介质需使用速度分析。',
    example: 'v=0.1 m/ns、双程走时 40 ns，则深度约 2 m。',
  },
  {
    id: 'f-p-wave', domain: 'seismic', title: '纵波速度', expression: 'V_p = √((K + 4μ/3) / ρ)',
    variables: [{ symbol: 'V_p', meaning: '纵波速度', unit: 'm/s' }, { symbol: 'K', meaning: '体积模量', unit: 'Pa' }, { symbol: 'μ', meaning: '剪切模量', unit: 'Pa' }, { symbol: 'ρ', meaning: '密度', unit: 'kg/m³' }],
    condition: '各向同性弹性介质；实际岩石常表现各向异性与频散。',
    example: '岩石越致密、弹性模量越高，V_p 通常越大。',
  },
  {
    id: 'f-reflection', domain: 'seismic', title: '垂直反射系数', expression: 'R = (Z₂ − Z₁) / (Z₂ + Z₁),  Z = ρV',
    variables: [{ symbol: 'R', meaning: '反射系数', unit: '无量纲' }, { symbol: 'Z', meaning: '声阻抗', unit: 'kg·m⁻²·s⁻¹' }, { symbol: 'ρ', meaning: '密度', unit: 'kg/m³' }, { symbol: 'V', meaning: '波速', unit: 'm/s' }],
    condition: '垂直入射、界面两侧均匀各向同性介质的简化情形。',
    example: 'Z₂ 远大于 Z₁ 时，R 接近 +1，形成强反射。',
  },
  {
    id: 'f-nmo', domain: 'seismic', title: '动校正近似', expression: 'Δt ≈ x² / (2V²t₀)',
    variables: [{ symbol: 'Δt', meaning: '炮检距引起的时差', unit: 's' }, { symbol: 'x', meaning: '炮检距', unit: 'm' }, { symbol: 'V', meaning: '动校正速度', unit: 'm/s' }, { symbol: 't₀', meaning: '零炮检距双程时', unit: 's' }],
    condition: '水平层状介质、炮检距相对深度较小时常用。',
    example: '速度估计偏低会导致动校正过量，同相轴向上弯曲。',
  },
  {
    id: 'f-density-porosity', domain: 'petrophysics', title: '密度测井孔隙度', expression: 'φ = (ρ_ma − ρ_b) / (ρ_ma − ρ_f)',
    variables: [{ symbol: 'φ', meaning: '孔隙度', unit: '小数或 %' }, { symbol: 'ρ_ma', meaning: '骨架密度', unit: 'g/cm³' }, { symbol: 'ρ_b', meaning: '体积密度', unit: 'g/cm³' }, { symbol: 'ρ_f', meaning: '孔隙流体密度', unit: 'g/cm³' }],
    condition: '需已知或标定骨架和流体密度；泥质、油气会影响解释。',
    example: 'ρ_ma=2.65、ρ_f=1.0、ρ_b=2.30 时，φ≈0.21。',
  },
  {
    id: 'f-archie', domain: 'petrophysics', title: '阿尔奇含水饱和度', expression: 'S_wⁿ = (aR_w) / (φᵐR_t)',
    variables: [{ symbol: 'S_w', meaning: '含水饱和度', unit: '小数' }, { symbol: 'R_w', meaning: '地层水电阻率', unit: 'Ω·m' }, { symbol: 'R_t', meaning: '地层电阻率', unit: 'Ω·m' }, { symbol: 'a,m,n', meaning: '岩石电性参数', unit: '经验参数' }],
    condition: '适用于较洁净砂岩等条件；泥质、导电矿物和复杂孔隙结构需修正。',
    example: '解释前应先用岩心或区域资料标定 a、m、n 和 R_w。',
  },
];