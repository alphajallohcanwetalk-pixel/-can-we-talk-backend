# Set up canwetalkvoice.com email on a phone

Written for: anyone who has a canwetalkvoice.com mailbox. Seven of the plan's ten are used: alpha.jalloh@, info@, books@, and since
31 December 2026 naomi.moraa@, blair.macharia@, alvie.quill@ and fetaru.faith@. Set the password first, then add the phone.

## The settings
| | Incoming (IMAP) | Outgoing (SMTP) |
|---|---|---|
| Server | mail.canwetalkvoice.com | mail.canwetalkvoice.com |
| Port | 993 | 465 |
| Security | SSL/TLS | SSL/TLS |
| Username | the whole email address | the whole email address |
| Password | the mailbox password | the same password |

Three things stop most phones:
1. The username must be the whole address, for example info@canwetalkvoice.com, not only "info".
2. The outgoing server needs the username and password too, even where the phone says "Optional".
3. The server is **mail**.canwetalkvoice.com in both places. If the phone fills in smtp.canwetalkvoice.com for outgoing or imap.canwetalkvoice.com for incoming, that works too (since 31 December 2026). canwetalkvoice.com alone never works: that is the website.

## iPhone
1. Settings, Apps, Mail, Mail Accounts, Add Account. (Older iPhones: Settings, Mail, Accounts, Add Account, Other, Add Mail Account.)
2. Type the whole email address, Next. Tap Add Other Account, then Mail Account.
3. Name, whole email address, mailbox password, any description. Next.
4. If it asks for servers: choose IMAP and fill in both boxes from the table above. Next, then Save.

The iPhone's own short steps: https://support.apple.com/en-us/102619

## iPhone (Gmail app)
1. Tap your picture, Add another account, Other (IMAP).
2. Type the whole email address, Next.
3. Type the mailbox password and mail.canwetalkvoice.com as the IMAP server, Next.
4. Type mail.canwetalkvoice.com again as the SMTP server, Next, then your name.

## Android (Gmail app)
1. Tap your picture, Add another account, Other.
2. Type the whole email address, Next, then choose Personal (IMAP).
3. Type the mailbox password. Check that both server names say mail.canwetalkvoice.com, ports 993 and 465, SSL/TLS.

## Laptop
The Gmail website on a laptop cannot open these mailboxes (Google stopped fetching mail from other addresses in 2026); only the phone app can.
1. Open https://webmail.canwetalkvoice.com, sign in with the whole email address and the mailbox password, and bookmark the page.
2. Or in Outlook, Apple Mail or Thunderbird: Add account, IMAP, and the settings from the table above.

## "Couldn't open connection to server"
The phone did not reach the mail server at all; the password was not checked yet. In this order:
1. The server box says canwetalkvoice.com without `mail.` in front (that is the website, no mail there), or has a typing mistake or a space.
2. Port and security do not match: 993 with SSL/TLS incoming, 465 with SSL/TLS outgoing. Not STARTTLS, not None.
3. The network blocks mail, or the server has blocked that connection after wrong passwords. Open https://webmail.canwetalkvoice.com on the
   same phone and network: if that page does not open either, switch between Wi-Fi and mobile data, or ask Registry Australia (1300 070 000) to unblock the address.
4. No server typing at all on Android: the free app Thunderbird (by Mozilla) reads the settings from autoconfig.canwetalkvoice.com by itself; only
   the address and password are needed. The answer it gets is right for every mailbox (checked 31 December 2026; not yet tried on a phone).
A message about security or a certificate means a server name other than mail. or smtp. was used.
Works at once on any phone: open webmail.canwetalkvoice.com in the browser, sign in, then Add to Home screen.

## If it still refuses
- Open https://webmail.canwetalkvoice.com with the same address and password. If that refuses too, the password is wrong:
  set a new one in cPanel, Email Accounts, Manage.
- If webmail works and the phone does not, delete the account from the phone and add it again; phones keep old settings.
- After several wrong passwords the server can block that internet connection for a while. Try mobile data instead of Wi-Fi.

## Why smtp.canwetalkvoice.com exists in cPanel
The mail server shows a certificate for a name only if cPanel knows that name as a domain. So smtp.canwetalkvoice.com is a cPanel
subdomain with an empty folder and its own certificate, renewed by AutoSSL. Do not delete it: phones that guess `smtp.` would refuse to send.
