# Build the Final PBIX (Import + Snowflake)

## 1) Connect to Snowflake in Power BI Desktop
1. Open Power BI Desktop.
2. Get Data -> Snowflake.
3. Enter:
   - Server: `xd14286-ecdwprod.snowflakecomputing.com`
   - Warehouse: `WH_SCHAIN_CONSUMPTION`
   - Database: `MASTER_DATA`
4. Choose **Import** mode.
5. Open **Advanced options** and paste SQL from [01_import_dataset.sql](01_import_dataset.sql).
6. Name the query/table `Milestones`.

## 1b) Temporary fallback if network blocks Blob endpoints
If your company network is currently blocking `*.blob.core.windows.net` and Import fails with timeout:

Option A (small live preview):
1. Use SQL from [01_import_dataset_preview.sql](01_import_dataset_preview.sql).
2. This limits data to recent weeks and up to 1000 grouped rows.

Option B (offline layout development):
1. Get Data -> Text/CSV.
2. Load [milestones_mock.csv](milestones_mock.csv) and name table `Milestones`.
3. Build visuals/measures/theme now.
4. After network fix, replace source with Snowflake + [01_import_dataset.sql](01_import_dataset.sql).

## 2) Data model hygiene (important for Import)
1. In Model view, set data types:
   - `WWKey`, `WWYear`, `WWWeek` -> Whole Number
  - `EarliestMilestoneDate`, `LastUpdateDtm` -> Date/Time
   - Other columns -> Text
2. Sort `WWLabel` by `WWKey`.
3. Disable Auto date/time (File -> Options -> Data Load).
4. (Optional) Create a Date table and relate it to `EarliestMilestoneDate` for time intelligence.

## 3) Add DAX measures
1. Create a new measure table (optional) or add measures under `Milestones`.
2. Copy/paste measures from [02_measures.dax](02_measures.dax).

## 4) Apply professional theme
1. View -> Themes -> Browse for themes.
2. Import [03_theme.json](03_theme.json).

## 5) Build report pages

### Page 1: Executive Summary
- KPI Cards: `Total Products`, `Total Projects`, `Total Steps`, `Latest WW Label`, `Last Data Update Label`.
- Clustered column chart:
  - Axis: `MilestoneShortName`
  - Values: `Products by Milestone`
- Line chart:
  - Axis: `WWLabel`
  - Values: `Products by Week`
- Donut chart:
  - Legend: `PlanningState`
  - Values: `Total Milestone Rows`
- Slicers (sync across pages): `PLOrg`, `ProjectType`, `PlanningState`.

### Page 2: Milestone Analysis
- Matrix:
  - Rows: `ProjectName`, `ProjectSteppingName`
  - Columns: `MilestoneShortName`
  - Values: `Earliest WW Label In Context`
- Bar chart:
  - Axis: `PLOrg`
  - Values: `Total Products`
- Bar chart:
  - Axis: `ProjectType`
  - Values: `Total Products`

### Page 3: Detail / Drillthrough
- Table columns:
  - `ProductId`, `ProjectName`, `ProjectSteppingName`, `MilestoneShortName`, `WWLabel`, `PlanningState`, `PLOrg`, `ProjectType`
- Add drillthrough target by `ProjectName`.

## 6) Final polish
1. Add dynamic title on each page with measure `Selected Scope Title`.
2. Keep each page to 5-8 visuals maximum for responsiveness.
3. Use Edit interactions to reduce unnecessary visual-to-visual filtering.
4. Validate with Performance Analyzer (focus on visuals taking >2s).
5. Configure scheduled refresh after publish (Power BI Service -> Dataset settings -> Refresh schedule).

## 7) Save deliverable
1. Save as `Product_Engineering_Milestones_Import.pbix`.
2. Publish to Power BI Service workspace.

---

## Important note
A `.pbix` binary file cannot be generated directly from this coding environment because Power BI Desktop is required to render and save report layout metadata. The files in this folder are prepared so you can create the final PBIX quickly and consistently using Import mode.
