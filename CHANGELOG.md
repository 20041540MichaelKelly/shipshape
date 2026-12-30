# Changelog

## v1.2.4

### Checks

- Beta versions that a cluster serves only where someone switched them on are now
  reported when a release drops them: ValidatingAdmissionPolicy and its binding
  (v1.34), VolumeAttributesClass, ServiceCIDR and IPAddress (v1.37), and the device
  claims of `resource.k8s.io/v1beta1` (v1.38). Shipshape used to call them ready.
- Custom resources, and alpha or beta versions without a rule, are counted as not
  checked. They used to count as ready. JSON reports have a new field for them,
  `summary.notChecked`.
- A document that is indented as a whole is read like any other. Only its API version
  was looked at before, not the fields inside, and it was not counted.

### Website

- The result says how many of your resources were not checked.
- The pages about v1.34, v1.37 and v1.38 name the beta versions those releases drop.

## v1.2.3

### Reports

- The text and Markdown reports and the GitHub job summary end with a line that
  says what they leave out, add-ons, and links to the free check for those. The
  link opens the website with the same two versions chosen. JSON, SARIF and
  annotations are as they were.

### GitHub Action

- Its description on the GitHub Marketplace now says that it finds fields newer API
  servers refuse, not only old API versions.

### Website

- Nineteen pages about errors people meet after an upgrade, each with the fix. The
  examples were run against real v1.34 and v1.38 API servers.

## v1.2.2

### GitHub Action

- Its name on the GitHub Marketplace is now "Shipshape: Kubernetes upgrade
  checker". Workflows stay the same: `uses: 20041540MichaelKelly/shipshape@v1`.

## v1.2.1

### Checks

- A PodSecurityPolicy in `extensions/v1beta1` now says what to use instead.

### Website

- The Upgrade Pack's code is no longer part of the page. The server sends it only
  to a browser with a paid order.
- For your own cluster the page now shows the first part of the plan and the
  outline of the rest. The example still shows a finished plan and rewritten
  manifests.
- An unlock link opens 50 browsers. A refund locks them again within a day.
- A saved copy of the Upgrade Pack does not run on another site or after the 12
  months.
- An add-on that is too new for the cluster is no longer told to move up.
- Keys and links from Stripe's practice account no longer open checkout or
  unlock anything on the real site.
- Helm charts that Shipshape has no data for are named as not checked, instead of
  being left out without a word. That covers Helm releases, Argo CD and Flux.
- Upgrade plans for Azure AKS need fewer node rollouts: its nodes may run three
  minor versions behind the control plane, not two. Before a node pool skips a
  version, the plan has you check that Azure offers it.
- Upgrade plans for self-managed clusters say to install the new kubeadm before
  each upgrade, and cover the other control plane nodes and their kubelets.
- Upgrade plans for Amazon EKS include the command that updates the VPC CNI,
  CoreDNS and kube-proxy, not only the one that lists their versions.
- The page says more exactly what the Upgrade Pack does and what it does not.
- Purchase and licence lookups are limited to 30 a minute for one visitor.

### Project

- The steps in the GitHub workflows are pinned to exact versions, and release
  builds do not use a cache.

## v1.2.0

### Checks

- Rules checked against **Kubernetes v1.38**, released on 16 December 2026.
- **IP and CIDR values that v1.36 rejects** (KEP-4858): leading zeros, host
  bits past the prefix, and IPv4-mapped IPv6, in NetworkPolicies, Services,
  Endpoints, EndpointSlices and pod templates.
- **Three more things that newer API servers refuse**: a time zone inside a
  CronJob's schedule (v1.29), the placeholder `caBundle: Cg==` in a
  CustomResourceDefinition (v1.31), and an autoscaler whose target has no API
  group (v1.34).
- Volumes and names written inline, such as `- {name: src, gitRepo: {...}}`
  and `metadata: {name: x}`, are now read, also when they run over several
  lines or hold quotes and commas.
- Team licences are fetched from https://shipshapek8s.com.

### Website

- Checks add-ons: paste `helm list -A` and see which of 15 common add-ons have
  to move, and which have no version for your target yet.
- Shows what EKS extended support costs you, and which release ends it.
- The Upgrade Pack, a one-time purchase: the upgrade as an ordered plan with
  commands, the version each add-on moves to, and your manifests rewritten.
- A page for each release from v1.33 to v1.38, and one on EKS extended support.
- New design. Fonts and scripts come from the site itself, and the security
  policy no longer allows inline scripts.

## v1.1.0

### Checks inside resources

Shipshape now reads every field of a manifest, not only `apiVersion` and
`kind`, and points each finding at the line of the field.

- **gitRepo volumes** break at v1.36 (KEP-5040). The API server still
  accepts them, so `kubectl apply` succeeds and the pod fails later.
- **In-tree volume types with no CSI migration** break at the release that
  removed them: `cephfs` and `rbd` (v1.31), `glusterfs` (v1.26), `flocker`,
  `quobyte` and `storageos` (v1.25), `scaleIO` (v1.22),
  `photonPersistentDisk` (v1.16). Checked in Pods, every pod template and
  PersistentVolumes.
- **In-tree cloud volume types** whose drivers were removed (EBS, Azure Disk,
  Azure File, Cinder, GCE PD, vSphere, Portworx) are reported as needing the
  matching CSI driver.
- **Ingress NGINX**, retired on 24 March 2026: Ingresses with
  `nginx.ingress.kubernetes.io/*` annotations and IngressClasses with the
  `k8s.io/ingress-nginx` controller.
- **Seccomp alpha annotations** (ignored from v1.25) and **AppArmor beta
  annotations** (deprecated from v1.30).
- **Service `spec.externalIPs`**, deprecated in v1.36 (KEP-5707).

### Reports and tooling

- `--format json`, with a `schemaVersion`, for scripts and dashboards.
- A pre-commit hook (`id: shipshape`).
- A resource with several findings is counted once, by its most serious one.
- Every report says when the target is newer than the release the rules were
  last checked against (v1.37), or the current release predates v1.16.
- Kustomization, kubeconfig, kind and component config files are left out of
  the counts.
- `shipshape --version`, and prebuilt binaries for Linux, macOS and Windows
  (amd64 and arm64) on every release.

### Project

- Licensed under AGPL-3.0, with a contributing guide, issue templates and
  private security reporting.

## v1.0.0

First release: API version removals from v1.16 through v1.32 in the CLI,
the GitHub Action and the website.
