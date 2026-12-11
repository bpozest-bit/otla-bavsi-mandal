# Security Specification — Otla Bavsi Mitra Mandal, Nayagaon

## 1. Data Invariants
1. **Direct Mobile Access Model**: Client access is gated in-app by registered 10-digit mobile number lookup (`/member_lookup/{mobileHash}`) and Admin PIN (`2026` default in `/settings/admin_security`), without requiring Google Sign-In.
2. **Lookup Enumeration Guard**: `/member_lookup` forbids `list` queries (`allow list: if false`) and allows `get` only for valid 64-char SHA-256 hex hashes (`isValidMobileHash`).
3. **Strict Schema & Size Validation**: Every collection enforces exact required/allowed key allowlists (`hasAll` + `hasOnly`), field types, string `.size()` bounds, regex patterns (`isValidId`), and `request.time` server timestamp checks.
4. **Temporal & Relational Integrity**: `createdAt`, `createdBy`, `memberId`, and `monthKey` are immutable on updates; related child/contact writes enforce `existsAfter(...)` atomicity.
5. **Settings & Legacy Isolation**: `/settings/*` forbids `list` and `delete`; legacy `/user_sessions` and `/admins` paths are locked down (`allow read, write: if false`).
