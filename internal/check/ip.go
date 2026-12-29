package check

import (
	"net/netip"
	"regexp"
	"strconv"
	"strings"
)

// The API server validated IP and CIDR fields loosely until v1.36, when the
// StrictIPCIDRValidation feature (KEP-4858) became the default. These
// functions report the values it used to accept and now rejects; values that
// were never valid are not reported. Mirrored by looseIP and looseCIDR in
// web/index.html.

var (
	reQuad   = regexp.MustCompile(`^\d+\.\d+\.\d+\.\d+$`)
	reMapped = regexp.MustCompile(`(?i)^(?:::|(?:0{1,4}:){5})ffff:(?:\d+\.\d+\.\d+\.\d+|[0-9a-f]{1,4}:[0-9a-f]{1,4})$`)
)

// quad reads a dotted IPv4 address the way older releases did, ignoring
// leading zeros. ok is false when it was never a valid address.
func quad(v string) (addr uint32, zeros, ok bool) {
	if !reQuad.MatchString(v) {
		return 0, false, false
	}
	for _, part := range strings.Split(v, ".") {
		n, err := strconv.Atoi(part)
		if err != nil || n > 255 {
			return 0, false, false
		}
		zeros = zeros || (len(part) > 1 && part[0] == '0')
		addr = addr<<8 | uint32(n)
	}
	return addr, zeros, true
}

// looseIP reports an address with leading zeros, or an IPv4 address written
// as an IPv4-mapped IPv6 one.
func looseIP(v string) bool {
	if _, zeros, ok := quad(v); ok {
		return zeros
	}
	return reMapped.MatchString(v)
}

// looseCIDR reports a CIDR whose address or prefix length has leading zeros,
// or whose address has bits set beyond the prefix length.
func looseCIDR(v string) bool {
	ip, size, ok := strings.Cut(v, "/")
	bits, err := strconv.Atoi(size)
	if !ok || err != nil || bits < 0 || strings.ContainsAny(size, "+-") {
		return false
	}
	padded := len(size) > 1 && size[0] == '0'
	if addr, zeros, ok := quad(ip); ok {
		return bits <= 32 && (zeros || padded || addr<<bits != 0)
	}
	a, err := netip.ParseAddr(ip)
	if err != nil || !a.Is6() || a.Zone() != "" || bits > 128 {
		return false
	}
	p, err := a.Prefix(bits)
	return padded || reMapped.MatchString(ip) || (err == nil && p.Addr() != a)
}

// looseValue applies a FieldRule.Check to a value.
func looseValue(check, v string) bool {
	if check == "cidr" {
		return looseCIDR(v)
	}
	return looseIP(v)
}
