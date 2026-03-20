// Power BI Desktop Power Query template (Teradata)
// 1) Create parameters in Power BI:
//    - pAaaChar (Text)           e.g. A (empty = no aaa filter)
//    - pOuCsv (Text)             e.g. OU1,OU2 (empty = no OU filter)
// 2) Server preset from your input: TDPRD1

let
  pAaaChar = "",
  pOuCsv = "",

  SafeAaa = Text.Replace(pAaaChar, "'", "''"),
  SafeOuCsv = Text.Replace(pOuCsv, "'", "''"),

  Source = Teradata.Database("TDPRD1", [HierarchicalNavigation = true]),

    SqlText =
"WITH last_sat AS (
    SELECT clndr_dt
    FROM calendar.v_clndr_day
    WHERE day_of_wk_nm = 'Saturday'
      AND CURRENT_DATE - clndr_dt BETWEEN 0 AND 6
),
wip AS (
    SELECT
        z.itm_id,
        SUM(
            COALESCE(z.BOH_QTY, 0)
          + COALESCE(z.INTRNS_QTY, 0)
          + COALESCE(z.WIP_QTY, 0)
          + COALESCE(z.TOT_AVL_QTY, 0)
          + COALESCE(z.UNAVL_QTY, 0)
        ) AS wip_qty
    FROM wfds.v_out_mstr_inv z
    JOIN last_sat s
      ON CAST(z.snpsht AS DATE) = s.clndr_dt
    GROUP BY z.itm_id
),
sch AS (
    SELECT
        itm_id,
        SUM(COALESCE(plan_qty, 0)) AS sch_qty
    FROM wfds.v_out_mstr_sch
    WHERE pln_dt > CURRENT_DATE
    GROUP BY itm_id
),
base AS (
    SELECT DISTINCT
        SUBSTR(d.mtrl_long_dsc, 3, 1) AS aaa,
        d.sbasy_prd_engnr_cd,
        a.old_mtrl_id,
        d.mtrl_long_dsc,
        b.itm_rlse_lvl_nm,
        d.mtrl_cre_dt,
        d.class_cd,
        d.cd_nm,
        d.mkt_cd_nm,
        e.base_nm,
        e.opr_busns_un_cd,
        COALESCE(wip.wip_qty, 0) + COALESCE(sch.sch_qty, 0) AS total_wip
    FROM bom.v_itm_rvs a
    JOIN bom.v_itm_rlse_lvl b
      ON a.itm_rlse_lvl_id = b.itm_rlse_lvl_id
    JOIN bom.v_itm_spd c
      ON a.itm_rvs_cd = c.mfg_itm_rvs_cd
     AND a.old_mtrl_id = c.old_mtrl_id
    JOIN characteristics.v_unfd_pln_itm_mtrl_char d
      ON a.old_mtrl_id = d.mtrl_id
    LEFT JOIN material.v_fg_fin_cmbn_hier e
      ON d.prd_line_nm = e.base_nm
    LEFT JOIN wip
      ON a.old_mtrl_id = wip.itm_id
    LEFT JOIN sch
      ON a.old_mtrl_id = sch.itm_id
    WHERE ('" & SafeOuCsv & "' = '' OR POSITION(',' || TRIM(e.opr_busns_un_cd) || ',' IN ',' || '" & SafeOuCsv & "' || ',') > 0)
      AND d.class_cd = 'upi_assembly'
      AND b.itm_rlse_lvl_nm NOT IN ('inactive', 'obsolete')
      AND ('" & SafeAaa & "' = '' OR SUBSTR(d.mtrl_long_dsc, 3, 1) = '" & SafeAaa & "')
      AND d.mtrl_cre_dt < CURRENT_DATE - 180
)
SELECT
    aaa,
    sbasy_prd_engnr_cd,
    old_mtrl_id,
    mtrl_long_dsc,
    itm_rlse_lvl_nm,
    mtrl_cre_dt,
    class_cd,
    cd_nm,
    mkt_cd_nm,
    base_nm,
    opr_busns_un_cd,
    total_wip
FROM base
WHERE total_wip <= 0",

    Result = Value.NativeQuery(Source, SqlText, null, [EnableFolding = true])
in
    Result
