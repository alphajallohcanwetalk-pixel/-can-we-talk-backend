# Team and roles: who may change what

For the Founder and Director. Back to the [BRAIN](BRAIN.md).

## Give somebody a role
1. The person makes a free account on canwetalkvoice.com (Sign in, then Create account) and confirms the email.
2. You sign in, open **Dashboard**, then **Team and roles**, and press **Add a person**.
3. Type their email address and tick their roles. One person can hold several; what the roles allow adds up.
4. Press **Save**. They get an email that says what they can do and how to start. Their dashboard shows only their parts.

To change roles later press **Change roles**. **Remove access** takes the person out of the team; their reader account stays. Both count at once.

## The roles that are ready

| Role | May change or see |
|---|---|
| Events Manager | Events and registrations, gallery |
| Social Media and Publications | Articles, programmes and press, gallery, newsletter, reader comments, social media links, visits |
| Secretariat | Messages, events and registrations, programmes and press, newsletter |
| Website and IT | Website health and backups, About page, social media links, gallery, visits |
| Sales Manager | Orders, prices, stock and postage, sales figures, visits |
| Books and Articles Editor | Books (not prices), articles, audiobooks, gallery, reader comments |
| Finance | Sales figures only. Changes nothing |
| Readers and Community | Messages, reader comments, newsletter |

You can change every one of them, delete one that nobody holds, or press **Create a role**, give it a name and tick what it may do.

## What only you can do
Give, change and remove roles, and send a test notification to every phone. Sign in settings are for you and the developer.

## Keep it safe
- Give each person only what the work needs. Orders and Messages show people's names, addresses and letters.
- Ask everybody in the team to switch on the second step in **Security** in the dashboard.
- **Recent activity**, under the roles, shows who changed what.
- One account per person. Never share a password.

## For the developer
The permissions are in `backend/lib/staff.js`; every address in the API asks for one with `can('...')` from `backend/middleware/auth.js`. The dashboard only hides what the API would refuse (`TAB_NEEDS`, `MAY` and `data-need` in `frontend/app.html`). `backend/lib/roles.test.js` tries every address with every permission. A new permission also goes in the check on `team_roles.permissions` (migration 022) with a new migration.
