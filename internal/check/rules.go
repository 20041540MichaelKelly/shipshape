// Package check finds Kubernetes API versions that stop being served
// between two releases. Rules follow the official Deprecated API Migration
// Guide: https://kubernetes.io/docs/reference/using-api/deprecation-guide/
package check

import (
	"fmt"
	"strings"
)

// Rule describes one API version that is no longer served from release
// v1.<Removed>. Versions are Kubernetes minor numbers (25 means v1.25).
type Rule struct {
	APIVersion string
	Kinds      []string
	Removed    int
	Repl       string // replacement apiVersion, empty when there is none
	Since      int    // first release serving Repl
	Notes      string // field or behaviour changes
	Manual     bool   // true when more than the apiVersion line must change
}

// Deprecation describes an API that is deprecated but still served.
type Deprecation struct {
	APIVersion string
	Kinds      []string
	Deprecated int
	Repl       string
	Notes      string
}

const (
	daemonSetNotes  = "spec.templateGeneration is removed. spec.selector is now required and immutable. updateStrategy defaults to RollingUpdate."
	deploymentNotes = "spec.rollbackTo is removed. spec.selector is now required and immutable. Defaults change: progressDeadlineSeconds 600, revisionHistoryLimit 10, maxSurge and maxUnavailable 25%."
	statefulNotes   = "spec.selector is now required and immutable. updateStrategy defaults to RollingUpdate."
	replicaSetNotes = "spec.selector is now required and immutable."
	ingressNotes    = "spec.backend is renamed spec.defaultBackend. serviceName and servicePort move to service.name and service.port. pathType is required on every path."
	hpaNotes        = "targetAverageUtilization becomes target.averageUtilization with target.type: Utilization."
)

