package check

import (
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

// Resource is one apiVersion/kind pair found in a manifest.
type Resource struct {
	File       string
	Line       int // 1-based, 0 when unknown (JSON input)
	APIVersion string
	Kind       string
	Name       string
	Namespace  string
	Nested     bool    // a reference inside another resource, e.g. scaleTargetRef
	Templated  bool    // value still contains unrendered {{ }} template syntax
	Entries    []Entry // every key and list item, for field rules
}

// Entry is one key or list item inside a resource, addressed by a dotted
// path such as spec.template.spec.volumes[].gitRepo. Map keys are joined with
// dots and list items add "[]", so an annotation key containing dots and a
// slash still ends the path: metadata.annotations.example.com/key.
type Entry struct {
	Path  string
	Value string // scalar value; "" for a mapping or list, "[]" or "{}" when empty
	Line  int    // 1-based; 0 for JSON input
}

var (
	reAPIVersion = regexp.MustCompile(`^(\s*)((?:-\s+)*)["']?apiVersion["']?\s*:\s*(.*)$`)
	rePrefix     = regexp.MustCompile(`^(\s*)((?:-\s+)*)`)
	reBlank      = regexp.MustCompile(`^\s*(#.*)?$`)
	reDocSep     = regexp.MustCompile(`^(---|\.\.\.)(\s|$)`)
	reKind       = regexp.MustCompile(`^["']?kind["']?\s*:\s*(.*)$`)
	reMetadata   = regexp.MustCompile(`^["']?metadata["']?\s*:`)
	reName       = regexp.MustCompile(`^["']?name["']?\s*:\s*(.*)$`)
	reNamespace  = regexp.MustCompile(`^["']?namespace["']?\s*:\s*(.*)$`)
	reItems      = regexp.MustCompile(`^["']?items["']?\s*:`)
	reAnyKey     = regexp.MustCompile(`^(?:"([^"]*)"|'([^']*)'|([^\s:#'"{}\[\],][^:#]*?))\s*:(?:\s+(.*))?$`)
	reBlockScal  = regexp.MustCompile(`^[|>][0-9+-]*(\s+#.*)?$`)
	reComment    = regexp.MustCompile(`\s#`)
)

type lineInfo struct {
	lead, content int
	dash          bool
	text          string
}

func info(line string) (lineInfo, bool) {
	if reBlank.MatchString(line) {
		return lineInfo{}, false
	}
	m := rePrefix.FindStringSubmatch(line)
	lead, dashes := len(m[1]), len(m[2])
	return lineInfo{lead: lead, content: lead + dashes, dash: dashes > 0, text: line[lead+dashes:]}, true
}

func stripControl(s string) string {
	return strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return -1
		}
		return r
	}, s)
}

func cleanValue(v string) (value string, templated bool) {
	v = strings.TrimSpace(stripControl(v))
	if strings.Contains(v, "{{") {
		return v, true
	}
	if v != "" && (v[0] == '"' || v[0] == '\'') {
		if end := strings.IndexByte(v[1:], v[0]); end >= 0 {
			return v[1 : end+1], false
		}
		return v[1:], false
	}
	if loc := reComment.FindStringIndex(v); loc != nil {
		v = v[:loc[0]]
	}
	return strings.TrimSpace(v), false
}

// ParseSource extracts resources from YAML (multi-document) or JSON text.
// It reads only apiVersion, kind and metadata, so it tolerates manifests a
// strict parser would reject.
func ParseSource(text, file string) []Resource {
	t := strings.TrimSpace(text)
	if t == "" {
		return nil
	}
	if t[0] == '{' || t[0] == '[' {
		if res, ok := parseJSON(t, file); ok {
			return res
		}
	}
	return parseYAML(text, file)
}

