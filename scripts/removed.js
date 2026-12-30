// What people type into a search when an upgrade has just broken a manifest.
// scripts/pages.js turns each entry into a page under web/errors/, and
// test/pages.js holds every example against the checker: it has to flag `before`
// and find nothing wrong with `after`.
//
// Every message and every example was run against real API servers on the date in
// `tested`: v1.34 and v1.38 accept each `after`. The gitRepo message comes from
// the kubelet's source, because an API server never sees it.
//
// REMOVED: an API version that is gone. `convert` means that kubectl convert
// turns `before` into something v1.38 accepts.
// REFUSED: the version is fine, a value in it is not.
exports.tested = "2026-12-30";

exports.REMOVED = [
  {
    slug: "ingress", convert: true, kind: "Ingress", guide: "ingress-v122",
    change: "The version line is not the only change. <code>serviceName</code> and <code>servicePort</code> become <code>service.name</code> and <code>service.port</code>, and every path needs a <code>pathType</code>.",
    before: `apiVersion: extensions/v1beta1
kind: Ingress
metadata:
  name: storefront
spec:
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /
            backend:
              serviceName: storefront
              servicePort: 80`,
    after: `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: storefront
spec:
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /
            pathType: ImplementationSpecific
            backend:
              service:
                name: storefront
                port:
                  number: 80`,
    more: [
      "A port with a name goes under <code>port.name</code>, one with a number under <code>port.number</code>.",
      "<code>ImplementationSpecific</code> keeps the matching you had. <code>Prefix</code> and <code>Exact</code> work the same with every controller, so switch to one of them once you have tested it.",
      "<code>spec.backend</code> is now called <code>spec.defaultBackend</code>."
    ]
  },
  {
    slug: "deployment", convert: true, kind: "Deployment", guide: "deployment-v116",
    change: "Change the version and add a <code>selector</code> that repeats the labels of the pod template. It used to be filled in for you.",
    before: `apiVersion: extensions/v1beta1
kind: Deployment
metadata:
  name: storefront
spec:
  replicas: 3
  template:
    metadata:
      labels:
        app: storefront
    spec:
      containers:
        - name: web
          image: registry.example.com/storefront:4.2.1`,
    after: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: storefront
spec:
  replicas: 3
  selector:
    matchLabels:
      app: storefront
  template:
    metadata:
      labels:
        app: storefront
    spec:
      containers:
        - name: web
          image: registry.example.com/storefront:4.2.1`,
    more: [
      "The selector cannot be changed later. Use the labels that the running pods already have.",
      "Some defaults are different: ten old ReplicaSets are kept, and a rollout counts as failed after ten minutes without progress.",
      "<code>spec.rollbackTo</code> is gone. Use <code>kubectl rollout undo</code>.",
      "A ReplicaSet needs the same two changes."
    ]
  },
  {
    slug: "statefulset", convert: true, kind: "StatefulSet", guide: "statefulset-v116",
    change: "Change the version and add a <code>selector</code> that repeats the labels of the pod template.",
    before: `apiVersion: apps/v1beta1
kind: StatefulSet
metadata:
  name: orders-db
spec:
  serviceName: orders-db
  replicas: 3
  template:
    metadata:
      labels:
        app: orders-db
    spec:
      containers:
        - name: postgres
          image: postgres:17`,
    after: `apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: orders-db
spec:
  serviceName: orders-db
  replicas: 3
  selector:
    matchLabels:
      app: orders-db
  updateStrategy:
    type: OnDelete
  template:
    metadata:
      labels:
        app: orders-db
    spec:
      containers:
        - name: postgres
          image: postgres:17`,
    more: [
      "In <code>apps/v1beta1</code> pods were only replaced when you deleted them. In <code>apps/v1</code> a change rolls out by itself. <code>updateStrategy: OnDelete</code> keeps the old behaviour, leave it out if you want the new one.",
      "The selector cannot be changed later. Use the labels that the running pods already have."
    ]
  },
  {
    slug: "daemonset", convert: true, kind: "DaemonSet", guide: "daemonset-v116",
    change: "Change the version and add a <code>selector</code> that repeats the labels of the pod template.",
    before: `apiVersion: extensions/v1beta1
kind: DaemonSet
metadata:
  name: log-agent
spec:
  template:
    metadata:
      labels:
        app: log-agent
    spec:
      containers:
        - name: agent
          image: registry.example.com/log-agent:2.8`,
    after: `apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: log-agent
spec:
  selector:
    matchLabels:
      app: log-agent
  updateStrategy:
    type: OnDelete
  template:
    metadata:
      labels:
        app: log-agent
    spec:
      containers:
        - name: agent
          image: registry.example.com/log-agent:2.8`,
    more: [
      "In <code>extensions/v1beta1</code> pods were only replaced when you deleted them. In <code>apps/v1</code> a change rolls out by itself. <code>updateStrategy: OnDelete</code> keeps the old behaviour, leave it out if you want the new one.",
      "<code>spec.templateGeneration</code> is gone. Delete it if the manifest has it."
    ]
  },
  {
    slug: "cronjob", convert: true, kind: "CronJob", guide: "cronjob-v125",
    change: "Only the version line changes.",
    before: `apiVersion: batch/v1beta1
kind: CronJob
metadata:
  name: nightly-report
spec:
  schedule: "0 2 * * *"
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: report
              image: registry.example.com/report:1.9`,
    after: `apiVersion: batch/v1
kind: CronJob
metadata:
  name: nightly-report
spec:
  schedule: "0 2 * * *"
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: report
              image: registry.example.com/report:1.9`,
    more: ["If the schedule starts with <code>TZ=</code> or <code>CRON_TZ=</code>, move the time zone to <code>spec.timeZone</code>. Since v1.29 the API server refuses it in the schedule."]
  },
  {
    slug: "poddisruptionbudget", convert: true, kind: "PodDisruptionBudget", guide: "poddisruptionbudget-v125",
    change: "Only the version line changes, unless your selector is empty.",
    before: `apiVersion: policy/v1beta1
kind: PodDisruptionBudget
metadata:
  name: storefront
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: storefront`,
    after: `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: storefront
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: storefront`,
    more: ["An empty selector, <code>selector: {}</code>, now means the opposite. In <code>policy/v1beta1</code> it matched no pods, in <code>policy/v1</code> it matches every pod in the namespace and can stop a node from draining."]
  },
  {
    slug: "podsecuritypolicy", kind: "PodSecurityPolicy", guide: "psp-v125", gone: true,
    change: "PodSecurityPolicy was removed and has no newer version. Delete the manifest and put labels on the namespace instead: Pod Security Admission, which is built in, reads them.",
    before: `apiVersion: policy/v1beta1
kind: PodSecurityPolicy
metadata:
  name: restricted
spec:
  privileged: false
  runAsUser: {rule: MustRunAsNonRoot}
  seLinux: {rule: RunAsAny}
  supplementalGroups: {rule: RunAsAny}
  fsGroup: {rule: RunAsAny}
  volumes: [configMap, secret, emptyDir]`,
    after: `apiVersion: v1
kind: Namespace
metadata:
  name: shop
  labels:
    pod-security.kubernetes.io/enforce: baseline
    pod-security.kubernetes.io/warn: restricted`,
    more: [
      "There are three levels: <code>privileged</code>, <code>baseline</code> and <code>restricted</code>. Start with <code>warn</code>, which only prints a warning, and turn on <code>enforce</code> when it stays quiet.",
      "Pod Security Admission can only allow or refuse. If your policy filled in values, or had rules per service account, use Kyverno, Gatekeeper or a ValidatingAdmissionPolicy.",
      "Also delete the Roles and bindings that granted <code>use</code> on the policy.",
      `Charts that still create one usually have a value to turn it off, often <code>podSecurityPolicy.enabled</code> or <code>rbac.pspEnabled</code>.`
    ],
    also: ["https://kubernetes.io/docs/tasks/configure-pod-container/migrate-from-psp/", "Kubernetes: how to migrate"]
  },
  {
    slug: "horizontalpodautoscaler", kind: "HorizontalPodAutoscaler", guide: "horizontalpodautoscaler-v126",
    change: "Only the version line changes. If your manifest says <code>targetAverageUtilization</code>, it was written for <code>v2beta1</code> and <a href=\"no-matches-for-kind-horizontalpodautoscaler-v2beta1\">needs one more change</a>.",
    before: `apiVersion: autoscaling/v2beta2
kind: HorizontalPodAutoscaler
metadata:
  name: storefront
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: storefront
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70`,
    after: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: storefront
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: storefront
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70`,
    more: ["Keep <code>apiVersion: apps/v1</code> in <code>scaleTargetRef</code>. Since v1.34 the API server refuses an autoscaler that leaves the group out."]
  },
  {
    slug: "horizontalpodautoscaler", suffix: "-v2beta1", kind: "HorizontalPodAutoscaler", guide: "horizontalpodautoscaler-v125",
    change: "The version line changes, and the target of each metric gets a block of its own.",
    before: `apiVersion: autoscaling/v2beta1
kind: HorizontalPodAutoscaler
metadata:
  name: storefront
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: storefront
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Resource
      resource:
        name: cpu
        targetAverageUtilization: 70`,
    after: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: storefront
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: storefront
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70`,
    more: [
      "<code>targetAverageValue</code> becomes <code>target.type: AverageValue</code> with <code>target.averageValue</code>.",
      "Write <code>apiVersion: apps/v1</code> in <code>scaleTargetRef</code>. Since v1.34 the API server refuses an autoscaler that leaves the group out."
    ]
  },
  {
    slug: "customresourcedefinition", kind: "CustomResourceDefinition", guide: "customresourcedefinition-v122",
    change: "The version, its schema and its columns move into a list under <code>spec.versions</code>, and every version needs a schema.",
    before: `apiVersion: apiextensions.k8s.io/v1beta1
kind: CustomResourceDefinition
metadata:
  name: backups.example.com
spec:
  group: example.com
  version: v1
  scope: Namespaced
  names:
    kind: Backup
    plural: backups
  additionalPrinterColumns:
    - name: Schedule
      type: string
      JSONPath: .spec.schedule`,
    after: `apiVersion: apiextensions.k8s.io/v1
kind: CustomResourceDefinition
metadata:
  name: backups.example.com
spec:
  group: example.com
  scope: Namespaced
  names:
    kind: Backup
    plural: backups
  versions:
    - name: v1
      served: true
      storage: true
      schema:
        openAPIV3Schema:
          type: object
          x-kubernetes-preserve-unknown-fields: true
      additionalPrinterColumns:
        - name: Schedule
          type: string
          jsonPath: .spec.schedule`,
    more: [
      "<code>x-kubernetes-preserve-unknown-fields</code> accepts any content, as before. Replace it with a real schema when you can.",
      "<code>JSONPath</code> is now written <code>jsonPath</code>.",
      "If the definition belongs to an operator you installed, do not edit it. Move the operator to a version that supports your cluster."
    ]
  },
  {
    slug: "validatingwebhookconfiguration", kind: "ValidatingWebhookConfiguration", kinds: ["ValidatingWebhookConfiguration", "MutatingWebhookConfiguration"], guide: "webhook-resources-v122",
    change: "Two fields that were optional have to be there now: <code>sideEffects</code> and <code>admissionReviewVersions</code>.",
    before: `apiVersion: admissionregistration.k8s.io/v1beta1
kind: ValidatingWebhookConfiguration
metadata:
  name: image-policy
webhooks:
  - name: image-policy.example.com
    clientConfig:
      service:
        name: image-policy
        namespace: security
        path: /validate
    rules:
      - apiGroups: [""]
        apiVersions: [v1]
        operations: [CREATE]
        resources: [pods]`,
    after: `apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingWebhookConfiguration
metadata:
  name: image-policy
webhooks:
  - name: image-policy.example.com
    sideEffects: None
    admissionReviewVersions: [v1, v1beta1]
    failurePolicy: Ignore
    matchPolicy: Exact
    timeoutSeconds: 30
    clientConfig:
      service:
        name: image-policy
        namespace: security
        path: /validate
    rules:
      - apiGroups: [""]
        apiVersions: [v1]
        operations: [CREATE]
        resources: [pods]`,
    more: [
      "<code>failurePolicy</code>, <code>matchPolicy</code> and <code>timeoutSeconds</code> have other defaults in v1. The values here keep what you had. The new default for <code>failurePolicy</code> is <code>Fail</code>: when the webhook is down, nothing it covers can be created.",
      "Only write <code>sideEffects: None</code> if that is true for your webhook. <code>NoneOnDryRun</code> is the other value v1 accepts.",
      "Keep <code>v1beta1</code> in <code>admissionReviewVersions</code> only if your webhook still answers in that version.",
      "A MutatingWebhookConfiguration needs the same changes."
    ]
  },
  {
    slug: "clusterrole", convert: true, kind: "ClusterRole", kinds: ["ClusterRole", "ClusterRoleBinding", "Role", "RoleBinding"], guide: "rbac-resources-v122",
    change: "Only the version line changes. The same goes for ClusterRoleBinding, Role and RoleBinding.",
    before: `apiVersion: rbac.authorization.k8s.io/v1beta1
kind: ClusterRole
metadata:
  name: pod-reader
rules:
  - apiGroups: [""]
    resources: [pods]
    verbs: [get, list, watch]`,
    after: `apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: pod-reader
rules:
  - apiGroups: [""]
    resources: [pods]
    verbs: [get, list, watch]`,
    more: ["Look inside the rules as well. A role that lists <code>extensions</code> under <code>apiGroups</code> for Ingresses or Deployments no longer gives access to them: use <code>networking.k8s.io</code> and <code>apps</code>."]
  },
  {
    slug: "networkpolicy", convert: true, kind: "NetworkPolicy", guide: "networkpolicy-v116",
    change: "Only the version line changes.",
    before: `apiVersion: extensions/v1beta1
kind: NetworkPolicy
metadata:
  name: allow-office
spec:
  podSelector: {}
  ingress:
    - from:
        - ipBlock:
            cidr: 192.0.2.0/24`,
    after: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-office
spec:
  podSelector: {}
  ingress:
    - from:
        - ipBlock:
            cidr: 192.0.2.0/24`,
    more: ["Check the addresses too. From v1.36 the API server refuses a <code>cidr</code> such as <code>192.0.2.17/24</code>, where the address is not the start of its range, and values with leading zeros."]
  },
  {
    slug: "storageclass", convert: true, kind: "StorageClass", guide: "storage-resources-v122",
    change: "Only the version line changes. The same goes for CSIDriver, CSINode and VolumeAttachment.",
    before: `apiVersion: storage.k8s.io/v1beta1
kind: StorageClass
metadata:
  name: fast
provisioner: ebs.csi.aws.com
volumeBindingMode: WaitForFirstConsumer`,
    after: `apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: fast
provisioner: ebs.csi.aws.com
volumeBindingMode: WaitForFirstConsumer`,
    more: ["A <code>provisioner</code> that starts with <code>kubernetes.io/</code>, such as <code>kubernetes.io/aws-ebs</code>, is one of the old built-in drivers. New volumes only work if the cloud's CSI driver is installed."]
  },
  {
    slug: "flowschema", convert: true, kind: "FlowSchema", kinds: ["FlowSchema", "PriorityLevelConfiguration"], guide: "flowcontrol-resources-v132",
    change: "Every beta version is gone. <code>flowcontrol.apiserver.k8s.io/v1</code> has been there since v1.29, so nothing older than that can read the new manifest.",
    before: `apiVersion: flowcontrol.apiserver.k8s.io/v1beta3
kind: FlowSchema
metadata:
  name: health-checks
spec:
  priorityLevelConfiguration:
    name: exempt
  matchingPrecedence: 1000
  rules:
    - subjects:
        - kind: Group
          group: {name: "system:unauthenticated"}
      nonResourceRules:
        - nonResourceURLs: [/healthz, /livez, /readyz]
          verbs: ["*"]`,
    after: `apiVersion: flowcontrol.apiserver.k8s.io/v1
kind: FlowSchema
metadata:
  name: health-checks
spec:
  priorityLevelConfiguration:
    name: exempt
  matchingPrecedence: 1000
  rules:
    - subjects:
        - kind: Group
          group: {name: "system:unauthenticated"}
      nonResourceRules:
        - nonResourceURLs: [/healthz, /livez, /readyz]
          verbs: ["*"]`,
    more: [
      "In a PriorityLevelConfiguration, <code>assuredConcurrencyShares</code> is now <code>nominalConcurrencyShares</code>. That name came in with <code>v1beta3</code>.",
      "In v1 a <code>nominalConcurrencyShares</code> of 0 stays 0. In the beta versions it turned into 30."
    ]
  }
];

