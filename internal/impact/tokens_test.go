package impact

import (
	"context"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/coderefinery-dev/coderefinery/internal/change"
	"github.com/coderefinery-dev/coderefinery/internal/discover"
	"github.com/coderefinery-dev/coderefinery/internal/footprint"
	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/testutil"
)

// tokenInput is f's input read through token digests.
func (f *fixture) tokenInput(t *testing.T) Input {
	t.Helper()
	in := f.input(t)
	in.Tokens = NewTokens(f.root, f.commit, in.Changes)
	return in
}

// calcCommented is calcBase with a comment line in foo, foo's condition
// respaced and a blank line in bar: every line from 2 on moves down one,
// bar's from 7 on two.
const calcCommented = `def foo(x):
    # one when x holds
    if  x :
        return 1
    return 2

def bar(y):

    if y:
        return 3
    return 4
`

func TestACommentAndLayoutEditRunsNothingAndCarriesEverything(t *testing.T) {
	f := newFixture(t)
	testutil.WriteFile(t, filepath.Join(f.root, "calc.py"), calcCommented)
	in := f.tokenInput(t)
	sel, err := Select(context.Background(), in)
	if err != nil {
		t.Fatal(err)
	}
	if sel.Runs() || len(sel.Picks) != 0 || sel.Whole != "" || !sel.carried["calc.py"] {
		t.Fatalf("nothing runs: picks %v files %v whole %q carried %v", sel.Picks, sel.Files, sel.Whole, sel.carried)
	}
	m, err := Carry(context.Background(), in, sel, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Unresolved) != 0 || len(m.Tests) != 3 {
		t.Fatalf("every test carries: %d carried, unresolved %v", len(m.Tests), m.Unresolved)
	}
	cov := m.Files["calc.py"]
	if cov == nil || !reflect.DeepEqual(cov.Lines, []int{1, 3, 4, 5, 7, 9, 10, 11}) || !reflect.DeepEqual(cov.Hit, []int{1, 3, 4, 7, 9, 10}) {
		t.Fatalf("the head coverage moved with the lines: %+v", cov)
	}
	ids := []string{}
	for _, u := range cov.Units {
		ids = append(ids, u.ID)
	}
	if !reflect.DeepEqual(ids, []string{"3>4", "3>5", "9>10", "9>11"}) || !reflect.DeepEqual(cov.Taken, []string{"3>4", "9>10"}) {
		t.Fatalf("arcs take the ids of their new lines: units %v taken %v", ids, cov.Taken)
	}
	foo := m.Footprints["tests/test_calc.py::test_foo"]
	if foo == nil || !reflect.DeepEqual(foo.Covered["calc.py"].Lines, []int{3, 4}) || !reflect.DeepEqual(foo.Covered["calc.py"].Units, []string{"3>4"}) {
		t.Fatalf("test_foo's footprint moved: %+v", foo)
	}
	if u := m.Universe["calc.py"]; u == nil || len(u.Units) != 4 || !reflect.DeepEqual(u.Lines, cov.Lines) {
		t.Fatalf("universe %+v", u)
	}
}

func TestLineSensitiveTestsStillRunForACommentEdit(t *testing.T) {
	f := newFixture(t)
	testutil.WriteFile(t, filepath.Join(f.root, "calc.py"), calcCommented)
	in := f.tokenInput(t)
	in.LineSensitive = []string{"test_calc.py"}
	sel, err := Select(context.Background(), in)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"tests/test_calc.py::test_foo": "changes calc/foo (calc.py:1)", "tests/test_calc.py::test_bar": "changes calc/bar (calc.py:7)"}
	if got := picks(sel); !reflect.DeepEqual(got, want) {
		t.Fatalf("the line-sensitive file's tests run: %v", got)
	}
	in.LineSensitive = []string{"other.py"}
	if sel, _ = Select(context.Background(), in); len(sel.Picks) != 0 {
		t.Fatalf("smoke: a glob matching no footprinted test picks none: %v", sel.Picks)
	}
}

