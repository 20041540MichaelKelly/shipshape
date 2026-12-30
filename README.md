# Shipshape: Kubernetes upgrade checker

[![CI](https://github.com/20041540MichaelKelly/shipshape/actions/workflows/ci.yml/badge.svg)](https://github.com/20041540MichaelKelly/shipshape/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/20041540MichaelKelly/shipshape)](https://github.com/20041540MichaelKelly/shipshape/releases/latest)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

**See what a Kubernetes upgrade will break while it is still a pull request.**

Shipshape reads your manifests and tells you what stops working between the
release you run and the one you are moving to, up to v1.38: API versions that are
gone, volumes that no longer mount, and values that newer API servers refuse.

```yaml
# .github/workflows/shipshape.yml
name: Kubernetes upgrade check
on: [pull_request]
permissions:
  contents: read
jobs:
  shipshape:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: 20041540MichaelKelly/shipshape@v1
        with:
          current: "1.34"  # what your cluster runs
          target: "1.37"   # what you are upgrading to
          paths: k8s       # files or folders, one per line
```

No account and no key. Your manifests stay on the runner.

## What you get

Every problem is marked on its line in the pull request, the job fails when
something would break, and the job summary has the whole report. For a small shop
on its way from v1.34 to v1.37 it says:

> **Not ready for v1.37: 2 of 6 resources use an API or feature that v1.37 no longer supports.**
>
> | Status | Resource | Uses | Replace with |
> |---|---|---|---|
> | Breaks at v1.36 | Deployment/storefront | `gitRepo volume` | an emptyDir volume filled by an init container |
> | Breaks at v1.36 | NetworkPolicy/allow-office | `CIDR with host bits or leading zeros` | the network address, for example 192.168.0.0/24 |
> | Controller retired | Ingress/storefront | `Ingress NGINX annotations` | Gateway API (HTTPRoute) or another maintained Ingress controller |
> | Deprecated since v1.33 | Endpoints/payments | `v1` | `discovery.k8s.io/v1 EndpointSlice` |

Both of those breaks pass `kubectl apply` on v1.34, and neither has anything to do
with an old `apiVersion`. No API version that clusters serve by default has been
removed since v1.32. What breaks upgrades now sits inside the objects, so Shipshape
looks there too.

| Input | Default | Meaning |
|---|---|---|
| `current` | required | Version the cluster runs now |
| `target` | required | Version you are upgrading to |
| `paths` | `.` | Files or folders, one per line |
| `fail-on` | `blocker` | `blocker`, `deprecated` or `none` |

The action runs in Docker, so it needs a Linux runner. Two more inputs,
`pr-comment` and `team-token`, belong to a Team plan that is not on sale yet.

## Add-ons and the rest of the upgrade

Your own manifests are half of it. cert-manager, Istio, Argo CD and other add-ons
each run on their own range of Kubernetes releases, and the action does not check
those. The website does, for free:
**[check your add-ons and manifests in the browser](https://shipshapek8s.com/?via=readme)**.
What you paste is never uploaded.

If you want the upgrade written out, the site sells an
[Upgrade Pack](https://shipshapek8s.com/?via=readme#pack): the steps in order with
the commands for EKS, GKE, AKS or kubeadm, the version each known add-on moves to,
and your manifests rewritten. €99 plus VAT, once, for every cluster of one company
for 12 months.

In the middle of an upgrade that went wrong? Here are the
[errors and how to fix each one](https://shipshapek8s.com/errors).

## Command line

### Install

Download a prebuilt binary for Linux, macOS or Windows (amd64 and arm64) from
the [latest release](https://github.com/20041540MichaelKelly/shipshape/releases/latest), unpack it and put `shipshape` on
your `PATH`. Each release includes a `SHA256SUMS` file. On Linux or macOS:

```sh
OS=linux ARCH=amd64   # or OS=darwin, ARCH=arm64
VERSION=$(curl -sSLo /dev/null -w '%{url_effective}' https://github.com/20041540MichaelKelly/shipshape/releases/latest | sed 's/.*v//')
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
    rev: v1.2.3
    hooks:
      - id: shipshape
        args: [--current=1.30, --target=1.36]
```

The hook checks the YAML and JSON files in each commit. pre-commit builds
it from source with Go.

## What it checks

**API versions.** Every removal in the official
[Deprecated API Migration Guide](https://kubernetes.io/docs/reference/using-api/deprecation-guide/)
since v1.16, and the beta versions that a cluster serves only where someone switched
them on, such as `resource.k8s.io/v1beta1` for device claims, which is gone in v1.38.
The dates agree with the ones in Kubernetes' own source code from v1.26 to v1.38. The
`v1` Endpoints and ComponentStatus deprecations are reported too. When no single API version spans the
upgrade (FlowSchema from 1.24 to 1.33, for example) it lists the steps to take.

**Fields, volumes and annotations.** Every field of Pods, pod templates
(Deployments, StatefulSets, DaemonSets, Jobs, CronJobs and the rest),
PersistentVolumes, Services, Ingresses and IngressClasses, with the line of the
field.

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

### What "ready" means, and what it does not

- **Releases outside the rules.** The report says so when the target is
  newer than the last release the rules were checked against, or the current
  release is older than v1.16. Shipshape will not call an upgrade ready on
  rules it does not have.
- **Not checked:** custom resources from operators such as cert-manager,
  Istio and Argo; alpha APIs; beta versions that no release has dropped yet, which
  a cluster serves only where someone switched them on
  ([KEP-3136](https://github.com/kubernetes/enhancements/tree/master/keps/sig-architecture/3136-beta-apis-off-by-default)).
  The report counts these resources as not checked, never as ready. Feature gates,
  component flags and node settings such as cgroup v1 are not in manifests at all.
- **Manifests, not live clusters, on purpose.** A cluster returns objects in
  its preferred API version, not the one they were written in, and the
  `last-applied-configuration` annotation can be removed by `kubectl patch`.
  Live scans therefore miss old versions or flag ones already fixed, as the
  [Pluto FAQ](https://pluto.docs.fairwinds.com/faq/) explains. Checking the
  manifests you deploy, in the pull request that changes them, avoids both.
- **Helm charts** have to be rendered with `helm template` first. Resources whose
  apiVersion still contains `{{ }}` are counted as skipped.

General linters validate a manifest against one release. They do not ask whether it
survives the way to another. In a study of 719 configuration defects from
open-source Kubernetes projects, 58 were version incompatibilities that mostly led
to crashes and outages, and the best of eight static analysis tools found 2% of
that kind ([Zhang, Paul, d'Amorim and Rahman](https://arxiv.org/abs/2512.05062)).

## Show that you are ready

```md
[![Kubernetes 1.37 ready](https://img.shields.io/badge/Kubernetes-1.37_ready-2f6f4f)](https://github.com/20041540MichaelKelly/shipshape)
```

[![Kubernetes 1.37 ready](https://img.shields.io/badge/Kubernetes-1.37_ready-2f6f4f)](https://github.com/20041540MichaelKelly/shipshape)

## Help, security and contributing

Something missing or wrong? [Open an issue](https://github.com/20041540MichaelKelly/shipshape/issues/new/choose),
ideally with the smallest manifest that shows it. How untrusted pull requests are
handled, and how to report a problem in private, is in [SECURITY.md](SECURITY.md).
New rules are welcome: [CONTRIBUTING.md](CONTRIBUTING.md) explains how.

If Shipshape saved you a broken upgrade, a
[star](https://github.com/20041540MichaelKelly/shipshape/stargazers) helps other
teams find it.

## Licence

Shipshape is free software under the [GNU Affero General Public License v3.0](LICENSE).
The licence covers Shipshape itself, not the manifests you check with it. If you run
a modified version as a network service, you must offer its source to that service's
users.

One directory is not open source: `web/pack/`, the add-on tables and the check that
uses them, has [its own licence](web/pack/LICENSE.txt). The Upgrade Pack is not in
this repository.
