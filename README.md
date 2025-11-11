## Overview

I-Bot is a Next.js application for managing organizations, inventory, and project resources. Authentication is handled with NextAuth credentials + email codes, while Prisma (SQLite in development) stores users, organizations, and global role assignments.

## Development

1. Install dependencies
	```bash
	npm install
	```
2. Apply Prisma schema and generate the client
	```bash
	npm run prisma:db:push
	npm run prisma:generate
	```
3. Seed demo data (creates demo users and inventory)
	```bash
	npm run seed
	```
4. Start the dev server
	```bash
	npm run dev
	```

The app runs at [http://localhost:3000](http://localhost:3000). Demo credentials are shown when the seed script completes.

## Organization overview

- Visit `/orgs/{slug}` to see each organization’s snapshot: roster with badge hierarchy, historical projects (including materials), current inventory, and (for holders/managers/admins) outstanding project requests.
- Authorized members can remove teammates with an equal or lower rank directly from the roster, while everyone can review who’s involved and their published status message.

## Managing global administrators

If you need to elevate an existing account (for example, one that predates the new global admin system), run:

```bash
npm run grant:global-admin -- user@example.com [optionalNewPassword]
```

The command will:

- Ensure the user is recorded as a global admin.
- Mark the email as verified if it wasn’t already.
- Optionally set a replacement password when you provide the third argument.

After running the command you can sign in with the updated account and manage other global admins from the app’s Status Controls page.

## Account deletion

Users can delete their own account from the Profile page. Deletion removes:

- The profile record and status message
- Organization memberships
- Global admin assignments (unless they are the final global admin)
- Projects and resource requests created or owned by the user

The action is irreversible. To protect operations the last remaining global admin must transfer the role before deleting their account.
