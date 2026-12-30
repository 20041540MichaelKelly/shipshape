package check

import (
	"encoding/json"
	"fmt"
	"os"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// The website runs its own copy of the rules in JavaScript. This test keeps
// the two in step, so a rule added to one cannot be forgotten in the other.
func TestWebRulesMatchGo(t *testing.T) {
	data, err := os.ReadFile("../../web/engine.js")
	if err != nil {
		t.Fatal(err)
	}
	js := string(data)
	reR := regexp.MustCompile(`(?m)^\s*R\("([^"]+)", \[([^\]]*)\], (\d+), (null|"[^"]*"), (null|\d+), "((?:[^"\\]|\\.)*)"(, true)?`)
	var web []string
	for _, m := range reR.FindAllStringSubmatch(js, -1) {
		kinds := strings.ReplaceAll(strings.ReplaceAll(m[2], `"`, ""), " ", "")
		repl := strings.Trim(m[4], `"`)
		if repl == "null" {
			repl = ""
		}
		since := m[5]
		if since == "null" {
			since = "0"
		}
		web = append(web, fmt.Sprintf("%s|%s|%s|%s|%s|%s|%v", m[1], kinds, m[3], repl, since, m[6], m[7] != ""))
	}
	var gor []string
	for _, r := range Rules {
		gor = append(gor, fmt.Sprintf("%s|%s|%d|%s|%d|%s|%v", r.APIVersion, strings.Join(r.Kinds, ","), r.Removed, r.Repl, r.Since, r.Notes, r.Manual))
	}
	if strings.Join(web, "\n") != strings.Join(gor, "\n") {
		t.Errorf("web RULES and rules.go differ\nweb:\n%s\n\ngo:\n%s", strings.Join(web, "\n"), strings.Join(gor, "\n"))
	}

	m := regexp.MustCompile(`FIRST_COVERED = (\d+), VERIFIED_THROUGH = (\d+)`).FindStringSubmatch(js)
	if m == nil {
		t.Fatal("FIRST_COVERED / VERIFIED_THROUGH not found in web/engine.js")
	}
	if a, _ := strconv.Atoi(m[1]); a != FirstCovered {
		t.Errorf("web FIRST_COVERED = %d, Go = %d", a, FirstCovered)
	}
	if b, _ := strconv.Atoi(m[2]); b != VerifiedThrough {
		t.Errorf("web VERIFIED_THROUGH = %d, Go = %d", b, VerifiedThrough)
	}

	var groups []string
	if bm := regexp.MustCompile(`BUILT_IN = (\[[^\]]*\])`).FindStringSubmatch(js); bm == nil || json.Unmarshal([]byte(bm[1]), &groups) != nil || len(groups) != len(builtIn) {
		t.Errorf("web BUILT_IN and builtIn in rules.go differ: %v", groups)
	}
	for _, g := range groups {
		if !builtIn[g] {
			t.Errorf("BUILT_IN has %q, rules.go does not", g)
		}
	}

	// FIELD_RULES is strict JSON between two markers, so it can be compared
	// field by field.
	fm := regexp.MustCompile(`(?s)/\*field-rules\*/(.*?)/\*end-field-rules\*/`).FindStringSubmatch(js)
	if fm == nil {
		t.Fatal("FIELD_RULES markers not found in web/engine.js")
	}
	var webFields []FieldRule
	if err := json.Unmarshal([]byte(fm[1]), &webFields); err != nil {
		t.Fatalf("FIELD_RULES is not valid JSON: %v", err)
	}
	if !reflect.DeepEqual(webFields, FieldRules) {
		want, _ := json.MarshalIndent(FieldRules, "", "  ")
		t.Errorf("web FIELD_RULES and rules.go differ. Paste this between the markers in web/engine.js:\n%s", want)
	}
	pm := regexp.MustCompile(`(?s)/\*pod-roots\*/(.*?)/\*end-pod-roots\*/`).FindStringSubmatch(js)
	var webRoots map[string][2]string
	if pm == nil || json.Unmarshal([]byte(pm[1]), &webRoots) != nil || !reflect.DeepEqual(webRoots, podRoots) {
		want, _ := json.Marshal(podRoots)
		t.Errorf("web POD_ROOTS and rules.go differ. Want:\n%s", want)
	}
}
