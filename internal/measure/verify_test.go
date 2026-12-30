package measure

import (
	"bytes"
	"encoding/json"
	"reflect"
	"sort"
	"strings"
	"testing"

	"github.com/coderefinery-dev/coderefinery/internal/footprint"
	"github.com/coderefinery-dev/coderefinery/internal/report"
	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/testresult"
)

// verifyExplainer is a selection that picked calc_test::a (it touches the
// changed calc.py), carried calc_test::b (its footprint runs util.py
// only) and left data/rates.txt out of the suite's scope.
func verifyExplainer() *explainer {
	return &explainer{picks: map[string]string{"calc_test::a": "touches calc.py:3"}, files: map[string]bool{}, dropped: map[string]bool{},
		base: map[string]bool{"calc_test::a": true, "calc_test::b": true}, footprinted: map[string]bool{"calc_test::a": true, "calc_test::b": true},
		touches: map[string][]string{"calc_test::a": {"calc.py"}}, changed: []string{"calc.py"}, outside: []string{"data/rates.txt"}}
}

func casesRun(cases ...testresult.Case) *testresult.Run { return &testresult.Run{Cases: cases} }

func TestTheExplainerGivesTheSelectionsOwnReasons(t *testing.T) {
	e := verifyExplainer()
	e.files["new_test.py"] = true
	e.ignored = []string{"README.md"}
	cases := map[string]string{
		"calc_test::a": "selected: touches calc.py:3",
		"calc_test::b": "carried: its baseline footprint executes none of the changed files (calc.py); changed outside its scope: data/rates.txt; ignored (impact.ignore): README.md",
		"new_test::c":  "ran with its new or changed test file new_test.py",
		"elsewhere::d": "not in the baseline and its test file did not change: the selection runs new tests only in changed test files",
	}
	files := map[string]string{"new_test::c": "new_test.py"}
	for id, want := range cases {
		if got := e.test(id, files[id]); got != want {
			t.Errorf("%s: %q, want %q", id, got, want)
		}
	}
	e.touches["calc_test::b"] = []string{"calc.py"}
	if got := e.test("calc_test::b", ""); !strings.HasPrefix(got, "carried: its baseline footprint executes calc.py but none of the changed functions") {
		t.Errorf("a carried test running the changed file: %q", got)
	}
	e.changed = nil
	if got := e.test("calc_test::b", ""); !strings.HasPrefix(got, "carried: no change concerns the suite; changed outside its scope: data/rates.txt") {
		t.Errorf("nothing the suite owns changed: %q", got)
	}
}

func TestTheExplainerGivesTheTokenDigestsReasons(t *testing.T) {
	e := verifyExplainer()
	e.changed = []string{"calc.py", "calc_test.py", "util.py"}
	e.base["calc_test::c"], e.base["calc_test::d"], e.base["calc_test::e"] = true, true, true
	e.footprinted["calc_test::c"], e.footprinted["calc_test::d"], e.footprinted["calc_test::e"] = true, true, true
	e.fileOf = map[string]string{"calc_test::c": "calc_test.py", "calc_test::d": "calc_test.py"}
	e.testFiles = map[string]bool{"calc_test.py": true}
	e.retested = func(id string) bool { return id == "calc_test::d" }
	e.neutral = map[string]bool{"util.py": true}
	e.touches["calc_test::b"] = []string{"util.py"}
	e.touches["calc_test::e"] = []string{"calc.py", "util.py"}
	cases := map[string]string{
		"calc_test::a": "selected: touches calc.py:3",
		"calc_test::b": "carried: only comments/whitespace changed in util.py; changed outside its scope: data/rates.txt",
		"calc_test::c": "carried: test body unchanged (calc_test.py changed elsewhere, or only in comments and layout); changed outside its scope: data/rates.txt",
		"calc_test::d": "selected: its own code changed in calc_test.py (it runs with its test function)",
		"calc_test::e": "carried: its baseline footprint executes calc.py but none of the changed functions; only comments/whitespace changed in util.py; changed outside its scope: data/rates.txt",
	}
	for id, want := range cases {
		if got := e.test(id, ""); got != want {
			t.Errorf("%s: %q, want %q", id, got, want)
		}
	}
	// smoke: the head's own file wins over the baseline's, and a whole-run file keeps its reason
	e.files["calc_test.py"] = true
	if got := e.test("calc_test::c", "calc_test.py"); got != "ran with its new or changed test file calc_test.py" {
		t.Errorf("a test file that ran whole: %q", got)
	}
}

