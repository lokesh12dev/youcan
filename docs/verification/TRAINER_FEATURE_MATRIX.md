# Trainer feature matrix

| Feature | Status | Evidence and remaining gate |
| --- | --- | --- |
| Foundation | PARTIALLY IMPLEMENTED | Existing trainer role and Phase 2 gate. Self-registration is client-only. |
| Client management | PARTIALLY IMPLEMENTED | Active assignment filtering and member coach discovery passed E2E. The legacy Flutter transport requires integration. |
| Workout coaching | PARTIALLY IMPLEMENTED | Trainer sends a title and summary as a card. A card is not a member-owned structured workout plan. |
| Nutrition coaching | PARTIALLY IMPLEMENTED | Diet cards exist. Structured targets and member consent for data sharing are open. |
| Private communication | PARTIALLY IMPLEMENTED | REST assignment and isolation regressions pass. Socket.IO checks are implemented. Device-level trainer inbox and Socket.IO delivery still need integration evidence. |
| Appointments and PT | PARTIALLY IMPLEMENTED | Owner operations has PT contracts and appointments. Trainer and client self-service journeys are open. |
