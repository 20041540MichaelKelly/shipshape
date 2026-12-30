# Shipshape

[![CI](https://github.com/20041540MichaelKelly/shipshape/actions/workflows/ci.yml/badge.svg)](https://github.com/20041540MichaelKelly/shipshape/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/20041540MichaelKelly/shipshape)](https://github.com/20041540MichaelKelly/shipshape/releases/latest)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/20041540MichaelKelly/shipshape?style=social)](https://github.com/20041540MichaelKelly/shipshape/stargazers)

Find what in your Kubernetes manifests stops working between the release you
run and the release you are upgrading to: API versions that are no longer
served, volume types the kubelet no longer mounts, and deprecated fields and
annotations. Run it locally, as a pre-commit hook, or as a GitHub Action that
fails a pull request on blockers.

No dependencies beyond the Go standard library. Nothing leaves your machine.

You can also [check a cluster in your browser](https://shipshapek8s.com). The
website checks your add-ons as well, and sells an
[Upgrade Pack](https://shipshapek8s.com/#pack): your upgrade as an ordered
plan, with your manifests rewritten.

**If Shipshape saves you a broken upgrade, please [give it a star ⭐](https://github.com/20041540MichaelKelly/shipshape/stargazers).**
It is free, open source, and stars are how other teams find it.

## GitHub Action

```yaml
# .github/workflows/shipshape.yml
name: Upgrade readiness
on: [pull_request]
jobs:
  shipshape:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: 20041540MichaelKelly/shipshape@v1
        with:
          current: "1.24"
          target: "1.33"
          paths: |
            k8s
            deploy/rendered.yaml
```

Findings appear as annotations on the changed files, and a full report is
written to the job summary. The job fails when any resource would stop
working at the target version.

| Input | Default | Meaning |
|---|---|---|
| `current` | required | Version the cluster runs now |
| `target` | required | Version you are upgrading to |
| `paths` | `.` | Files or directories, one per line |
| `fail-on` | `blocker` | `blocker`, `deprecated` or `none` |
| `pr-comment` | `false` | Post the report as one pull request comment (Team plan) |
| `team-token` | empty | Team token, from a repository secret |

The action runs in Docker, so it needs a Linux runner.

### Team plan

Not on sale yet. The inputs below do nothing without a Team token.

```yaml
permissions:
  contents: read
  pull-requests: write
steps:
  - uses: actions/checkout@v4
  - uses: 20041540MichaelKelly/shipshape@v1
    with:
      current: "1.24"
      target: "1.33"
      pr-comment: true
      team-token: ${{ secrets.SHIPSHAPE_TOKEN }}
```

Team adds one pull request comment that is edited in place on every push, and
`--format sarif` for GitHub code scanning. If the licence server cannot be
reached the check still runs; only the comment is skipped.

## Command line

### Install

Download a prebuilt binary for Linux, macOS or Windows (amd64 and arm64) from
the [latest release](https://github.com/20041540MichaelKelly/shipshape/releases/latest), unpack it and put `shipshape` on
your `PATH`. Each release includes a `SHA256SUMS` file. On Linux or macOS:

```sh
VERSION=1.2.2 OS=linux ARCH=amd64   # or OS=darwin, ARCH=arm64
curl -sSL https://github.com/20041540MichaelKelly/shipshape/releases/download/v$VERSION/shipshape_${VERSION}_${OS}_${ARCH}.tar.gz | tar -xz
sudo mv shipshape_${VERSION}_${OS}_${ARCH}/shipshape /usr/local/bin/
shipshape --version
```

Or build it with Go:

```sh
go install github.com/20041540MichaelKelly/shipshape/cmd/shipshape@latest
```

### Use

```sh
shipshape --current 1.24 --target 1.33 ./k8s
helm template ./chart | shipshape --current 1.24 --target 1.33 -
shipshape --current 1.24 --target 1.33 --format markdown ./k8s > report.md
shipshape --current 1.24 --target 1.33 --fix ./k8s
shipshape --current 1.35 --target 1.36 --format json ./k8s > report.json
```

`--format json` gives a stable, versioned shape (`schemaVersion`) for
scripts and dashboards: a summary, the verdict and one entry per finding
with its rule id, file and line.

`--fix` rewrites a file only where the apiVersion line is the single change
needed. Anything with renamed fields or changed behaviour is reported and
left alone.

Exit codes: `0` ready, `1` findings at or above `--fail-on`, `2` usage or
read error.

### pre-commit

```yaml
# .pre-commit-config.yaml
repos:
  - repo: https://github.com/20041540MichaelKelly/shipshape
    rev: v1.2.2
    hooks:
      - id: shipshape
        args: [--current=1.30, --target=1.36]
```

The hook checks the YAML and JSON files in each commit. pre-commit builds
it from source with Go.

## What it checks

### API versions

Every core API removal in the official
[Deprecated API Migration Guide](https://kubernetes.io/docs/reference/using-api/deprecation-guide/),
from v1.16 through v1.32, checked against releases up to v1.38, plus the
`v1` Endpoints and ComponentStatus deprecations. When no single API version
spans the upgrade (FlowSchema from 1.24 to 1.33, for example) it lists the
steps to take.

### Fields, volumes and annotations

No core API version has been removed since v1.32. What breaks upgrades now
is inside the objects, and most of it still passes `kubectl apply`: the API
server accepts the object and the pod fails later. Shipshape reads every
field of Pods, pod templates (Deployments, StatefulSets, DaemonSets, Jobs,
CronJobs and the rest), PersistentVolumes, Services, Ingresses and
IngressClasses, and reports the line of the field.

| Check | From | Result |
|---|---|---|
| `gitRepo` volumes ([KEP-5040](https://www.kubernetes.dev/resources/keps/5040/)) | v1.36 | **Breaks**: the kubelet will not start the pod |
| In-tree `cephfs` and `rbd` volumes | v1.31 | **Breaks**: no CSI migration |
| In-tree `glusterfs` (v1.26), `flocker`, `quobyte`, `storageos` (v1.25), `scaleIO` (v1.22), `photonPersistentDisk` (v1.16) | as listed | **Breaks** |
| In-tree `cinder` (v1.26), `awsElasticBlockStore`, `azureDisk` (v1.27), `gcePersistentDisk` (v1.28), `azureFile`, `vsphereVolume` (v1.30), `portworxVolume` (v1.36) | as listed | Notice: works only with the matching CSI driver installed |
| `TZ=` or `CRON_TZ=` in a CronJob's `spec.schedule` | v1.29 | **Breaks**: the API server refuses to create it. Use `spec.timeZone` |
| The placeholder `caBundle: Cg==` in a CustomResourceDefinition | v1.31 | **Breaks**: the custom resource is not served until a real certificate replaces it |
| An autoscaler whose `scaleTargetRef` names no API group | v1.34 | **Breaks**: the API server refuses to create it |
| IP and CIDR values with leading zeros or host bits, such as `010.0.0.5` or `192.168.0.5/24`, and IPv4-mapped IPv6 ([KEP-4858](https://www.kubernetes.dev/resources/keps/4858/)) | v1.36 | **Breaks**: the API server rejects the object when it is created |
| Service `spec.externalIPs` ([KEP-5707](https://www.kubernetes.dev/resources/keps/5707/)) | v1.36 | Notice: deprecated; kube-proxy support planned to end from v1.40 at the earliest |
| Seccomp alpha annotations | v1.25 | Notice: ignored, so the profile is not applied |
| AppArmor beta annotations | v1.30 | Notice: deprecated in favour of `securityContext.appArmorProfile` |
| `nginx.ingress.kubernetes.io/*` annotations, IngressClass `k8s.io/ingress-nginx` | any release | Notice: [Ingress NGINX was retired](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/) on 24 March 2026 |

A resource with several problems counts once, by its most serious one.

Kustomization, kubeconfig, kind and component configuration files
(`kubelet.config.k8s.io`, `kubeproxy.config.k8s.io` and similar) are
recognised and left out of the counts, so they cannot inflate "ready".

### What a "ready" verdict does and does not mean

- **Releases outside the rules.** The report says so when the target is
  newer than the last release the rules were checked against, or the current
  release is older than v1.16. Shipshape will not call an upgrade ready on
  rules it does not have.
- **Not checked:** custom resources from operators such as cert-manager,
  Istio and Argo; alpha APIs; beta APIs a cluster only serves when explicitly
  enabled (new beta APIs have been off by default since v1.24,
  [KEP-3136](https://github.com/kubernetes/enhancements/tree/master/keps/sig-architecture/3136-beta-apis-off-by-default));
  feature gates, component flags and node settings such as cgroup v1.
- **Manifests, not live clusters, on purpose.** A cluster returns objects in
  its preferred API version, not the one they were written in, and the
  `last-applied-configuration` annotation can be removed by `kubectl patch`.
  Live scans therefore miss old versions or flag ones already fixed, as the
  [Pluto FAQ](https://pluto.docs.fairwinds.com/faq/) explains. Checking the
  manifests you deploy, in the pull request that changes them, avoids both.

### Why this check exists

In a study of 719 configuration defects from open-source Kubernetes projects,
Zhang, Paul, d'Amorim and Rahman list *version incompatibility* (an API
Kubernetes no longer serves) as a category of its own, with 58 defects that
mostly led to crashes and outages. Of the eight static analysis tools they
evaluated, the best reached a recall of 0.02 on that category
([Configuration Defects in Kubernetes](https://arxiv.org/abs/2512.05062)).
General linters validate a manifest against one schema; they do not ask
whether it survives the upgrade from the release you run to the one you
want. That question is the whole of Shipshape.

Helm charts must be rendered with `helm template` first. Resources whose
apiVersion still contains `{{ }}` are counted as skipped.

## Repository layout

| Path | What it is |
|---|---|
| `web/` | The website: static files, no build step. |
| `web/engine.js` | The checker as it runs in the browser. |
| `web/pack/` | The add-on check, its tables and the example's finished plan. [Its own licence](web/pack/LICENSE.txt). |
| `worker/index.mjs` | A Cloudflare Worker: checkout links, the page after paying, the lock on the Upgrade Pack, and Team licences. |
| `scripts/pages.js` | Writes `web/upgrade/`, `web/eks-extended-support.html` and the sitemap from the tables. |
| `scripts/releases.js` | Says which add-on and Kubernetes releases the tables are missing. |
| `cmd/shipshape` | The CLI, also the GitHub Action entry point. |
| `cmd/shipshape-server` | `keygen` makes the key that signs Team licences. The server in it is no longer used: the Worker does its job. |
| `internal/check` | Parser, rules and reports. |
| `internal/license` | Signing and verifying licences. |
| `internal/server` | Part of the old server. |
| `internal/ghcomment` | Pull request comment. |
| `Dockerfile`, `action.yml` | The GitHub Action. |
| `server.Dockerfile`, `fly.toml` | Deployment of the old server. |
| `web/_headers`, `wrangler.jsonc` | Security headers and settings for Cloudflare. |

## Running the shop (for the maintainer)

Cloudflare publishes `main` to https://shipshapek8s.com. The buy buttons say
that checkout is not open until the first two settings below exist, so nobody
can pay for something that cannot be unlocked.

1. **Stripe.** Create a product called Shipshape Upgrade Pack with a one-time
   price of €99, and a Payment Link for it that redirects to
   `https://shipshapek8s.com/claim?session_id={CHECKOUT_SESSION_ID}` after
   payment. Give the link the metadata `shipshape_plan` = `pack`: that keeps
   earlier purchases working if you replace the link later, for example to change
   the price. Turn on [Managed Payments](https://docs.stripe.com/payments/managed-payments)
   first and create the link with it, because it cannot be added to a link later.
   Stripe is then the seller and handles VAT, receipts and disputes. The product
   needs the tax code `txcd_10103001`, software as a service for business use.
2. **Cloudflare.** Workers, shipshape, Settings, Variables and Secrets. Add the
   key first and the link last, after step 3: the buy buttons open as soon as
   both are there.

   | Name | Type | Value |
   |---|---|---|
   | `PACK_CHECKOUT_URL` | Text | The Payment Link |
   | `STRIPE_API_KEY` | Secret | A key with custom permissions: Read for Checkout Sessions, Payment Links, PaymentIntents, and Charges and Refunds. Nothing else |
   | `SUPPORT_EMAIL` | Text | Optional, support@shipshapek8s.com if not set |
   | `TEST_CHECKOUT` | Text | Never on the real site. Any value lets keys and links from Stripe's practice account work. Without it they count as not set, because there anyone can pay with a made-up card |
   | `TEAM_CHECKOUT_URL` | Text | Only for the Team plan: a Payment Link with a monthly price |
   | `SHIPSHAPE_PRIVATE_KEY` | Secret | Only for the Team plan. Its Stripe key also has to read Subscriptions, and Bot Fight Mode has to be off, because it stops the CLI from fetching licences. From `go run ./cmd/shipshape-server keygen`. The public key goes into `internal/license/license.go` |

3. **Test it.** Allow promotion codes on the link, make a code for 100% off that
   works once, and buy with it by opening the Payment Link itself. Stripe asks for no card and charges nothing, and
   the page you land on has to unlock the site.
4. **Before the first sale**, put your trading name and postal address in
   `web/terms.html`. EU rules ask sellers for both.

**A buyer lost their link.** Find the payment in Stripe and copy the id that
starts with `cs_live_` from its `checkout.session.completed` event. Their link is
`https://shipshapek8s.com/claim?session_id=` followed by that id.

**Refunds.** Refund the payment in Stripe. The buyer's link then stops working, and
browsers it opened are locked within a day. A partial refund changes nothing.

**The Upgrade Pack's code** is in the private repository `shipshape-pack`, which
Cloudflare publishes as a Worker of the same name without an address. Only the
Worker in this repository can reach it, through the binding `PACK` in
`wrangler.jsonc`.

**An unlock link got out.** Find its reference, `SS-` and eight characters: it is
on the buyer's page and in the first line of any copy of the Pack. In Cloudflare,
open Storage, KV, `shipshape-unlocks`, and set the value of that key to `closed`.
The link, and every browser it opened, stop working the next time they load the
site. Then send the buyer a code for 100% off that works once. A buyer who needs more than 50 browsers
gets there by deleting the key, which starts the count again.

**Limits.** One visitor gets 30 purchase lookups a minute (`ratelimits` in
`wrangler.jsonc`), because each is a request to Stripe, which allows only so
many a second for the whole account.

Each click on a buy button is one line in the Worker's logs, with the button it
came from and nothing about the visitor.

GitHub checks once a day that the site is up and that purchases can be unlocked
(`.github/workflows/watch.yml`), and sends an email when that fails.

**Keep the tables fresh.** The Pack is only worth its price while its add-on
tables are right. CI runs `node scripts/releases.js` every Monday and fails when
an add-on or Kubernetes has a release the tables do not know. To update: edit
`web/pack/data.js` from each project's page, run `node scripts/pages.js`, then in
the private repository `node build.mjs --example` and `node test/pack.js`, and
here `node test/addons.js`.

## Security

See [SECURITY.md](SECURITY.md) for how untrusted pull request content, tokens
and licences are handled, and how to report a problem.

## Contributing

Issues and pull requests are welcome, especially new rules when a Kubernetes
release removes an API. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

```sh
go test ./...
go build ./cmd/shipshape
```

Rules live in two places that must match: `internal/check/rules.go` and
`web/engine.js`, which runs the same check in the browser. API rules are
`Rules` and `RULES`; field rules are `FieldRules` and `FIELD_RULES`, which
is strict JSON so `go test` can compare it and print the JSON to paste when
the two differ. `node test/web-engine.js` runs the browser engine against the
same cases as the Go tests, including the shared `test/fields.yaml`.
`node test/addons.js` tests the add-on check and `node test/worker.mjs` the
checkout and the lock on the Upgrade Pack.

To see the site with its real headers, run `npx wrangler dev`.

When a new Kubernetes release comes out, read its section of the Deprecated
API Migration Guide, add a `Rule` for each removal (in both files), then raise
`VerifiedThrough` in `rules.go`, `VERIFIED_THROUGH` and `MAX_VER` in
`web/engine.js`. Add its dates and checks to `web/pack/data.js` and its intro to
`scripts/pages.js`.

## Licence

Shipshape is free software under the [GNU Affero General Public License v3.0](LICENSE).
You can use, change and share it. If you run a modified version as a network
service, you must offer its source to that service's users. The optional Team
plan features in this repository are covered by the same licence.

One directory is not: `web/pack/`, the add-on tables and the check that uses them,
has [its own licence](web/pack/LICENSE.txt). The Upgrade Pack is not in this
repository and is sold at https://shipshapek8s.com.

If it helps you, a [star on GitHub](https://github.com/20041540MichaelKelly/shipshape/stargazers) is the best thanks.