func TestVerifyCallsAStatusThatDiffersAgainOnTheReRunFlakyAndOneThatHoldsAMiss(t *testing.T) {
	c := &comparison{ex: verifyExplainer(), exists: func(string) bool { return true }}
	sel := casesRun(testresult.Case{ID: "calc_test::a", Status: testresult.Pass}, testresult.Case{ID: "calc_test::b", Status: testresult.Pass},
		testresult.Case{ID: "calc_test::gone", Status: testresult.Pass})
	full := casesRun(testresult.Case{ID: "calc_test::a", Status: testresult.Fail}, testresult.Case{ID: "calc_test::b", Status: testresult.Fail},
		testresult.Case{ID: "calc_test::new", Status: testresult.Pass}, testresult.Case{ID: "calc_test::parent", Status: testresult.Fail, Parent: true})
	c.tests(sel, full)
	if !reflect.DeepEqual(c.rerun, []string{"calc_test::a", "calc_test::b"}) || c.total != 3 {
		t.Fatalf("re-run %v of %d tests, want the two whose status differs of 3 (parents left out)", c.rerun, c.total)
	}
	v := newVerify("", "")
	c.settle(v, map[string]testresult.Status{"calc_test::a": testresult.Pass, "calc_test::b": testresult.Fail})
	want := []VerifyItem{
		{Kind: VerifyTest, Name: "calc_test::b", Differs: "fail in the full run, pass in the selection (re-run alone: fail)",
			Why: "carried: its baseline footprint executes none of the changed files (calc.py); changed outside its scope: data/rates.txt"},
		{Kind: VerifyTest, Name: "calc_test::gone", Differs: "pass in the selection; the full run has no such test",
			Why: "not in the baseline and its test file did not change: the selection runs new tests only in changed test files"},
		{Kind: VerifyTest, Name: "calc_test::new", Differs: "pass in the full run; the selection has no such test",
			Why: "not in the baseline and its test file did not change: the selection runs new tests only in changed test files"},
	}
	if !reflect.DeepEqual(v.Misses, want) {
		t.Errorf("misses\n%+v\nwant\n%+v", v.Misses, want)
	}
	flaky := []VerifyItem{{Kind: VerifyTest, Name: "calc_test::a", Differs: "fail in the full run, pass in the selection (re-run alone: pass)",
		Why: "selected: touches calc.py:3"}}
	if !reflect.DeepEqual(v.Flaky, flaky) || !v.flaky["calc_test::a"] {
		t.Errorf("flaky %+v, want %+v", v.Flaky, flaky)
	}
	if v.Agree != 0 {
		t.Errorf("agree %d, want 0: every full-run test differs", v.Agree)
	}
}

