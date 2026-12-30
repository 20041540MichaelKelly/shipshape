package check

import (
	"encoding/json"
	"fmt"
	"strings"
)

func (r Resource) title() string {
	s := r.Kind
	if r.Name != "" {
		s += "/" + r.Name
	}
	return s
}

func (r Resource) where() string {
	if r.Line > 0 {
		return fmt.Sprintf("%s:%d", r.File, r.Line)
	}
	return r.File
}

// Verdict is the one-line outcome of a scan.
func (res Result) Verdict(cur, tgt int) string {
	switch {
	case res.Scanned == 0 && len(res.Findings) == 0:
		return "No Kubernetes resources found to check."
	case res.Breaking > res.Scanned: // resources kept inside another file, such as Helm values
		return fmt.Sprintf("Not ready for v1.%d: %d nested resource(s) use an API or feature that v1.%d no longer supports.", tgt, res.Breaking, tgt)
	case res.Breaking > 0:
		return fmt.Sprintf("Not ready for v1.%d: %d of %d resources use an API or feature that v1.%d no longer supports.", tgt, res.Breaking, res.Scanned, tgt)
	case res.Unchecked > 0 && res.Unchecked == res.Scanned:
		return fmt.Sprintf("Nothing to say about v1.%d: Shipshape checks none of these %d resource(s).", tgt, res.Scanned)
	case res.Deprecated > 0:
		return fmt.Sprintf("Ready for v1.%d, with %d deprecation(s) to plan for.", tgt, res.Deprecated)
	case res.Unchecked > 0:
		return fmt.Sprintf("Ready for v1.%d: all %d resources that Shipshape checks use API versions it still serves.", tgt, res.Ready)
	}
	return fmt.Sprintf("Ready for v1.%d: all %d resources use API versions it still serves.", tgt, res.Scanned)
}

// Text renders a terminal report.
func Text(res Result, cur, tgt int) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Shipshape: v1.%d -> v1.%d\n%s\n", cur, tgt, res.Verdict(cur, tgt))
	for _, c := range res.Caveats {
		fmt.Fprintf(&b, "note: %s\n", c)
	}
	fmt.Fprintf(&b, "scanned %d | break %d | deprecated %d | ready %d\n", res.Scanned, res.Breaking, res.Deprecated, res.Ready)
	if res.Unchecked > 0 {
		fmt.Fprintf(&b, "not checked: %d resource(s) that are custom, or use an alpha or beta version\n", res.Unchecked)
	}
	if res.Templated > 0 {
		fmt.Fprintf(&b, "skipped %d resource(s) with unrendered template values (run helm template first)\n", res.Templated)
	}
	if res.Ignored > 0 {
		fmt.Fprintf(&b, "ignored %d configuration file(s) that are not cluster resources (Kustomization, kubeconfig, component config)\n", res.Ignored)
	}
	for _, f := range res.Findings {
		r := f.Resource
		fmt.Fprintf(&b, "\n[%s] %s\n  %s\n  %s -> %s\n", f.Label(), r.title(), f.Where(), f.Subject(), f.Replacement())
		if d := f.Detail(cur); d != "" {
			fmt.Fprintf(&b, "  %s\n", d)
		}
	}
	return b.String()
}

// siteURL opens the website with the same upgrade chosen. via names the kind of
// report the link was in, to see which ones people follow. It says nothing about
// who runs Shipshape or on what.
func siteURL(cur, tgt int, via string) string {
	return fmt.Sprintf("https://shipshapek8s.com/?from=1.%d&to=1.%d&via=%s", cur, tgt, via)
}

// TextNext and MarkdownNext end a report with what it leaves out: add-ons. The
// website checks those, so the line points there. Reports that programs read
// (JSON, SARIF, annotations) never have it.
func TextNext(cur, tgt int) string {
	return "\nNot checked here: add-ons such as cert-manager, Istio and Argo CD.\nCheck yours for this upgrade, free and in your browser: " + siteURL(cur, tgt, "cli") + "\n"
}

func MarkdownNext(cur, tgt int, via string) string {
	return fmt.Sprintf("\n---\n\nThis report leaves out add-ons such as cert-manager, Istio and Argo CD. [Check yours for v1.%d to v1.%d](%s), free and in your browser.\n", cur, tgt, siteURL(cur, tgt, via))
}

var mdReplacer = strings.NewReplacer(
	"|", "\\|", "`", "'", "<", "&lt;", ">", "&gt;", "[", "\\[", "]", "\\]",
	"@", "(at)", "\r", " ", "\n", " ",
)

