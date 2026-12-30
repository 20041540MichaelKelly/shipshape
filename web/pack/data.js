// Tables behind the add-on check, the cost line and the outline of the plan. The
// commands and the advice that go with them belong to the Upgrade Pack, which is
// not in this repository.
//
// Every row is copied from the project's own documentation, linked in `src`.
// Versions are Kubernetes minor numbers: 34 means v1.34.
//
// To update: run `node scripts/releases.js` to see what is new, open each `src`,
// add the new rows, set `checked` to today, then run `node scripts/pages.js`,
// `node test/addons.js` and the build of the Upgrade Pack, which writes
// example.js. Only list versions that have a final release.
var SHIPSHAPE_DATA = {
  checked: "2026-12-28",

  // Last day the Kubernetes project patches each release.
  // https://kubernetes.io/releases/patch-releases/
  eol: {
    16: "2020-09-02", 17: "2021-01-13", 18: "2021-06-18", 19: "2021-10-28", 20: "2022-02-28", 21: "2022-06-28",
    22: "2022-12-08", 23: "2023-02-28", 24: "2023-07-28", 25: "2023-10-28", 26: "2024-02-28", 27: "2024-07-16",
    28: "2024-10-22", 29: "2025-02-28", 30: "2025-07-15", 31: "2025-11-11", 32: "2026-02-28", 33: "2026-06-28",
    34: "2026-10-27", 35: "2027-02-28", 36: "2027-06-28", 37: "2027-10-28", 38: "2028-02-28"
  },

  // Amazon EKS: [end of standard support, end of extended support], and the
  // price of a cluster hour in each.
  eks: {
    src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions.html",
    priceSrc: "https://aws.amazon.com/eks/pricing/",
    standard: 0.10, extended: 0.60, hoursPerMonth: 730,
    dates: {
      32: ["2026-03-23", "2027-03-23"], 33: ["2026-07-29", "2027-07-29"], 34: ["2026-12-02", "2027-12-02"],
      35: ["2027-03-27", "2028-03-27"], 36: ["2027-08-02", "2028-08-02"], 37: ["2027-12-01", "2028-12-01"]
    }
  },

  // How each add-on states its Kubernetes support:
  //   window  a lowest and a highest release for each version
  //   needs   the first add-on version that runs on each Kubernetes release
  //   match   the add-on's minor version should equal the cluster's
  //   soft    each version is built or tested against one release, with no
  //           stated limit either way
  //   open    a lowest release only
  // images and charts are how it is recognised in manifests and `helm list`.
  // An image without a slash is compared with the last part of the name only.
  addons: [
    { id: "cert-manager", name: "cert-manager", mode: "window", says: "supported",
      images: ["cert-manager-controller"], charts: ["cert-manager"],
      src: "https://cert-manager.io/docs/releases/",
      versions: { "1.22": [34, 38], "1.21": [33, 36], "1.20": [32, 35], "1.19": [31, 35], "1.18": [29, 33], "1.17": [29, 33],
        "1.16": [25, 32], "1.15": [25, 32], "1.14": [24, 31], "1.13": [21, 27], "1.12": [22, 32], "1.11": [21, 27], "1.10": [20, 26],
        "1.9": [20, 24], "1.8": [19, 24], "1.7": [18, 23], "1.6": [17, 22], "1.5": [16, 22] } },
    { id: "istio", name: "Istio", mode: "window", says: "supported",
      images: ["istio/pilot", "istio-release/pilot"], charts: ["istiod"],
      src: "https://istio.io/latest/docs/releases/supported-releases/",
      versions: { "1.32": [33, 37], "1.31": [32, 37], "1.30": [32, 36], "1.29": [31, 35], "1.28": [30, 34], "1.27": [29, 33],
        "1.26": [29, 33], "1.25": [29, 32], "1.24": [28, 31], "1.23": [27, 30], "1.22": [27, 30], "1.21": [26, 29], "1.20": [25, 29],
        "1.19": [25, 28], "1.18": [24, 27], "1.17": [23, 26], "1.16": [22, 25] } },
    { id: "argo-cd", name: "Argo CD", mode: "window", says: "tested",
      images: ["argocd"], charts: ["argo-cd"],
      src: "https://argo-cd.readthedocs.io/en/stable/operator-manual/tested-kubernetes-versions/",
      // 3.7 is still a release candidate. Its row is "3.7": [34, 37].
      versions: { "3.6": [34, 37], "3.5": [33, 36], "3.4": [32, 35], "3.3": [32, 35], "3.2": [31, 34], "3.1": [31, 34],
        "3.0": [29, 32], "2.14": [28, 31], "2.13": [27, 30], "2.12": [26, 29], "2.11": [25, 29], "2.10": [25, 28], "2.9": [25, 28],
        "2.8": [24, 27], "2.7": [23, 26] } },
    { id: "cilium", name: "Cilium", mode: "window", says: "tested",
      images: ["cilium"], charts: ["cilium"],
      src: "https://docs.cilium.io/en/stable/network/kubernetes/compatibility/",
      versions: { "1.20": [33, 36], "1.19": [32, 35], "1.18": [30, 33], "1.17": [29, 32], "1.16": [27, 30], "1.15": [26, 29], "1.14": [19, 27] } },
    { id: "karpenter", name: "Karpenter", mode: "needs", says: "supported",
      images: ["karpenter/controller"], charts: ["karpenter"],
      src: "https://karpenter.sh/docs/upgrading/compatibility/",
      needs: { 25: "0.25", 26: "0.28", 27: "0.28", 28: "0.31", 29: "0.34", 30: "0.37", 31: "1.0.5", 32: "1.2", 33: "1.5", 34: "1.6", 35: "1.9", 36: "1.13", 37: "1.15" },
      until: { 31: "1.15" }, latest: "1.16" },
    { id: "keda", name: "KEDA", mode: "window", says: "tested",
      images: ["keda"], charts: ["keda"],
      src: "https://keda.sh/docs/latest/operate/cluster/",
      versions: { "2.21": [34, 36], "2.20": [33, 35], "2.19": [32, 34], "2.18": [31, 33], "2.17": [30, 32], "2.16": [29, 31], "2.15": [28, 30],
        "2.14": [27, 29], "2.13": [27, 29], "2.12": [26, 28], "2.11": [25, 27], "2.10": [24, 26], "2.9": [23, 25], "2.8": [17, 25], "2.7": [17, 25] } },
    { id: "kyverno", name: "Kyverno", mode: "window", says: "supported",
      images: ["kyverno"], charts: ["kyverno"],
      src: "https://kyverno.io/docs/installation/releases/",
      versions: { "1.20": [34, 37], "1.19": [33, 35], "1.18": [33, 35], "1.17": [32, 35], "1.16": [31, 34], "1.15": [30, 33], "1.14": [29, 32],
        "1.13": [28, 31], "1.12": [26, 29], "1.11": [25, 28] } },
    { id: "ingress-nginx", name: "Ingress NGINX", mode: "window", says: "supported", retired: "2026-03-24",
      images: ["ingress-nginx/controller", "ingress-nginx/controller-chroot"], charts: ["ingress-nginx"],
      src: "https://github.com/kubernetes/ingress-nginx#supported-versions-table",
      versions: { "1.15": [31, 35], "1.14": [30, 34], "1.13": [29, 33], "1.12": [28, 32], "1.11": [26, 30], "1.10": [26, 29], "1.9": [25, 28],
        "1.8": [24, 27], "1.7": [24, 27], "1.6": [23, 26], "1.5": [23, 25], "1.4": [22, 25], "1.3": [20, 24] } },
    { id: "cluster-autoscaler", name: "Cluster Autoscaler", mode: "match", says: "tested",
      images: ["cluster-autoscaler"], charts: ["cluster-autoscaler"], latest: "1.37",
      src: "https://github.com/kubernetes/autoscaler/tree/master/cluster-autoscaler#releases" },
    { id: "external-secrets", name: "External Secrets Operator", mode: "soft", says: "tested",
      images: ["external-secrets"], charts: ["external-secrets"],
      src: "https://external-secrets.io/latest/introduction/stability-support/",
      built: { "3.0": [37, 37], "2.15": [37, 37], "2.14": [37, 37], "2.13": [36, 36], "2.12": [36, 36], "2.11": [36, 36], "2.10": [36, 36],
        "2.9": [36, 36], "2.8": [35, 36], "2.7": [35, 35], "2.6": [34, 35], "2.5": [34, 35], "2.4": [34, 35], "2.3": [34, 35], "2.2": [34, 35],
        "2.1": [34, 35], "2.0": [34, 35], "1.3": [34, 34], "1.2": [34, 34], "1.1": [34, 34], "1.0": [34, 34], "0.20": [34, 34], "0.19": [33, 33],
        "0.18": [33, 33], "0.17": [33, 33], "0.16": [32, 32], "0.15": [32, 32], "0.14": [32, 32], "0.13": [19, 31], "0.12": [19, 31],
        "0.11": [19, 31], "0.10": [19, 31], "0.9": [19, 30], "0.8": [19, 28], "0.7": [19, 26], "0.6": [19, 24], "0.5": [19, 24] } },
    { id: "kube-state-metrics", name: "kube-state-metrics", mode: "soft", says: "built",
      images: ["kube-state-metrics"], charts: ["kube-state-metrics"],
      src: "https://github.com/kubernetes/kube-state-metrics#compatibility-matrix",
      built: { "2.21": [37, 37], "2.20": [36, 36], "2.19": [35, 35], "2.18": [34, 34], "2.17": [33, 33], "2.16": [32, 32], "2.15": [32, 32],
        "2.14": [31, 31], "2.13": [30, 30], "2.12": [29, 29], "2.11": [28, 28], "2.10": [27, 27], "2.9": [26, 26], "2.8": [26, 26], "2.7": [25, 25], "2.6": [24, 24] } },
    { id: "metrics-server", name: "Metrics Server", mode: "open", says: "supported",
      images: ["metrics-server"], charts: ["metrics-server"],
      src: "https://github.com/kubernetes-sigs/metrics-server#compatibility-matrix",
      from: { "0.9": 34, "0.8": 31, "0.7": 27, "0.6": 25, "0.5": 8, "0.4": 8 }, upTo: { "0.3": [8, 21] } },
    { id: "external-dns", name: "ExternalDNS", mode: "open", says: "supported",
      images: ["external-dns"], charts: ["external-dns"],
      src: "https://github.com/kubernetes-sigs/external-dns#kubernetes-version-compatibility",
      from: { "0.18": 21, "0.10": 19 }, upTo: { "0.0": [1, 21] } },
    { id: "aws-load-balancer-controller", name: "AWS Load Balancer Controller", mode: "open", says: "supported",
      images: ["aws-load-balancer-controller"], charts: ["aws-load-balancer-controller"],
      src: "https://kubernetes-sigs.github.io/aws-load-balancer-controller/latest/deploy/installation/",
      from: { "2.5": 22, "2.4": 19 }, upTo: { "2.2": [16, 21], "2.0": [15, 21] } },
    { id: "velero", name: "Velero", mode: "open", says: "expected to work",
      images: ["velero"], charts: ["velero"],
      src: "https://github.com/velero-io/velero#velero-compatibility-matrix",
      from: { "1.11": 18, "1.8": 16 } }
  ],

  // What changes at each release besides APIs and fields, which rules.go
  // covers. `on` limits a check to one platform; `nodes` marks checks that
  // matter when nodes, not the control plane, reach the release; `if` names
  // something that has to be present in the manifests.
  checks: {
    24: [
      { id: "dockershim", nodes: true, title: "Move nodes off the Docker runtime",
        text: "v1.24 removed dockershim. Nodes need containerd or CRI-O before they run a v1.24 kubelet.",
        src: "https://kubernetes.io/blog/2022/04/07/upcoming-changes-in-kubernetes-1-24/" }
    ],
    25: [
      { id: "psp", title: "Replace PodSecurityPolicy",
        text: "PodSecurityPolicy stops existing in v1.25, and pods it used to restrict run unrestricted. Set Pod Security Admission labels on each namespace, or move to a policy engine, first.",
        src: "https://kubernetes.io/docs/tasks/configure-pod-container/migrate-from-psp/" }
    ],
    26: [
      { id: "cri-v1", nodes: true, title: "Check the container runtime speaks CRI v1",
        text: "The v1.26 kubelet needs CRI v1, which containerd has from 1.6. A node with an older runtime does not register.",
        src: "https://kubernetes.io/blog/2022/11/18/upcoming-changes-in-kubernetes-1-26/" }
    ],
    27: [
      { id: "container-runtime-flag", nodes: true, title: "Remove the --container-runtime kubelet flag",
        text: "v1.27 removed it. A custom node image or bootstrap script that still passes it stops the kubelet from starting.",
        src: "https://kubernetes.io/blog/2023/03/17/upcoming-changes-in-kubernetes-v1-27/" },
      { id: "k8s-gcr-io", if: "k8s.gcr.io", title: "Move images off k8s.gcr.io",
        text: "Your manifests pull from k8s.gcr.io. That registry is frozen and new images are only published to registry.k8s.io.",
        src: "https://kubernetes.io/blog/2023/03/17/upcoming-changes-in-kubernetes-v1-27/" }
    ],
    31: [
      { id: "in-tree-cloud", on: ["other"], title: "Move to the external cloud controller manager",
        text: "v1.31 removed the last in-tree cloud provider integrations. If the API server, controller manager or kubelet runs with --cloud-provider set to anything but external, migrate first.",
        src: "https://kubernetes.io/blog/2024/07/19/kubernetes-1-31-upcoming-changes/" },
      { id: "keep-terminated", nodes: true, on: ["other"], title: "Remove the --keep-terminated-pod-volumes kubelet flag",
        text: "v1.31 removed it. A kubelet that is still given the flag does not start.",
        src: "https://kubernetes.io/blog/2024/07/19/kubernetes-1-31-upcoming-changes/" }
    ],
    32: [
      { id: "eks-anonymous", on: ["eks"], title: "Check nothing calls the API server without credentials",
        text: "From EKS v1.32, unauthenticated requests only reach /healthz, /livez and /readyz. Everything else gets 401, including probes and scripts that read /version.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-extended.html" }
    ],
    33: [
      { id: "al2", nodes: true, on: ["eks"], title: "Move node groups off Amazon Linux 2",
        text: "AWS publishes no Amazon Linux 2 images for v1.33 or later. Use Amazon Linux 2023 or Bottlerocket. User data and bootstrap arguments differ, so test a new node group first.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-extended.html" },
      { id: "endpoints-scripts", title: "Look for scripts and controllers that read Endpoints",
        text: "The v1 Endpoints API is deprecated from v1.33 and returns a warning. It still works. Move readers to EndpointSlice, which also lists dual-stack addresses.",
        src: "https://kubernetes.io/blog/2025/04/24/endpoints-deprecation/" }
    ],
    35: [
      { id: "cgroup-v1", nodes: true, title: "Check every node uses cgroup v2",
        text: "From v1.35 the kubelet does not start on a cgroup v1 node. failCgroupV1: false in the kubelet configuration buys time, and support is planned to go completely.",
        eks: "Amazon Linux 2023 uses cgroup v2 unless you changed it. Bottlerocket keeps v1 working for now, and Fargate still runs on v1.",
        src: "https://kubernetes.io/blog/2025/12/17/kubernetes-v1-35-release/" },
      { id: "pod-infra-flag", nodes: true, title: "Remove the --pod-infra-container-image kubelet flag",
        text: "v1.35 removed it. This only affects custom node images and extra kubelet arguments.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-standard.html" },
      { id: "ipvs", title: "Check whether kube-proxy runs in ipvs mode",
        text: "ipvs mode is deprecated from v1.35, expected to be off by default by v1.40 and gone by v1.43. It still works. Plan a move to nftables mode.",
        src: "https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/" },
      { id: "fargate-logs", on: ["eks"], if: "fargate", title: "Check Fluent Bit filters on Fargate",
        text: "Fargate on v1.35 and later writes non-ASCII characters in logs as \\uXXXX. Filters that match those characters need updating.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-standard.html" }
    ],
    36: [
      { id: "containerd-2", nodes: true, title: "Check every node runs containerd 2",
        text: "v1.35 is the last release the Kubernetes project supports with containerd 1.x. Move nodes to containerd 2.0 or later before they reach v1.36.",
        eks: "Amazon Linux 2023 images have shipped containerd 2.1 since October 2025, so nodes on a recent image are ready.",
        src: "https://kubernetes.io/blog/2025/12/17/kubernetes-v1-35-release/" },
      { id: "strict-ip-live", title: "Look for IP and CIDR values v1.36 rejects in what you generate",
        text: "Shipshape checked the manifests you gave it. Values that come from Terraform, Helm values or a controller need the same look: no leading zeros, and no host bits such as 192.168.0.5/24.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-standard.html" }
    ],
    37: [
      { id: "selinux-mount", nodes: true, title: "Check pods that share a volume on SELinux nodes",
        text: "v1.37 mounts volumes with a single SELinux label when the CSI driver opts in. Pods on one node that share such a volume with different labels, or where only one is privileged, stay in ContainerCreating. Give them the same label, or set spec.securityContext.seLinuxChangePolicy: Recursive on all of them. Nodes without SELinux are not affected.",
        src: "https://kubernetes.io/blog/2026/04/22/breaking-changes-in-selinux-volume-labeling/" },
      { id: "cadvisor-metrics", nodes: true, title: "Replace three kubelet metrics in dashboards and alerts",
        text: "container_cpu_load_average_10s, container_cpu_load_d_average_10s and container_tasks_state are gone in v1.37. An alert built on one goes quiet instead of failing. The command searches the rules of the Prometheus Operator. Search other alerts and your dashboards for the names yourself.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-standard.html" },
      { id: "cadvisor-flags", nodes: true, title: "Clean up kubelet arguments on custom nodes",
        text: "The v1.37 kubelet does not start with a deprecated cAdvisor flag (--housekeeping-interval is the exception), and eventRecordQPS: 0 now means no limit. Set it to 5 to keep the old behaviour.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-standard.html" },
      { id: "static-pods", nodes: true, on: ["other"], title: "Take Secret and ConfigMap references out of static pods",
        text: "From v1.37 a static pod that reads a Secret or ConfigMap is rejected. Mount files from the node instead.",
        src: "https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/" },
      { id: "webhook-reviews", title: "Check no admission webhook relies on access review requests",
        text: "From v1.37 webhooks no longer receive TokenReview or SubjectAccessReview requests. An audit or policy webhook that counted on them stops seeing them.",
        src: "https://kubernetes.io/blog/2026/11/23/kubernetes-v1-38-sneak-peek/" },
      { id: "auto-mode", on: ["eks"], title: "Set consolidationPolicy if you use EKS Auto Mode",
        text: "New Auto Mode NodePools default to Balanced from v1.37, not WhenEmptyOrUnderutilized. Set the policy yourself if you depend on the old behaviour.",
        src: "https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-standard.html" }
    ],
    38: [
      { id: "gates-138", on: ["other"], title: "Remove retired feature gates",
        text: "v1.38 deletes the switches for features that are always on, among them PodSchedulingReadiness, SeparateTaintEvictionController, DynamicResourceAllocation, NodeSwap and CRDValidationRatcheting. A component that is still given one does not start.",
        src: "https://kubernetes.io/blog/2026/12/16/kubernetes-v1-38-release/" },
      { id: "oidc-rsa", title: "Check the size of your OIDC issuer's signing keys",
        text: "v1.38 rejects RSA signing keys larger than 4096 bits. If your issuer uses one, every login through it stops working.",
        src: "https://github.com/kubernetes/kubernetes/blob/master/CHANGELOG/CHANGELOG-1.38.md" },
      { id: "kubectl-ws", title: "Remove the kubectl WebSocket variables from scripts and CI",
        text: "KUBECTL_REMOTE_COMMAND_WEBSOCKETS and KUBECTL_PORT_FORWARD_WEBSOCKETS do nothing from kubectl v1.38.",
        src: "https://kubernetes.io/blog/2026/12/16/kubernetes-v1-38-release/" },
      { id: "windows-memory", nodes: true, if: "windows", title: "Review memory alerts for Windows nodes",
        text: "From v1.38 the kubelet reports committed memory on Windows instead of working set. Readings can rise with no change in load, which can trip alerts and autoscaling.",
        src: "https://github.com/kubernetes/kubernetes/blob/master/CHANGELOG/CHANGELOG-1.38.md" }
    ]
  }
};
if (typeof module !== "undefined") module.exports = SHIPSHAPE_DATA;
