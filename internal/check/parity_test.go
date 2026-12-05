package check

import (
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// The website runs its own copy of the rules in JavaScript. This test keeps
// the two in step, so a rule added to one cannot be forgotten in the other.
func TestWebRulesMatchGo(t *testing.T) {
	data, err := os.ReadFile("../../web/index.html")
	if err != nil {
		t.Fatal(err)
	}
	html := string(data)
	reR := regexp.MustCompile(`(?m)^\s*R\("([^"]+)", \[([^\]]*)\], (\d+), (null|"[^"]*"), (null|\d+)`)
	var web []string
	for _, m := range reR.FindAllStringSubmatch(html, -1) {
		kinds := strings.ReplaceAll(strings.ReplaceAll(m[2], `"`, ""), " ", "")
		repl := strings.Trim(m[4], `"`)
		if repl == "null" {
			repl = ""
		}
		since := m[5]
		if since == "null" {
			since = "0"
		}
		web = append(web, fmt.Sprintf("%s|%s|%s|%s|%s", m[1], kinds, m[3], repl, since))
	}
	var gor []string
	for _, r := range Rules {
		gor = append(gor, fmt.Sprintf("%s|%s|%d|%s|%d", r.APIVersion, strings.Join(r.Kinds, ","), r.Removed, r.Repl, r.Since))
	}
	if strings.Join(web, "\n") != strings.Join(gor, "\n") {
		t.Errorf("web RULES and rules.go differ\nweb:\n%s\n\ngo:\n%s", strings.Join(web, "\n"), strings.Join(gor, "\n"))
	}

	m := regexp.MustCompile(`FIRST_COVERED = (\d+), VERIFIED_THROUGH = (\d+)`).FindStringSubmatch(html)
	if m == nil {
		t.Fatal("FIRST_COVERED / VERIFIED_THROUGH not found in web/index.html")
	}
	if a, _ := strconv.Atoi(m[1]); a != FirstCovered {
		t.Errorf("web FIRST_COVERED = %d, Go = %d", a, FirstCovered)
	}
	if b, _ := strconv.Atoi(m[2]); b != VerifiedThrough {
		t.Errorf("web VERIFIED_THROUGH = %d, Go = %d", b, VerifiedThrough)
	}
	for _, fd := range FieldDeprecations {
		if !strings.Contains(html, `field: "`+fd.Field+`", deprecated: `+strconv.Itoa(fd.Deprecated)) {
			t.Errorf("field deprecation %s missing from web/index.html", fd.Field)
		}
	}
}
