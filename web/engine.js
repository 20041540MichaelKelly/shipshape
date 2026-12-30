// The checker: finds what in a set of manifests stops working between two
// Kubernetes releases. Pure functions with no DOM and no network. The same
// rules and logic are in internal/check for the command line tool, and
// go test fails when the two differ.
var MIN_VER = 15, MAX_VER = 38;
// Rules cover removals from FIRST_COVERED through VERIFIED_THROUGH (keep in step with rules.go).
var FIRST_COVERED = 16, VERIFIED_THROUGH = 38;
// optional: a version that a cluster serves only where someone switched it on.
function R(av, kinds, removed, repl, since, notes, manual, optional) {
  return { av: av, kinds: kinds, removed: removed, repl: repl, since: since, notes: notes || "", manual: !!manual, optional: !!optional };
}
var RULES = [
  // v1.16
  R("extensions/v1beta1", ["NetworkPolicy"], 16, "networking.k8s.io/v1", 8, ""),
  R("extensions/v1beta1", ["DaemonSet"], 16, "apps/v1", 9, "spec.templateGeneration is removed. spec.selector is now required and immutable. updateStrategy defaults to RollingUpdate.", true),
  R("apps/v1beta2", ["DaemonSet"], 16, "apps/v1", 9, "spec.templateGeneration is removed. spec.selector is now required and immutable. updateStrategy defaults to RollingUpdate.", true),
  R("extensions/v1beta1", ["Deployment"], 16, "apps/v1", 9, "spec.rollbackTo is removed. spec.selector is now required and immutable. Defaults change: progressDeadlineSeconds 600, revisionHistoryLimit 10, maxSurge and maxUnavailable 25%.", true),
  R("apps/v1beta1", ["Deployment"], 16, "apps/v1", 9, "spec.rollbackTo is removed. spec.selector is now required and immutable. Defaults change: progressDeadlineSeconds 600, revisionHistoryLimit 10, maxSurge and maxUnavailable 25%.", true),
  R("apps/v1beta2", ["Deployment"], 16, "apps/v1", 9, "spec.selector is now required and immutable. Check the changed defaults for progressDeadlineSeconds and revisionHistoryLimit.", true),
  R("apps/v1beta1", ["StatefulSet"], 16, "apps/v1", 9, "spec.selector is now required and immutable. updateStrategy defaults to RollingUpdate.", true),
  R("apps/v1beta2", ["StatefulSet"], 16, "apps/v1", 9, "spec.selector is now required and immutable. updateStrategy defaults to RollingUpdate.", true),
  R("extensions/v1beta1", ["ReplicaSet"], 16, "apps/v1", 9, "spec.selector is now required and immutable.", true),
  R("apps/v1beta1", ["ReplicaSet"], 16, "apps/v1", 9, "spec.selector is now required and immutable.", true),
  R("apps/v1beta2", ["ReplicaSet"], 16, "apps/v1", 9, "spec.selector is now required and immutable.", true),
  R("extensions/v1beta1", ["PodSecurityPolicy"], 16, "policy/v1beta1", 10, "policy/v1beta1 works up to v1.24. From v1.25 PodSecurityPolicy is gone and nothing replaces it: move to Pod Security Admission (namespace labels) or a policy engine such as Kyverno or Gatekeeper."),
  // v1.22
  R("admissionregistration.k8s.io/v1beta1", ["MutatingWebhookConfiguration", "ValidatingWebhookConfiguration"], 22, "admissionregistration.k8s.io/v1", 16, "sideEffects and admissionReviewVersions become required. failurePolicy defaults to Fail, matchPolicy to Equivalent, timeoutSeconds to 10. Webhook names must be unique.", true),
  R("apiextensions.k8s.io/v1beta1", ["CustomResourceDefinition"], 22, "apiextensions.k8s.io/v1", 16, "A structural schema is required for every version. version, validation, subresources and additionalPrinterColumns move under spec.versions. JSONPath is renamed jsonPath. preserveUnknownFields: true is not allowed.", true),
  R("apiregistration.k8s.io/v1beta1", ["APIService"], 22, "apiregistration.k8s.io/v1", 10, ""),
  R("authentication.k8s.io/v1beta1", ["TokenReview"], 22, "authentication.k8s.io/v1", 6, ""),
  R("authorization.k8s.io/v1beta1", ["LocalSubjectAccessReview", "SelfSubjectAccessReview", "SubjectAccessReview", "SelfSubjectRulesReview"], 22, "authorization.k8s.io/v1", 6, "spec.group is renamed spec.groups.", true),
  R("certificates.k8s.io/v1beta1", ["CertificateSigningRequest"], 22, "certificates.k8s.io/v1", 19, "spec.signerName and spec.usages become required. The kubernetes.io/legacy-unknown signer is not allowed.", true),
  R("coordination.k8s.io/v1beta1", ["Lease"], 22, "coordination.k8s.io/v1", 14, ""),
  R("extensions/v1beta1", ["Ingress"], 22, "networking.k8s.io/v1", 19, "spec.backend is renamed spec.defaultBackend. serviceName and servicePort move to service.name and service.port. pathType is required on every path.", true),
  R("networking.k8s.io/v1beta1", ["Ingress"], 22, "networking.k8s.io/v1", 19, "spec.backend is renamed spec.defaultBackend. serviceName and servicePort move to service.name and service.port. pathType is required on every path.", true),
  R("networking.k8s.io/v1beta1", ["IngressClass"], 22, "networking.k8s.io/v1", 19, ""),
  R("rbac.authorization.k8s.io/v1beta1", ["ClusterRole", "ClusterRoleBinding", "Role", "RoleBinding"], 22, "rbac.authorization.k8s.io/v1", 8, ""),
  R("scheduling.k8s.io/v1beta1", ["PriorityClass"], 22, "scheduling.k8s.io/v1", 14, ""),
  R("storage.k8s.io/v1beta1", ["CSIDriver"], 22, "storage.k8s.io/v1", 19, ""),
  R("storage.k8s.io/v1beta1", ["CSINode"], 22, "storage.k8s.io/v1", 17, ""),
  R("storage.k8s.io/v1beta1", ["StorageClass"], 22, "storage.k8s.io/v1", 6, ""),
  R("storage.k8s.io/v1beta1", ["VolumeAttachment"], 22, "storage.k8s.io/v1", 13, ""),
  // v1.25
  R("batch/v1beta1", ["CronJob"], 25, "batch/v1", 21, ""),
  R("discovery.k8s.io/v1beta1", ["EndpointSlice"], 25, "discovery.k8s.io/v1", 21, "Per-endpoint nodeName and zone fields replace the topology keys.", true),
  R("events.k8s.io/v1beta1", ["Event"], 25, "events.k8s.io/v1", 19, "type is limited to Normal or Warning. involvedObject is renamed regarding. eventTime, series, reportingController and reportingInstance replace the older timestamp, count and source fields.", true),
  R("autoscaling/v2beta1", ["HorizontalPodAutoscaler"], 25, "autoscaling/v2", 23, "targetAverageUtilization becomes target.averageUtilization with target.type: Utilization.", true),
  R("policy/v1beta1", ["PodDisruptionBudget"], 25, "policy/v1", 21, "Behaviour change: an empty spec.selector ({}) now selects every pod in the namespace. In v1beta1 it selected none.", true),
  R("policy/v1beta1", ["PodSecurityPolicy"], 25, null, null, "PodSecurityPolicy has no replacement API. Move to Pod Security Admission (namespace labels) or a policy engine such as Kyverno or Gatekeeper before upgrading.", true),
  R("node.k8s.io/v1beta1", ["RuntimeClass"], 25, "node.k8s.io/v1", 20, ""),
  // v1.26
  R("flowcontrol.apiserver.k8s.io/v1beta1", ["FlowSchema", "PriorityLevelConfiguration"], 26, "flowcontrol.apiserver.k8s.io/v1beta2", 23, ""),
  R("autoscaling/v2beta2", ["HorizontalPodAutoscaler"], 26, "autoscaling/v2", 23, "targetAverageUtilization becomes target.averageUtilization with target.type: Utilization.", true),
  // v1.27
  R("storage.k8s.io/v1beta1", ["CSIStorageCapacity"], 27, "storage.k8s.io/v1", 24, ""),
  // v1.29
  R("flowcontrol.apiserver.k8s.io/v1beta2", ["FlowSchema", "PriorityLevelConfiguration"], 29, "flowcontrol.apiserver.k8s.io/v1beta3", 26, "spec.limited.assuredConcurrencyShares is renamed spec.limited.nominalConcurrencyShares.", true),
  // v1.32
  R("flowcontrol.apiserver.k8s.io/v1beta3", ["FlowSchema", "PriorityLevelConfiguration"], 32, "flowcontrol.apiserver.k8s.io/v1", 29, "nominalConcurrencyShares defaults to 30 only when unset. An explicit 0 now stays 0.", true),
  // Beta versions that a cluster serves only where someone switched them on. The
  // dates are those in Kubernetes' own source (zz_generated.prerelease-lifecycle.go).
  R("admissionregistration.k8s.io/v1beta1", ["ValidatingAdmissionPolicy", "ValidatingAdmissionPolicyBinding"], 34, "admissionregistration.k8s.io/v1", 30, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false, true),
  R("networking.k8s.io/v1beta1", ["IPAddress", "ServiceCIDR"], 37, "networking.k8s.io/v1", 33, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false, true),
  R("storage.k8s.io/v1beta1", ["VolumeAttributesClass"], 37, "storage.k8s.io/v1", 34, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false, true),
  R("resource.k8s.io/v1beta1", ["DeviceClass"], 38, "resource.k8s.io/v1", 34, "Only the apiVersion changes. A cluster serves this beta version only where someone switched it on.", false, true),
  R("resource.k8s.io/v1beta1", ["ResourceClaim", "ResourceClaimTemplate"], 38, "resource.k8s.io/v1", 34, "In v1 the fields of a request, such as deviceClassName and selectors, move into a block named exactly. A list under firstAvailable stays as it is. A cluster serves the beta version only where someone switched it on.", true, true),
  R("resource.k8s.io/v1beta1", ["ResourceSlice"], 38, "resource.k8s.io/v1", 34, "In v1 the attributes and capacity of a device are no longer inside a block named basic. Drivers write this object, so update the driver. A cluster serves the beta version only where someone switched it on.", true, true)
];
// Whether the rules can vouch for an apiVersion they have no rule for: a stable
// version from Kubernetes itself. Custom resources are up to the operator that
// brings them, and alpha and beta versions can go in any release.
var BUILT_IN = ["", "apps", "batch", "autoscaling", "policy", "extensions", "admissionregistration.k8s.io", "apiextensions.k8s.io", "apiregistration.k8s.io", "authentication.k8s.io", "authorization.k8s.io", "certificates.k8s.io", "coordination.k8s.io", "discovery.k8s.io", "events.k8s.io", "flowcontrol.apiserver.k8s.io", "networking.k8s.io", "node.k8s.io", "rbac.authorization.k8s.io", "resource.k8s.io", "scheduling.k8s.io", "storage.k8s.io", "storagemigration.k8s.io"];
function judged(av) {
  var at = av.indexOf("/"), version = av.slice(at + 1);
  return BUILT_IN.indexOf(at < 0 ? "" : av.slice(0, at)) >= 0 && !/alpha|beta/.test(version);
}
// Deprecated but still served
var DEPRECATIONS = [
  { av: "v1", kinds: ["Endpoints"], deprecated: 33, repl: "discovery.k8s.io/v1 EndpointSlice", notes: "The Endpoints API is deprecated from v1.33 and the API server returns a warning. It is still served. Plan a move to EndpointSlice." },
  { av: "v1", kinds: ["ComponentStatus"], deprecated: 19, repl: null, notes: "ComponentStatus has been deprecated since v1.19 and has no replacement API. Use component health endpoints instead." }
];

