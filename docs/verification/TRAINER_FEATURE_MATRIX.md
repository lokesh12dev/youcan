# Trainer feature matrix

| Feature | Status | Evidence and remaining gate |
| --- | --- | --- |
| Foundation | PARTIALLY IMPLEMENTED | Existing trainer role and Phase 2 gate. Self-registration is client-only. |
| Client management | PARTIALLY IMPLEMENTED | Gym roster exists. Assignment expiry and role checks are absent in the recovered source. |
| Workout coaching | PARTIALLY IMPLEMENTED | Trainer sends a title and summary as a card. A card is not a member-owned structured workout plan. |
| Nutrition coaching | PARTIALLY IMPLEMENTED | Diet cards exist. Structured targets and member consent for data sharing are open. |
| Private communication | INCORRECT IMPLEMENTATION | REST and Socket.IO paths do not enforce active assignment consistently. See the defect register. |
| Appointments and PT | PARTIALLY IMPLEMENTED | Owner operations has PT contracts and appointments. Trainer and client self-service journeys are open. |
