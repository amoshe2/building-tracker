# ServiceNow Submission - Filled Values

Form URL:
https://intel.service-now.com/com.glideapp.servicecatalog_cat_item_view.do?sysparm_id=a9bdecfc25df110078ab441a34f55df9

## Field-by-field values

### Request type
Firewall / Proxy allowlist (egress)

### Category (if shown)
Network Access

### Short description
Power BI Desktop Snowflake Import fails due to blocked Azure Blob endpoint (TCP 443 timeout)

### Description / Business justification
Power BI Desktop is able to connect/authenticate to Snowflake account host, but Import fails when downloading query result files from Azure Blob storage used by Snowflake result staging.

This blocks data import and prevents delivery of the required Power BI report.

Observed error:
OLE DB or ODBC error: [Snowflake] Get "https://mxin8lsfcb1stg.blob.core.windows.net/...": dial tcp 20.209.186.129:443: i/o timeout.

### Source environment
Corporate user workstation (Power BI Desktop client network)

### Direction
Outbound

### Protocol
HTTPS

### Port
443

### Destination FQDN allowlist
*.snowflakecomputing.com
*.blob.core.windows.net
*.store.core.windows.net
*.trafficmanager.net

### Specific failing endpoint from logs
mxin8lsfcb1stg.blob.core.windows.net

### Known failing destination IPs (observed)
20.209.186.129
20.209.155.97
20.209.187.1

### Impact
High

### Urgency
Medium

### Assignment group (if field exists)
Network Security / Proxy Team

### Technical environment details
Power BI Desktop: 2.149.1429.0 (November 2025)
OS: Windows 11 x64
Snowflake account: xd14286-ecdwprod.snowflakecomputing.com
Warehouse: WH_SCHAIN_CONSUMPTION
Database: MASTER_DATA

### Validation evidence
Test-NetConnection xd14286-ecdwprod.snowflakecomputing.com -Port 443 -InformationLevel Quiet => True
Test-NetConnection mxin8lsfcb1stg.blob.core.windows.net -Port 443 -InformationLevel Quiet => False
Test-NetConnection azureopendatastorage.blob.core.windows.net -Port 443 -InformationLevel Quiet => False

### Completion criteria
1) Test-NetConnection mxin8lsfcb1stg.blob.core.windows.net -Port 443 -InformationLevel Quiet returns True
2) Power BI Import from Snowflake completes successfully

## Attachments to add in ticket
1) Power BI error screenshot
2) Frown log zip (if requested):
C:\Users\amoshe2\AppData\Local\Microsoft\Power BI Desktop\FrownSnapShot7d1b4961-eeaa-4054-bee9-9d666dbcd216.zip