func TestVerifyComparesFootprintsAndCoverageWhereTheStoreKeepsThem(t *testing.T) {
	c := &comparison{ex: verifyExplainer(), exists: func(p string) bool { return p != "gone.py" }}
	same := casesRun(testresult.Case{ID: "calc_test::a", Status: testresult.Pass}, testresult.Case{ID: "calc_test::b", Status: testresult.Pass})
	c.tests(same, same)
	universe := map[string]*footprint.File{"calc.py": {Lines: []int{1, 2, 3, 4}}, "gone.py": {Lines: []int{1}}}
	doc := func(a, b []int) *footprint.Doc {
		return &footprint.Doc{Files: universe, Tests: map[string]*footprint.Test{
			"calc_test::a": {Covered: map[string]*footprint.Covered{"calc.py": {Lines: a}, "gone.py": {Lines: []int{1}}}},
			"calc_test::b": {Covered: map[string]*footprint.Covered{"calc.py": {Lines: b}}}}}
	}
	sdoc, fdoc := doc([]int{1, 2}, []int{3}), doc([]int{1, 2}, []int{3, 4})
	c.footprints(sdoc, fdoc)
	cov := func(hit []int) *Coverage {
		return &Coverage{Files: map[string]*CoverageFile{"calc.py": {Lines: []int{1, 2, 3, 4}, Hit: hit}, "gone.py": {Lines: []int{1}}}}
	}
	c.coverage(cov([]int{1, 2, 3}), cov([]int{1, 2, 3, 4}), sdoc, fdoc)
	v := newVerify("", "")
	c.settle(v, nil)
	why := "carried: its baseline footprint executes none of the changed files (calc.py); changed outside its scope: data/rates.txt"
	want := []VerifyItem{
		{Kind: VerifyFootprint, Name: "calc_test::b", Differs: "lines of calc.py: 1 only in the full run (4)", Why: why},
		{Kind: VerifyCoverage, Name: "calc.py", Differs: "hit lines: 1 only in the full run (4)", Why: "run by calc_test::b: " + why},
	}
	if !reflect.DeepEqual(v.Misses, want) || len(v.Flaky) != 0 {
		t.Errorf("misses\n%+v\nwant\n%+v (flaky %+v)", v.Misses, want, v.Flaky)
	}
	if v.Agree != 1 {
		t.Errorf("agree %d of 2, want 1: calc_test::b's footprint differs", v.Agree)
	}
	// a difference only a flaky test accounts for is flaky
	v = newVerify("", "")
	v.flaky["calc_test::b"] = true
	c.settle(v, nil)
	if len(v.Misses) != 0 || len(v.Flaky) != 2 {
		t.Errorf("with calc_test::b flaky: misses %+v, flaky %+v: want both flaky", v.Misses, v.Flaky)
	}
}

func TestLineDiffsPrintRanges(t *testing.T) {
	cases := map[string]struct{ sel, full []int }{
		"": {[]int{1, 2}, []int{1, 2}},
		"hit lines: 3 only in the full run (3-5)":                              {[]int{1}, []int{1, 3, 4, 5}},
		"hit lines: 1 only in the full run (9), 2 only in the selection (1-2)": {[]int{1, 2}, []int{9}},
	}
	for want, c := range cases {
		if got := lineDiff("hit lines", bitsOf(c.sel), bitsOf(c.full)); got != want {
			t.Errorf("%v vs %v: %q, want %q", c.sel, c.full, got, want)
		}
	}
	if got := ranges([]int{1, 3, 5, 7, 9, 11, 13, 15, 17, 19}); got != "1, 3, 5, 7, 9, 11, 13, 15, …" {
		t.Errorf("ranges: %q", got)
	}
}

func TestKillersThatDifferOnlyByFlakyTestsAreFlaky(t *testing.T) {
	flaky := map[string]bool{"t::flaky": true}
	cases := []struct {
		a, b []string
		want bool
	}{
		{[]string{"t::a", "t::flaky"}, []string{"t::a"}, true},
		{[]string{"t::flaky"}, nil, true},
		{[]string{"t::a"}, []string{"t::b"}, false},
		{[]string{"t::a"}, []string{"t::a"}, false},
	}
	for _, c := range cases {
		if got := onlyFlaky(c.a, c.b, flaky); got != c.want {
			t.Errorf("%v vs %v: %v, want %v", c.a, c.b, got, c.want)
		}
	}
	if !loadBound(store.Mutant{Outcome: store.Killed, Sentinel: store.SentinelTimeout}) || loadBound(store.Mutant{Outcome: store.Killed, Sentinel: store.SentinelBuild}) {
		t.Error("a <timeout> kill depends on the load, a <build> kill does not")
	}
	if got := verdictOf(store.Mutant{Outcome: store.Killed, KilledBy: []string{"t::a", "t::b"}}); got != "killed by t::a, t::b" {
		t.Errorf("verdict %q", got)
	}
}

