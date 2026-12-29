package check

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// The same table runs against the browser engine in test/web-engine.js.
func TestLooseAddresses(t *testing.T) {
	data, err := os.ReadFile("../../test/addresses.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Value    string
		IP, CIDR bool
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		if got := looseValue("ip", c.Value); got != c.IP {
			t.Errorf("ip %q = %v, want %v", c.Value, got, c.IP)
		}
		if got := looseValue("cidr", c.Value); got != c.CIDR {
			t.Errorf("cidr %q = %v, want %v", c.Value, got, c.CIDR)
		}
	}
}

func TestStrictAddressRules(t *testing.T) {
	data, err := os.ReadFile("../../test/strict-ip.yaml")
	if err != nil {
		t.Fatal(err)
	}
	res := ParseSource(string(data), "strict-ip.yaml")
	got := strings.Join(summarize(Evaluate(res, 35, 36)), "\n")
	want := strings.Join([]string{
		"Endpoints/legacy deprecated-api/v1/Endpoints Deprecated since v1.33 @52",
		"Endpoints/legacy field/strict-ip Breaks at v1.36 @60",
		"NetworkPolicy/egress-list field/strict-cidr Breaks at v1.36 @26",
		"NetworkPolicy/office field/strict-cidr Breaks at v1.36 @11",
		"Pod/hosts field/strict-ip Breaks at v1.36 @68",
		"Service/lb field/strict-cidr Breaks at v1.36 @48",
	}, "\n")
	if got != want {
		t.Errorf("got:\n%s\n\nwant:\n%s", got, want)
	}
	// Before v1.36 the values are accepted: a warning, not a blocker.
	if ev := Evaluate(res, 33, 35); ev.Breaking != 0 || ev.Deprecated != 5 {
		t.Errorf("33 to 35: breaking=%d deprecated=%d, want 0 and 5", ev.Breaking, ev.Deprecated)
	}
}
