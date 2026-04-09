/**
 * EMEA BoB BigQuery — `shopify-dw.sales.*`
 *
 * **Accounts by AE** — territory ownership (`account_owner` on the Salesforce account).
 * **Pipeline / PBR by AE** — opp ownership (`salesforce_owner_name` on the opportunity).
 *   An AE's pipeline total counts every EMEA opp they own, regardless of whose territory
 *   the account sits in.
 *
 * **Owner matching:** Salesforce/DW often stores umlauts ("Wöllnitza"), extra spaces, or slightly
 * different spelling than our roster. We normalize to a lowercase ASCII key before `CASE`.
 */

/**
 * Resolves _X_ (expansion) territory accounts to whichever of our AEs owns the most
 * open 2026 pipeline on that account. One row per account (top AE by pipeline).
 */
const BQ_X_ACCOUNT_AE_CTE = `
x_account_ae AS (
  SELECT salesforce_account_id, opp_ae
  FROM (
    SELECT
      salesforce_account_id,
      opp_ae,
      ROW_NUMBER() OVER (PARTITION BY salesforce_account_id ORDER BY total_pipeline DESC) AS rn
    FROM (
      SELECT
        sub.salesforce_account_id,
        CASE
          WHEN sub.norm = 'nicolas berg'       THEN 'Nicolas Berg'
          WHEN sub.norm = 'melanie wollnitza'  THEN 'Melanie Wollnitza'
          WHEN sub.norm = 'elise coquillard'   THEN 'Elise Coquillard'
          WHEN sub.norm = 'danielle salvatore' THEN 'Danielle Salvatore'
          WHEN sub.norm = 'simon bennett'      THEN 'Simon Bennett'
          WHEN sub.norm IN ('alexandre saroian','alexandre saroyan') THEN 'Alexandre Saroian'
          WHEN REGEXP_CONTAINS(sub.norm, r'anastasia.*sfregola') THEN 'Anastasia Sfregola'
          ELSE NULL
        END AS opp_ae,
        SUM(COALESCE(sub.amount_usd, 0)) AS total_pipeline
      FROM (
        SELECT
          o.salesforce_account_id,
          o.amount_usd,
          REGEXP_REPLACE(
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(LOWER(TRIM(COALESCE(o.salesforce_owner_name,''))), 'ä','a'), 'ö','o'), 'ü','u'), 'é','e'), 'è','e'), 'ê','e'),
            r'\\s+', ' '
          ) AS norm
        FROM \`shopify-dw.sales.sales_opportunities\` o
        WHERE o.is_closed = FALSE
          AND (o.current_stage_name IS NULL OR o.current_stage_name NOT IN ('Closed Lost','Disqualified'))
          AND EXTRACT(YEAR FROM o.close_date) = 2026
      ) sub
      GROUP BY 1, 2
      HAVING opp_ae IS NOT NULL
    )
  )
  WHERE rn = 1
)`

/**
 * Accounts in EMEA Enterprise territories — filtered by territory_name, not account_owner.
 * _A_ (assigned) territories each map to exactly one AE via CASE on territory_name.
 * _X_ (expansion) territories are included when one of our AEs owns the open pipeline there
 * (attributed to the AE with the highest 2026 open pipeline on that account via x_account_ae).
 */