// Rules lists the API versions that Kubernetes itself stopped serving from v1.16 on.
// The last one that clusters served by default went in v1.32.
var Rules = []Rule{
	// v1.16
	{"extensions/v1beta1", []string{"NetworkPolicy"}, 16, "networking.k8s.io/v1", 8, "", false},
	{"extensions/v1beta1", []string{"DaemonSet"}, 16, "apps/v1", 9, daemonSetNotes, true},
	{"apps/v1beta2", []string{"DaemonSet"}, 16, "apps/v1", 9, daemonSetNotes, true},
	{"extensions/v1beta1", []string{"Deployment"}, 16, "apps/v1", 9, deploymentNotes, true},
	{"apps/v1beta1", []string{"Deployment"}, 16, "apps/v1", 9, deploymentNotes, true},
	{"apps/v1beta2", []string{"Deployment"}, 16, "apps/v1", 9, "spec.selector is now required and immutable. Check the changed defaults for progressDeadlineSeconds and revisionHistoryLimit.", true},
	{"apps/v1beta1", []string{"StatefulSet"}, 16, "apps/v1", 9, statefulNotes, true},
	{"apps/v1beta2", []string{"StatefulSet"}, 16, "apps/v1", 9, statefulNotes, true},
	{"extensions/v1beta1", []string{"ReplicaSet"}, 16, "apps/v1", 9, replicaSetNotes, true},
	{"apps/v1beta1", []string{"ReplicaSet"}, 16, "apps/v1", 9, replicaSetNotes, true},
	{"apps/v1beta2", []string{"ReplicaSet"}, 16, "apps/v1", 9, replicaSetNotes, true},
	{"extensions/v1beta1", []string{"PodSecurityPolicy"}, 16, "policy/v1beta1", 10, "policy/v1beta1 works up to v1.24. From v1.25 PodSecurityPolicy is gone and nothing replaces it: move to Pod Security Admission (namespace labels) or a policy engine such as Kyverno or Gatekeeper.", false},
	// v1.22
	{"admissionregistration.k8s.io/v1beta1", []string{"MutatingWebhookConfiguration", "ValidatingWebhookConfiguration"}, 22, "admissionregistration.k8s.io/v1", 16, "sideEffects and admissionReviewVersions become required. failurePolicy defaults to Fail, matchPolicy to Equivalent, timeoutSeconds to 10. Webhook names must be unique.", true},
	{"apiextensions.k8s.io/v1beta1", []string{"CustomResourceDefinition"}, 22, "apiextensions.k8s.io/v1", 16, "A structural schema is required for every version. version, validation, subresources and additionalPrinterColumns move under spec.versions. JSONPath is renamed jsonPath. preserveUnknownFields: true is not allowed.", true},
	{"apiregistration.k8s.io/v1beta1", []string{"APIService"}, 22, "apiregistration.k8s.io/v1", 10, "", false},
	{"authentication.k8s.io/v1beta1", []string{"TokenReview"}, 22, "authentication.k8s.io/v1", 6, "", false},
	{"authorization.k8s.io/v1beta1", []string{"LocalSubjectAccessReview", "SelfSubjectAccessReview", "SubjectAccessReview", "SelfSubjectRulesReview"}, 22, "authorization.k8s.io/v1", 6, "spec.group is renamed spec.groups.", true},
	{"certificates.k8s.io/v1beta1", []string{"CertificateSigningRequest"}, 22, "certificates.k8s.io/v1", 19, "spec.signerName and spec.usages become required. The kubernetes.io/legacy-unknown signer is not allowed.", true},
	{"coordination.k8s.io/v1beta1", []string{"Lease"}, 22, "coordination.k8s.io/v1", 14, "", false},
	{"extensions/v1beta1", []string{"Ingress"}, 22, "networking.k8s.io/v1", 19, ingressNotes, true},
	{"networking.k8s.io/v1beta1", []string{"Ingress"}, 22, "networking.k8s.io/v1", 19, ingressNotes, true},
	{"networking.k8s.io/v1beta1", []string{"IngressClass"}, 22, "networking.k8s.io/v1", 19, "", false},
	{"rbac.authorization.k8s.io/v1beta1", []string{"ClusterRole", "ClusterRoleBinding", "Role", "RoleBinding"}, 22, "rbac.authorization.k8s.io/v1", 8, "", false},
	{"scheduling.k8s.io/v1beta1", []string{"PriorityClass"}, 22, "scheduling.k8s.io/v1", 14, "", false},
	{"storage.k8s.io/v1beta1", []string{"CSIDriver"}, 22, "storage.k8s.io/v1", 19, "", false},
	{"storage.k8s.io/v1beta1", []string{"CSINode"}, 22, "storage.k8s.io/v1", 17, "", false},
	{"storage.k8s.io/v1beta1", []string{"StorageClass"}, 22, "storage.k8s.io/v1", 6, "", false},
	{"storage.k8s.io/v1beta1", []string{"VolumeAttachment"}, 22, "storage.k8s.io/v1", 13, "", false},
	// v1.25
	{"batch/v1beta1", []string{"CronJob"}, 25, "batch/v1", 21, "", false},
	{"discovery.k8s.io/v1beta1", []string{"EndpointSlice"}, 25, "discovery.k8s.io/v1", 21, "Per-endpoint nodeName and zone fields replace the topology keys.", true},
	{"events.k8s.io/v1beta1", []string{"Event"}, 25, "events.k8s.io/v1", 19, "type is limited to Normal or Warning. involvedObject is renamed regarding. eventTime, series, reportingController and reportingInstance replace the older timestamp, count and source fields.", true},
	{"autoscaling/v2beta1", []string{"HorizontalPodAutoscaler"}, 25, "autoscaling/v2", 23, hpaNotes, true},
	{"policy/v1beta1", []string{"PodDisruptionBudget"}, 25, "policy/v1", 21, "Behaviour change: an empty spec.selector ({}) now selects every pod in the namespace. In v1beta1 it selected none.", true},
	{"policy/v1beta1", []string{"PodSecurityPolicy"}, 25, "", 0, "PodSecurityPolicy has no replacement API. Move to Pod Security Admission (namespace labels) or a policy engine such as Kyverno or Gatekeeper before upgrading.", true},
	{"node.k8s.io/v1beta1", []string{"RuntimeClass"}, 25, "node.k8s.io/v1", 20, "", false},
	// v1.26
	{"flowcontrol.apiserver.k8s.io/v1beta1", []string{"FlowSchema", "PriorityLevelConfiguration"}, 26, "flowcontrol.apiserver.k8s.io/v1beta2", 23, "", false},
	{"autoscaling/v2beta2", []string{"HorizontalPodAutoscaler"}, 26, "autoscaling/v2", 23, hpaNotes, true},
	// v1.27
	{"storage.k8s.io/v1beta1", []string{"CSIStorageCapacity"}, 27, "storage.k8s.io/v1", 24, "", false},
	// v1.29
	{"flowcontrol.apiserver.k8s.io/v1beta2", []string{"FlowSchema", "PriorityLevelConfiguration"}, 29, "flowcontrol.apiserver.k8s.io/v1beta3", 26, "spec.limited.assuredConcurrencyShares is renamed spec.limited.nominalConcurrencyShares.", true},
	// v1.32
	{"flowcontrol.apiserver.k8s.io/v1beta3", []string{"FlowSchema", "PriorityLevelConfiguration"}, 32, "flowcontrol.apiserver.k8s.io/v1", 29, "nominalConcurrencyShares defaults to 30 only when unset. An explicit 0 now stays 0.", true},
	// Beta versions that a cluster serves only where someone switched them on. The
	// dates are those in Kubernetes' own source (zz_generated.prerelease-lifecycle.go).
	{"admissionregistration.k8s.io/v1beta1", []string{"ValidatingAdmissionPolicy", "ValidatingAdmissionPolicyBinding"}, 34, "admissionregistration.k8s.io/v1", 30, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false},
	{"networking.k8s.io/v1beta1", []string{"IPAddress", "ServiceCIDR"}, 37, "networking.k8s.io/v1", 33, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false},
	{"storage.k8s.io/v1beta1", []string{"VolumeAttributesClass"}, 37, "storage.k8s.io/v1", 34, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false},
	{"resource.k8s.io/v1beta1", []string{"DeviceClass"}, 38, "resource.k8s.io/v1", 34, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false},
	{"resource.k8s.io/v1beta1", []string{"ResourceClaim", "ResourceClaimTemplate"}, 38, "resource.k8s.io/v1", 34, "In v1 the fields of a request, such as deviceClassName and selectors, move into a block named exactly. A list under firstAvailable stays as it is. A cluster serves the beta version only where someone switched it on.", true},
	{"resource.k8s.io/v1beta1", []string{"ResourceSlice"}, 38, "resource.k8s.io/v1", 34, "In v1 the attributes and capacity of a device are no longer inside a block named basic. Drivers write this object, so update the driver. A cluster serves the beta version only where someone switched it on.", true},
}