// mdSafe makes text taken from a scanned file safe to place in Markdown that
// is posted to a pull request: it cannot break the table, add links or
// images, or mention users. Valid Kubernetes names are unaffected.
func mdSafe(s string) string {
	if r := []rune(s); len(r) > 200 {
		s = string(r[:200]) + "..."
	}
	return mdReplacer.Replace(s)
}

// Markdown renders a report for pull requests, tickets and job summaries.
func Markdown(res Result, cur, tgt int) string {
	var b strings.Builder
	fmt.Fprintf(&b, "## Kubernetes upgrade readiness: v1.%d to v1.%d\n\n**%s**\n\n", cur, tgt, res.Verdict(cur, tgt))
	for _, c := range res.Caveats {
		fmt.Fprintf(&b, "> **Note:** %s\n\n", c)
	}
	fmt.Fprintf(&b, "- Resources scanned: %d\n- Break on upgrade: %d\n- Deprecated: %d\n- Ready: %d\n", res.Scanned, res.Breaking, res.Deprecated, res.Ready)
	if res.Unchecked > 0 {
		fmt.Fprintf(&b, "- Not checked (custom resources, and alpha or beta versions): %d\n", res.Unchecked)
	}
	if res.Templated > 0 {
		fmt.Fprintf(&b, "- Skipped (unrendered template values): %d\n", res.Templated)
	}
	if res.Ignored > 0 {
		fmt.Fprintf(&b, "- Ignored (configuration files, not cluster resources): %d\n", res.Ignored)
	}
	if len(res.Findings) == 0 {
		return b.String()
	}
	b.WriteString("\n| Status | Resource | Uses | Replace with | Where |\n|---|---|---|---|---|\n")
	for _, f := range res.Findings {
		r := f.Resource
		name := mdSafe(r.title())
		if r.Namespace != "" {
			name += " (" + mdSafe(r.Namespace) + ")"
		}
		if r.Nested {
			name += " (nested reference)"
		}
		repl := "No replacement API"
		if f.Field != "" {
			repl = f.Repl
		} else if f.Repl != "" {
			repl = "`" + f.Repl + "`"
		}
		fmt.Fprintf(&b, "| %s | %s | `%s` | %s | %s |\n", f.Label(), name, mdSafe(f.Subject()), repl, mdSafe(f.Where()))
	}
	b.WriteString("\n### Notes\n\n")
	for _, f := range res.Findings {
		d := f.Detail(cur)
		if d == "" {
			d = "Change the apiVersion."
		}
		fmt.Fprintf(&b, "- **%s**: %s\n", mdSafe(f.Resource.title()), d)
	}
	return b.String()
}

var (
	escData = strings.NewReplacer("%", "%25", "\r", "%0D", "\n", "%0A")
	escProp = strings.NewReplacer("%", "%25", "\r", "%0D", "\n", "%0A", ":", "%3A", ",", "%2C")
)

// GitHubAnnotations renders workflow commands that GitHub shows inline on
// the changed files of a pull request.
func GitHubAnnotations(res Result, cur int) string {
	var b strings.Builder
	for _, f := range res.Findings {
		level := "warning"
		if f.Status == Broken || f.Status == Blocker {
			level = "error"
		}
		r := f.Resource
		msg := fmt.Sprintf("%s uses %s. Replace with %s.", r.title(), f.Subject(), f.Replacement())
		if d := f.Detail(cur); d != "" {
			msg += " " + d
		}
		props := "file=" + escProp.Replace(r.File)
		if f.Line() > 0 {
			props += fmt.Sprintf(",line=%d", f.Line())
		}
		props += ",title=" + escProp.Replace(f.Label())
		fmt.Fprintf(&b, "::%s %s::%s\n", level, props, escData.Replace(msg))
	}
	return b.String()
}

