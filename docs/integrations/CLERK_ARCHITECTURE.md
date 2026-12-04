# Clerk architecture preflight

Selected development application `app_3N1AqZst6iLQ58z1N9bas1SGZ05`, instance `ins_3N1AqWAlohKkE9MihC5u9lkPofI`. The Clerk skill is installed. Neither provider has callable account tools in this session. Dashboard access, account quotas and instance settings remain unverified. No existing secret environment files were read.

| Surface | Observed or proposed behavior |
| --- | --- |
| NestJS | FORGE issues HS JWTs valid for seven days with a local user ID and token version. Passport checks the database token version. Logout increments it. There is no refresh-token endpoint. Password hashes use bcryptjs with cost 10. |
| Identity data | FORGE uses its existing user ID, unique email and phone, and a Google subject field. Registration does not imply verification of an email or phone. Social and OTP flows require separate provenance during migration. |
| Owner web | Next 15.5.29, React 19, HTTP-only FORGE BFF session and CSRF checks. Node 26.13.0 was used locally. Pin and test compatible Clerk packages on the supported deployment runtime before cutover. Preserve the existing custom UI and BFF boundary. |
| Flutter | Current Flutter auth and OfflineVault remain active. Clerk lists Flutter as community-maintained. Verify a pinned Flutter custom flow on Android and iOS for token renewal, app restart, account switching, redirects and any social login before selecting it. Expo or native Android setup is not the Flutter integration. |
| Authorization | Accept explicitly selected issuers and token profiles. Verify JWT signature against the pinned Clerk issuer, expiration, audience when configured, authorized party where present or required by the client profile, and a valid Clerk session where policy requires it. Then resolve a unique active link to the local user and derive roles and scoped permissions from PostgreSQL. No retry with the legacy verifier after Clerk rejects a token. |
| Offline | Read local encrypted fitness data under the existing offline policy. Upload and replay only after a valid online session for the same FORGE user is confirmed. Never treat offline vault access as online authentication. |

Sources: [Clerk SDK matrix](https://clerk.com/docs/reference/overview), [token verification](https://clerk.com/docs/reference/backend/verify-token), [Clerk setup](https://clerk.com/docs/getting-started/quickstart/setup-clerk).

The installed versions are Next.js 15.5.29 and React 19.3.1. Registry metadata for `@clerk/nextjs@7.11.0` includes the Next.js 15.5.9+ line and React 19.3, and specifies Node.js 20.9+. This is a dependency range check. The existing login, custom flow, browser session exchange and Flutter SDK fit still require integration QA.