// Judged says whether the rules can vouch for an apiVersion they have no rule
// for: a stable version from Kubernetes itself. Custom resources are up to the
// operator that brings them. Alpha and beta versions can go in any release, and
// since v1.24 a cluster serves new ones only where someone switched them on.
func Judged(apiVersion string) bool {
	group, version, ok := strings.Cut(apiVersion, "/")
	if !ok {
		group, version = "", apiVersion
	}
	return builtIn[group] && !strings.Contains(version, "alpha") && !strings.Contains(version, "beta")
}

var builtIn = map[string]bool{
	"": true, "apps": true, "batch": true,
	"autoscaling": true, "policy": true, "extensions": true,
	"admissionregistration.k8s.io": true, "apiextensions.k8s.io": true, "apiregistration.k8s.io": true,
	"authentication.k8s.io": true, "authorization.k8s.io": true, "certificates.k8s.io": true,
	"coordination.k8s.io": true, "discovery.k8s.io": true, "events.k8s.io": true,
	"flowcontrol.apiserver.k8s.io": true, "networking.k8s.io": true, "node.k8s.io": true,
	"rbac.authorization.k8s.io": true, "resource.k8s.io": true, "scheduling.k8s.io": true,
	"storage.k8s.io": true, "storagemigration.k8s.io": true,
}

// Deprecations lists APIs that warn but are still served.
var Deprecations = []Deprecation{
	{"v1", []string{"Endpoints"}, 33, "discovery.k8s.io/v1 EndpointSlice", "The Endpoints API is deprecated from v1.33 and the API server returns a warning. It is still served. Plan a move to EndpointSlice."},
	{"v1", []string{"ComponentStatus"}, 19, "", "ComponentStatus has been deprecated since v1.19 and has no replacement API. Use component health endpoints instead."},
}