const BQ_ACCOUNTS_CTE = `
accounts AS (
  -- _A_ territories: each maps to exactly one AE
  SELECT
    sa.account_id,
    sa.name,
    sa.industry,
    sa.account_priority_d2c,
    sa.account_priority_b2b,
    sa.annual_total_revenue_usd,
    sa.updated_at,
    sa.account_type,
    sa.territory_name,
    CASE
      WHEN sa.territory_name = 'EMEA_Enterprise_DACH_All_A_All_01'  THEN 'Nicolas Berg'
      WHEN sa.territory_name = 'EMEA_Enterprise_DACH_All_A_All_02'  THEN 'Melanie Wollnitza'
      WHEN sa.territory_name = 'EMEA_Enterprise_FR_All_A_All_01'    THEN 'Elise Coquillard'
      WHEN sa.territory_name = 'EMEA_Enterprise_North_All_A_All_01' THEN 'Simon Bennett'
      WHEN sa.territory_name = 'EMEA_Enterprise_North_All_A_All_02' THEN 'Alexandre Saroian'
      WHEN sa.territory_name = 'EMEA_Enterprise_North_All_A_All_03' THEN 'Danielle Salvatore'
      WHEN sa.territory_name = 'EMEA_Enterprise_South_All_A_All_01' THEN 'Anastasia Sfregola'
      ELSE NULL
    END AS account_owner
  FROM \`shopify-dw.sales.sales_accounts_v1\` sa
  WHERE sa.record_type = 'Merchant'
    AND sa.territory_region = 'EMEA'
    AND sa.territory_segment = 'Enterprise'
    AND NOT REGEXP_CONTAINS(sa.territory_name, r'_X_')

  UNION ALL

  -- _X_ territories: include only accounts where one of our AEs owns open 2026 pipeline
  SELECT
    sa.account_id,
    sa.name,
    sa.industry,
    sa.account_priority_d2c,
    sa.account_priority_b2b,
    sa.annual_total_revenue_usd,
    sa.updated_at,
    sa.account_type,
    sa.territory_name,
    x.opp_ae AS account_owner
  FROM \`shopify-dw.sales.sales_accounts_v1\` sa
  INNER JOIN x_account_ae x ON x.salesforce_account_id = sa.account_id
  WHERE sa.record_type = 'Merchant'
    AND sa.territory_region = 'EMEA'
    AND sa.territory_segment = 'Enterprise'
    AND REGEXP_CONTAINS(sa.territory_name, r'_X_')
)`

/**
 * Per-account open pipeline — used for the account list view only.
 * Counts all open opps on each territory account regardless of who owns the opp.
 */
const BQ_OPP_SCOPED_CTE = `
opp_scoped AS (
  SELECT
    o.salesforce_account_id,
    o.is_closed,
    o.current_stage_name,
    o.close_date,
    a.account_owner,
    COALESCE(o.amount_usd, 0) AS pipeline_line
  FROM \`shopify-dw.sales.sales_opportunities\` o
  INNER JOIN accounts a ON a.account_id = o.salesforce_account_id AND a.account_owner IS NOT NULL
)`

/**
 * Opportunity owner + SE overlay per account — informational only.
 */
const BQ_OVERLAY_AGG_CTE = `
overlay_agg AS (
  SELECT
    o.salesforce_account_id,
    STRING_AGG(DISTINCT o.salesforce_owner_name ORDER BY o.salesforce_owner_name) AS opp_owners,
    STRING_AGG(DISTINCT IF(tm.team_member_role = 'Solutions Engineer', tm.name, NULL)) AS se_overlay
  FROM \`shopify-dw.sales.sales_opportunities\` o
  LEFT JOIN \`shopify-dw.sales.sales_opportunity_team_members_v1\` tm
    ON tm.opportunity_id = o.opportunity_id
  WHERE
    o.is_closed = FALSE
    AND (o.current_stage_name IS NULL OR o.current_stage_name NOT IN ('Closed Lost', 'Disqualified'))
  GROUP BY 1
)`

/**
 * Per-account PBR — used for the account list view only.
 * Counts all PBR on each territory account regardless of who owns the opp.
 */
const BQ_PBR_AGG_CTE = `
pbr_agg AS (
  SELECT
    o.salesforce_account_id,
    SUM(IF(o.is_closed = FALSE AND (o.current_stage_name IS NULL OR o.current_stage_name NOT IN ('Closed Lost', 'Disqualified')) AND EXTRACT(YEAR FROM o.close_date) = 2026, pr.total_projected_billed_revenue, 0)) AS open_pbr_usd,
    SUM(IF(o.is_closed = TRUE AND o.is_won = TRUE AND EXTRACT(YEAR FROM o.close_date) = 2026, pr.total_projected_billed_revenue, 0)) AS closed_won_pbr_usd
  FROM \`shopify-dw.sales.sales_opportunities\` o
  INNER JOIN \`shopify-dw.sales.sales_opportunity_products_revenue_v1\` pr
    ON pr.opportunity_id = o.opportunity_id
  GROUP BY 1
)`

/**
 * Resolves every EMEA opp to the AE who owns it (salesforce_owner_name → our roster).
 * Used exclusively for the "Pipeline / PBR by AE" charts — attribution is by opp owner,
 * not account territory, so a single AE can own opps across multiple territory accounts.
 */
