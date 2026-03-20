# Network Ticket – Power BI Import from Snowflake Fails

## Request Type
Firewall / Proxy allowlist change (egress)

## Service / Application
- Power BI Desktop (November 2025, version 2.149.1429.0 x64)
- Snowflake connector (Implementation 2.0)
- Mode: Import

## Issue Summary
Power BI can authenticate to Snowflake account host, but Import fails during result download with timeout to Azure Blob endpoint used by Snowflake result staging.

## Business Impact
- Cannot import dataset into Power BI Desktop.
- Cannot save/load model changes after query execution attempt.
- Blocks delivery of production report.

## Exact Error
`OLE DB or ODBC error: [Snowflake] Get "https://mxin8lsfcb1stg.blob.core.windows.net/...": dial tcp 20.209.186.129:443: i/o timeout`

## Observed Behavior
- Connection to `xd14286-ecdwprod.snowflakecomputing.com:443` works.
- Connection to Azure Blob endpoints fails from user network.
- Same failure appears when loading data and after canceling load.

## Environment
- OS: Windows 11 (10.0.26100.0)
- Power BI Desktop: 2.149.1429.0 (November 2025)
- Snowflake account: `xd14286-ecdwprod.snowflakecomputing.com`
- Warehouse: `WH_SCHAIN_CONSUMPTION`
- Database: `MASTER_DATA`

## Required Network Change
Please allow outbound `TCP 443` (without SSL/TLS interception breakage) to:
- `*.snowflakecomputing.com`
- `*.blob.core.windows.net`
- `*.store.core.windows.net`
- `*.trafficmanager.net`

Known failing endpoint from logs:
- `mxin8lsfcb1stg.blob.core.windows.net` (example failing IPs observed: `20.209.186.129`, `20.209.155.97`, `20.209.187.1`)

## Validation Already Performed
1. `Test-NetConnection xd14286-ecdwprod.snowflakecomputing.com -Port 443 -InformationLevel Quiet` => `True`
2. `Test-NetConnection mxin8lsfcb1stg.blob.core.windows.net -Port 443 -InformationLevel Quiet` => `False`
3. `Test-NetConnection azureopendatastorage.blob.core.windows.net -Port 443 -InformationLevel Quiet` => `False`

Interpretation: Snowflake host reachable, Azure Blob egress blocked/timed out.

## Repro Steps
1. Open Power BI Desktop.
2. Connect to Snowflake and choose Import.
3. Execute native SQL query.
4. Click Load.
5. Import fails with timeout to `*.blob.core.windows.net`.

## Requested Completion Criteria
- `Test-NetConnection mxin8lsfcb1stg.blob.core.windows.net -Port 443 -InformationLevel Quiet` returns `True`.
- Power BI Import from Snowflake completes successfully.

## Temporary Workaround (already in use)
- Build report layout using local mock CSV until network policy is updated.

## Requester Notes
This is not a SQL syntax issue. The SQL compiles, but data retrieval fails at network transport step to Snowflake result storage (Azure Blob).
