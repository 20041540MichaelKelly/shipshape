package check

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"strings"
	"testing"
)

func loadFields(t *testing.T) []Resource {
	t.Helper()
	data, err := os.ReadFile("../../test/fields.yaml")
	if err != nil {
		t.Fatal(err)
	}
	return ParseSource(string(data), "fields.yaml")
}

// summarize lists findings as "Kind/name rule label @line", sorted.
func summarize(ev Result) []string {
	var out []string
	for _, f := range ev.Findings {
		out = append(out, fmt.Sprintf("%s/%s %s %s @%d", f.Resource.Kind, f.Resource.Name, f.ID(), f.Label(), f.Line()))
	}
	sort.Strings(out)
	return out
}

func TestFieldRules(t *testing.T) {
	ev := Evaluate(loadFields(t), 35, 36)
	want := []string{
		"CronJob/backup field/apparmor-annotation Annotation deprecated since v1.30 @38",
		"CronJob/backup field/volume-rbd Not working since v1.31 @46",
		"Deployment/docs field/seccomp-annotation Ignored since v1.25 @16",
		"Deployment/docs field/volume-gitrepo Breaks at v1.36 @25",
		"Deployment/old-and-gitrepo field/volume-gitrepo Breaks at v1.36 @127",
		"Deployment/old-and-gitrepo removed-api/extensions/v1beta1/Deployment Already not served on v1.16+ @118",
		"Ingress/api field/ingress-nginx-annotations Controller retired @87",
		"Ingress/shop field/ingress-nginx-annotations Controller retired @78",
		"IngressClass/nginx field/ingress-nginx-class Controller retired @96",
		"PersistentVolume/shared field/volume-cephfs Not working since v1.31 @57",
		"Pod/legacy-ebs field/volume-awselasticblockstore In-tree driver removed in v1.27 @70",
	}
	if got := summarize(ev); strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("findings:\n%s\n\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	// Each resource counts once, by its most serious finding.
	if ev.Scanned != 10 || ev.Breaking != 4 || ev.Deprecated != 4 || ev.Ready != 2 {
		t.Errorf("scanned=%d breaking=%d deprecated=%d ready=%d, want 10/4/4/2", ev.Scanned, ev.Breaking, ev.Deprecated, ev.Ready)
	}
	if !strings.Contains(ev.Verdict(35, 36), "4 of 10 resources use an API or feature that v1.36 no longer supports") {
		t.Errorf("verdict = %q", ev.Verdict(35, 36))
	}
}

func TestFieldRulesByVersion(t *testing.T) {
	res := loadFields(t)
	// Before the removals: gitRepo, rbd and cephfs are warnings, the CSI
	// notice and the annotation notices only appear once they apply.
	ev := Evaluate(res, 22, 24)
	got := strings.Join(summarize(ev), "\n")
	for _, s := range []string{
		"Deployment/docs field/volume-gitrepo Deprecated, stops working in v1.36 @25",
		"CronJob/backup field/volume-rbd Deprecated, stops working in v1.31 @46",
		"Deployment/docs field/seccomp-annotation Deprecated since v1.19 @16",
		"Ingress/shop field/ingress-nginx-annotations Controller retired @78",
	} {
		if !strings.Contains(got, s) {
			t.Errorf("missing %q in:\n%s", s, got)
		}
	}
	for _, s := range []string{"awselasticblockstore", "apparmor", "Breaks at"} {
		if strings.Contains(got, s) {
			t.Errorf("unexpected %q before it applies:\n%s", s, got)
		}
	}
	// Crossing v1.31 makes rbd and cephfs blockers.
	got = strings.Join(summarize(Evaluate(res, 30, 31)), "\n")
	if !strings.Contains(got, "field/volume-rbd Breaks at v1.31") || !strings.Contains(got, "field/volume-cephfs Breaks at v1.31") {
		t.Errorf("rbd/cephfs not blockers at 30->31:\n%s", got)
	}
}

func TestFieldRulesJSONInput(t *testing.T) {
	js := `{"apiVersion":"apps/v1","kind":"Deployment","metadata":{"name":"j"},"spec":{"template":{
	  "metadata":{"annotations":{"container.seccomp.security.alpha.kubernetes.io/app":"runtime/default"}},
	  "spec":{"volumes":[{"name":"gitRepo","emptyDir":{}},{"name":"src","gitRepo":{"repository":"x"}}]}}}}`
	got := strings.Join(summarize(Evaluate(ParseSource(js, "d.json"), 35, 36)), "\n")
	want := "Deployment/j field/seccomp-annotation Ignored since v1.25 @0\nDeployment/j field/volume-gitrepo Breaks at v1.36 @0"
	if got != want {
		t.Errorf("got:\n%s\nwant:\n%s", got, want)
	}
}

func TestWalkYAMLPaths(t *testing.T) {
	src := `apiVersion: v1
kind: Pod
metadata:
  "name": p
  annotations: {a.b/c: "1", 'd': e}
spec:
  containers:
    - name: c
      args:
      - --x
      command: |
        key: not-a-key
        - not-an-item
  volumes:
  - name: v
    emptyDir: {}
`
	rs := ParseSource(src, "p.yaml")
	var got []string
	for _, e := range rs[0].Entries {
		got = append(got, fmt.Sprintf("%d %s=%s", e.Line, e.Path, e.Value))
	}
	want := []string{
		"1 apiVersion=v1", "2 kind=Pod", "3 metadata=", "4 metadata.name=p",
		"5 metadata.annotations={a.b/c: \"1\", 'd': e}", "5 metadata.annotations.a.b/c=1", "5 metadata.annotations.d=e",
		"6 spec=", "7 spec.containers=", "8 spec.containers[]=", "8 spec.containers[].name=c",
		"9 spec.containers[].args=", "10 spec.containers[].args[]=--x", "11 spec.containers[].command=|",
		"14 spec.volumes=", "15 spec.volumes[]=", "15 spec.volumes[].name=v", "16 spec.volumes[].emptyDir={}",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("entries:\n%s\n\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

func TestJSONReport(t *testing.T) {
	ev := Evaluate(loadFields(t), 35, 36)
	out, err := JSON(ev, 35, 36)
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		SchemaVersion int    `json:"schemaVersion"`
		Target        string `json:"target"`
		Ready         bool   `json:"ready"`
		Summary       struct {
			Breaking int `json:"breaking"`
		} `json:"summary"`
		Findings []struct {
			Status, Rule, File string
			Line               int
		} `json:"findings"`
	}
	if err := json.Unmarshal([]byte(out), &doc); err != nil {
		t.Fatal(err)
	}
	if doc.SchemaVersion != 1 || doc.Target != "1.36" || doc.Ready || doc.Summary.Breaking != 4 || len(doc.Findings) != 11 {
		t.Fatalf("unexpected JSON report: %+v", doc)
	}
	if f := doc.Findings[0]; f.Status != "broken" || f.File != "fields.yaml" || f.Line == 0 {
		t.Errorf("first finding = %+v", f)
	}
	empty, _ := JSON(Evaluate(nil, 30, 31), 30, 31)
	if !strings.Contains(empty, `"findings": []`) || !strings.Contains(empty, `"caveats": []`) {
		t.Errorf("empty report should use [] not null:\n%s", empty)
	}
}

// Regressions found by comparing the Go and browser walkers: a block scalar
// written as a list item, and flow mappings more than one level deep.
func TestWalkYAMLBlockItemsAndNestedFlow(t *testing.T) {
	src := `apiVersion: v1
kind: Pod
metadata:
  name: q
  annotations: {outer: {container.seccomp.security.alpha.kubernetes.io/a: x}}
spec:
  containers:
  - args:
    - |
      volumes:
      - gitRepo: {}
    name: c
`
	r := ParseSource(src, "q.yaml")[0]
	var paths []string
	for _, e := range r.Entries {
		paths = append(paths, e.Path)
	}
	all := strings.Join(paths, "\n")
	if strings.Contains(all, "args[].volumes") {
		t.Errorf("block scalar text read as keys:\n%s", all)
	}
	if !strings.Contains(all, "metadata.annotations.outer.container.seccomp.security.alpha.kubernetes.io/a") {
		t.Errorf("nested flow mapping not opened:\n%s", all)
	}
	if !strings.Contains(all, "spec.containers[].name") {
		t.Errorf("walker lost its place after the block scalar:\n%s", all)
	}
}

func TestInlineListItems(t *testing.T) {
	src := `apiVersion: v1
kind: Pod
metadata: {name: inline}
spec:
  volumes:
  - {name: src, gitRepo: {repository: "https://example.com/a.git"}}
  containers: [{name: app, image: busybox}]
`
	got := strings.Join(summarize(Evaluate(ParseSource(src, "i.yaml"), 35, 36)), "\n")
	if want := "Pod/inline field/volume-gitrepo Breaks at v1.36 @6"; got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	var paths []string
	for _, e := range ParseSource(src, "i.yaml")[0].Entries {
		paths = append(paths, e.Path+"="+e.Value)
	}
	if all := strings.Join(paths, "\n"); !strings.Contains(all, "spec.containers[].image=busybox") {
		t.Errorf("inline list of mappings not opened:\n%s", all)
	}
}

// Values that newer API servers refuse. The same file and list are in
// test/web-engine.js.
func TestStricterValidation(t *testing.T) {
	data, err := os.ReadFile("../../test/stricter.yaml")
	if err != nil {
		t.Fatal(err)
	}
	res := ParseSource(string(data), "stricter.yaml")
	want := []string{
		"CronJob/report field/cron-timezone Breaks at v1.29 @8",
		"CustomResourceDefinition/things.example.com field/crd-cabundle Breaks at v1.31 @62",
		"HorizontalPodAutoscaler/inline field/hpa-target-group Breaks at v1.34 @25",
		"HorizontalPodAutoscaler/rollout field/hpa-target-group Breaks at v1.34 @32",
		"HorizontalPodAutoscaler/web field/hpa-target-group Breaks at v1.34 @17",
	}
	if got := summarize(Evaluate(res, 28, 34)); strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("findings:\n%s\n\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	if ev := Evaluate(res, 24, 28); ev.Breaking != 0 {
		t.Errorf("breaking=%d before v1.29, want 0", ev.Breaking)
	}
}

// The same file and list are in test/web-engine.js.
func TestQuotes(t *testing.T) {
	data, err := os.ReadFile("../../test/quotes.yaml")
	if err != nil {
		t.Fatal(err)
	}
	res := ParseSource(string(data), "quotes.yaml")
	got := map[string]string{}
	for _, r := range res {
		for _, e := range r.Entries {
			got[r.Name+" "+e.Path] = e.Value
		}
	}
	for k, want := range map[string]string{
		"talker metadata.annotations.note":             `say "hi", then go`,
		"talker metadata.annotations.other":            "it's, fine",
		"talker metadata.annotations.plain":            "don't stop",
		"talker metadata.annotations.after":            "here",
		"disk metadata.annotations.size":               `5" wide`,
		"disk metadata.annotations.by":                 "me",
		"split metadata.annotations.a":                 "b # not a comment",
		"split metadata.annotations.c":                 "it's",
		"over-lines metadata.labels.app":               "web",
		"over-lines spec.type":                         "ClusterIP",
		"disk spec.containers[].command[]":             `echo "a, b" }`,
		"disk spec.volumes[].downwardAPI.items[].path": `a 5" disk, old`,
	} {
		if got[k] != want {
			t.Errorf("%s = %q, want %q", k, got[k], want)
		}
	}
	s := strings.Join(summarize(Evaluate(res, 28, 36)), "\n")
	for _, want := range []string{"Pod/disk field/volume-gitrepo Breaks at v1.36 @12", "Service/over-lines field/strict-ip Breaks at v1.36 @31"} {
		if !strings.Contains(s, want) {
			t.Errorf("findings:\n%s\n\nwant:\n%s", s, want)
		}
	}
}
