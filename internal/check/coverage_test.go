package check

import (
	"encoding/json"
	"os"
	"sort"
	"strings"
	"testing"
)

const externalIPsYAML = `apiVersion: v1
kind: Service
metadata:
  name: legacy-gw
  namespace: edge
spec:
  selector: {app: gw}
  externalIPs:
  - 192.0.2.4
  ports: [{port: 443}]
---
apiVersion: v1
kind: Service
metadata:
  name: empty-list
spec:
  externalIPs: []
---
apiVersion: v1
kind: Service
metadata:
  name: null-value
spec:
  externalIPs:
  type: ClusterIP
---
apiVersion: v1
kind: Service
metadata:
  name: nested-list
spec:
  externalIPs:
    - 192.0.2.9
`

func TestExternalIPsDetected(t *testing.T) {
	res := ParseSource(externalIPsYAML, "svc.yaml")
	ev := Evaluate(res, 33, 36)
	var names []string
	for _, f := range ev.Findings {
		if f.Field != "spec.externalIPs" || f.Status != Notice {
			t.Fatalf("unexpected finding %+v", f)
		}
		names = append(names, f.Resource.Name)
	}
	if strings.Join(names, ",") != "legacy-gw,nested-list" {
		t.Fatalf("flagged %v, want legacy-gw and nested-list", names)
	}
	if ev.Scanned != 4 || ev.Ready != 2 || ev.Breaking != 0 {
		t.Errorf("scanned=%d ready=%d breaking=%d", ev.Scanned, ev.Ready, ev.Breaking)
	}
	// Before v1.36 the field is not deprecated yet.
	if n := len(Evaluate(res, 30, 35).Findings); n != 0 {
		t.Errorf("findings before v1.36 = %d, want 0", n)
	}
	md := Markdown(ev, 33, 36)
	if !strings.Contains(md, "`spec.externalIPs`") || !strings.Contains(md, "Field deprecated since v1.36") {
		t.Errorf("markdown does not name the field:\n%s", md)
	}
	if out, err := SARIF(ev, 33); err != nil || !strings.Contains(out, "field/service-externalips") {
		t.Errorf("sarif rule id missing: %v", err)
	}
}

func TestExternalIPsJSON(t *testing.T) {
	js := `{"apiVersion":"v1","kind":"List","items":[
	 {"apiVersion":"v1","kind":"Service","metadata":{"name":"a"},"spec":{"externalIPs":["192.0.2.1"]}},
	 {"apiVersion":"v1","kind":"Service","metadata":{"name":"b"},"spec":{"externalIPs":[]}}]}`
	ev := Evaluate(ParseSource(js, "svc.json"), 35, 37)
	if len(ev.Findings) != 1 || ev.Findings[0].Resource.Name != "a" {
		t.Fatalf("findings = %+v", ev.Findings)
	}
}

func TestConfigFilesIgnored(t *testing.T) {
	src := `apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [deploy.yaml]
---
apiVersion: v1
kind: Config
clusters: []
---
apiVersion: kubelet.config.k8s.io/v1beta1
kind: KubeletConfiguration
---
apiVersion: kind.x-k8s.io/v1alpha4
kind: Cluster
---
apiVersion: v1
kind: ConfigMap
metadata: {name: real}
`
	ev := Evaluate(ParseSource(src, "k.yaml"), 30, 33)
	if ev.Ignored != 4 || ev.Scanned != 1 || ev.Ready != 1 {
		t.Fatalf("ignored=%d scanned=%d ready=%d", ev.Ignored, ev.Scanned, ev.Ready)
	}
	if !strings.Contains(Text(ev, 30, 33), "ignored 4 configuration file(s)") {
		t.Error("text report does not mention ignored files")
	}
}

func TestCoverageCaveats(t *testing.T) {
	if c := Coverage(24, VerifiedThrough); len(c) != 0 {
		t.Errorf("in-range upgrade has caveats: %v", c)
	}
	c := Coverage(14, VerifiedThrough+1)
	if len(c) != 2 || !strings.Contains(c[0], "before v1.16") || !strings.Contains(c[1], "last checked against v1.38") {
		t.Fatalf("caveats = %v", c)
	}
	ev := Evaluate(nil, 36, VerifiedThrough+1)
	if !strings.Contains(Text(ev, 36, VerifiedThrough+1), "note: Rules were last checked") {
		t.Error("text report hides the coverage caveat")
	}
	if !strings.Contains(Markdown(ev, 36, VerifiedThrough+1), "> **Note:**") {
		t.Error("markdown report hides the coverage caveat")
	}
}