// The rules cover removals from FirstCovered through VerifiedThrough. A scan
// outside that range still runs, but the report says what it cannot vouch
// for, so a "ready" verdict is never stronger than the rules behind it.
const (
	FirstCovered    = 16
	VerifiedThrough = 38 // newest release checked against the migration guide
)

// Effect says what happens to a resource that still uses a field.
type Effect int

const (
	Breaks      Effect = iota // stops working from Removed: pods fail to start or objects fail
	Ignored                   // silently has no effect from Removed
	NeedsDriver               // in-tree driver removed in Removed; works only with the CSI driver installed
	Advisory                  // deprecated from Deprecated, or retired when Deprecated is 0
)

// FieldRule flags a field, volume type or annotation inside a resource whose
// apiVersion is still served. Paths are dotted, with "[]" for list items.
// {pod} stands for the pod spec and {podmeta} for the pod metadata of
// whatever kind holds a pod template. A path ending in * matches by prefix.
// The JSON names are those of FIELD_RULES in web/engine.js.
type FieldRule struct {
	ID         string   `json:"id"`
	Kinds      []string `json:"kinds"`
	Paths      []string `json:"paths"`
	Value      string   `json:"value,omitempty"` // when set, the field must hold exactly this value
	Check      string   `json:"check,omitempty"` // only values that newer validation rejects: "ip", "cidr", "tz" or "no-group"
	Deprecated int      `json:"deprecated,omitempty"`
	Removed    int      `json:"removed,omitempty"`
	Effect     Effect   `json:"effect"`
	Subject    string   `json:"subject"`         // what the report says is used
	Label      string   `json:"label,omitempty"` // status text for Advisory findings
	Repl       string   `json:"repl"`
	Notes      string   `json:"notes"`
}

// PodKinds hold a pod spec, directly or in a template.
var PodKinds = []string{"Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob"}

// podRoots maps a kind to where its pod spec and pod metadata live.
var podRoots = map[string][2]string{
	"Pod":                   {"spec", "metadata"},
	"PodTemplate":           {"template.spec", "template.metadata"},
	"ReplicationController": {"spec.template.spec", "spec.template.metadata"},
	"ReplicaSet":            {"spec.template.spec", "spec.template.metadata"},
	"Deployment":            {"spec.template.spec", "spec.template.metadata"},
	"StatefulSet":           {"spec.template.spec", "spec.template.metadata"},
	"DaemonSet":             {"spec.template.spec", "spec.template.metadata"},
	"Job":                   {"spec.template.spec", "spec.template.metadata"},
	"CronJob":               {"spec.jobTemplate.spec.template.spec", "spec.jobTemplate.spec.template.metadata"},
}

var volumeKinds = append(append([]string{}, PodKinds...), "PersistentVolume")

// goneVolume is an in-tree volume type that no longer works at all: there
// is no CSI migration, so pods that mount it fail to start.
func goneVolume(typ string, deprecated, removed int, repl string) FieldRule {
	return FieldRule{
		ID: "volume-" + strings.ToLower(typ), Kinds: volumeKinds,
		Paths:      []string{"{pod}.volumes[]." + typ, "spec." + typ},
		Deprecated: deprecated, Removed: removed, Effect: Breaks,
		Subject: typ + " volume", Repl: repl,
		Notes: fmt.Sprintf("The in-tree %s volume plugin is not available from v1.%d and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume.", typ, removed),
	}
}

// migratedVolume is an in-tree volume type whose driver was removed;
// Kubernetes redirects it to a CSI driver that must be installed.
func migratedVolume(typ string, removed int, driver string) FieldRule {
	return FieldRule{
		ID: "volume-" + strings.ToLower(typ), Kinds: volumeKinds,
		Paths:   []string{"{pod}.volumes[]." + typ, "spec." + typ},
		Removed: removed, Effect: NeedsDriver,
		Subject: typ + " volume", Repl: "the " + driver + " CSI driver",
		Notes: fmt.Sprintf("The in-tree %s driver is removed from v1.%d. Kubernetes redirects these volumes to the %s CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes.", typ, removed, driver),
	}
}

const strictNotes = "From v1.36 the API server rejects IP and CIDR values with leading zeros (010.0.0.5), CIDRs with bits set beyond the prefix (192.168.0.5/24) and IPv4-mapped IPv6 addresses (KEP-4858). Objects already in the cluster keep working, but creating them again fails, for example in a new cluster, after a restore or under a new name. The check can be turned off in v1.36 and v1.37 and is always on from v1.38."

