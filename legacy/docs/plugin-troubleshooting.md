# Troubleshooting the plugin workflow

Start with [START_HERE](../START_HERE.md). Troubleshoot one capability at a time in the same chat; do not expose credentials or change unrelated infrastructure.

| Symptom | What to check | Useful next action |
| --- | --- | --- |
| App missing from settings | Account/region/plan and workspace administrator availability | Ask the admin or app support; no guarantee these apps are offered for every account |
| Connected badge but no tools in chat | App selection and actual discovered tools | Select the app using available controls, reload, then try a new chat with the same files; no new cloud computer required |
| Airtable works in one chat only | Compare actual tool availability in each | Use the working chat and upload instructions there; a connection does not propagate automatically to every runtime |
| Wrong base or access denied | Explicit session configuration, account authorization and allowed base scope | Correct the intended base or reauthorize through secure app settings; never ask for token values in chat |
| Schema export differs from live | Export freshness, IDs and field types | Map the needed live fields; do not rename/recreate data blindly; missing unrelated fields need not block bounded reads |
| Another user's copied base has different IDs | Table/field identity changes after duplication | Discover that base's schema and use a separate private mapping; never reuse original IDs |
| Plugin cannot read schema | Actual available tools and supported metadata reads | Use a user-supplied schema-only export; disclose that live schema validation remains blocked; do not pretend export equals live verification |
| Plugin reads but cannot write | App's available write tools and authorization scope | Return a proposed payload or use manual Airtable entry; changing prompts cannot add write capability |
| GitHub repository cannot be read | Private repo access or missing GitHub tools | Download ZIP and upload individual instruction files; repository link alone is insufficient |
| Firecrawl dashboard works but chat fails | Same-chat tool access, authentication and service response | Reconnect securely if needed; report sanitized error; dashboard success does not prove plugin auth |
| Firecrawl has no credits | Provider account/plan | Stop scan; user decides whether to restore credits; never buy/renew automatically |
| Scan price or credit use is unclear | Tool's documented pricing/cap behavior | Obtain the missing cap/cost information before spending; one page is not necessarily one credit |
| Scan succeeds but no product facts | Product versus non-product page, extraction evidence and variants | Report insufficient evidence; do not invent data or broaden crawling beyond authorized limits |
| Retailer blocks/restricts collection | Current permissions, robots, licensing, anti-bot response | Hold source and use a permitted route; do not bypass restrictions |
| Duplicate or write timeout | Existing record lookup and ambiguous previous outcome | Read/reconcile before retrying; do not blindly repeat creates |
| Attachments fail or expire | Actual attachment format and source storage permission | Preserve existing attachments; do not treat an expiring URL as a permanent identifier |
| Background scans do not happen | No configured scheduler or durable job/history model | Treat scans as user-triggered; scheduling is a separate approved implementation |

For support, report the ChatGPT workspace/chat context, app name, operation, approximate timestamp, sanitized error and whether it works in another chat. Do not include tokens, private record values or unredacted logs. Reinstalling or buying a cloud computer is not a general solution for missing plugin tools.

## Known verification boundary

The original authoring chat had no Airtable or Firecrawl tools. GitHub docs, IDs and links were checked offline; the plugin combination was not executed end to end here. Each new user must run the connection check, an authorized bounded scan and optional write/read-back before claiming their own workflow works.
