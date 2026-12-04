# Client feature matrix

| Feature | Status | Evidence and remaining gate |
| --- | --- | --- |
| Authentication and onboarding | PARTIALLY IMPLEMENTED | JWT registration, sign-in and invalid credential, duplicate and OAuth rejection paths are covered. Full onboarding inputs and device acceptance are open. |
| Home | PARTIALLY IMPLEMENTED | Five-tab walkthrough and offline food sync pass. Device-level assessment of every dashboard action is open. |
| Exercises | PARTIALLY IMPLEMENTED | Exercises API, bundled media entry points and search exist. Full runtime catalog and reference imagery acceptance are open. |
| Workout runner | IMPLEMENTED AND VERIFIED | Workout E2E and Flutter engine tests cover plans, sessions, sets, ownership, totals and personal records. |
| Progress and achievements | PARTIALLY IMPLEMENTED | Session metrics and personal records exist. A complete achievements subsystem was not found. |
| Nutrition | PARTIALLY IMPLEMENTED | Authenticated food logs, macros, recipes and offline log replay exist. Targets and full nutrition workflow remain open. |
| Food scanner | NOT IMPLEMENTED | No barcode lookup, food label OCR or photo estimation endpoint was found. |
| Learn and calculators | PARTIALLY IMPLEMENTED | Existing Learn catalog endpoints and Flutter calculators were inspected. Per-tool acceptance remains open. |
| Nutrition assistant | NOT IMPLEMENTED | No nutrition assistant endpoint was found. |
| Camera form check | MOCK DATA | The baseline screen generates synthetic landmarks. The API stores and retrieves analyzer summaries. There is no live source on this baseline. |
| Private Inbox | PARTIALLY IMPLEMENTED | Pilot gate and persistent messages exist. Assignment and workspace isolation require correction. |
| Settings and profile | PARTIALLY IMPLEMENTED | Profile update, sign-out and account deletion exist. The complete settings acceptance matrix remains open. |