func TestARealEditStillSelectsItsTestsBesideALayoutEdit(t *testing.T) {
	f := newFixture(t)
	// foo: layout only; bar: a real change
	testutil.WriteFile(t, filepath.Join(f.root, "calc.py"), strings.Replace(calcCommented, "return 4", "return 5", 1))
	sel, err := Select(context.Background(), f.tokenInput(t))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"tests/test_calc.py::test_bar": "changes calc/bar (calc.py:7)", "tests/other.py::test_none": "no footprint in the base"}
	if got := picks(sel); !reflect.DeepEqual(got, want) || sel.carried["calc.py"] {
		t.Fatalf("picks %v carried %v", got, sel.carried)
	}
	// without token digests foo's tests ran too
	in := f.input(t)
	if sel, _ = Select(context.Background(), in); picks(sel)["tests/test_calc.py::test_foo"] == "" {
		t.Fatalf("smoke: line digests select foo's test: %v", picks(sel))
	}
}

// tokenRepo commits base files, writes head files over them and reads the
// change set through token digests.
func tokenRepo(t *testing.T, base, head map[string]string) (*Tokens, string) {
	t.Helper()
	root := filepath.Join(discover.Resolve(t.TempDir()), "proj")
	if err := os.MkdirAll(root, 0o777); err != nil {
		t.Fatal(err)
	}
	testutil.InitRepo(t, root)
	for rel, text := range base {
		testutil.WriteFile(t, filepath.Join(root, filepath.FromSlash(rel)), text)
	}
	testutil.Git(t, root, "add", "-A")
	testutil.Git(t, root, "commit", "-q", "-m", "base")
	commit := strings.TrimSpace(testutil.Git(t, root, "rev-parse", "HEAD"))
	for rel, text := range head {
		testutil.WriteFile(t, filepath.Join(root, filepath.FromSlash(rel)), text)
	}
	ch, err := change.ReadChanges(root, commit)
	if err != nil {
		t.Fatal(err)
	}
	return NewTokens(root, commit, ch), root
}

const priceGo = `package p

func Price(total int, vip bool) int {
	if vip {
		return total * 9 / 10
	}
	return total
}

func Ship(total int) int {
	return 5
}
`

func TestNeutralHunksMapTheirLinesAndPlacesThroughTokens(t *testing.T) {
	head := strings.Replace(priceGo, "\tif vip {\n", "\t// the VIP rate\n\tif  vip {\n", 1)
	tk, _ := tokenRepo(t, map[string]string{"p.go": priceGo}, map[string]string{"p.go": head})
	tf := tk.file("p.go")
	if tf == nil || !tf.neutralAll() || !tk.Neutral("p.go") || tk.Neutral("q.go") {
		t.Fatalf("a comment and a respaced condition are neutral (an unchanged file is not): %+v", tf)
	}
	switch n, ok := tk.MapLine("p.go", 4); {
	case !ok || n != 5:
		t.Fatalf("the respaced line 4 maps through its tokens: %d %v", n, ok)
	}
	if n, ok := tk.MapLine("p.go", 7); !ok || n != 8 {
		t.Fatalf("an unchanged line maps through the hunks: %d %v", n, ok)
	}
	m := tk.mapOf("p.go", tk.changes.Files["p.go"])
	// `{` of `if vip {` ends at column 10 (1-based exclusive 11); respaced it ends at 12
	if l, c, ok := m.pos(4, 10); !ok || l != 5 || c != 11 {
		t.Fatalf("the place after `vip` moves with it: %d:%d %v", l, c, ok)
	}
	if tk.Touches("p.go", 1, 20) {
		t.Fatal("a neutral change touches no line")
	}
	if !tf.same[0] || !tf.same[1] {
		t.Fatalf("both functions keep their digests: %v", tf.same)
	}
	// smoke: a token edit is a change
	edited := strings.Replace(priceGo, "return 5", "return 6", 1)
	tk, _ = tokenRepo(t, map[string]string{"p.go": priceGo}, map[string]string{"p.go": edited})
	if tf = tk.file("p.go"); tf.neutralAll() || tk.Neutral("p.go") || !tk.Touches("p.go", 10, 12) || tk.Touches("p.go", 3, 8) || tf.same[1] || !tf.same[0] {
		t.Fatalf("Ship changed, Price did not: neutral %v same %v", tf.neutral, tf.same)
	}
	if _, ok := tk.MapLine("p.go", 11); ok {
		t.Fatal("a changed line does not map")
	}
}