// SARIF renders findings in SARIF 2.1.0, the format GitHub code scanning
// and most security dashboards import.
func SARIF(res Result, cur int) (string, error) {
	type msg struct {
		Text string `json:"text"`
	}
	type rule struct {
		ID   string `json:"id"`
		Name string `json:"name"`
		Desc msg    `json:"shortDescription"`
		Help string `json:"helpUri"`
	}
	type region struct {
		StartLine int `json:"startLine"`
	}
	type physical struct {
		Artifact struct {
			URI string `json:"uri"`
		} `json:"artifactLocation"`
		Region *region `json:"region,omitempty"`
	}
	type location struct {
		Physical physical `json:"physicalLocation"`
	}
	type result struct {
		RuleID    string     `json:"ruleId"`
		Level     string     `json:"level"`
		Message   msg        `json:"message"`
		Locations []location `json:"locations"`
	}
	const guide = "https://kubernetes.io/docs/reference/using-api/deprecation-guide/"
	rules := []rule{}
	results := []result{}
	seen := map[string]bool{}
	for _, f := range res.Findings {
		r := f.Resource
		id := f.ID()
		level := "warning"
		if f.Status == Broken || f.Status == Blocker {
			level = "error"
		} else if f.Status == Notice {
			level = "note"
		}
		if !seen[id] {
			seen[id] = true
			rules = append(rules, rule{ID: id, Name: r.Kind + " " + f.Subject(), Desc: msg{f.Label() + ": " + r.Kind + " " + f.Subject()}, Help: guide})
		}
		text := fmt.Sprintf("%s uses %s. Replace with %s.", r.title(), f.Subject(), f.Replacement())
		if d := f.Detail(cur); d != "" {
			text += " " + d
		}
		var loc location
		loc.Physical.Artifact.URI = r.File
		if f.Line() > 0 {
			loc.Physical.Region = &region{f.Line()}
		}
		results = append(results, result{RuleID: id, Level: level, Message: msg{text}, Locations: []location{loc}})
	}
	doc := map[string]any{
		"$schema": "https://json.schemastore.org/sarif-2.1.0.json",
		"version": "2.1.0",
		"runs": []any{map[string]any{
			"tool":    map[string]any{"driver": map[string]any{"name": "Shipshape", "informationUri": guide, "rules": rules}},
			"results": results,
		}},
	}
	out, err := json.MarshalIndent(doc, "", "  ")
	return string(out) + "\n", err
}

// ID names the rule behind a finding, the same in SARIF and JSON output.
func (f Finding) ID() string {
	r := f.Resource
	switch {
	case f.RuleID != "":
		return "field/" + f.RuleID
	case f.Status == Notice:
		return "deprecated-api/" + r.APIVersion + "/" + r.Kind
	}
	return "removed-api/" + r.APIVersion + "/" + r.Kind
}

func (s Status) String() string {
	return [...]string{"broken", "blocker", "warning", "notice"}[s]
}

// JSONSchemaVersion changes only when a field is removed or changes meaning.
const JSONSchemaVersion = 1

// JSON renders the result for scripts and dashboards.
func JSON(res Result, cur, tgt int) (string, error) {
	type finding struct {
		Status      string `json:"status"` // broken, blocker, warning or notice
		Label       string `json:"label"`
		Rule        string `json:"rule"`
		Kind        string `json:"kind"`
		Name        string `json:"name,omitempty"`
		Namespace   string `json:"namespace,omitempty"`
		APIVersion  string `json:"apiVersion"`
		Field       string `json:"field,omitempty"`
		Replacement string `json:"replacement"`
		File        string `json:"file"`
		Line        int    `json:"line,omitempty"`
		Nested      bool   `json:"nested,omitempty"`
		AutoFix     bool   `json:"autoFix"`
		Detail      string `json:"detail,omitempty"`
	}
	type summary struct {
		Scanned    int `json:"scanned"`
		Breaking   int `json:"breaking"`
		Deprecated int `json:"deprecated"`
		Ready      int `json:"ready"`
		NotChecked int `json:"notChecked"`
		Skipped    int `json:"skippedTemplated"`
		Ignored    int `json:"ignoredConfigFiles"`
	}
	doc := struct {
		SchemaVersion int       `json:"schemaVersion"`
		Current       string    `json:"current"`
		Target        string    `json:"target"`
		Ready         bool      `json:"ready"`
		Verdict       string    `json:"verdict"`
		Summary       summary   `json:"summary"`
		Caveats       []string  `json:"caveats"`
		Findings      []finding `json:"findings"`
	}{
		SchemaVersion: JSONSchemaVersion,
		Current:       fmt.Sprintf("1.%d", cur),
		Target:        fmt.Sprintf("1.%d", tgt),
		Ready:         res.Breaking == 0,
		Verdict:       res.Verdict(cur, tgt),
		Summary:       summary{res.Scanned, res.Breaking, res.Deprecated, res.Ready, res.Unchecked, res.Templated, res.Ignored},
		Caveats:       append([]string{}, res.Caveats...),
		Findings:      []finding{},
	}
	for _, f := range res.Findings {
		r := f.Resource
		doc.Findings = append(doc.Findings, finding{
			Status: f.Status.String(), Label: f.Label(), Rule: f.ID(),
			Kind: r.Kind, Name: r.Name, Namespace: r.Namespace, APIVersion: r.APIVersion,
			Field: f.Field, Replacement: f.Replacement(), File: r.File, Line: f.Line(),
			Nested: r.Nested, AutoFix: f.Auto, Detail: f.Detail(cur),
		})
	}
	out, err := json.MarshalIndent(doc, "", "  ")
	return string(out) + "\n", err
}
