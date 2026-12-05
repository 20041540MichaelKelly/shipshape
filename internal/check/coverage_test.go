package check

import (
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
	if out, err := SARIF(ev, 33); err != nil || !strings.Contains(out, "deprecated-field/v1/Service/spec.externalIPs") {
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
	if len(c) != 2 || !strings.Contains(c[0], "before v1.16") || !strings.Contains(c[1], "last checked against v1.37") {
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
