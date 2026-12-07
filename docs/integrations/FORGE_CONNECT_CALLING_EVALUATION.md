# FORGE Connect (`/space`) — Audio & Video Calling Infrastructure Evaluation

> **Current Status:** `Intentionally deferred` (honestly gated in native UI with explicit `"Voice & Video Calls unavailable pending dedicated RTC/TURN infrastructure"` notice — zero fake dialers or non-functional call buttons).

## 1. Security & Architectural Requirements

1. **Member Privacy Firewall Preservation:**
   - Every call session token / WebRTC room offer MUST run through `findCoachingMembership(prisma, callerId, calleeId, gymId)` so only actively paired `CLIENT` ↔ `TRAINER` relationships within an active `GymMembership` can initiate or join calls.
   - Owner/Owner Web/CRM staff accounts MUST NEVER access, monitor, or bridge private 1-on-1 coaching calls.
2. **Signaling vs Media Plane:**
   - Existing Socket.IO `/space` WebSocket (`SpaceGateway`) can carry lightweight SDP/ICE call signaling (`call:invite`, `call:accept`, `call:reject`, `call:hangup`) without an extra signaling broker.
   - Production mobile NAT traversal **requires** managed TURN/SFU infrastructure (Android cellular CGNAT drops >25% of direct P2P STUN-only connections).

---

## 2. Candidate Infrastructure Comparison

| Option | Capabilities | Operational Effort | External Dependencies & Secrets | Recommendation |
| --- | --- | --- | --- | --- |
| **LiveKit Cloud / Self-Hosted SFU** | Adaptive bitrate WebRTC audio/video, built-in TURN, native Android WebRTC SDK | Low (Cloud) / Moderate (Docker SFU) | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | **Recommended** for Phase 2+ rollout |
| **coturn + Raw PeerConnection** | Direct 1:1 P2P + TURN relay | High (UDP port firewalling, TLS certs, ICE server rotation, Android `libwebrtc` lifecycle) | Public VPS + TLS cert + TURN shared secret | Viable only with dedicated DevOps |
| **Twilio Programmable Video** | Managed TURN + SFU | Low | Higher per-minute USD billing + Twilio API secrets | Fallback if already standardized |

---

## 3. Production Activation Path (Once Credentials Are Approved)

1. Provision `ENABLE_SPACE_RTC=false` safety flag (default `false`, mirroring `ENABLE_OPENWA_LIVE=false`).
2. Add `POST /api/v1/space/calls/token` (`@Roles('CLIENT', 'TRAINER')`, verified via `findCoachingMembership`) returning short-lived (5-min) LiveKit room token scoped to `room = space:${gymId}:${sorted(clientId, trainerId)}`.
3. Add `SpaceCallLog` Prisma migration recording call start/end/duration metadata (`NO audio recording` by default) and enable in-app Android Call button cleanly behind `BuildConfig.ENABLE_SPACE_RTC`.