// FieldRules lists the fields, volume types and annotations Shipshape
// detects. Sources: the release notes of v1.29 (time zones in schedules),
// v1.31 (caBundle), v1.34 (scaleTargetRef) and v1.36 (externalIPs, gitRepo,
// strict IP and CIDR validation), the
// Volumes and Persistent Volumes pages of the Kubernetes docs (in-tree
// volume types), the Ingress NGINX retirement notice, and the API server's
// own warnings for seccomp and AppArmor annotations.
var FieldRules = []FieldRule{
	{ID: "service-externalips", Kinds: []string{"Service"}, Paths: []string{"spec.externalIPs"}, Deprecated: 36, Effect: Advisory,
		Subject: "spec.externalIPs", Repl: "a LoadBalancer Service or a Gateway address",
		Notes: "spec.externalIPs is deprecated from v1.36 (KEP-5707, CVE-2020-8554) and the API server warns when it is set. kube-proxy support is planned to be disabled by default from v1.40 at the earliest and removed from v1.43 at the earliest. Move the address to a type: LoadBalancer Service (for example with MetalLB) or a Gateway API Gateway, then enable the DenyServiceExternalIPs admission plugin."},
	{ID: "volume-gitrepo", Kinds: PodKinds, Paths: []string{"{pod}.volumes[].gitRepo"}, Deprecated: 11, Removed: 36, Effect: Breaks,
		Subject: "gitRepo volume", Repl: "an emptyDir volume filled by an init container (for example git-sync)",
		Notes: "The gitRepo volume driver is permanently disabled from v1.36 (KEP-5040) and cannot be turned back on. The API server still accepts the object, so kubectl apply succeeds, but the kubelet will not start the pod. Clone the repository in an init container into an emptyDir volume, or run git-sync as a sidecar."},
	{ID: "strict-cidr", Kinds: []string{"NetworkPolicy", "Service"}, Check: "cidr", Removed: 36, Effect: Breaks,
		Paths:   []string{"spec.ingress[].from[].ipBlock.cidr", "spec.ingress[].from[].ipBlock.except[]", "spec.egress[].to[].ipBlock.cidr", "spec.egress[].to[].ipBlock.except[]", "spec.loadBalancerSourceRanges[]"},
		Subject: "CIDR with host bits or leading zeros", Repl: "the network address, for example 192.168.0.0/24", Notes: strictNotes},
	{ID: "strict-ip", Kinds: append([]string{"Service", "Endpoints", "EndpointSlice"}, PodKinds...), Check: "ip", Removed: 36, Effect: Breaks,
		Paths:   []string{"spec.clusterIP", "spec.clusterIPs[]", "spec.externalIPs[]", "subsets[].addresses[].ip", "subsets[].notReadyAddresses[].ip", "endpoints[].addresses[]", "{pod}.hostAliases[].ip", "{pod}.dnsConfig.nameservers[]"},
		Subject: "IP address with leading zeros", Repl: "the same address in its plain form, for example 10.0.0.5", Notes: strictNotes},
	{ID: "cron-timezone", Kinds: []string{"CronJob"}, Paths: []string{"spec.schedule"}, Check: "tz", Removed: 29, Effect: Breaks,
		Subject: "time zone in spec.schedule", Repl: "spec.timeZone",
		Notes: "From v1.29 the API server refuses a new CronJob with TZ= or CRON_TZ= in its schedule. One that is already in the cluster keeps running, but creating it again fails, for example in a new cluster or after a restore. Put the time zone in spec.timeZone, which works from v1.25."},
	{ID: "crd-cabundle", Kinds: []string{"CustomResourceDefinition"}, Paths: []string{"spec.conversion.webhook.clientConfig.caBundle", "spec.conversion.webhookClientConfig.caBundle"}, Value: "Cg==", Removed: 31, Effect: Breaks,
		Subject: "placeholder caBundle", Repl: "no caBundle field, so that it is filled in for you",
		Notes: "Cg== is a placeholder that many operator templates leave in caBundle. From v1.31 a definition created with it is not served until a real certificate replaces it, and applying it over a real certificate is refused. Leave the field out: cert-manager or the operator fills it in."},
	{ID: "hpa-target-group", Kinds: []string{"HorizontalPodAutoscaler"}, Paths: []string{"spec.scaleTargetRef.kind"}, Check: "no-group", Removed: 34, Effect: Breaks,
		Subject: "scaleTargetRef without an API group", Repl: "an apiVersion with its group, for example apps/v1 for a Deployment",
		Notes: "From v1.34 the API server refuses a new autoscaler when its scaleTargetRef names no API group. One that is already in the cluster stays, but creating it again fails, for example in a new cluster or after a restore. It is worth fixing before then: without the group, the autoscaler cannot find what it should scale."},
	goneVolume("photonPersistentDisk", 0, 16, "a volume from a CSI driver"),
	goneVolume("scaleIO", 0, 22, "a volume from a CSI driver (for example Dell PowerFlex)"),
	goneVolume("flocker", 0, 25, "a volume from a CSI driver"),
	goneVolume("quobyte", 0, 25, "a volume from a CSI driver"),
	goneVolume("storageos", 0, 25, "a volume from a CSI driver"),
	goneVolume("glusterfs", 0, 26, "a volume from a CSI driver"),
	goneVolume("cephfs", 28, 31, "the Ceph CSI driver (cephfs.csi.ceph.com)"),
	goneVolume("rbd", 28, 31, "the Ceph CSI driver (rbd.csi.ceph.com)"),
	migratedVolume("cinder", 26, "cinder.csi.openstack.org"),
	migratedVolume("awsElasticBlockStore", 27, "ebs.csi.aws.com"),
	migratedVolume("azureDisk", 27, "disk.csi.azure.com"),
	migratedVolume("gcePersistentDisk", 28, "pd.csi.storage.gke.io"),
	migratedVolume("azureFile", 30, "file.csi.azure.com"),
	migratedVolume("vsphereVolume", 30, "csi.vsphere.vmware.com"),
	migratedVolume("portworxVolume", 36, "pxd.portworx.com"),
	{ID: "ingress-nginx-annotations", Kinds: []string{"Ingress"}, Paths: []string{"metadata.annotations.nginx.ingress.kubernetes.io/*"}, Effect: Advisory,
		Subject: "Ingress NGINX annotations", Label: "Controller retired", Repl: "Gateway API (HTTPRoute) or another maintained Ingress controller",
		Notes: "The community Ingress NGINX controller was retired on 24 March 2026: no further releases, bug fixes or security patches. nginx.ingress.kubernetes.io annotations only work with that controller. Plan a move to Gateway API or another maintained controller, and find an equivalent for each annotation you rely on."},
	{ID: "ingress-nginx-class", Kinds: []string{"IngressClass"}, Paths: []string{"spec.controller"}, Value: "k8s.io/ingress-nginx", Effect: Advisory,
		Subject: "Ingress NGINX controller", Label: "Controller retired", Repl: "Gateway API (GatewayClass) or another maintained Ingress controller",
		Notes: "The community Ingress NGINX controller was retired on 24 March 2026: no further releases, bug fixes or security patches. Every Ingress that uses this class depends on it. Plan a move to Gateway API or another maintained controller."},
	{ID: "seccomp-annotation", Kinds: PodKinds, Paths: []string{"{podmeta}.annotations.seccomp.security.alpha.kubernetes.io/pod", "{podmeta}.annotations.container.seccomp.security.alpha.kubernetes.io/*"}, Deprecated: 19, Removed: 25, Effect: Ignored,
		Subject: "seccomp annotation", Repl: "securityContext.seccompProfile",
		Notes: "Seccomp annotations are deprecated since v1.19 and have no effect from v1.25, so the container can run without the profile you meant to apply. Set securityContext.seccompProfile on the pod or container and remove the annotation."},
	{ID: "apparmor-annotation", Kinds: PodKinds, Paths: []string{"{podmeta}.annotations.container.apparmor.security.beta.kubernetes.io/*"}, Deprecated: 30, Effect: Advisory,
		Subject: "AppArmor annotation", Label: "Annotation deprecated since v1.30", Repl: "securityContext.appArmorProfile",
		Notes: "AppArmor annotations are deprecated from v1.30, when the securityContext.appArmorProfile field became stable. Set the field on the pod or container and remove the annotation."},
}

