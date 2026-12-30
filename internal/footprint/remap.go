package footprint

import (
	"strconv"
	"strings"
)

// conditionArms are an llvm-cov branch condition's arms: true, then false
// (arm 1 and 2 of a TypeCondition unit, ids <region>#t and <region>#f).
var conditionArms = []string{"t", "f"}

// Remap is u at another place: its lines through line and its line and
// column places through pos (1-based columns), with the id the collector
// gives a unit at the new place (impact's carry of a file whose lines
// moved while its tokens did not: no run reports it). ok is false when a
// place does not map, or the unit's id does not follow from its place (a
// JaCoCo probe's names its class's bytes).
func Remap(u Unit, line func(int) (int, bool), pos func(line, col int) (int, int, bool)) (Unit, bool) {
	ok := true
	at := func(l, c int) (int, int) {
		if l == 0 || !ok {
			return l, c
		}
		var nl, nc int
		if c == 0 {
			nl, ok = line(l)
			return nl, 0
		}
		nl, nc, ok = pos(l, c)
		return nl, nc
	}
	out := u
	out.Line, out.Column = at(u.Line, u.Column)
	out.EndLine, out.EndColumn = at(u.EndLine, u.EndColumn)
	switch {
	case u.To > 0:
		out.To, _ = at(u.To, 0)
	case u.To < 0:
		to, _ := at(-u.To, 0)
		out.To = -to
	}
	if !ok {
		return u, false
	}
	switch {
	case u.Kind == "arc":
		out.ID = arcID(out.Line, out.To)
	case u.Kind == KindBlock:
		out.ID = blockIDAt(out.Line, out.Column, out.EndLine, out.EndColumn)
	case u.Kind == KindElse:
		out.ID = elseID(out.Line, out.Column)
	case u.Kind == KindRegion:
		out.ID = regionIDAt(out.Line, out.Column, out.EndLine, out.EndColumn)
	case u.Kind == "branch" && u.Type == TypeCondition && u.Arm >= 1 && u.Arm <= len(conditionArms):
		out.ID = regionIDAt(out.Line, out.Column, out.EndLine, out.EndColumn) + "#" + conditionArms[u.Arm-1]
	case u.Kind == "branch" || u.Kind == GranBranchCount:
		// an Istanbul arm (<type>@<line>#<rank>.<arm>, the line its branch
		// point's) or a JaCoCo line count (<line>#<arm>): the id's line moves
		head, rest, found := strings.Cut(u.ID, "#")
		typ, l, typed := strings.Cut(head, "@")
		if !typed {
			typ, l = "", head
		}
		n, err := strconv.Atoi(l)
		if !found || err != nil {
			return u, false
		}
		if n, ok = line(n); !ok {
			return u, false
		}
		out.ID = strconv.Itoa(n) + "#" + rest
		if typed {
			out.ID = typ + "@" + out.ID
		}
	default:
		return u, false
	}
	return out, true
}
