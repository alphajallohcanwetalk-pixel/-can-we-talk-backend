# Keeping canwetalkvoice.com online without the Serv hosting plan

Written for: whoever does the move (the site owner or B&A Developers). About 30 minutes, plus up to a day
for the change to spread.

## Status on 30 December 2026: no longer urgent
The plan is active in the Registry Australia dashboard and renews by itself on 3 March 2027. Only follow this page if the
plan is ever cancelled, and first export the zone again: five records were added on 30 December (see LOG).

## Status on 3 December 2026: NOT MOVED, do it today
The plan was due to end on 1 December 2026, but the nameservers are still ns1/ns2/ns3.serv.com.au (checked at the
.com registry and on ns1.serv.com.au; zone serial 2026110303) and Serv still answers, so the site and webmail are up
for now, on borrowed time. No DNSSEC on the domain (nothing to switch off first). docs/dns/canwetalkvoice.com.zone was
checked against the live Serv records on 3 December and updated (it now also has the cPanel names and the long Serv
DKIM key split into two strings so the import accepts it).

Order for today, with no downtime:
1. Serv client area: check the hosting plan. If it can still be renewed for one month, do it (the mailboxes and the old
   nameservers live on it). The domain itself is separate and paid until 3 September 2027.
2. Before anything else, save the mail: open webmail.canwetalkvoice.com (or an email app over IMAP) for info@, books@
   and alpha.jalloh@ and export or copy what must be kept.
3. Cloudflare: create the account, Add site canwetalkvoice.com, Free plan. Delete whatever the scan found, then
   DNS > Records > Import: docs/dns/canwetalkvoice.com.zone. Every record **DNS only** (grey cloud).
4. Compare the list with step 4 below (website: four A + www CNAME; Resend: `send` MX and TXT, `resend._domainkey`,
   `_dmarc`). Leave DNSSEC off for now.
5. Serv client area > Domains > canwetalkvoice.com > Nameservers: replace ns1/ns2/ns3.serv.com.au with Cloudflare's
   two. Save. Old and new nameservers give the same answers, so visitors see no gap while the change spreads (up to 48 h).
6. Check: `nslookup -type=NS canwetalkvoice.com 1.1.1.1` shows Cloudflare; https://canwetalkvoice.com and www open;
   GitHub repository Settings > Pages still shows the domain with HTTPS; Resend still shows the domain verified.
7. Mail (incoming stops when Serv's server goes, sending through Resend keeps working): turn on Cloudflare Email
   Routing and forward info@, books@ and alpha.jalloh@ to inboxes Alpha reads (it replaces the apex MX and SPF records),
   or set up Zoho Mail. Do not touch the `send` and `resend._domainkey` records.
8. Once Serv is gone, delete in Cloudflare: mail, webmail, autodiscover, autoconfig, cpanel, webdisk, whm, cpcalendars, foundation,
   `_autodiscover._tcp` and `default._domainkey`.

## Why
The website runs on GitHub Pages and does not need the Serv cPanel plan. But the domain's DNS (the
address book that tells browsers where canwetalkvoice.com is) is on Serv's nameservers (ns1 to
ns3.serv.com.au), which come with the hosting plan. When the plan ends in December 2026 the address book can
go with it, and the website would go offline even though GitHub is still serving it. Moving the DNS to a free
DNS host removes that dependency. The domain itself stays registered (paid until 3 September 2027,
registrar Synergy Wholesale, managed in the Serv account).

## Steps
1. Create a free Cloudflare account (cloudflare.com) with the site owner's email.
2. Add a site: `canwetalkvoice.com`, Free plan. When Cloudflare offers to scan records, continue.
3. DNS > Records > Import and Export > Import: upload `docs/dns/canwetalkvoice.com.zone` from this repo.
   Make sure every record shows **DNS only** (grey cloud), not proxied.
4. Check the list against the live records (`nslookup -type=TXT canwetalkvoice.com` etc.). The website
   needs: four A records 185.199.108.153 to 185.199.111.153, `www` CNAME `alphajallohcanwetalk-pixel.github.io`,
   and the Resend records on `send` and `resend._domainkey`.
5. Cloudflare shows two nameservers (like `xxx.ns.cloudflare.com`). In the Serv client area, open the domain
   canwetalkvoice.com > Nameservers, replace ns1/ns2/ns3.serv.com.au with Cloudflare's two, save.
6. Within a few hours Cloudflare says the site is Active. Check https://canwetalkvoice.com and
   https://www.canwetalkvoice.com open, and that GitHub (repository Settings > Pages) still shows the custom
   domain with HTTPS.
7. Email: the mailboxes (mail.canwetalkvoice.com) still live on the Serv plan and stop when it ends. Before
   then, move them (for example Zoho Mail free: add its MX, SPF and DKIM records in Cloudflare, remove the Serv
   mail records) or renew the plan.

## Going back
Put Serv's nameservers back in the Serv client area (only while the plan is active).