// Fields, volume types and annotations inside resources whose apiVersion is
// still served. Strict JSON between the markers: go test compares it with
// FieldRules in rules.go. effect: 0 breaks, 1 ignored, 2 needs CSI driver,
// 3 advisory. {pod} and {podmeta} stand for a kind's pod spec and metadata.
var FIELD_RULES = /*field-rules*/[
  {"id": "service-externalips", "kinds": ["Service"], "paths": ["spec.externalIPs"], "deprecated": 36, "effect": 3, "subject": "spec.externalIPs", "repl": "a LoadBalancer Service or a Gateway address", "notes": "spec.externalIPs is deprecated from v1.36 (KEP-5707, CVE-2020-8554) and the API server warns when it is set. kube-proxy support is planned to be disabled by default from v1.40 at the earliest and removed from v1.43 at the earliest. Move the address to a type: LoadBalancer Service (for example with MetalLB) or a Gateway API Gateway, then enable the DenyServiceExternalIPs admission plugin."},
  {"id": "volume-gitrepo", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob"], "paths": ["{pod}.volumes[].gitRepo"], "deprecated": 11, "removed": 36, "effect": 0, "subject": "gitRepo volume", "repl": "an emptyDir volume filled by an init container (for example git-sync)", "notes": "The gitRepo volume driver is permanently disabled from v1.36 (KEP-5040) and cannot be turned back on. The API server still accepts the object, so kubectl apply succeeds, but the kubelet will not start the pod. Clone the repository in an init container into an emptyDir volume, or run git-sync as a sidecar."},
  {"id": "strict-cidr", "kinds": ["NetworkPolicy", "Service"], "paths": ["spec.ingress[].from[].ipBlock.cidr", "spec.ingress[].from[].ipBlock.except[]", "spec.egress[].to[].ipBlock.cidr", "spec.egress[].to[].ipBlock.except[]", "spec.loadBalancerSourceRanges[]"], "check": "cidr", "removed": 36, "effect": 0, "subject": "CIDR with host bits or leading zeros", "repl": "the network address, for example 192.168.0.0/24", "notes": "From v1.36 the API server rejects IP and CIDR values with leading zeros (010.0.0.5), CIDRs with bits set beyond the prefix (192.168.0.5/24) and IPv4-mapped IPv6 addresses (KEP-4858). Objects already in the cluster keep working, but creating them again fails, for example in a new cluster, after a restore or under a new name. The check can be turned off in v1.36 and v1.37 and is always on from v1.38."},
  {"id": "strict-ip", "kinds": ["Service", "Endpoints", "EndpointSlice", "Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob"], "paths": ["spec.clusterIP", "spec.clusterIPs[]", "spec.externalIPs[]", "subsets[].addresses[].ip", "subsets[].notReadyAddresses[].ip", "endpoints[].addresses[]", "{pod}.hostAliases[].ip", "{pod}.dnsConfig.nameservers[]"], "check": "ip", "removed": 36, "effect": 0, "subject": "IP address with leading zeros", "repl": "the same address in its plain form, for example 10.0.0.5", "notes": "From v1.36 the API server rejects IP and CIDR values with leading zeros (010.0.0.5), CIDRs with bits set beyond the prefix (192.168.0.5/24) and IPv4-mapped IPv6 addresses (KEP-4858). Objects already in the cluster keep working, but creating them again fails, for example in a new cluster, after a restore or under a new name. The check can be turned off in v1.36 and v1.37 and is always on from v1.38."},
  {"id": "cron-timezone", "kinds": ["CronJob"], "paths": ["spec.schedule"], "check": "tz", "removed": 29, "effect": 0, "subject": "time zone in spec.schedule", "repl": "spec.timeZone", "notes": "From v1.29 the API server refuses a new CronJob with TZ= or CRON_TZ= in its schedule. One that is already in the cluster keeps running, but creating it again fails, for example in a new cluster or after a restore. Put the time zone in spec.timeZone, which works from v1.25."},
  {"id": "crd-cabundle", "kinds": ["CustomResourceDefinition"], "paths": ["spec.conversion.webhook.clientConfig.caBundle", "spec.conversion.webhookClientConfig.caBundle"], "value": "Cg==", "removed": 31, "effect": 0, "subject": "placeholder caBundle", "repl": "no caBundle field, so that it is filled in for you", "notes": "Cg== is a placeholder that many operator templates leave in caBundle. From v1.31 a definition created with it is not served until a real certificate replaces it, and applying it over a real certificate is refused. Leave the field out: cert-manager or the operator fills it in."},
  {"id": "hpa-target-group", "kinds": ["HorizontalPodAutoscaler"], "paths": ["spec.scaleTargetRef.kind"], "check": "no-group", "removed": 34, "effect": 0, "subject": "scaleTargetRef without an API group", "repl": "an apiVersion with its group, for example apps/v1 for a Deployment", "notes": "From v1.34 the API server refuses a new autoscaler when its scaleTargetRef names no API group. One that is already in the cluster stays, but creating it again fails, for example in a new cluster or after a restore. It is worth fixing before then: without the group, the autoscaler cannot find what it should scale."},
  {"id": "volume-photonpersistentdisk", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].photonPersistentDisk", "spec.photonPersistentDisk"], "removed": 16, "effect": 0, "subject": "photonPersistentDisk volume", "repl": "a volume from a CSI driver", "notes": "The in-tree photonPersistentDisk volume plugin is not available from v1.16 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-scaleio", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].scaleIO", "spec.scaleIO"], "removed": 22, "effect": 0, "subject": "scaleIO volume", "repl": "a volume from a CSI driver (for example Dell PowerFlex)", "notes": "The in-tree scaleIO volume plugin is not available from v1.22 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-flocker", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].flocker", "spec.flocker"], "removed": 25, "effect": 0, "subject": "flocker volume", "repl": "a volume from a CSI driver", "notes": "The in-tree flocker volume plugin is not available from v1.25 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-quobyte", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].quobyte", "spec.quobyte"], "removed": 25, "effect": 0, "subject": "quobyte volume", "repl": "a volume from a CSI driver", "notes": "The in-tree quobyte volume plugin is not available from v1.25 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-storageos", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].storageos", "spec.storageos"], "removed": 25, "effect": 0, "subject": "storageos volume", "repl": "a volume from a CSI driver", "notes": "The in-tree storageos volume plugin is not available from v1.25 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-glusterfs", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].glusterfs", "spec.glusterfs"], "removed": 26, "effect": 0, "subject": "glusterfs volume", "repl": "a volume from a CSI driver", "notes": "The in-tree glusterfs volume plugin is not available from v1.26 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-cephfs", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].cephfs", "spec.cephfs"], "deprecated": 28, "removed": 31, "effect": 0, "subject": "cephfs volume", "repl": "the Ceph CSI driver (cephfs.csi.ceph.com)", "notes": "The in-tree cephfs volume plugin is not available from v1.31 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-rbd", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].rbd", "spec.rbd"], "deprecated": 28, "removed": 31, "effect": 0, "subject": "rbd volume", "repl": "the Ceph CSI driver (rbd.csi.ceph.com)", "notes": "The in-tree rbd volume plugin is not available from v1.31 and has no CSI migration, so pods that mount it fail to start. Move the data to a volume from a CSI driver, then update the pod spec or PersistentVolume."},
  {"id": "volume-cinder", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].cinder", "spec.cinder"], "removed": 26, "effect": 2, "subject": "cinder volume", "repl": "the cinder.csi.openstack.org CSI driver", "notes": "The in-tree cinder driver is removed from v1.26. Kubernetes redirects these volumes to the cinder.csi.openstack.org CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes."},
  {"id": "volume-awselasticblockstore", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].awsElasticBlockStore", "spec.awsElasticBlockStore"], "removed": 27, "effect": 2, "subject": "awsElasticBlockStore volume", "repl": "the ebs.csi.aws.com CSI driver", "notes": "The in-tree awsElasticBlockStore driver is removed from v1.27. Kubernetes redirects these volumes to the ebs.csi.aws.com CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes."},
  {"id": "volume-azuredisk", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].azureDisk", "spec.azureDisk"], "removed": 27, "effect": 2, "subject": "azureDisk volume", "repl": "the disk.csi.azure.com CSI driver", "notes": "The in-tree azureDisk driver is removed from v1.27. Kubernetes redirects these volumes to the disk.csi.azure.com CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes."},
  {"id": "volume-gcepersistentdisk", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].gcePersistentDisk", "spec.gcePersistentDisk"], "removed": 28, "effect": 2, "subject": "gcePersistentDisk volume", "repl": "the pd.csi.storage.gke.io CSI driver", "notes": "The in-tree gcePersistentDisk driver is removed from v1.28. Kubernetes redirects these volumes to the pd.csi.storage.gke.io CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes."},
  {"id": "volume-azurefile", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].azureFile", "spec.azureFile"], "removed": 30, "effect": 2, "subject": "azureFile volume", "repl": "the file.csi.azure.com CSI driver", "notes": "The in-tree azureFile driver is removed from v1.30. Kubernetes redirects these volumes to the file.csi.azure.com CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes."},
  {"id": "volume-vspherevolume", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].vsphereVolume", "spec.vsphereVolume"], "removed": 30, "effect": 2, "subject": "vsphereVolume volume", "repl": "the csi.vsphere.vmware.com CSI driver", "notes": "The in-tree vsphereVolume driver is removed from v1.30. Kubernetes redirects these volumes to the csi.vsphere.vmware.com CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes."},
  {"id": "volume-portworxvolume", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob", "PersistentVolume"], "paths": ["{pod}.volumes[].portworxVolume", "spec.portworxVolume"], "removed": 36, "effect": 2, "subject": "portworxVolume volume", "repl": "the pxd.portworx.com CSI driver", "notes": "The in-tree portworxVolume driver is removed from v1.36. Kubernetes redirects these volumes to the pxd.portworx.com CSI driver, so they keep working only if that driver is installed in the cluster. Check it is installed before you upgrade, and use it directly for new volumes."},
  {"id": "ingress-nginx-annotations", "kinds": ["Ingress"], "paths": ["metadata.annotations.nginx.ingress.kubernetes.io/*"], "effect": 3, "subject": "Ingress NGINX annotations", "label": "Controller retired", "repl": "Gateway API (HTTPRoute) or another maintained Ingress controller", "notes": "The community Ingress NGINX controller was retired on 24 March 2026: no further releases, bug fixes or security patches. nginx.ingress.kubernetes.io annotations only work with that controller. Plan a move to Gateway API or another maintained controller, and find an equivalent for each annotation you rely on."},
  {"id": "ingress-nginx-class", "kinds": ["IngressClass"], "paths": ["spec.controller"], "value": "k8s.io/ingress-nginx", "effect": 3, "subject": "Ingress NGINX controller", "label": "Controller retired", "repl": "Gateway API (GatewayClass) or another maintained Ingress controller", "notes": "The community Ingress NGINX controller was retired on 24 March 2026: no further releases, bug fixes or security patches. Every Ingress that uses this class depends on it. Plan a move to Gateway API or another maintained controller."},
  {"id": "seccomp-annotation", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob"], "paths": ["{podmeta}.annotations.seccomp.security.alpha.kubernetes.io/pod", "{podmeta}.annotations.container.seccomp.security.alpha.kubernetes.io/*"], "deprecated": 19, "removed": 25, "effect": 1, "subject": "seccomp annotation", "repl": "securityContext.seccompProfile", "notes": "Seccomp annotations are deprecated since v1.19 and have no effect from v1.25, so the container can run without the profile you meant to apply. Set securityContext.seccompProfile on the pod or container and remove the annotation."},
  {"id": "apparmor-annotation", "kinds": ["Pod", "PodTemplate", "ReplicationController", "ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob"], "paths": ["{podmeta}.annotations.container.apparmor.security.beta.kubernetes.io/*"], "deprecated": 30, "effect": 3, "subject": "AppArmor annotation", "label": "Annotation deprecated since v1.30", "repl": "securityContext.appArmorProfile", "notes": "AppArmor annotations are deprecated from v1.30, when the securityContext.appArmorProfile field became stable. Set the field on the pod or container and remove the annotation."}
]/*end-field-rules*/;
var POD_ROOTS = /*pod-roots*/{"CronJob":["spec.jobTemplate.spec.template.spec","spec.jobTemplate.spec.template.metadata"],"DaemonSet":["spec.template.spec","spec.template.metadata"],"Deployment":["spec.template.spec","spec.template.metadata"],"Job":["spec.template.spec","spec.template.metadata"],"Pod":["spec","metadata"],"PodTemplate":["template.spec","template.metadata"],"ReplicaSet":["spec.template.spec","spec.template.metadata"],"ReplicationController":["spec.template.spec","spec.template.metadata"],"StatefulSet":["spec.template.spec","spec.template.metadata"]}/*end-pod-roots*/;
function expandPath(path, kind) {
  if (path.indexOf("{pod") === -1) return path;
  var roots = POD_ROOTS[kind];
  if (!roots) return null;
  return path.split("{podmeta}").join(roots[1]).split("{pod}").join(roots[0]);
}
function unsetValue(v) { return v === "" || v === "null" || v === "~" || v === "[]" || v === "{}"; }
// IP and CIDR values that the API server accepted until v1.36 and strict
// validation (KEP-4858) rejects. Mirrors ip.go.
var MAPPED = /^(?:::|(?:0{1,4}:){5})ffff:(?:\d+\.\d+\.\d+\.\d+|[0-9a-f]{1,4}:[0-9a-f]{1,4})$/i;
function quad(v) {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(v)) return null;
  var parts = v.split("."), addr = 0, zeros = false;
  for (var i = 0; i < 4; i++) {
    if (+parts[i] > 255) return null;
    if (parts[i].length > 1 && parts[i].charAt(0) === "0") zeros = true;
    addr = addr * 256 + (+parts[i]);
  }
  return { addr: addr, zeros: zeros };
}
// An IPv6 address as eight 16-bit groups, or null.
function groups6(v) {
  if (!/^[0-9a-f:.]+$/i.test(v) || v.indexOf(":") === -1) return null;
  var tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (tail) {
    var q = quad(tail[2]);
    if (!q || q.zeros) return null;
    v = tail[1] + Math.floor(q.addr / 65536).toString(16) + ":" + (q.addr % 65536).toString(16);
  }
  var halves = v.split("::");
  if (halves.length > 2) return null;
  var read = function (h) { return h === "" ? [] : h.split(":"); };
  var a = read(halves[0]), b = halves.length === 2 ? read(halves[1]) : [];
  if (halves.length === 1 ? a.length !== 8 : a.length + b.length > 7) return null;
  while (halves.length === 2 && a.length + b.length < 8) a.push("0");
  var all = a.concat(b);
  if (!all.every(function (g) { return /^[0-9a-f]{1,4}$/i.test(g); })) return null;
  return all.map(function (g) { return parseInt(g, 16); });
}
function looseIP(v) { var q = quad(v); return q ? q.zeros : MAPPED.test(v); }
function looseCIDR(v) {
  var m = /^([^\/]+)\/(\d+)$/.exec(v);
  if (!m) return false;
  var bits = +m[2], padded = m[2].length > 1 && m[2].charAt(0) === "0", q = quad(m[1]);
  if (q) return bits <= 32 && (q.zeros || padded || q.addr % Math.pow(2, 32 - bits) !== 0);
  var g = groups6(m[1]);
  if (!g || bits > 128) return false;
  if (padded || MAPPED.test(m[1])) return true;
  return g.some(function (n, i) { var keep = Math.min(16, Math.max(0, bits - i * 16)); return n % Math.pow(2, 16 - keep) !== 0; });
}
function looseValue(check, v) { return check === "cidr" ? looseCIDR(v) : looseIP(v); }
// Whether newer validation refuses the value of an entry. Mirrors rules.go.
function rejects(check, e, entries) {
  if (check === "tz") return e.value.indexOf("TZ=") !== -1;
  if (check === "no-group") return e.value !== "" && e.value !== "ReplicationController" && !entries.some(function (x) {
    return x.path === e.path.replace(/kind$/, "apiVersion") && /\/|\{\{/.test(x.value);
  });
  return looseValue(check, e.value);
}
// Line of the first entry the rule matches, or -1.
function matchRule(fr, r) {
  if (fr.kinds.indexOf(r.kind) === -1) return -1;
  var entries = r.entries || [];
  for (var p = 0; p < fr.paths.length; p++) {
    var pat = expandPath(fr.paths[p], r.kind);
    if (pat === null) continue;
    var prefix = pat.charAt(pat.length - 1) === "*";
    if (prefix) pat = pat.slice(0, -1);
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (fr.check) {
        if (e.path === pat && rejects(fr.check, e, entries)) return e.line;
        continue;
      }
      if (prefix) {
        if (e.path.indexOf(pat) !== 0 || (fr.value && e.value !== fr.value)) continue;
        return e.line;
      }
      if (e.path !== pat) continue;
      if (fr.value) { if (e.value === fr.value) return e.line; continue; }
      if (!unsetValue(e.value)) return e.line;
      var next = entries[i + 1] && entries[i + 1].path;
      if (next && (next.indexOf(pat + ".") === 0 || next.indexOf(pat + "[]") === 0)) return e.line;
    }
  }
  return -1;
}
function fieldFindings(r, cur, tgt) {
  var out = [];
  FIELD_RULES.forEach(function (fr) {
    var line = matchRule(fr, r);
    if (line === -1) return;
    var removed = fr.removed || 0, deprecated = fr.deprecated || 0;
    var f = { res: r, status: "notice", removed: removed || null, deprecated: deprecated, field: fr.subject, fieldLine: line, rule: fr.id,
      repl: fr.repl, since: null, via: null, notes: fr.notes, auto: false, migrateNow: true };
    if (fr.effect === 0) {
      if (cur >= removed) { f.status = "broken"; f.headline = "Not working since v1." + removed; }
      else if (tgt >= removed) { f.status = "blocker"; f.headline = "Breaks at v1." + removed; }
      else { f.status = "warning"; f.headline = "Deprecated, stops working in v1." + removed; }
    } else if (fr.effect === 1) {
      if (tgt >= removed) f.headline = "Ignored since v1." + removed;
      else if (tgt >= deprecated) f.headline = "Deprecated since v1." + deprecated;
      else return;
    } else if (fr.effect === 2) {
      if (tgt < removed) return;
      f.headline = "In-tree driver removed in v1." + removed;
    } else {
      if (tgt < deprecated) return;
      f.headline = fr.label || "Field deprecated since v1." + deprecated;
    }
    out.push(f);
  });
  return out;
}
// API groups of tool and component configuration files, not cluster resources.
var CONFIG_GROUPS = ["kustomize.config.k8s.io", "config.kubernetes.io", "kubelet.config.k8s.io",
  "kubeproxy.config.k8s.io", "kubescheduler.config.k8s.io", "apiserver.config.k8s.io",
  "apiserver.k8s.io", "audit.k8s.io", "kubeadm.k8s.io", "kubectl.config.k8s.io",
  "kind.x-k8s.io", "client.authentication.k8s.io"];
function isConfigFile(av, kind) {
  if (av === "v1" && kind === "Config") return true;
  var i = av.indexOf("/");
  return i > 0 && CONFIG_GROUPS.indexOf(av.slice(0, i)) !== -1;
}
function coverage(cur, tgt) {
  var out = [];
  if (cur < FIRST_COVERED) out.push("Removals before v1." + FIRST_COVERED + " are not checked. Upgrades from v1." + cur + " may hit removals this report does not list.");
  if (tgt > VERIFIED_THROUGH) out.push("Rules were last checked against v1." + VERIFIED_THROUGH + ". Removals in " +
    (tgt > VERIFIED_THROUGH + 1 ? "v1." + (VERIFIED_THROUGH + 1) + " to v1." + tgt : "v1." + tgt) +
    " are not covered yet, so check the Deprecated API Migration Guide for that range.");
  return out;
}
function findRule(av, kind) {
  for (var i = 0; i < RULES.length; i++) if (RULES[i].av === av && RULES[i].kinds.indexOf(kind) !== -1) return RULES[i];
  return null;
}
function findDeprecation(av, kind) {
  for (var i = 0; i < DEPRECATIONS.length; i++) if (DEPRECATIONS[i].av === av && DEPRECATIONS[i].kinds.indexOf(kind) !== -1) return DEPRECATIONS[i];
  return null;
}
// Follow replacements until one is still served at the target version.
function resolveReplacement(rule, kind, tgt) {
  var chain = [], r = rule, guard = 0;
  while (r && r.repl && guard++ < 6) {
    chain.push({ av: r.repl, since: r.since, notes: r.notes });
    var next = findRule(r.repl, kind);
    if (!next || tgt < next.removed) break;
    r = next;
  }
  if (r && !r.repl) return { av: null, since: null, chain: chain };
  var last = chain[chain.length - 1];
  return last ? { av: last.av, since: last.since, chain: chain } : { av: null, since: null, chain: chain };
}

// The index after the quoted string that starts at i. Mirrors scan.go.
function quoteEnd(s, i) {
  var q = s.charAt(i);
  for (i++; i < s.length; i++) {
    if (q === '"' && s.charAt(i) === "\\") i++;
    else if (s.charAt(i) === q) { if (q === "'" && s.charAt(i + 1) === q) i++; else return i + 1; }
  }
  return s.length + 1; // it never ends
}
// An inline mapping or list that starts with raw on line j and may go on over
// the next ones: its text without comments, and the last line it uses.
// Mirrors scan.go.
function inlineValue(lines, j, end, raw) {
  var text = "", first = null, depth = 0;
  for (var k = j, s = raw; ; s = lines[++k]) {
    var at = s.length, fresh = true; // fresh: a value may start here, so a quote is not a character as in don't
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (fresh && (c === '"' || c === "'")) { i = quoteEnd(s, i) - 1; fresh = false; continue; }
      if (c === "#" && (i === 0 || s.charAt(i - 1) === " ")) { at = i; break; }
      if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") depth--;
      if (c !== " ") fresh = "{[,:".indexOf(c) !== -1;
    }
    text += (text ? " " : "") + s.slice(0, at).trim();
    if (first === null) first = text;
    if (depth <= 0) return { text: text, last: k };
    if (k >= end) return { text: first, last: j }; // it never closes
  }
}
function cleanValue(v) {
  v = v.trim();
  if (v.indexOf("{{") !== -1) return { templated: true, value: v };
  var q = v.charAt(0);
  if (q === "{" || q === "[") return { value: inlineValue(null, 0, 0, v).text };
  if (q === '"' || q === "'") {
    v = v.slice(1, quoteEnd(v, 0) - 1);
    return { value: q === "'" ? v.replace(/''/g, "'") : v.replace(/\\(["\\])/g, "$1") };
  }
  var hash = v.search(/\s#/);
  if (hash !== -1) v = v.slice(0, hash);
  return { value: v.trim() };
}
function lineInfo(line) {
  if (/^\s*(#.*)?$/.test(line)) return null; // blank or comment
  var m = /^(\s*)((?:-\s+)*)/.exec(line);
  return { lead: m[1].length, content: m[1].length + m[2].length, dash: m[2].length > 0, text: line.slice(m[1].length + m[2].length) };
}
function isDocSep(line) { return /^(---|\.\.\.)(\s|$)/.test(line); }
var ANY_KEY = /^(?:"([^"]*)"|'([^']*)'|([^\s:#'"{}\[\],][^:#]*?))\s*:(?:\s+(.*))?$/;
function joinPath(parent, key) { return parent === "" ? key : parent + "." + key; }
// Every key and list item of a resource as { path, value, line }, following
// indentation like YAML. Block scalars (| and >) are skipped and flow
// mappings ({a: b}) are opened. Mirrors walkYAML in scan.go.
function walkYaml(lines, start, end, indent) {
  var out = [], stack = [], skip = -1;
  function top() { return stack.length ? stack[stack.length - 1] : { col: -1, path: "", item: false }; }
  for (var j = start; j <= end; j++) {
    var li = lineInfo(lines[j]);
    if (!li) continue;
    if (skip >= 0) { if (li.lead > skip) continue; skip = -1; }
    var text = li.text, col = li.content;
    if (li.dash && li.lead >= indent) {
      while (stack.length && (top().col > li.lead || (top().col === li.lead && top().item))) stack.pop();
      if (!stack.length) continue;
      var ip = top().path + "[]";
      stack.push({ col: li.lead, path: ip, item: true });
      if (!ANY_KEY.exec(text)) {
        var iv = cleanValue(text).value, it = text.trim(), more = j;
        if (/^[|>][0-9+-]*(\s+#.*)?$/.test(it)) { iv = it.charAt(0); skip = li.lead; }
        if (/^[{[]/.test(it)) { var inl = inlineValue(lines, j, end, it); iv = inl.text; more = inl.last; }
        out.push({ path: ip, value: iv, line: j + 1 });
        flowEntries(out, ip, iv, j + 1, 0);
        j = more;
        continue;
      }
      out.push({ path: ip, value: "", line: j + 1 });
    }
    var km = ANY_KEY.exec(text);
    if (!km) continue;
    while (stack.length && top().col >= col) stack.pop();
    var p = joinPath(top().path, (km[1] || "") + (km[2] || "") + (km[3] || ""));
    var raw = (km[4] || "").trim(), v = cleanValue(raw).value, last = j;
    if (/^[|>][0-9+-]*(\s+#.*)?$/.test(raw)) { v = raw.charAt(0); skip = col; }
    if (/^[{[]/.test(raw)) { var inline = inlineValue(lines, j, end, raw); v = inline.text; last = inline.last; }
    out.push({ path: p, value: v, line: j + 1 });
    stack.push({ col: col, path: p, item: false });
    flowEntries(out, p, v, j + 1, 0);
    j = last;
  }
  return out;
}
// Opens a flow mapping or list such as {a: b, c: [{d: e}]}, a few levels deep.
function flowEntries(out, path, v, line, depth) {
  if (depth > 6 || v.length < 2) return;
  var open = v.charAt(0), close = v.charAt(v.length - 1);
  if (open === "[" && close === "]") {
    splitFlow(v.slice(1, -1)).forEach(function (part) {
      if (!part.trim()) return;
      var iv = cleanValue(part).value;
      out.push({ path: path + "[]", value: iv, line: line });
      flowEntries(out, path + "[]", iv, line, depth + 1);
    });
    return;
  }
  if (open !== "{" || close !== "}") return;
  splitFlow(v.slice(1, -1)).forEach(function (part) {
    var fm = ANY_KEY.exec(part.trim());
    if (!fm) return;
    var fv = cleanValue(fm[4] || "").value, fp = joinPath(path, (fm[1] || "") + (fm[2] || "") + (fm[3] || ""));
    out.push({ path: fp, value: fv, line: line });
    flowEntries(out, fp, fv, line, depth + 1);
  });
}
function splitFlow(s) {
  var parts = [], depth = 0, last = 0, fresh = true; // fresh: a value may start here, so a quote is not just a character as in don't
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (fresh && (c === '"' || c === "'")) { i = quoteEnd(s, i) - 1; fresh = false; continue; }
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (c === "," && depth === 0) { parts.push(s.slice(last, i)); last = i + 1; }
    if (c !== " ") fresh = "{[,:".indexOf(c) !== -1;
  }
  parts.push(s.slice(last));
  return parts;
}
function jsonScalar(v) {
  if (v === null || v === undefined) return "null";
  if (Array.isArray(v)) return v.length ? "" : "[]";
  if (typeof v === "object") return Object.keys(v).length ? "" : "{}";
  return String(v);
}
function walkJson(prefix, v, out) {
  if (Array.isArray(v)) {
    v.forEach(function (e) { out.push({ path: prefix + "[]", value: jsonScalar(e), line: 0 }); walkJson(prefix + "[]", e, out); });
  } else if (v && typeof v === "object") {
    Object.keys(v).sort().forEach(function (k) { var p = joinPath(prefix, k); out.push({ path: p, value: jsonScalar(v[k]), line: 0 }); walkJson(p, v[k], out); });
  }
  return out;
}

function parseYaml(text, file) {
  var lines = text.split(/\r?\n/), out = [];
  for (var i = 0; i < lines.length; i++) {
    var m = /^(\s*)((?:-\s+)*)["']?apiVersion["']?\s*:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    var indent = m[1].length + m[2].length;
    var av = cleanValue(m[3]);
    // block bounds
    var start = i, end = i, j, li;
    if (!m[2].length) {
      for (j = i - 1; j >= 0; j--) {
        if (isDocSep(lines[j])) break;
        li = lineInfo(lines[j]);
        if (!li) continue;
        if (li.content < indent) break;
        start = j;
        if (li.content === indent && li.dash) break;
      }
    }
    for (j = i + 1; j < lines.length; j++) {
      if (isDocSep(lines[j])) break;
      li = lineInfo(lines[j]);
      if (!li) continue;
      if (li.content < indent) break;
      if (li.dash && li.lead < indent) break;
      end = j;
    }
    var kind = null, name = null, ns = null, kindTemplated = false;
    for (j = start; j <= end; j++) {
      li = lineInfo(lines[j]);
      if (!li || li.content !== indent) continue;
      var km = /^["']?kind["']?\s*:\s*(.*)$/.exec(li.text);
      if (km && kind === null) { var kv = cleanValue(km[1]); kind = kv.value; kindTemplated = !!kv.templated; }
      if (/^["']?metadata["']?\s*:\s*(?:[^\s{].*)?$/.test(li.text)) { // not an inline one
        var childIndent = -1;
        for (var k = j + 1; k <= end; k++) {
          var ci = lineInfo(lines[k]);
          if (!ci) continue;
          if (ci.content <= indent) break;
          if (childIndent === -1) childIndent = ci.content;
          if (ci.content !== childIndent) continue;
          var nm = /^["']?name["']?\s*:\s*(.*)$/.exec(ci.text);
          if (nm && name === null) name = cleanValue(nm[1]).value;
          var nsm = /^["']?namespace["']?\s*:\s*(.*)$/.exec(ci.text);
          if (nsm && ns === null) ns = cleanValue(nsm[1]).value;
        }
      }
    }
    if (!kind) continue;
    // Indented is nested only when something above holds it. A document may be
    // indented as a whole, and the items of a List stand on their own.
    var nested = false;
    for (j = start - 1; indent > 0 && j >= 0; j--) {
      if (isDocSep(lines[j])) break;
      li = lineInfo(lines[j]);
      if (!li) continue;
      if (li.content < indent) { nested = !/^["']?items["']?\s*:/.test(li.text); break; }
    }
    if (kind === "List" && av.value === "v1") continue;
    var entries = nested ? [] : walkYaml(lines, start, end, indent);
    entries.forEach(function (e) { // metadata: {name: x} on one line
      if (e.path === "metadata.name" && !name) name = e.value;
      if (e.path === "metadata.namespace" && !ns) ns = e.value;
    });
    out.push({ file: file, line: i + 1, apiVersion: av.value, kind: kind, name: name, namespace: ns, nested: nested, templated: !!av.templated || kindTemplated, start: start, end: end, indent: indent, entries: entries });
  }
  return out;
}
function parseJson(text, file) {
  var out = [], data;
  try { data = JSON.parse(text); } catch (e) { return null; }
  (function walk(o) {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== "object") return;
    if (typeof o.apiVersion === "string" && typeof o.kind === "string") {
      if (Array.isArray(o.items)) { o.items.forEach(walk); if (/List$/.test(o.kind)) return; }
      var md = o.metadata || {};
      out.push({ file: file, line: null, apiVersion: o.apiVersion, kind: o.kind, name: md.name || null, namespace: md.namespace || null, nested: false, templated: false, entries: walkJson("", o, []) });
    }
  })(data);
  return out;
}
function parseSource(text, file) {
  var t = text.trim();
  if (!t) return [];
  if (t.charAt(0) === "{" || t.charAt(0) === "[") { var j = parseJson(t, file); if (j) return j; }
  return parseYaml(text, file);
}

function evaluate(resources, cur, tgt) {
  var findings = [], scanned = 0, templated = 0, ignored = 0, breaking = 0, deprecated = 0, flagged = 0, unchecked = 0;
  resources.forEach(function (r) {
    if (r.templated) { templated++; return; }
    if (isConfigFile(r.apiVersion, r.kind)) { if (!r.nested) ignored++; return; }
    var rule = findRule(r.apiVersion, r.kind);
    var dep = rule ? null : findDeprecation(r.apiVersion, r.kind);
    if (r.nested && !rule) return; // nested refs only matter when they point at a removed API
    if (!r.nested) scanned++;
    var found = [];
    if (rule) {
      var status = cur >= rule.removed ? "broken" : (tgt >= rule.removed ? "blocker" : "warning");
      var res = resolveReplacement(rule, r.kind, tgt);
      var direct = res.chain.length <= 1;
      found.push({
        res: r, status: status, removed: rule.removed, repl: res.av, since: res.since,
        via: direct ? null : res.chain.slice(0, -1).map(function (c) { return c.av; }),
        steps: res.chain.map(function (c) { var n = findRule(c.av, r.kind); return { av: c.av, since: c.since, until: n ? n.removed - 1 : null }; }),
        notes: res.chain.length ? res.chain.map(function (c) { return c.notes; }).filter(Boolean).join(" ") : rule.notes,
        auto: !!rule.repl && direct && !rule.manual && !r.nested,
        migrateNow: res.since !== null && res.since <= cur
      });
    } else if (dep && tgt >= dep.deprecated) {
      found.push({ res: r, status: "notice", removed: null, deprecated: dep.deprecated, repl: dep.repl, since: null, via: null, notes: dep.notes, auto: false, migrateNow: true });
    }
    if (!r.nested) found = found.concat(fieldFindings(r, cur, tgt));
    findings = findings.concat(found);
    var isBreaking = function (f) { return f.status === "broken" || f.status === "blocker"; };
    // A nested reference counts once per finding. A resource counts once
    // however many findings it has, by its most serious one.
    if (r.nested) found.forEach(function (f) { if (isBreaking(f)) breaking++; else deprecated++; });
    else if (found.length) { flagged++; if (found.some(isBreaking)) breaking++; else deprecated++; }
    else if (!judged(r.apiVersion)) unchecked++;
  });
  var order = { broken: 0, blocker: 1, warning: 2, notice: 3 };
  findings.sort(function (a, b) { return order[a.status] - order[b.status] || (a.removed || 0) - (b.removed || 0); });
  return { findings: findings, scanned: scanned, breaking: breaking, deprecated: deprecated, ready: Math.max(0, scanned - flagged - unchecked), unchecked: unchecked, templated: templated, ignored: ignored, caveats: coverage(cur, tgt) };
}
function where(f) {
  var line = f.fieldLine || f.res.line;
  return f.res.file + (line ? ":" + line : "");
}
function hopCounts(findings, cur, tgt) {
  var hops = [];
  for (var v = cur; v <= tgt; v++) {
    hops.push({ v: v, n: findings.filter(function (f) { return f.removed === v && f.status === "blocker"; }).length });
  }
  return hops;
}
function applyFixes(text, file, findings) {
  var lines = text.split(/\r?\n/), n = 0;
  findings.forEach(function (f) {
    if (!f.auto || f.res.file !== file || !f.res.line) return;
    var idx = f.res.line - 1;
    if (lines[idx] && lines[idx].indexOf(f.res.apiVersion) !== -1) { lines[idx] = lines[idx].replace(f.res.apiVersion, f.repl); n++; }
  });
  return { text: lines.join("\n"), count: n };
}
function label(f) {
  if (f.headline) return f.headline;
  return f.status === "broken" ? "Already not served on v1." + f.removed + "+" :
    f.status === "blocker" ? "Breaks at v1." + f.removed :
    f.status === "warning" ? "Deprecated, removed in v1." + f.removed : "Deprecated since v1." + f.deprecated;
}
function advice(f, cur) {
  if (!f.repl || f.field) return "";
  if (f.status === "notice") return "";
  if (f.via) return "No single API version spans this upgrade, so migrate in steps: " + f.steps.map(function (s) {
    return s.av + " (served from v1." + s.since + (s.until ? " to v1." + s.until : "") + ")";
  }).join(", then ") + ".";
  if (f.migrateNow) return "The replacement is already served by v1." + cur + ", so you can migrate before upgrading.";
  return "The replacement first appears in v1." + f.since + ". Upgrade to v1." + f.since + " (no later than v1." + (f.removed - 1) + "), migrate this resource, then continue.";
}
function markdownReport(result, cur, tgt) {
  var md = "# Kubernetes upgrade readiness: v1." + cur + " to v1." + tgt + "\n\n";
  (result.caveats || []).forEach(function (c) { md += "> **Note:** " + c + "\n\n"; });
  md += "- Resources scanned: " + result.scanned + "\n- Break on upgrade: " + result.breaking + "\n- Deprecated: " + result.deprecated + "\n- Ready: " + result.ready + "\n";
  if (result.unchecked) md += "- Not checked (custom resources, and alpha or beta versions): " + result.unchecked + "\n";
  if (result.templated) md += "- Skipped (unrendered template values): " + result.templated + "\n";
  if (result.ignored) md += "- Ignored (configuration files, not cluster resources): " + result.ignored + "\n";
  if (!result.findings.length) return md + "\nNo removed or deprecated APIs, fields or volume types found.\n";
  md += "\n| Status | Resource | Uses | Replace with | Where |\n|---|---|---|---|---|\n";
  result.findings.forEach(function (f) {
    var r = f.res;
    md += "| " + label(f) + " | " + r.kind + (r.name ? "/" + r.name : "") + (r.namespace ? " (" + r.namespace + ")" : "") + (r.nested ? " (nested reference)" : "") +
      " | `" + (f.field || r.apiVersion) + "` | " + (f.field ? f.repl : f.repl ? "`" + f.repl + "`" : "No replacement API") + " | " + where(f) + " |\n";
  });
  md += "\n## Notes\n\n";
  result.findings.forEach(function (f) {
    var r = f.res, bits = [f.notes, advice(f, cur)].filter(Boolean).join(" ");
    md += "- **" + r.kind + (r.name ? "/" + r.name : "") + "**: " + (bits || "Change the apiVersion. No field changes are needed.") + "\n";
  });
  return md;
}
if (typeof module !== "undefined") module.exports = { parseSource: parseSource, evaluate: evaluate, applyFixes: applyFixes, markdownReport: markdownReport, hopCounts: hopCounts, coverage: coverage, label: label, where: where, advice: advice, looseValue: looseValue, RULES: RULES, FIELD_RULES: FIELD_RULES };
