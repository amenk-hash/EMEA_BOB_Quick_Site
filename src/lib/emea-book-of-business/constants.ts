/**
 * EMEA Book of Business — AE roster.
 * Derived from EMEA Enterprise territory assignments (territory_name _A_ territories).
 * Order matches TERRITORY_TO_AE mapping below.
 */
export const EMEA_ACCOUNT_EXECUTIVES = [
  'Nicolas Berg',
  'Melanie Wollnitza',
  'Elise Coquillard',
  'Simon Bennett',
  'Alexandre Saroian',
  'Danielle Salvatore',
  'Anastasia Sfregola',
] as const

export type EmeaAeName = (typeof EMEA_ACCOUNT_EXECUTIVES)[number]

/** Territory name → AE name mapping (EMEA Enterprise _A_ territories only). */
export const TERRITORY_TO_AE: Record<string, EmeaAeName> = {
  EMEA_Enterprise_DACH_All_A_All_01: 'Nicolas Berg',
  EMEA_Enterprise_DACH_All_A_All_02: 'Melanie Wollnitza',
  EMEA_Enterprise_FR_All_A_All_01: 'Elise Coquillard',
  EMEA_Enterprise_North_All_A_All_01: 'Simon Bennett',
  EMEA_Enterprise_North_All_A_All_02: 'Alexandre Saroian',
  EMEA_Enterprise_North_All_A_All_03: 'Danielle Salvatore',
  EMEA_Enterprise_South_All_A_All_01: 'Anastasia Sfregola',
}

/** Chart colors (one per AE, same order as EMEA_ACCOUNT_EXECUTIVES). */
export const AE_CHART_COLORS = [
  '#f97316',
  '#22c55e',
  '#a3e635',
  '#3b82f6',
  '#ec4899',
  '#6366f1',
  '#06b6d4',
] as const

export const CLOSED_LOST_STAGES = ['Closed Lost', 'Disqualified'] as const