// Beta versions that a cluster serves only where someone switched them on are
// reported when a release drops them. What no rule can vouch for is counted as
// not checked, never as ready.
func TestOptionalAndCustomResources(t *testing.T) {
	src, err := os.ReadFile("../../test/optional.yaml")
	if err != nil {
		t.Fatal(err)
	}
	rs := ParseSource(string(src), "o.yaml")
	ev := Evaluate(rs, 34, 38)
	var got []string
	for _, f := range ev.Findings {
		got = append(got, f.Resource.title()+" "+f.Label()+" "+f.Repl)
	}
	sort.Strings(got)
	want := []string{
		"ResourceClaim/gpu Breaks at v1.38 resource.k8s.io/v1",
		"ServiceCIDR/extra Breaks at v1.37 networking.k8s.io/v1",
		"ValidatingAdmissionPolicyBinding/replicas Already not served on v1.34+ admissionregistration.k8s.io/v1",
		"VolumeAttributesClass/fast Breaks at v1.37 storage.k8s.io/v1",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("findings:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	if ev.Scanned != 8 || ev.Breaking != 4 || ev.Unchecked != 3 || ev.Ready != 1 {
		t.Errorf("scanned=%d breaking=%d unchecked=%d ready=%d, want 8 4 3 1", ev.Scanned, ev.Breaking, ev.Unchecked, ev.Ready)
	}
	for _, f := range ev.Findings {
		if claim := f.Resource.Kind == "ResourceClaim"; f.Auto == claim {
			t.Errorf("%s: automatic fix = %v", f.Resource.title(), f.Auto)
		}
	}
	if out := Text(ev, 34, 38); !strings.Contains(out, "ready 1\nnot checked: 3 resource(s) that are custom, or use an alpha or beta version\n") {
		t.Errorf("text report does not count what is not checked:\n%s", out)
	}
	if out := Markdown(ev, 34, 38); !strings.Contains(out, "- Not checked (custom resources, and alpha or beta versions): 3\n") {
		t.Errorf("markdown report does not count what is not checked:\n%s", out)
	}
	out, err := JSON(ev, 34, 38)
	var doc struct {
		Summary struct {
			Ready, NotChecked int
		}
	}
	if err != nil || json.Unmarshal([]byte(out), &doc) != nil || doc.Summary.Ready != 1 || doc.Summary.NotChecked != 3 {
		t.Errorf("json summary = %+v, %v", doc.Summary, err)
	}

	pick := func(names ...string) Result {
		var some []Resource
		for _, r := range rs {
			for _, n := range names {
				if r.Name == n {
					some = append(some, r)
				}
			}
		}
		return Evaluate(some, 34, 38)
	}
	for _, c := range []struct {
		names []string
		want  string
	}{
		{[]string{"plain"}, "Ready for v1.38: all 1 resources use API versions it still serves."},
		{[]string{"plain", "shop"}, "Ready for v1.38: all 1 resources that Shipshape checks use API versions it still serves."},
		{[]string{"shop", "edge"}, "Nothing to say about v1.38: Shipshape checks none of these 2 resource(s)."},
	} {
		if got := pick(c.names...).Verdict(34, 38); got != c.want {
			t.Errorf("verdict for %v: %q, want %q", c.names, got, c.want)
		}
	}
}

func TestJudged(t *testing.T) {
	for av, want := range map[string]bool{
		"v1": true, "apps/v1": true, "batch/v1": true, "autoscaling/v2": true, "networking.k8s.io/v1": true, "rbac.authorization.k8s.io/v1": true,
		"resource.k8s.io/v1": true, "resource.k8s.io/v1beta2": false, "networking.k8s.io/v1alpha1": false,
		"gateway.networking.k8s.io/v1": false, "snapshot.storage.k8s.io/v1": false, "cert-manager.io/v1": false, "example.com/v1": false, "v1beta1": false,
	} {
		if got := Judged(av); got != want {
			t.Errorf("Judged(%q) = %v, want %v", av, got, want)
		}
	}
}

// A document that is indented as a whole is a resource like any other, not one
// kept inside something else, so what is in it is checked too.
func TestIndentedDocument(t *testing.T) {
	src, err := os.ReadFile("../../test/indented.yaml")
	if err != nil {
		t.Fatal(err)
	}
	ev := Evaluate(ParseSource(string(src), "i.yaml"), 34, 38)
	if ev.Scanned != 3 || ev.Breaking != 2 || ev.Ready != 1 || len(ev.Findings) != 2 {
		t.Fatalf("scanned=%d breaking=%d ready=%d findings=%+v", ev.Scanned, ev.Breaking, ev.Ready, ev.Findings)
	}
	for _, f := range ev.Findings {
		if f.Resource.Nested || f.RuleID != "strict-cidr" {
			t.Errorf("unexpected finding %+v", f)
		}
	}
	values := "extraObjects:\n  - apiVersion: policy/v1beta1\n    kind: PodDisruptionBudget\n    metadata: {name: web}\n"
	ev = Evaluate(ParseSource(values, "values.yaml"), 24, 38)
	if want := "Not ready for v1.38: 1 nested resource(s) use an API or feature that v1.38 no longer supports."; ev.Verdict(24, 38) != want {
		t.Errorf("verdict = %q", ev.Verdict(24, 38))
	}
}
