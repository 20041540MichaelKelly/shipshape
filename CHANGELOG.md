# Changelog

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