// verifyReport is a call's report whose verify found one miss.
func verifyReport() *Report {
	v := newVerify("", "")
	v.Compared, v.Selected, v.Carried, v.Tests, v.Agree = true, 0, 4, 4, 3
	v.Misses = append(v.Misses, VerifyItem{Kind: VerifyTest, Name: "svc::TestRates", Differs: "fail in the full run, pass in the selection (re-run alone: fail)",
		Why: "carried: no change concerns the suite; changed outside its scope: data/rates.txt"})
	v.explain = &explainer{outside: []string{"data/rates.txt"}}
	v.settleHints()
	return &Report{Snapshot: report.Snapshot{ID: 2}, Modules: []ModuleReport{{Dir: "svc", Suite: "unit", Runner: "go test", Action: ActionVerified,
		Layers: []LayerReport{}, Commands: []string{}, Verify: v}}}
}

func TestTheVerifySectionIsItsOwnInTheJSONDocument(t *testing.T) {
	var buf bytes.Buffer
	if err := verifyReport().Doc().Write(&buf); err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Sections map[string]json.RawMessage `json:"sections"`
	}
	if err := json.Unmarshal(buf.Bytes(), &doc); err != nil {
		t.Fatal(err)
	}
	var section map[string]any
	if err := json.Unmarshal(doc.Sections["verify"], &section); err != nil {
		t.Fatalf("no verify section: %v\n%s", err, buf.String())
	}
	var keys []string
	for k := range section {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	want := []string{"agree", "carried", "compared", "flaky", "full_seconds", "hints", "misses", "selected", "selection_seconds", "tests"}
	if !reflect.DeepEqual(keys, want) {
		t.Errorf("verify keys %v, want %v", keys, want)
	}
	miss := section["misses"].([]any)[0].(map[string]any)
	if miss["kind"] != "test" || miss["name"] != "svc::TestRates" || !strings.HasPrefix(miss["why"].(string), "carried: ") {
		t.Errorf("miss %v", miss)
	}
	if strings.Contains(string(doc.Sections["modules"]), "verify") {
		t.Errorf("the module rows repeat the verify section:\n%s", doc.Sections["modules"])
	}
}

func TestTheVerifyBlockListsEachMissWithWhyAndTheHint(t *testing.T) {
	var buf bytes.Buffer
	verifyReport().WriteText(&buf)
	want := `
Verify svc unit: --affected against the whole suite (the snapshot stores the whole suite's runs)
  tests: selected 0, carried 4; the full run agrees on 3 of 4 (selection 0.0s, full run 0.0s)
  1 selection miss:
    test svc::TestRates: fail in the full run, pass in the selection (re-run alone: fail)
      why: carried: no change concerns the suite; changed outside its scope: data/rates.txt
  hint: data/rates.txt changed outside the suite's scope: if a test reads it, list it in measure.inputs (every suite then runs whole when it changes)
`
	if got := buf.String(); !strings.HasSuffix(got, want) {
		t.Errorf("text:\n%s\nwant it to end with:\n%s", got, want)
	}
	if exitOf(verifyReport(), Options{}) != report.ExitVerify {
		t.Error("a selection miss exits 5")
	}
	agreed := verifyReport()
	agreed.Modules[0].Verify.Misses = nil
	if exitOf(agreed, Options{}) != report.ExitOK {
		t.Error("an agreeing verify exits 0")
	}
}

