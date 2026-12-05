# Shipshape

[![CI](https://github.com/20041540MichaelKelly/shipshape/actions/workflows/ci.yml/badge.svg)](https://github.com/20041540MichaelKelly/shipshape/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/20041540MichaelKelly/shipshape)](https://github.com/20041540MichaelKelly/shipshape/releases/latest)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/20041540MichaelKelly/shipshape?style=social)](https://github.com/20041540MichaelKelly/shipshape/stargazers)

Find the Kubernetes API versions in your manifests that stop being served
between the release you run and the release you are upgrading to. Run it
locally, or as a GitHub Action that fails a pull request on blockers.

No dependencies beyond the Go standard library. Nothing leaves your machine.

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
VERSION=1.1.0 OS=linux ARCH=amd64   # or OS=darwin, ARCH=arm64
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
```

`--fix` rewrites a file only where the apiVersion line is the single change
needed. Anything with renamed fields or changed behaviour is reported and
left alone.

Exit codes: `0` ready, `1` findings at or above `--fail-on`, `2` usage or
read error.

## What it checks

Every core API removal in the official
[Deprecated API Migration Guide](https://kubernetes.io/docs/reference/using-api/deprecation-guide/),
from v1.16 through v1.32, checked against releases up to v1.37. Also:

- the `v1` Endpoints and ComponentStatus deprecations;
- the Service `spec.externalIPs` field deprecation from v1.36
  ([KEP-5707](https://www.kubernetes.dev/resources/keps/5707/)), which matters
  before kube-proxy stops supporting it (planned from v1.40 at the earliest);
- multi-step migrations when no single API version spans the upgrade
  (FlowSchema from 1.24 to 1.33, for example).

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
| `web/index.html` | The website and free in-browser checker. One static file. |
| `cmd/shipshape` | The CLI, also the GitHub Action entry point. |
| `cmd/shipshape-server` | Licence server: Stripe webhook, Team tokens, signed licences. |
| `internal/check` | Parser, rules and reports. |
| `internal/license` | Signing and verifying licences. |
| `internal/server` | HTTP handlers and the account store. |
| `internal/ghcomment` | Pull request comment. |
| `Dockerfile`, `action.yml` | The GitHub Action. |
| `server.Dockerfile`, `fly.toml` | Licence server deployment. |
| `web/_headers` | Security headers for the site on Cloudflare Pages. |

## Running the paid plan (for the maintainer)

```sh
# 1. Create the signing keys. Commit the public key, keep the private one secret.
go run ./cmd/shipshape-server keygen
#    Paste the public key into PublicKey, and your server URL into
#    DefaultServer, in internal/license/license.go.

# 2. Run the server locally.
export STRIPE_WEBHOOK_SECRET=whsec_...   # from the Stripe webhook endpoint
export SHIPSHAPE_PRIVATE_KEY=...         # from keygen
export DATA_FILE=./accounts.json
go run ./cmd/shipshape-server

# 3. Deploy it (Fly.io shown; any host that runs a container works).
fly launch --no-deploy --copy-config
fly volumes create shipshape_data --size 1 --region lhr
fly secrets set STRIPE_WEBHOOK_SECRET=whsec_... SHIPSHAPE_PRIVATE_KEY=...
fly deploy
```

In Stripe: create a recurring price, a Payment Link for it that redirects to
`https://<your-server>/claim?session_id={CHECKOUT_SESSION_ID}` after payment,
and a webhook endpoint at `https://<your-server>/stripe/webhook` listening for
`checkout.session.completed`, `customer.subscription.updated` and
`customer.subscription.deleted`. Put the Payment Link in `SITE.teamCheckoutUrl`
in `web/index.html`.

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

Rules live in two places that must match: `internal/check/rules.go` and the
`RULES` array in `web/index.html`, which runs the same check in the browser.
`go test` fails if they differ, and `node test/web-engine.js web/index.html`
runs the browser engine against the same cases as the Go tests.

When a new Kubernetes release comes out, read its section of the Deprecated
API Migration Guide, add a `Rule` for each removal (in both files), then raise
`VerifiedThrough` in `rules.go`, `VERIFIED_THROUGH` and `MAX_VER` in
`web/index.html`.

## Licence

Shipshape is free software under the [GNU Affero General Public License v3.0](LICENSE).
You can use, change and share it. If you run a modified version as a network
service, you must offer its source to that service's users. The optional Team
plan features in this repository are covered by the same licence.

If it helps you, a [star on GitHub](https://github.com/20041540MichaelKelly/shipshape/stargazers) is the best thanks.
