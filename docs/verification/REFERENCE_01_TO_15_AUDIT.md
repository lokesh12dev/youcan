# Reference screen mapping for OpenCode

This mapping uses the numbering in the supplied audit brief. It identifies the functional surfaces in the historical checkpoint. OpenCode owns screenshot comparisons, exact assets, control acceptance, and the visual verdict for each row.

| Reference | Identifiable flow | FORGE source or remaining feature |
| --- | --- | --- |
| 01 | Onboarding, workouts, training plan and calendar | `screens/auth`, `screens/workouts`. Full body onboarding and training calendar remain open. |
| 02 | Welcome, runner, workout summary | `auth/auth_view.dart`, `workouts/workout_session_screen.dart`, `workouts/workout_history_screen.dart`. |
| 03 | Pilot app overview and navigation | `screens/shell/main_shell.dart`, `screens/home/home_tab.dart`. |
| 04 | Goal celebration and achievement | `screens/workouts/workout_history_screen.dart` contains fitness records. Achievement alerts and sharing remain open. |
| 05 | Profile and settings | `screens/settings/settings_tab.dart`. |
| 06 | Editorial exercise library | `screens/exercises/exercises_tab.dart` and the exercises API. |
| 07 | Exercise grid | Same library surface. Reference layout acceptance remains open. |
| 08 | Avatar picker and onboarding | `screens/auth/auth_view.dart` provides account onboarding. Reference avatar picker remains open. |
| 09 | Home dashboard | `screens/home/home_tab.dart`. |
| 10 | Meal journal and recipe discovery | `screens/home/home_tab.dart`, `screens/learn/learn_tab.dart`, `/learn/recipes`. |
| 11 | Nutrition consistency and saved foods | Meal logging exists. The specified consistency and saved foods flows remain open. |
| 12 | Nutrition dashboard | Food logs and daily entries exist. The specified target dashboard remains open. |
| 13 | Food scanner | No barcode, label or meal photo scan integration found. |
| 14 | Nutrition assistant and analysis | No assistant endpoint found. |
| 15 | Food detail and recognition | Recipe catalog exists. Recognition and ingredient verification remain open. |

The additional angled food-detail view supplied in the conversation maps to reference 15. See [asset provenance](ASSET_INTEGRITY_REPORT.md) and [client functionality](CLIENT_FEATURE_MATRIX.md).