func TestAVerifyWithNoSelectionSaysWhy(t *testing.T) {
	if got := newVerify("the baseline holds no per-test footprints for this suite", "").Note; got !=
		"no selection to verify: the suite ran whole (the baseline holds no per-test footprints for this suite)" {
		t.Errorf("note %q", got)
	}
	if got := newVerify("", "install go").Note; got != "the suite cannot be measured: install go" {
		t.Errorf("note %q", got)
	}
	v := newVerify("", "")
	v.Misses = append(v.Misses, VerifyItem{Kind: VerifyMutant})
	v.settleHints()
	if len(v.Hints) != 1 || !strings.Contains(v.Hints[0], "selection bug") {
		t.Errorf("a miss with no changed file the footprints missed: hints %q, want a bug report", v.Hints)
	}
}

func TestVerifyComparesMutantsBySiteOutcomeAndKillers(t *testing.T) {
	fn := store.Func{Path: "calc.go", Namespace: "calc", Form: "Add", Digest: "d1"}
	site := func(line int, carried int64, outcome store.Outcome, sentinel string, killers ...string) siteView {
		m := store.Mutant{Line: line, Op: "arithmetic", Original: "+", Replacement: "-", Nth: line, Outcome: outcome, Sentinel: sentinel,
			KilledBy: killers, CarriedFrom: carried}
		return siteView{Mutant: m, fn: fn}
	}
	sites := func(list ...siteView) map[string]siteView {
		out := map[string]siteView{}
		for _, s := range list {
			out[store.SiteKey(s.fn, s.Mutant)] = s
		}
		return out
	}
	before := sites(site(1, 0, store.Killed, "", "t::a"), site(2, 7, store.Survived, ""), site(3, 8, store.Killed, "", "t::a", "t::flaky"),
		site(4, 9, store.Killed, store.SentinelTimeout), site(5, 10, store.Killed, "", "t::a"), site(7, 0, store.Uncovered, ""))
	after := sites(site(1, 0, store.Killed, "", "t::a"), site(2, 0, store.Killed, "", "t::b"), site(3, 0, store.Killed, "", "t::a"),
		site(4, 0, store.Survived, ""), site(6, 0, store.Uncovered, ""), site(7, 0, store.Uncovered, ""))
	v := newVerify("", "")
	vm := v.compareMutants(before, after, map[string]bool{"t::flaky": true})
	if *vm != (VerifyMutants{Sites: 6, Ran: 1, Carried: 4, Agree: 2}) {
		t.Errorf("mutants %+v, want 6 sites, 1 ran and 4 carried by the selection (the uncovered one neither), 2 agreeing", *vm)
	}
	carried := "carried from the baseline's mutants run: its function did not change and no changed test runs it"
	misses := []VerifyItem{
		{Kind: VerifyMutant, Name: "calc.go:2 + -> -", Differs: "killed by t::b in the full run, survived in the selection", Why: carried},
		{Kind: VerifyMutant, Name: "calc.go:5 + -> -", Differs: "killed by t::a in the selection; the full run has no such site", Why: carried},
		{Kind: VerifyMutant, Name: "calc.go:6 + -> -", Differs: "uncovered in the full run; the selection's run has no such site",
			Why: "the selection's run has no such site"},
	}
	if !reflect.DeepEqual(v.Misses, misses) {
		t.Errorf("misses\n%+v\nwant\n%+v", v.Misses, misses)
	}
	var flaky []string
	for _, f := range v.Flaky {
		flaky = append(flaky, f.Name+": "+f.Differs)
	}
	want := []string{"calc.go:3 + -> -: killed by t::a in the full run, killed by t::a, t::flaky in the selection",
		"calc.go:4 + -> -: survived in the full run, killed by <timeout> in the selection"}
	if !reflect.DeepEqual(flaky, want) {
		t.Errorf("flaky %q, want %q (a flaky killer, a load-bound kill)", flaky, want)
	}
}
