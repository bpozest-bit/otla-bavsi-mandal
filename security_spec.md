# Security Specification — Otla Bavsi Mitra Mandal, Nayagaon

## 1. Data Invariants
1. **Restricted Access**: Unauthenticated users or users whose Google email is not verified (`email_verified != true`) cannot read or write any Mandal collection.
2. **Registered Member Gate**: Only users who are Admin (`isBootstrappedAdmin()` or present in `/admins/{uid}`) OR have a verified `/user_sessions/{uid}` linked to an active `/member_lookup/{mobileHash}` can read Mandal records.
3. **PII Isolation**: Member mobile numbers (`/members/{memberId}/private/contact`) and donor mobile numbers (`/donations/{donationId}/private/contact`) are strictly isolated in subcollections readable only by Admins (or the owning member for their own contact).
4. **Role Escalation Prevention**: A non-admin user creating `/user_sessions/{uid}` cannot set `role: 'admin'` and cannot bind to a `mobileHash` that does not exist in `/member_lookup`.
5. **Financial Integrity**: Only Admins can create, update, or delete `/contributions`, `/donations`, `/expenses`, `/notices`, `/members`, `/member_lookup`, and `/settings`.
6. **Temporal & Structural Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`; `createdAt` and creator/owner IDs are immutable after creation; all string fields have strict `.size()` bounds; all IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated List Scrape**: `GET /members` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `GET /contributions` with `email: 'bpozest@gmail.com'` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Unregistered User Read**: `GET /expenses` by signed-in verified user with no `/user_sessions/{uid}` and not Admin -> `PERMISSION_DENIED`.
4. **Member List Enumeration of Lookup**: `LIST /member_lookup` by non-admin -> `PERMISSION_DENIED`.
5. **Self-Admin Escalation**: `CREATE /user_sessions/{uid}` with `role: 'admin'` by non-admin -> `PERMISSION_DENIED`.
6. **Ghost Field Shadow Write**: `CREATE /expenses/{id}` with extra field `isApproved: true` -> `PERMISSION_DENIED`.
7. **PII Blanket Read**: `GET /members/mem1/private/contact` by another registered member -> `PERMISSION_DENIED`.
8. **Donor PII Read**: `GET /donations/don1/private/contact` by non-admin member -> `PERMISSION_DENIED`.
9. **Member Financial Tampering**: `UPDATE /contributions/c1` setting `status: 'paid'` by non-admin member -> `PERMISSION_DENIED`.
10. **Admin PIN Theft**: `GET /settings/admin_security` by non-admin member -> `PERMISSION_DENIED`.
11. **ID Poisoning**: `CREATE /members/{1500-char-id}` by admin -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: `CREATE /notices/n1` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