func TestACommentThatSwallowsCodeIsNotNeutral(t *testing.T) {
	base := "package p\n\nfunc F() int {\n\t// a\n\tx := 1\n\t// b\n\treturn x\n}\n"
	head := "package p\n\nfunc F() int {\n\t/* a\n\tx := 1\n\t*/\n\treturn x\n}\n"
	tk, _ := tokenRepo(t, map[string]string{"p.go": base}, map[string]string{"p.go": head})
	if tf := tk.file("p.go"); tf == nil || tf.neutralAll() || tf.same[0] {
		t.Fatalf("line 5's tokens are gone, though only comment lines changed: %+v", tf)
	}
}

func TestALineJoinOrSplitDoesNotMap(t *testing.T) {
	base := "def f(a, b):\n    return (a +\n            b)\n"
	head := "def f(a, b):\n    return (a + b)\n"
	tk, _ := tokenRepo(t, map[string]string{"f.py": base}, map[string]string{"f.py": head})
	tf := tk.file("f.py")
	if tf == nil || !tf.neutralAll() || !tf.same[0] {
		t.Fatalf("a join is layout: %+v", tf)
	}
	if _, ok := tk.MapLine("f.py", 3); ok {
		t.Fatal("two base lines on one head line: no line map")
	}
}

func TestRemapMovesUnitsAndTheirIDs(t *testing.T) {
	line := func(l int) (int, bool) { return l + 1, l != 99 }
	pos := func(l, c int) (int, int, bool) { return l + 1, c + 2, l != 99 }
	cases := []struct{ in, want footprint.Unit }{
		{footprint.Unit{ID: "2>3", Kind: "arc", Line: 2, To: 3}, footprint.Unit{ID: "3>4", Kind: "arc", Line: 3, To: 4}},
		{footprint.Unit{ID: "2>-1", Kind: "arc", Line: 2, To: -1}, footprint.Unit{ID: "3>-2", Kind: "arc", Line: 3, To: -2}},
		{footprint.Unit{ID: "4.10-6.2", Kind: footprint.KindBlock, Line: 4, Column: 10, EndLine: 6, EndColumn: 2},
			footprint.Unit{ID: "5.12-7.4", Kind: footprint.KindBlock, Line: 5, Column: 12, EndLine: 7, EndColumn: 4}},
		{footprint.Unit{ID: "4.2!else", Kind: footprint.KindElse, Line: 4, Column: 2}, footprint.Unit{ID: "5.4!else", Kind: footprint.KindElse, Line: 5, Column: 4}},
		{footprint.Unit{ID: "3:5-3:9", Kind: footprint.KindRegion, Line: 3, Column: 5, EndLine: 3, EndColumn: 9},
			footprint.Unit{ID: "4:7-4:11", Kind: footprint.KindRegion, Line: 4, Column: 7, EndLine: 4, EndColumn: 11}},
		{footprint.Unit{ID: "3:5-3:9#f", Kind: "branch", Type: footprint.TypeCondition, Arm: 2, Of: 2, Line: 3, Column: 5, EndLine: 3, EndColumn: 9},
			footprint.Unit{ID: "4:7-4:11#f", Kind: "branch", Type: footprint.TypeCondition, Arm: 2, Of: 2, Line: 4, Column: 7, EndLine: 4, EndColumn: 11}},
		{footprint.Unit{ID: "if@6#0.1", Kind: "branch", Type: "if", Arm: 2, Of: 2, Line: 6, Column: 3},
			footprint.Unit{ID: "if@7#0.1", Kind: "branch", Type: "if", Arm: 2, Of: 2, Line: 7, Column: 5}},
		{footprint.Unit{ID: "4#1", Kind: footprint.GranBranchCount, Line: 4, Arm: 1, Of: 2}, footprint.Unit{ID: "5#1", Kind: footprint.GranBranchCount, Line: 5, Arm: 1, Of: 2}},
	}
	for _, c := range cases {
		if got, ok := footprint.Remap(c.in, line, pos); !ok || !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s: %+v %v, want %+v", c.in.ID, got, ok, c.want)
		}
	}
	if _, ok := footprint.Remap(footprint.Unit{ID: "00aa:1", Kind: footprint.KindProbe, Line: 4}, line, pos); ok {
		t.Error("a JaCoCo probe's id names its class's bytes: it does not move")
	}
	if _, ok := footprint.Remap(footprint.Unit{ID: "99>3", Kind: "arc", Line: 99, To: 3}, line, pos); ok {
		t.Error("a line that does not map: the unit does not move")
	}
}

