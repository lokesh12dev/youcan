# FORGE FITNESS — Exercise Catalog Preservation & Future Normalization Plan

> **Audit Baseline (Verified):** `4,500` source rows in `Exercise Catalog.csv` (`674` exact SHA-256 `Duplicate of` flags, `621` distinct lowercase names) + `1` preserved legacy row (`assetId='385'`) = **`4,501` Exercise records** in `forge_dev`.  
> **Non-Destructive Guarantee:** All `4,501` existing Exercise records and disk video/animation assets under `Gym exercise  copy/` remain **100% preserved and unmodified** during Owner Finance Phases 2–3. No assets are deleted.

---

## Future Normalization Taxonomy (Scheduled Post-Finance Catalog Cleanup)

Instead of overwriting `Exercise` rows or breaking historical `WorkoutSessionExercise` / `WorkoutPlanExercise` / `FormSession` foreign keys, a future non-destructive normalization migration will add a parent/canonical concept layer:

1. **Canonical Movement (`CanonicalExercise`):** Represents distinct biomechanical patterns (mapped initially from the ~`621` distinct normalized movement names, e.g., *Incline Dumbbell Press*).
2. **Equipment Variation (`equipmentTag`, e.g., `DUMBBELL`, `BARBELL`, `CABLE`, `MACHINE`, `BODYWEIGHT`):** Groups equipment swaps cleanly for home-vs-gym substitution without breaking legacy IDs.
3. **Movement / Tempo Variation (`variationTag`, e.g., `SINGLE_ARM`, `DEFICIT`, `PAUSED`, `SEATED`):** Links mechanical variants back to the canonical movement.
4. **Media Asset vs. Duplicate Media vs. Camera Angle (`ExerciseMediaVariant`):**
   - Stores SHA-256 hash, organized path, camera angle (`FRONT`, `SIDE`, `DIAGONAL`), and `canonicalMediaOfId` pointer linking the `674` exact SHA-256 duplicates without removing file descriptors or breaking `assetId` lookups.
5. **Legacy Identifier Preservation (`legacyAssetIds[]`):** Retains original `assetId='1'..'4500'` and `assetId='385'` permanently as immutable lookup keys for offline member vaults (`OfflineVault`) and AI Form Cam mapping.