exports.REFUSED = [
  {
    slug: "must-not-have-bits-set-beyond-the-prefix-length", rule: "strict-cidr", since: 36,
    title: "Must not have bits set beyond the prefix length",
    lede: "From v1.36 Kubernetes refuses a CIDR value whose address is not the start of its range, such as 203.0.113.9/28. Older releases took the same file.",
    error: `The NetworkPolicy "allow-office" is invalid: spec.ingress[0].from[0].ipBlock.cidr: Invalid value: "203.0.113.9/28": must not have bits set beyond the prefix length`,
    change: "Decide which addresses you mean. A <code>/28</code> is a block of 16, and this one starts at 203.0.113.0. Write <code>203.0.113.0/28</code> for the whole block, or <code>203.0.113.9/32</code> for that one address.",
    before: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-office
spec:
  podSelector: {}
  ingress:
    - from:
        - ipBlock:
            cidr: 203.0.113.9/28`,
    after: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-office
spec:
  podSelector: {}
  ingress:
    - from:
        - ipBlock:
            cidr: 203.0.113.0/28`,
    more: [
      "<code>must not have leading 0s in IP or prefix length</code> and <code>must not have leading 0s</code> come from the same check. Write <code>10.40.0.0/16</code>, not <code>010.40.0.0/16</code>.",
      "Services are checked too, for example <code>externalIPs</code> and <code>loadBalancerSourceRanges</code>.",
      "Objects that are already in the cluster keep working. The error shows up when they are created again: in a new cluster, after a restore, or under a new name.",
      "v1.34 still accepts such a file and only prints a warning, so you can find them before you upgrade."
    ],
    sources: [["https://www.kubernetes.dev/resources/keps/4858/", "Kubernetes: the change and why"]]
  },
  {
    slug: "git-repo-volume-plugin-has-been-disabled", rule: "volume-gitrepo", since: 36,
    title: "git-repo volume plugin has been disabled",
    lede: "Pods with a gitRepo volume no longer start. The message says that a feature gate brings the volume back. From v1.36 that is no longer true.",
    error: "git-repo volume plugin has been disabled; if necessary, it may be re-enabled by enabling the feature-gate `GitRepoVolumeDriver`",
    change: "Clone the repository in an init container, into an empty volume that the pod's other containers share.",
    before: `apiVersion: v1
kind: Pod
metadata:
  name: docs
spec:
  containers:
    - name: web
      image: nginx:1.29
      volumeMounts:
        - name: site
          mountPath: /usr/share/nginx/html
  volumes:
    - name: site
      gitRepo:
        repository: https://git.example.com/docs.git
        directory: .`,
    after: `apiVersion: v1
kind: Pod
metadata:
  name: docs
spec:
  initContainers:
    - name: clone
      image: alpine/git # pin a version you trust
      args: [clone, --depth=1, "https://git.example.com/docs.git", /site]
      volumeMounts:
        - name: site
          mountPath: /site
  containers:
    - name: web
      image: nginx:1.29
      volumeMounts:
        - name: site
          mountPath: /usr/share/nginx/html
  volumes:
    - name: site
      emptyDir: {}`,
    more: [
      "<code>kubectl apply</code> does not catch this. The API server still accepts the pod, and the message only appears in the pod's events.",
      "If the files have to stay up to date while the pod runs, use git-sync as a sidecar instead.",
      "gitRepo volumes were deprecated in v1.11, switched off by default in v1.33 and removed for good in v1.36."
    ],
    sources: [["https://www.kubernetes.dev/resources/keps/5040/", "Kubernetes: the change and why"]]
  },
  {
    slug: "apiversion-must-specify-api-group", rule: "hpa-target-group", since: 34,
    title: "apiVersion must specify API group",
    lede: "Since v1.34 Kubernetes refuses an autoscaler that does not say which API group its target belongs to.",
    error: `The HorizontalPodAutoscaler "storefront" is invalid: spec.scaleTargetRef.apiVersion: Invalid value: "": apiVersion must specify API group`,
    change: "Add the <code>apiVersion</code> of the thing you scale to <code>scaleTargetRef</code>. For a Deployment or a StatefulSet that is <code>apps/v1</code>.",
    before: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: storefront
spec:
  scaleTargetRef:
    kind: Deployment
    name: storefront
  minReplicas: 3
  maxReplicas: 12`,
    after: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: storefront
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: storefront
  minReplicas: 3
  maxReplicas: 12`,
    more: [
      "For a custom resource it is that resource's own <code>apiVersion</code>, such as <code>argoproj.io/v1alpha1</code> for an Argo Rollout.",
      "Without the group the autoscaler had nothing to scale before either. The newer release just tells you."
    ],
    sources: []
  },
  {
    slug: "cannot-use-tz-or-cron-tz-in-schedule", rule: "cron-timezone", since: 29,
    title: "Cannot use TZ or CRON_TZ in schedule",
    lede: "Since v1.29 Kubernetes refuses a CronJob that has its time zone inside the schedule. There is a field for it.",
    error: `The CronJob "nightly-report" is invalid: spec.schedule: Invalid value: "TZ=Europe/Dublin 0 2 * * *": cannot use TZ or CRON_TZ in schedule, use timeZone field instead`,
    change: "Move the name of the time zone to <code>spec.timeZone</code>.",
    before: `apiVersion: batch/v1
kind: CronJob
metadata:
  name: nightly-report
spec:
  schedule: "TZ=Europe/Dublin 0 2 * * *"
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: report
              image: registry.example.com/report:1.9`,
    after: `apiVersion: batch/v1
kind: CronJob
metadata:
  name: nightly-report
spec:
  schedule: "0 2 * * *"
  timeZone: Europe/Dublin
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: report
              image: registry.example.com/report:1.9`,
    more: [
      "Use a name from the tz database, such as <code>Europe/Dublin</code> or <code>Etc/UTC</code>.",
      "Without the field the schedule follows the clock of the control plane, which on managed clusters is usually UTC."
    ],
    sources: [["https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/#time-zones", "Kubernetes: time zones"]]
  }
];
