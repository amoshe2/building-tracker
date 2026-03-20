# Snowflake Connectivity - Quick Use

## Option 1: SQL paste in Snowflake connector
1. Power BI Desktop -> Get Data -> Snowflake.
2. Server: `xd14286-ecdwprod.snowflakecomputing.com`
3. Warehouse: `WH_SCHAIN_CONSUMPTION`
4. Database: `MASTER_DATA`
5. Choose Import or DirectQuery.
6. Advanced options -> paste SQL from [06_snowflake_powerbi.sql](06_snowflake_powerbi.sql).
7. Replace placeholders before run:
   - `<OU_CSV>` with values like `OU1,OU2` (or keep empty).
   - `<AAA_CHAR>` with one character like `A` (or keep empty).

## Option 2: Power Query template (recommended)
1. Open Power Query Editor -> New Source -> Blank Query.
2. Advanced Editor -> paste content from [06_snowflake_powerquery_template.m](06_snowflake_powerquery_template.m).
3. Set parameter values at top:
   - `pOuCsv = "OU1,OU2"` or `""` to skip OU filter.
   - `pAaaChar = "A"` or `""` to skip aaa filter.
4. Apply and load.

## Notes
- If table/view names differ in Snowflake, update schema/object names in SQL.
- If network blocks `*.blob.core.windows.net:443`, Import can still fail due to connectivity policy.