// expand resolves {pod} and {podmeta} for a kind; ok is false when the kind
// has no pod template.
func expand(path, kind string) (string, bool) {
	if !strings.Contains(path, "{pod") {
		return path, true
	}
	roots, ok := podRoots[kind]
	if !ok {
		return "", false
	}
	return strings.NewReplacer("{podmeta}", roots[1], "{pod}", roots[0]).Replace(path), true
}

// unset reports values the API server treats as not set.
func unset(v string) bool {
	switch v {
	case "", "null", "~", "[]", "{}":
		return true
	}
	return false
}

// rejects reports whether newer validation refuses the value of an entry.
func (fr FieldRule) rejects(r Resource, e Entry) bool {
	switch fr.Check {
	case "tz":
		return strings.Contains(e.Value, "TZ=")
	case "no-group":
		// A ReplicationController is the one scalable kind in the core group,
		// which has no name.
		if e.Value == "" || e.Value == "ReplicationController" {
			return false
		}
		for _, x := range r.Entries {
			if x.Path == strings.TrimSuffix(e.Path, "kind")+"apiVersion" && (strings.Contains(x.Value, "/") || strings.Contains(x.Value, "{{")) {
				return false
			}
		}
		return true
	}
	return looseValue(fr.Check, e.Value)
}