func TestATestFileChangeRunsOnlyTheChangedTest(t *testing.T) {
	f := seedFixture(t, seed{
		files: map[string]string{"calc.py": calcBase, "tests/test_calc.py": "def test_foo():\n    assert 1\n\n\ndef test_bar():\n    assert 2\n"},
		lang:  "python", tool: "pytest", path: "calc.py", lines: 9,
		tests: []store.Test{{Key: "tests/test_calc.py::test_foo", Locator: "tests/test_calc.py", File: "tests/test_calc.py", Name: "test_foo", Base: "tests/test_calc.py::test_foo", Status: store.TestPass},
			{Key: "tests/test_calc.py::test_bar", Locator: "tests/test_calc.py", File: "tests/test_calc.py", Name: "test_bar", Base: "tests/test_calc.py::test_bar", Status: store.TestPass}},
		footprints: func(fv int64, _ map[string]int) []store.Footprint {
			return []store.Footprint{{Test: "tests/test_calc.py::test_foo", FileVersion: fv, Lines: store.BitsOf(1, 2)},
				{Test: "tests/test_calc.py::test_bar", FileVersion: fv, Lines: store.BitsOf(6, 7)}}
		},
	})
	testutil.WriteFile(t, filepath.Join(f.root, "tests", "test_calc.py"), "def test_foo():\n    assert 1  # one\n\n\ndef test_bar():\n    assert 3\n\n\ndef test_baz():\n    assert 4\n")
	sel, err := Select(context.Background(), f.tokenInput(t))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"tests/test_calc.py::test_bar": "its code changed", "tests/test_calc.py::test_baz": "new test"}
	if got := picks(sel); !reflect.DeepEqual(got, want) || len(sel.Files) != 0 {
		t.Fatalf("picks %v files %v", got, sel.Files)
	}
	if !sel.carries(store.Test{Key: "tests/test_calc.py::test_foo"}) || sel.TestChanged("tests/test_calc.py::test_foo") || !sel.TestChanged("tests/test_calc.py::test_bar") {
		t.Fatal("test_foo only got a comment: it carries, and its kills too")
	}
	// smoke: without token digests the whole file runs
	if sel, _ = Select(context.Background(), f.input(t)); !reflect.DeepEqual(sel.Files, []string{"tests/test_calc.py"}) {
		t.Fatalf("files %v", sel.Files)
	}
}

func TestAClojureChangeIsComparedByLinesAndSaysSo(t *testing.T) {
	f := newFixture(t)
	testutil.WriteFile(t, filepath.Join(f.root, "src", "calc.clj"), "(ns calc)\n\n(defn f [x]\n  (inc x))\n")
	testutil.Git(t, f.root, "add", "-A")
	testutil.Git(t, f.root, "commit", "-q", "-m", "clj")
	f.commit = strings.TrimSpace(testutil.Git(t, f.root, "rev-parse", "HEAD"))
	f.base.Commit = f.commit
	testutil.WriteFile(t, filepath.Join(f.root, "src", "calc.clj"), "(ns calc)\n\n;; one more\n(defn f [x]\n  (inc x))\n")
	in := f.tokenInput(t)
	sel, err := Select(context.Background(), in)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(sel.LineDigests, []string{"src/calc.clj"}) {
		t.Fatalf("line digests %v", sel.LineDigests)
	}
	if tf := in.Tokens.file("src/calc.clj"); tf == nil || tf.neutralAll() || !in.Tokens.Touches("src/calc.clj", 3, 3) {
		t.Fatalf("a comment counts as a change without a token stream: %+v", tf)
	}
}
