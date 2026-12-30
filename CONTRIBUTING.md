# Contributing to Shipshape

Thanks for helping. Bug reports, new rules and fixes are all welcome.

## Quick start

```sh
git clone https://github.com/20041540MichaelKelly/shipshape
cd shipshape
go test ./...
for t in test/*.js test/*.mjs; do node "$t"; done
go run ./cmd/shipshape --current 1.24 --target 1.33 testdata
```

You need Go (see `go.mod`) and Node.js 22 or later for the website tests. There are
no other dependencies.

## The most useful contribution: rules

When a Kubernetes release removes or deprecates an API, Shipshape needs a rule
for it. Rules live in two places that must match:

1. `internal/check/rules.go`
2. the `RULES` array in `web/engine.js` (the in-browser checker)

`go test ./...` fails if the two differ.

Fields, volume types and annotations are `FieldRules` in `rules.go` and
`FIELD_RULES` in `web/engine.js`. `FIELD_RULES` is strict JSON between two
markers; when it differs from Go, `go test` prints the JSON to paste. Add a
case for a new field rule to `test/fields.yaml` and to the expectations in
both `internal/check/fields_test.go` and `test/web-engine.js`. Each rule should cite its section of
the [Deprecated API Migration Guide](https://kubernetes.io/docs/reference/using-api/deprecation-guide/).
When you have checked a new release, raise `VerifiedThrough` in `rules.go`
and `VERIFIED_THROUGH` and `MAX_VER` in `web/engine.js`.

When a new Kubernetes release comes out, also add its dates and checks to
`web/pack/data.js` and its intro to `scripts/pages.js`, then run
`node scripts/pages.js`.

The pages about errors after an upgrade (`web/errors/`) come from
`scripts/removed.js`. Run every new example against a real API server first:
`node test/pages.js` only knows what the checker knows.

## Where things are

| Path | What it is |
|---|---|
| `web/` | The website: static files, no build step. |
| `web/engine.js` | The checker as it runs in the browser. |
| `web/pack/` | The add-on check, its tables and the example's finished plan. [Its own licence](web/pack/LICENSE.txt). |
| `worker/index.mjs` | A Cloudflare Worker: checkout links, the page after paying, the lock on the Upgrade Pack, and Team licences. |
| `scripts/pages.js` | Writes `web/upgrade/`, `web/errors/`, `web/eks-extended-support.html` and the sitemap. |
| `scripts/removed.js` | The errors people meet after an upgrade, each with its fix. |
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

To see the site with its real headers, run `npx wrangler dev`. Cloudflare publishes
`main` to https://shipshapek8s.com.

## Pull requests

- Keep each pull request to one change, with a test that fails without it.
- Run `gofmt -l .`, `go vet ./...`, `go test ./...` and the Node tests before
  you push. CI runs the same checks.
- Keep to the Go standard library. A new dependency needs a strong reason.
- If a manifest crashes the parser or gives a wrong verdict, add it (trimmed)
  as a test case.

## Reporting bugs

Open an issue with the smallest manifest that shows the problem, the
`--current` and `--target` versions you used, and what you expected. Remove
anything private first.

Security problems should not go in public issues. See [SECURITY.md](SECURITY.md).

## Licence

Shipshape is licensed under the GNU AGPL v3.0. By contributing you agree that
your contribution is licensed under the same terms.

The add-on tables in `web/pack/` are not open source, and the Upgrade Pack is not
in this repository. If you find a mistake in either, please open an issue instead
of a pull request.
