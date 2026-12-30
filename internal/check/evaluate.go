package check

import (
	"fmt"
	"sort"
	"strings"
)

// Status says how a finding affects the upgrade.
type Status int

const (
	Broken  Status = iota // already not served by the current release
	Blocker               // stops being served on the way to the target
	Warning               // deprecated, removed after the target
	Notice                // deprecated with no removal scheduled
)

// Step is one replacement API on the way to a version the target serves.
type Step struct {
	APIVersion string
	Since      int
	Until      int // last release serving it, 0 when it is not removed
}

// Finding is one resource that needs attention.
type Finding struct {
	Resource   Resource
	Status     Status
	Removed    int
	Deprecated int
	Field      string // set when a field, volume or annotation, not the apiVersion, is the problem
	FieldLine  int    // line of that field, 0 when unknown
	RuleID     string // FieldRule.ID for field findings
	Headline   string // status text for field findings
	Repl       string
	Since      int
	Steps      []Step
	Notes      string
	Auto       bool // only the apiVersion line needs to change
	MigrateNow bool
}

// Result summarises one scan.
type Result struct {
	Findings   []Finding
	Scanned    int
	Breaking   int
	Deprecated int
	Ready      int
	Unchecked  int // custom resources, and alpha or beta versions without a rule
	Templated  int
	Ignored    int      // configuration files that are not cluster resources
	Caveats    []string // what the rules cannot vouch for on this upgrade
}

// Coverage lists what a scan from v1.<cur> to v1.<tgt> cannot vouch for.
func Coverage(cur, tgt int) []string {
	var out []string
	if cur < FirstCovered {
		out = append(out, fmt.Sprintf("Removals before v1.%d are not checked. Upgrades from v1.%d may hit removals this report does not list.", FirstCovered, cur))
	}
	if tgt > VerifiedThrough {
		span := fmt.Sprintf("v1.%d", tgt)
		if tgt > VerifiedThrough+1 {
			span = fmt.Sprintf("v1.%d to v1.%d", VerifiedThrough+1, tgt)
		}
		out = append(out, fmt.Sprintf("Rules were last checked against v1.%d. Removals in %s are not covered yet, so check the Deprecated API Migration Guide for that range.", VerifiedThrough, span))
	}
	return out
}

// Evaluate checks resources for an upgrade from v1.<cur> to v1.<tgt>.
func Evaluate(resources []Resource, cur, tgt int) Result {
	res := Result{Caveats: Coverage(cur, tgt)}
	flagged := 0
	for _, r := range resources {
		if r.Templated {
			res.Templated++
			continue
		}
		if IsConfigFile(r.APIVersion, r.Kind) {
			if !r.Nested {
				res.Ignored++
			}
			continue
		}
		rule := findRule(r.APIVersion, r.Kind)
		if r.Nested && rule == nil {
			continue // nested references only matter when they point at a removed API
		}
		if !r.Nested {
			res.Scanned++
		}
		var found []Finding
		if rule != nil {
			f := Finding{Resource: r, Removed: rule.Removed, Status: Warning}
			if cur >= rule.Removed {
				f.Status = Broken
			} else if tgt >= rule.Removed {
				f.Status = Blocker
			}
			// Follow replacements until one is still served at the target.
			var notes []string
			deadEnd := ""
			for cr, guard := rule, 0; cr != nil && guard < 6; guard++ {
				if cr.Repl == "" {
					// The chain ends in an API with no successor.
					f.Steps, notes, deadEnd = nil, nil, cr.Notes
					break
				}
				next := findRule(cr.Repl, r.Kind)
				step := Step{APIVersion: cr.Repl, Since: cr.Since}
				if next != nil {
					step.Until = next.Removed - 1
				}
				f.Steps = append(f.Steps, step)
				if cr.Notes != "" {
					notes = append(notes, cr.Notes)
				}
				if next == nil || tgt < next.Removed {
					break
				}
				cr = next
			}
			if n := len(f.Steps); n > 0 {
				f.Repl, f.Since = f.Steps[n-1].APIVersion, f.Steps[n-1].Since
				f.Notes = strings.Join(notes, " ")
				f.MigrateNow = f.Since <= cur
			} else {
				f.Notes = deadEnd
			}
			f.Auto = rule.Repl != "" && len(f.Steps) == 1 && !rule.Manual && !r.Nested
			found = append(found, f)
		} else if dep := findDeprecation(r.APIVersion, r.Kind); dep != nil && tgt >= dep.Deprecated {
			found = append(found, Finding{Resource: r, Status: Notice, Deprecated: dep.Deprecated, Repl: dep.Repl, Notes: dep.Notes, MigrateNow: true})
		}
		if !r.Nested {
			found = append(found, fieldFindings(r, cur, tgt)...)
		}
		res.Findings = append(res.Findings, found...)
		// A nested reference counts once per finding. A resource counts once
		// however many findings it has, by its most serious one.
		if r.Nested {
			for _, f := range found {
				if f.Status <= Blocker {
					res.Breaking++
				} else {
					res.Deprecated++
				}
			}
		} else if len(found) > 0 {
			flagged++
			if worst(found) <= Blocker {
				res.Breaking++
			} else {
				res.Deprecated++
			}
		} else if !Judged(r.APIVersion) {
			res.Unchecked++
		}
	}
	sort.SliceStable(res.Findings, func(a, b int) bool {
		fa, fb := res.Findings[a], res.Findings[b]
		if fa.Status != fb.Status {
			return fa.Status < fb.Status
		}
		return fa.Removed < fb.Removed
	})
	if res.Ready = res.Scanned - flagged - res.Unchecked; res.Ready < 0 {
		res.Ready = 0
	}
	return res
}

