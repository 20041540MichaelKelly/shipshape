# Security

## Reporting a problem

Report it privately through GitHub: [open a security advisory](https://github.com/20041540MichaelKelly/shipshape/security/advisories/new)
(Security tab, "Report a vulnerability") with details and steps to reproduce.
Please do not open a public issue for a vulnerability. You will get a reply
within three working days.

## How Shipshape is built to be safe

**Website.** The checker and the Upgrade Pack run entirely in the browser. The
site is served with a Content-Security-Policy that allows no inline script and
no outside resource, and whose `connect-src 'none'` stops scripts from opening a
connection. Text from manifests is escaped before it is shown.

**Checkout.** `worker/index.mjs` handles the only paths that are not static
files.

- It stores nothing. Whether something was paid is asked from Stripe each time,
  with a key that can only read.
- Only purchases made through Shipshape's own Payment Links unlock anything, and
  checkout does not open unless purchases can be unlocked.
- The page after paying shows no customer details, is never cached and sends no
  referrer. Request addresses are not logged, because a claim address unlocks a
  purchase.

**CLI and GitHub Action.** Files in a pull request are treated as untrusted:

- Symlinks are not followed, so a scan or `--fix` cannot read or write
  outside the repository.
- Files over 10 MB and file names with control characters are skipped.
- Text taken from manifests is escaped before it reaches workflow
  annotations, pull request comments or the job summary, and the plain
  report is fenced with `stop-commands`, so a crafted manifest cannot issue
  workflow commands, break the report or mention users.
- The Team token is only ever sent over HTTPS.
- A licence problem or an unreachable licence server never changes the
  result of the check.
- There are no third-party dependencies.

**Team licences.**

- A Team token is a subscription id signed with Ed25519, so there is no list of
  tokens to steal. A forged token is refused before Stripe is asked.
- Licences are signed with the same key, expire after 24 hours, and are only
  issued while the subscription is live.
- A leaked token is replaced by setting `shipshape_token_version` to 2 in the
  subscription's metadata in Stripe.

## Keeping it up to date

- CI runs `govulncheck` on every push and once a week.
- Dependabot opens pull requests for new base images and Actions.
- Build with a supported Go release. When Go ships a security release, publish
  a new version so the Action image picks it up.

## What the maintainer must protect

- `STRIPE_API_KEY`: a key with read access to Checkout Sessions, Payment Links,
  PaymentIntents and Charges, for the Team plan Subscriptions, and nothing else. Keep it only in Cloudflare
  as a secret. To rotate, make a new one in Stripe, replace it, then delete the
  old one.
- `SHIPSHAPE_PRIVATE_KEY`: anyone holding it can mint Team tokens and licences.
  Keep it only in Cloudflare as a secret. To rotate, run `keygen`, set the new
  private key and release a CLI with the new public key.
- The Stripe account itself, which holds customers' names and email addresses.
  Use two-step sign-in.