func parseYAML(text, file string) []Resource {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	var out []Resource
	for i, line := range lines {
		m := reAPIVersion.FindStringSubmatch(line)
		if m == nil {
			continue
		}
		indent := len(m[1]) + len(m[2])
		apiVersion, avTemplated := cleanValue(m[3])

		start, end := i, i
		if len(m[2]) == 0 {
			for j := i - 1; j >= 0; j-- {
				if reDocSep.MatchString(lines[j]) {
					break
				}
				li, ok := info(lines[j])
				if !ok {
					continue
				}
				if li.content < indent {
					break
				}
				start = j
				if li.content == indent && li.dash {
					break
				}
			}
		}
		for j := i + 1; j < len(lines); j++ {
			if reDocSep.MatchString(lines[j]) {
				break
			}
			li, ok := info(lines[j])
			if !ok {
				continue
			}
			if li.content < indent || (li.dash && li.lead < indent) {
				break
			}
			end = j
		}

		var kind, name, ns string
		var kindTemplated, haveKind, haveName, haveNS bool
		for j := start; j <= end; j++ {
			li, ok := info(lines[j])
			if !ok || li.content != indent {
				continue
			}
			if km := reKind.FindStringSubmatch(li.text); km != nil && !haveKind {
				kind, kindTemplated = cleanValue(km[1])
				haveKind = true
			}
			if reMetadata.MatchString(li.text) {
				child := -1
				for k := j + 1; k <= end; k++ {
					ci, ok := info(lines[k])
					if !ok {
						continue
					}
					if ci.content <= indent {
						break
					}
					if child == -1 {
						child = ci.content
					}
					if ci.content != child {
						continue
					}
					if nm := reName.FindStringSubmatch(ci.text); nm != nil && !haveName {
						name, _ = cleanValue(nm[1])
						haveName = true
					}
					if nm := reNamespace.FindStringSubmatch(ci.text); nm != nil && !haveNS {
						ns, _ = cleanValue(nm[1])
						haveNS = true
					}
				}
			}
		}
		if kind == "" {
			continue
		}

		nested := false
		if indent > 0 {
			nested = true
			for j := start - 1; j >= 0; j-- {
				if reDocSep.MatchString(lines[j]) {
					break
				}
				li, ok := info(lines[j])
				if !ok {
					continue
				}
				if li.content < indent {
					if reItems.MatchString(li.text) {
						nested = false
					}
					break
				}
			}
		}
		if kind == "List" && apiVersion == "v1" {
			continue
		}
		r := Resource{File: file, Line: i + 1, APIVersion: apiVersion, Kind: kind, Name: name, Namespace: ns, Nested: nested, Templated: avTemplated || kindTemplated}
		if !nested {
			r.Entries = walkYAML(lines, start, end, indent)
			// metadata: {name: x} on one line
			for _, e := range r.Entries {
				if e.Path == "metadata.name" && r.Name == "" {
					r.Name = e.Value
				} else if e.Path == "metadata.namespace" && r.Namespace == "" {
					r.Namespace = e.Value
				}
			}
		}
		out = append(out, r)
	}
	return out
}

func joinPath(parent, key string) string {
	if parent == "" {
		return key
	}
	return parent + "." + key
}

// walkYAML lists every key and list item of the resource on lines
// start..end whose top-level keys sit at column indent. It follows
// indentation the way YAML does, skips the contents of block scalars (| and
// >) so text inside a ConfigMap is not read as keys, and opens flow mappings
// such as annotations: {a: b}.
func walkYAML(lines []string, start, end, indent int) []Entry {
	type frame struct {
		col  int
		path string
		item bool
	}
	var out []Entry
	var stack []frame
	top := func() frame {
		if len(stack) == 0 {
			return frame{col: -1}
		}
		return stack[len(stack)-1]
	}
	skip := -1
	for j := start; j <= end; j++ {
		li, ok := info(lines[j])
		if !ok {
			continue
		}
		if skip >= 0 {
			if li.lead > skip {
				continue
			}
			skip = -1
		}
		text, col := li.text, li.content
		if li.dash && li.lead >= indent {
			for len(stack) > 0 && (top().col > li.lead || (top().col == li.lead && top().item)) {
				stack = stack[:len(stack)-1]
			}
			if len(stack) == 0 {
				continue
			}
			p := top().path + "[]"
			stack = append(stack, frame{col: li.lead, path: p, item: true})
			if reAnyKey.FindStringSubmatch(text) == nil {
				v, _ := cleanValue(text)
				if raw := strings.TrimSpace(text); reBlockScal.MatchString(raw) {
					v, skip = raw[:1], li.lead
				}
				out = append(out, Entry{Path: p, Value: v, Line: j + 1})
				out = flowEntries(out, p, v, j+1, 0)
				continue
			}
			out = append(out, Entry{Path: p, Line: j + 1})
		}
		km := reAnyKey.FindStringSubmatch(text)
		if km == nil {
			continue
		}
		for len(stack) > 0 && top().col >= col {
			stack = stack[:len(stack)-1]
		}
		key := stripControl(km[1] + km[2] + km[3])
		p := joinPath(top().path, key)
		raw := strings.TrimSpace(km[4])
		v, _ := cleanValue(raw)
		if reBlockScal.MatchString(raw) {
			v, skip = raw[:1], col
		}
		out = append(out, Entry{Path: p, Value: v, Line: j + 1})
		stack = append(stack, frame{col: col, path: p})
		out = flowEntries(out, p, v, j+1, 0)
	}
	return out
}

