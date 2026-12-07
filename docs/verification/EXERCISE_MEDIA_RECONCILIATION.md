# FORGE Exercise Media Full 4,500-Record Reconciliation

This ledger reconciles **every record** in `~/Desktop/FORGE_MEDIA_WORKSPACE/manifests/asset_inventory.csv` (`4,500` total entries) against the visually verified PostgreSQL `Exercise` + `ExerciseMediaAsset` registry on `forge_pilot_verify`.

## 1. Exact Top-Level Accounting (`4,500` Total Records)

| Category / Disposition | Records | Unique SHA-256 | Explanation |
| --- | ---: | ---: | --- |
| **Total CSV Inventory (`asset_inventory.csv`)** | **4,500** | **3,826** | Full organized `Exercise Library` + reference assets (`674` duplicate rows overall) |
| └─ **Images (`mediaType = Image`)** | **385** | **368** | Static diagrams, anatomy sheets, reference posters (`17` SHA duplicates) — not video demonstrations |
| └─ **Videos (`mediaType = Video`)** | **4,115** | **3,458** | Total MP4/VP9 video files (`657` SHA duplicate rows merged) |
| &nbsp;&nbsp;&nbsp;├─ **Non-Workout Video Sections (`10`, `12`, `13`)** | **1,422** | **1,330** | `12 Non-Workout Media` (`1,322`), `13 Nutrition & Wellness Media` (`90`), `10 Reference Graphics` (`10`) |
| &nbsp;&nbsp;&nbsp;└─ **Workout Video Sections (`01`–`09` + `11`)** | **2,693** | **2,128** | `565` duplicate workout rows merged by SHA-256 into `2,128` distinct workout videos |

---

## 2. Breakdown of the `2,128` Distinct Workout Videos

| Status | Count | Details |
| --- | ---: | --- |
| **Approved & Ingested Playable H.264 MP4s (`ExerciseMediaAsset`)** | **1,315** | `1,305` baseline verified videos (including `4` VP9→H.264 transcodes) **+** `10` studio/3D/coach demos visually rescued & promoted (`001`, `002`, `008`, `011`, `027`, `030`, `033`, `1019`, `1989`, `3027`) |
| **Excluded Non-Demonstration Slides (`REVIEW_STATUS = REJECTED`)** | **813** | Visually confirmed static infographic grids, multi-panel anatomy text slides, and composite collage posters (`static_collage_slide`, qualityRating `1`) excluded from active player rotation |
| **Pending Classifications (`11 Review Needed`)** | **0** | Asset `292` (`Single-Arm Cable Shoulder Movement`) was reconciled into `03 Shoulders` (`Dual Cable Lateral Raise Form Comparison & Mistake Guide`) |

---

## 3. Visually Promoted Exercise Demonstrations (Verified via Contact Sheets)

During completion enforcement, contact-sheet & metadata inspection identified 10 high-quality (`qualityRating` 4–5) `studio_human`, `3d_anatomical`, and `coach_human` videos that had been over-filtered by an earlier automated threshold:

| Asset ID | Visual Verification | Canonical Slug | Anatomical Section |
| --- | --- | --- | --- |
| `001` | Studio athlete cable woodchop (top-right to bottom-left) | `high-to-low-cable-woodchop` | `06 Core` (`Obliques`) |
| `002` | Studio athlete dynamic two-hand kettlebell swing | `two-hand-kettlebell-swing` | `05 Legs and Glutes` (`Posterior Chain`) |
| `008` | Studio athlete seated lat pulldown machine | `seated-lat-pulldown` | `02 Back` (`Latissimus Dorsi`) |
| `011` | Studio athlete prone lying single-leg cable leg curl | `lying-single-leg-cable-leg-curl` | `05 Legs and Glutes` (`Hamstrings`) |
| `027` | Studio athlete rope cable face pull toward brow | `rope-cable-face-pull` | `03 Shoulders` (`Rear Deltoid and Upper Back`) |
| `030` | Studio athlete bilateral mid-height cable crossover | `mid-height-cable-crossover` | `01 Chest` (`Pectoralis Major`) |
| `033` | Studio athlete curling low cable rope attachment (reclassified from Dumbbell Curl mismatch) | `rope-cable-biceps-curl` | `04 Arms` (`Elbow Flexors`) |
| `1019` | 3D anatomical form-cue barbell bent-over row | `bent-over-barbell-row-technique` | `02 Back` (`Lats and Upper Back`) |
| `1989` | Studio athlete supine V leg open-close adductor raise (offset thumbnail past 0.5s hook) | `supine-leg-open-close-adductor-raise` | `05 Legs and Glutes` (`Hip Adductors & Core`) |
| `3027` | Coach form comparison rear-foot-elevated split squat (quad vs glute shin angle) | `rear-foot-elevated-split-squat` | `05 Legs and Glutes` (`Quadriceps and Gluteus Maximus`) |

- **Final Canonical Catalog Total (`forge_pilot_verify`):** **`496`** canonical exercises (`100%` paired with verified MP4 video and JPEG thumbnail; `0` missing playback files, `0` missing thumbnails, `32` warm-up movements, `30` cool-down movements).
- **Android Media3 Verified Entrypoints:** `ForgeHomeScreen` (Workout Preview sheet), `ForgeWorkoutScreen` (Live Runner & warm-up/cool-down players), `ForgeExploreScreens` (Exercise Library, Exercise Lab & Learn related exercises), `ForgePortalNavigationScreens` (Trainer Program Builder), and `ForgeWorkspaceScreens` / `ForgePocketOwnerAndTrainerSections` (Inbox shared fitness cards).
