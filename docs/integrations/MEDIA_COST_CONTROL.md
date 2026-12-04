# Media cost and catalog evidence

The public Cloudinary Free plan advertises 25 shared credits. Storage, transformations and bandwidth draw from the same pool, and video processing can add usage. The selected account's actual plan, usage and limits could not be read in this session. Check the existing console before enabling publication. [Cloudinary billing rules](https://cloudinary.com/documentation/billing_and_plans) · [Published plans](https://cloudinary.com/pricing)

| Measure | Observed |
| --- | ---: |
| CSV entries | 4,500 |
| Video entries / image entries | 4,115 / 385 |
| Distinct recorded SHA-256 hashes / duplicate markers | 3,826 / 674 |
| Declared bytes after hash deduplication | 14,323,694,815 |
| Matching paths in the primary recovery checkout / same-length files | 4,500 / 4,500 |
| Files over 20 MiB | 86 |
| Entries with a source URL | 56 |

The backend worktree has the CSV and source guides. Its primary checkout contains the 4,500 media files under `Gym exercise  copy/Exercise Library`. Size parity and catalog hashes are evidence for a migration inventory. Content rehashing, external URL availability and usage-rights review are still required for each pilot file.

A storage-only projection for the deduplicated corpus is about 14.3 GB. At the listed mean unique video size of 4.12 MB, one thousand full original plays would transfer roughly 4.12 GB. A pilot of 25 reviewed assets capped at 100 MiB has a much smaller original storage footprint. Video processing and delivered format variants may increase those estimates.

FORGE enforces per-user reservations of 12 uploads and 40 MiB per rolling 24 hours, 80 MiB of active files or reservations, and a cloud catalog ceiling of 25 published assets and 100 MiB of originals. Only reviewed Cloudinary widths and thumbnail sizes are exposed. Public CDN bandwidth is metered by Cloudinary and cannot be capped by the application. Review the console's storage, transformations and bandwidth before expanding the pilot. Freeze publication for unexpected usage.