const BQ_OPP_WITH_AE_CTE = `
opp_with_ae AS (
  SELECT
    opportunity_id,
    salesforce_account_id,
    is_closed,
    is_won,
    current_stage_name,
    close_date,
    pipeline_line,
    CASE
      WHEN opp_owner_norm = 'nicolas berg' THEN 'Nicolas Berg'
      WHEN opp_owner_norm = 'melanie wollnitza' THEN 'Melanie Wollnitza'
      WHEN opp_owner_norm = 'elise coquillard' THEN 'Elise Coquillard'
      WHEN opp_owner_norm = 'danielle salvatore' THEN 'Danielle Salvatore'
      WHEN opp_owner_norm = 'simon bennett' THEN 'Simon Bennett'
      WHEN opp_owner_norm IN ('alexandre saroian', 'alexandre saroyan') THEN 'Alexandre Saroian'
      WHEN REGEXP_CONTAINS(opp_owner_norm, r'anastasia.*sfregola') THEN 'Anastasia Sfregola'
      ELSE NULL
    END AS opp_ae
  FROM (
    SELECT
      o.opportunity_id,
      o.salesforce_account_id,
      o.is_closed,
      o.is_won,
      o.current_stage_name,
      o.close_date,
      REGEXP_REPLACE(
        REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(LOWER(TRIM(COALESCE(o.salesforce_owner_name, ''))), 'ä', 'a'), 'ö', 'o'), 'ü', 'u'), 'é', 'e'), 'è', 'e'), 'ê', 'e'),
        r'\\s+', ' '
      ) AS opp_owner_norm,
      COALESCE(o.amount_usd, 0) AS pipeline_line
    FROM \`shopify-dw.sales.sales_opportunities\` o
  )
),
ae_opp_pipeline AS (
  SELECT
    opp_ae,
    SUM(pipeline_line) AS ae_total_open_pipeline_usd
  FROM opp_with_ae
  WHERE opp_ae IS NOT NULL
    AND is_closed = FALSE
    AND (current_stage_name IS NULL OR current_stage_name NOT IN ('Closed Lost', 'Disqualified'))
    AND EXTRACT(YEAR FROM close_date) = 2026
  GROUP BY 1
),
ae_opp_pbr AS (
  SELECT
    o.opp_ae,
    SUM(IF(o.is_closed = FALSE AND (o.current_stage_name IS NULL OR o.current_stage_name NOT IN ('Closed Lost', 'Disqualified')) AND EXTRACT(YEAR FROM o.close_date) = 2026, pr.total_projected_billed_revenue, 0)) AS ae_total_open_pbr_usd,
    SUM(IF(o.is_closed = TRUE AND o.is_won = TRUE AND EXTRACT(YEAR FROM o.close_date) = 2026, pr.total_projected_billed_revenue, 0)) AS ae_total_won_pbr_usd
  FROM opp_with_ae o
  INNER JOIN \`shopify-dw.sales.sales_opportunity_products_revenue_v1\` pr
    ON pr.opportunity_id = o.opportunity_id
  WHERE o.opp_ae IS NOT NULL
  GROUP BY 1
),
ae_account_pipeline AS (
  SELECT
    opp_ae,
    salesforce_account_id,
    SUM(pipeline_line) AS ae_account_open_pipeline_usd
  FROM opp_with_ae
  WHERE opp_ae IS NOT NULL
    AND is_closed = FALSE
    AND (current_stage_name IS NULL OR current_stage_name NOT IN ('Closed Lost', 'Disqualified'))
    AND EXTRACT(YEAR FROM close_date) = 2026
  GROUP BY 1, 2
),
ae_account_won_pbr AS (
  SELECT
    o.opp_ae,
    o.salesforce_account_id,
    SUM(pr.total_projected_billed_revenue) AS ae_account_won_pbr_usd
  FROM opp_with_ae o
  INNER JOIN \`shopify-dw.sales.sales_opportunity_products_revenue_v1\` pr
    ON pr.opportunity_id = o.opportunity_id
  WHERE o.opp_ae IS NOT NULL
    AND o.is_closed = TRUE
    AND o.is_won = TRUE
    AND EXTRACT(YEAR FROM o.close_date) = 2026
  GROUP BY 1, 2
)`

