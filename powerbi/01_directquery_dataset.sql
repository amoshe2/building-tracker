-- Snowflake DirectQuery dataset for Power BI
-- Connection:
--   Server   : xd14286-ecdwprod.snowflakecomputing.com
--   Warehouse: WH_SCHAIN_CONSUMPTION
--   Database : MASTER_DATA

WITH source_data AS (
    SELECT
        s.ITEM_ID AS ProductId,
        s.PROJECT AS ProjectName,
        s.REV_STEP_TXT AS ProjectSteppingName,
        CASE
            WHEN s.PRODUCT_ENGINEERING_MILESTONE_NM = 'Power' THEN 'Si'
            ELSE s.PRODUCT_ENGINEERING_MILESTONE_NM
        END AS MilestoneShortName,
        COALESCE(
            s.ACTUAL_FINISH_DTM,
            s.DRIVE_TO_DTM,
            s.TREND_DTM,
            s.PLAN_OF_RECORD_DTM
        ) AS MilestoneDate,
        p."PLANNING STATE" AS PlanningState,
        p."P&L ORG" AS PLOrg,
        p."PROJECT TYPE" AS ProjectType
    FROM PRODUCT_ENGINEERING.DESIGN_PRODUCT_PLANNING_ANALYSIS.PRODUCT_ENGINEERING_SCHEDULE s
    LEFT JOIN PRODUCT_ENGINEERING.DESIGN_PRODUCT_PLANNING_ANALYSIS.PROJECT_PROPERTIES_PIVOT p
        ON s.ITEM_ID = p.ITEM_ID
    WHERE (
        s.PRODUCT_ENGINEERING_MILESTONE_NM IN ('TI', 'Power', 'ES0', 'ES1', 'ES2', 'QS', 'PO', 'PRQ')
        OR s.PRODUCT_ENGINEERING_MILESTONE_NM LIKE '%Pre%'
    )
    AND s.REV_STEP_TXT IS NOT NULL
    AND s.UPDATE_DTM IS NOT NULL
),
normalized AS (
    SELECT
        ProductId,
        ProjectName,
        ProjectSteppingName,
        MilestoneShortName,
        PlanningState,
        PLOrg,
        ProjectType,
        (YEAROFWEEKISO(MilestoneDate) * 100) + WEEKISO(MilestoneDate) AS WWKey
    FROM source_data
    WHERE MilestoneDate IS NOT NULL
)
SELECT
    ProductId,
    ProjectName,
    ProjectSteppingName,
    MilestoneShortName,
    MIN(WWKey) AS WWKey,
    CAST(FLOOR(MIN(WWKey) / 100) AS INT) AS WWYear,
    CAST(MOD(MIN(WWKey), 100) AS INT) AS WWWeek,
    TO_VARCHAR(CAST(FLOOR(MIN(WWKey) / 100) AS INT))
        || '-W'
        || LPAD(TO_VARCHAR(CAST(MOD(MIN(WWKey), 100) AS INT)), 2, '0') AS WWLabel,
    PlanningState,
    PLOrg,
    ProjectType
FROM normalized
GROUP BY
    ProductId,
    ProjectName,
    ProjectSteppingName,
    MilestoneShortName,
    PlanningState,
    PLOrg,
    ProjectType;
