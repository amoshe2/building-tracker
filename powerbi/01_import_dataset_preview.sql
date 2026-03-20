-- Snowflake Import preview dataset (small result for quick model/layout work)
-- Use this only temporarily while validating report visuals.

SELECT
    b.ITEM_ID AS ProductId,
    b.PROJECT AS ProjectName,
    b.REV_STEP_TXT AS ProjectSteppingName,
    b.MILESTONE_SHORT_NAME AS MilestoneShortName,
    MIN(
        YEAROFWEEKISO(b.MILESTONE_DATE) * 100
        + WEEKISO(b.MILESTONE_DATE)
    ) AS WWKey,
    FLOOR(
        MIN(
            YEAROFWEEKISO(b.MILESTONE_DATE) * 100
            + WEEKISO(b.MILESTONE_DATE)
        ) / 100
    )::INT AS WWYear,
    MOD(
        MIN(
            YEAROFWEEKISO(b.MILESTONE_DATE) * 100
            + WEEKISO(b.MILESTONE_DATE)
        ),
        100
    )::INT AS WWWeek,
    TO_VARCHAR(
        FLOOR(
            MIN(
                YEAROFWEEKISO(b.MILESTONE_DATE) * 100
                + WEEKISO(b.MILESTONE_DATE)
            ) / 100
        )::INT
    )
        || '-W'
        || LPAD(
            TO_VARCHAR(
                MOD(
                    MIN(
                        YEAROFWEEKISO(b.MILESTONE_DATE) * 100
                        + WEEKISO(b.MILESTONE_DATE)
                    ),
                    100
                )::INT
            ),
            2,
            '0'
        ) AS WWLabel,
    MIN(b.MILESTONE_DATE) AS EarliestMilestoneDate,
    MAX(b.UPDATE_DTM) AS LastUpdateDtm,
    b.PLANNING_STATE AS PlanningState,
    b.PL_ORG AS PLOrg,
    b.PROJECT_TYPE AS ProjectType
FROM (
    SELECT
        s.ITEM_ID,
        s.PROJECT,
        s.REV_STEP_TXT,
        CASE
            WHEN s.PRODUCT_ENGINEERING_MILESTONE_NM = 'Power' THEN 'Si'
            ELSE s.PRODUCT_ENGINEERING_MILESTONE_NM
        END AS MILESTONE_SHORT_NAME,
        COALESCE(
            s.ACTUAL_FINISH_DTM,
            s.DRIVE_TO_DTM,
            s.TREND_DTM,
            s.PLAN_OF_RECORD_DTM
        ) AS MILESTONE_DATE,
        s.UPDATE_DTM,
        p."PLANNING STATE" AS PLANNING_STATE,
        p."P&L ORG" AS PL_ORG,
        p."PROJECT TYPE" AS PROJECT_TYPE
    FROM PRODUCT_ENGINEERING.DESIGN_PRODUCT_PLANNING_ANALYSIS.PRODUCT_ENGINEERING_SCHEDULE s
    LEFT JOIN PRODUCT_ENGINEERING.DESIGN_PRODUCT_PLANNING_ANALYSIS.PROJECT_PROPERTIES_PIVOT p
        ON s.ITEM_ID = p.ITEM_ID
    WHERE (
        s.PRODUCT_ENGINEERING_MILESTONE_NM IN ('TI', 'Power', 'ES0', 'ES1', 'ES2', 'QS', 'PO', 'PRQ')
        OR s.PRODUCT_ENGINEERING_MILESTONE_NM ILIKE '%Pre%'
    )
      AND s.REV_STEP_TXT IS NOT NULL
      AND s.UPDATE_DTM IS NOT NULL
) b
WHERE b.MILESTONE_DATE IS NOT NULL
  AND b.MILESTONE_DATE >= DATEADD(WEEK, -12, CURRENT_DATE())
GROUP BY
    b.ITEM_ID,
    b.PROJECT,
    b.REV_STEP_TXT,
    b.MILESTONE_SHORT_NAME,
    b.PLANNING_STATE,
    b.PL_ORG,
    b.PROJECT_TYPE
LIMIT 1000