// flowEntries opens a flow mapping or list such as {a: b, c: [{d: e}]}
// written on one line, a few levels deep.
func flowEntries(out []Entry, path, v string, line, depth int) []Entry {
	if depth > 6 || len(v) < 2 {
		return out
	}
	if v[0] == '[' && v[len(v)-1] == ']' {
		for _, part := range splitFlow(v[1 : len(v)-1]) {
			if part = strings.TrimSpace(part); part == "" {
				continue
			}
			iv, _ := cleanValue(part)
			out = append(out, Entry{Path: path + "[]", Value: iv, Line: line})
			out = flowEntries(out, path+"[]", iv, line, depth+1)
		}
		return out
	}
	if v[0] != '{' || v[len(v)-1] != '}' {
		return out
	}
	for _, part := range splitFlow(v[1 : len(v)-1]) {
		fm := reAnyKey.FindStringSubmatch(strings.TrimSpace(part))
		if fm == nil {
			continue
		}
		fv, _ := cleanValue(fm[4])
		fp := joinPath(path, stripControl(fm[1]+fm[2]+fm[3]))
		out = append(out, Entry{Path: fp, Value: fv, Line: line})
		out = flowEntries(out, fp, fv, line, depth+1)
	}
	return out
}

// splitFlow splits the inside of a flow mapping at top-level commas.
func splitFlow(s string) []string {
	var parts []string
	depth, last := 0, 0
	var quote byte
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case quote != 0:
			if c == quote {
				quote = 0
			}
		case c == '"' || c == '\'':
			quote = c
		case c == '{' || c == '[':
			depth++
		case c == '}' || c == ']':
			depth--
		case c == ',' && depth == 0:
			parts = append(parts, s[last:i])
			last = i + 1
		}
	}
	return append(parts, s[last:])
}

// jsonScalar renders a JSON value the way walkYAML records YAML values.
func jsonScalar(v any) string {
	switch x := v.(type) {
	case nil:
		return "null"
	case string:
		return stripControl(x)
	case map[string]any:
		if len(x) == 0 {
			return "{}"
		}
		return ""
	case []any:
		if len(x) == 0 {
			return "[]"
		}
		return ""
	}
	return fmt.Sprint(v)
}

func walkJSON(prefix string, v any, out *[]Entry) {
	switch x := v.(type) {
	case map[string]any:
		keys := make([]string, 0, len(x))
		for k := range x {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys {
			p := joinPath(prefix, stripControl(k))
			*out = append(*out, Entry{Path: p, Value: jsonScalar(x[k])})
			walkJSON(p, x[k], out)
		}
	case []any:
		for _, e := range x {
			p := prefix + "[]"
			*out = append(*out, Entry{Path: p, Value: jsonScalar(e)})
			walkJSON(p, e, out)
		}
	}
}

func parseJSON(text, file string) ([]Resource, bool) {
	var data any
	if err := json.Unmarshal([]byte(text), &data); err != nil {
		return nil, false
	}
	var out []Resource
	var walk func(v any)
	walk = func(v any) {
		switch o := v.(type) {
		case []any:
			for _, e := range o {
				walk(e)
			}
		case map[string]any:
			av, okA := o["apiVersion"].(string)
			kind, okK := o["kind"].(string)
			if !okA || !okK {
				return
			}
			if items, ok := o["items"].([]any); ok {
				for _, e := range items {
					walk(e)
				}
				if strings.HasSuffix(kind, "List") {
					return
				}
			}
			r := Resource{File: file, APIVersion: stripControl(av), Kind: stripControl(kind)}
			walkJSON("", o, &r.Entries)
			if md, ok := o["metadata"].(map[string]any); ok {
				name, _ := md["name"].(string)
				ns, _ := md["namespace"].(string)
				r.Name, r.Namespace = stripControl(name), stripControl(ns)
			}
			out = append(out, r)
		}
	}
	walk(data)
	return out, true
}