export const EMEA_BOB_ACCOUNT_SQL = `
WITH ${BQ_X_ACCOUNT_AE_CTE},
${BQ_ACCOUNTS_CTE},
${BQ_OPP_SCOPED_CTE},
${BQ_OVERLAY_AGG_CTE},
${BQ_PBR_AGG_CTE},
${BQ_OPP_WITH_AE_CTE},
-- Industry pipeline: all AE-owned opps globally (not just territory accounts)
opp_industry_pipeline AS (
  SELECT
    COALESCE(sa.industry, 'Other') AS industry,
    SUM(owa.pipeline_line) AS pipeline_usd
  FROM opp_with_ae owa
  LEFT JOIN \`shopify-dw.sales.sales_accounts_v1\` sa ON sa.account_id = owa.salesforce_account_id
  WHERE owa.opp_ae IS NOT NULL
    AND owa.is_closed = FALSE
    AND (owa.current_stage_name IS NULL OR owa.current_stage_name NOT IN ('Closed Lost', 'Disqualified'))
    AND EXTRACT(YEAR FROM owa.close_date) = 2026
  GROUP BY 1
),
industry_pipeline_json AS (
  SELECT TO_JSON_STRING(ARRAY_AGG(STRUCT(industry, pipeline_usd))) AS json_val
  FROM opp_industry_pipeline
),
opp_agg AS (
  SELECT
    salesforce_account_id,
    COUNTIF(
      is_closed = FALSE
      AND (current_stage_name IS NULL OR current_stage_name NOT IN ('Closed Lost', 'Disqualified'))
      AND EXTRACT(YEAR FROM close_date) = 2026
    ) AS open_opps,
    SUM(
      IF(
        is_closed = FALSE
        AND (current_stage_name IS NULL OR current_stage_name NOT IN ('Closed Lost', 'Disqualified'))
        AND EXTRACT(YEAR FROM close_date) = 2026,
        pipeline_line,
        0
      )
    ) AS open_pipeline_usd
  FROM opp_scoped
  GROUP BY 1
)
SELECT
  a.account_id,
  a.name,
  a.account_owner,
  a.industry,
  a.account_priority_d2c,
  a.account_priority_b2b,
  a.annual_total_revenue_usd,
  a.updated_at,
  a.account_type,
  IFNULL(oa.open_opps, 0) AS open_opps,
  IFNULL(oa.open_pipeline_usd, 0) AS open_pipeline_usd,
  IFNULL(pa.open_pbr_usd, 0) AS open_pbr_usd,
  IFNULL(awp.ae_account_won_pbr_usd, 0) AS closed_won_pbr_usd,
  ov.opp_owners,
  ov.se_overlay,
  IFNULL(ap.ae_total_open_pipeline_usd, 0) AS ae_opp_owned_pipeline_usd,
  IFNULL(apbr.ae_total_open_pbr_usd, 0) AS ae_opp_owned_open_pbr_usd,
  IFNULL(apbr.ae_total_won_pbr_usd, 0) AS ae_opp_owned_won_pbr_usd,
  IFNULL(aap.ae_account_open_pipeline_usd, 0) AS ae_account_owned_pipeline_usd,
  ipj.json_val AS industry_pipeline_json,
  a.territory_name
FROM accounts a
LEFT JOIN opp_agg oa ON a.account_id = oa.salesforce_account_id
LEFT JOIN pbr_agg pa ON a.account_id = pa.salesforce_account_id
LEFT JOIN overlay_agg ov ON a.account_id = ov.salesforce_account_id
LEFT JOIN ae_opp_pipeline ap ON ap.opp_ae = a.account_owner
LEFT JOIN ae_opp_pbr apbr ON apbr.opp_ae = a.account_owner
LEFT JOIN ae_account_pipeline aap ON aap.opp_ae = a.account_owner AND aap.salesforce_account_id = a.account_id
LEFT JOIN ae_account_won_pbr awp ON awp.opp_ae = a.account_owner AND awp.salesforce_account_id = a.account_id
CROSS JOIN industry_pipeline_json ipj
WHERE a.account_owner IS NOT NULL
`