func worst(fs []Finding) Status {
	w := Notice
	for _, f := range fs {
		if f.Status < w {
			w = f.Status
		}
	}
	return w
}

// fieldFindings applies the field rules to a resource for an upgrade from
// v1.<cur> to v1.<tgt>.
func fieldFindings(r Resource, cur, tgt int) []Finding {
	var out []Finding
	for _, fr := range FieldRules {
		line, ok := fr.Match(r)
		if !ok {
			continue
		}
		f := Finding{Resource: r, Status: Notice, Field: fr.Subject, FieldLine: line, RuleID: fr.ID,
			Removed: fr.Removed, Deprecated: fr.Deprecated, Repl: fr.Repl, Notes: fr.Notes, MigrateNow: true}
		switch fr.Effect {
		case Breaks:
			switch {
			case cur >= fr.Removed:
				f.Status, f.Headline = Broken, fmt.Sprintf("Not working since v1.%d", fr.Removed)
			case tgt >= fr.Removed:
				f.Status, f.Headline = Blocker, fmt.Sprintf("Breaks at v1.%d", fr.Removed)
			default:
				f.Status, f.Headline = Warning, fmt.Sprintf("Deprecated, stops working in v1.%d", fr.Removed)
			}
		case Ignored:
			switch {
			case tgt >= fr.Removed:
				f.Headline = fmt.Sprintf("Ignored since v1.%d", fr.Removed)
			case tgt >= fr.Deprecated:
				f.Headline = fmt.Sprintf("Deprecated since v1.%d", fr.Deprecated)
			default:
				continue
			}
		case NeedsDriver:
			if tgt < fr.Removed {
				continue
			}
			f.Headline = fmt.Sprintf("In-tree driver removed in v1.%d", fr.Removed)
		case Advisory:
			if tgt < fr.Deprecated {
				continue
			}
			f.Headline = fr.Label
			if f.Headline == "" {
				f.Headline = fmt.Sprintf("Field deprecated since v1.%d", fr.Deprecated)
			}
		}
		out = append(out, f)
	}
	return out
}

// Where is the file and line to point at: the field when known, otherwise
// the resource.
func (f Finding) Where() string {
	if f.FieldLine > 0 {
		return fmt.Sprintf("%s:%d", f.Resource.File, f.FieldLine)
	}
	return f.Resource.where()
}

// Line is the line to annotate, 0 when unknown.
func (f Finding) Line() int {
	if f.FieldLine > 0 {
		return f.FieldLine
	}
	return f.Resource.Line
}

// Subject is what the finding is about: the apiVersion or a field.
func (f Finding) Subject() string {
	if f.Field != "" {
		return f.Field
	}
	return f.Resource.APIVersion
}

// Replacement is what to move to, in words.
func (f Finding) Replacement() string {
	if f.Repl == "" {
		return "no replacement API"
	}
	return f.Repl
}

// Label is the short status text for a finding.
func (f Finding) Label() string {
	if f.Headline != "" {
		return f.Headline
	}
	switch f.Status {
	case Broken:
		return fmt.Sprintf("Already not served on v1.%d+", f.Removed)
	case Blocker:
		return fmt.Sprintf("Breaks at v1.%d", f.Removed)
	case Warning:
		return fmt.Sprintf("Deprecated, removed in v1.%d", f.Removed)
	}
	return fmt.Sprintf("Deprecated since v1.%d", f.Deprecated)
}

// Advice says when and how the resource can be migrated.
func (f Finding) Advice(cur int) string {
	if f.Repl == "" || f.Status == Notice || f.Field != "" {
		return ""
	}
	if len(f.Steps) > 1 {
		parts := make([]string, len(f.Steps))
		for i, s := range f.Steps {
			parts[i] = fmt.Sprintf("%s (served from v1.%d", s.APIVersion, s.Since)
			if s.Until > 0 {
				parts[i] += fmt.Sprintf(" to v1.%d", s.Until)
			}
			parts[i] += ")"
		}
		return "No single API version spans this upgrade, so migrate in steps: " + strings.Join(parts, ", then ") + "."
	}
	if f.MigrateNow {
		return fmt.Sprintf("The replacement is already served by v1.%d, so you can migrate before upgrading.", cur)
	}
	return fmt.Sprintf("The replacement first appears in v1.%d. Upgrade to v1.%d (no later than v1.%d), migrate this resource, then continue.", f.Since, f.Since, f.Removed-1)
}

// Detail joins the change notes and the migration advice.
func (f Finding) Detail(cur int) string {
	var parts []string
	if f.Notes != "" {
		parts = append(parts, f.Notes)
	} else if f.Auto {
		parts = append(parts, "Only the apiVersion changes. No field changes are needed.")
	}
	if a := f.Advice(cur); a != "" {
		parts = append(parts, a)
	}
	return strings.Join(parts, " ")
}

// ApplyFixes rewrites the apiVersion line of every auto-fixable finding in
// one file and reports how many lines changed.
func ApplyFixes(text, file string, findings []Finding) (string, int) {
	lines := strings.Split(text, "\n")
	n := 0
	for _, f := range findings {
		idx := f.Resource.Line - 1
		if !f.Auto || f.Resource.File != file || idx < 0 || idx >= len(lines) {
			continue
		}
		if strings.Contains(lines[idx], f.Resource.APIVersion) {
			lines[idx] = strings.Replace(lines[idx], f.Resource.APIVersion, f.Repl, 1)
			n++
		}
	}
	return strings.Join(lines, "\n"), n
}