// Match returns the line of the first entry in r that the rule matches.
func (fr FieldRule) Match(r Resource) (line int, ok bool) {
	if !contains(fr.Kinds, r.Kind) {
		return 0, false
	}
	for _, pat := range fr.Paths {
		pat, ok := expand(pat, r.Kind)
		if !ok {
			continue
		}
		prefix := strings.HasSuffix(pat, "*")
		pat = strings.TrimSuffix(pat, "*")
		for i, e := range r.Entries {
			if fr.Check != "" {
				if e.Path == pat && fr.rejects(r, e) {
					return e.Line, true
				}
				continue
			}
			if prefix {
				if !strings.HasPrefix(e.Path, pat) || (fr.Value != "" && e.Value != fr.Value) {
					continue
				}
				return e.Line, true
			}
			if e.Path != pat {
				continue
			}
			if fr.Value != "" {
				if e.Value == fr.Value {
					return e.Line, true
				}
				continue
			}
			if !unset(e.Value) {
				return e.Line, true
			}
			// A block counts as set when it has children.
			if i+1 < len(r.Entries) {
				next := r.Entries[i+1].Path
				if strings.HasPrefix(next, pat+".") || strings.HasPrefix(next, pat+"[]") {
					return e.Line, true
				}
			}
		}
	}
	return 0, false
}

// configGroups are API groups used by tool and component configuration
// files, not by objects applied to a cluster. Kustomize, kubelet,
// kube-proxy, kubeadm and kind files often sit next to manifests, and
// counting them would inflate the "ready" total.
var configGroups = []string{
	"kustomize.config.k8s.io", "config.kubernetes.io", "kubelet.config.k8s.io",
	"kubeproxy.config.k8s.io", "kubescheduler.config.k8s.io", "apiserver.config.k8s.io",
	"apiserver.k8s.io", "audit.k8s.io", "kubeadm.k8s.io", "kubectl.config.k8s.io",
	"kind.x-k8s.io", "client.authentication.k8s.io",
}

// IsConfigFile reports whether an apiVersion and kind describe a
// configuration file rather than a cluster resource.
func IsConfigFile(apiVersion, kind string) bool {
	if apiVersion == "v1" && kind == "Config" { // kubeconfig
		return true
	}
	group, _, ok := strings.Cut(apiVersion, "/")
	if !ok {
		return false
	}
	return contains(configGroups, group)
}

func contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

func findRule(apiVersion, kind string) *Rule {
	for i := range Rules {
		if Rules[i].APIVersion == apiVersion && contains(Rules[i].Kinds, kind) {
			return &Rules[i]
		}
	}
	return nil
}

func findDeprecation(apiVersion, kind string) *Deprecation {
	for i := range Deprecations {
		if Deprecations[i].APIVersion == apiVersion && contains(Deprecations[i].Kinds, kind) {
			return &Deprecations[i]
		}
	}
	return nil
}
