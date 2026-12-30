package main

// measure --base REF --affected --verify (docs/design-cli.md §2.2), the
// real binary on copies of the fixtures: the selection and carry of
// --affected, then the whole suite, compared. An honest change agrees
// (exit 0), and so does a comment-only edit the token digests carry whole
// (no test run, no site mutated); a test reading a data file outside the suite's scope is
// carried by the selection and fails in the full run, a miss (exit 5) with
// the selection's reason and the config that fixes it; a test failing once
// is flaky, not a miss; the snapshot holds the full run either way.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/testutil"
)

// verifySection is the verify section of measure's JSON.
type verifySection struct {
	Compared                 bool
	Note                     string
	Selected, Carried, Tests int
	Agree                    int
	Mutants                  *struct{ Sites, Ran, Carried, Agree int }
	Misses, Flaky            []verifyItem
	Hints                    []string
}

type verifyItem struct{ Kind, Name, Differs, Why string }

// verifyOf is the verify section of a measure --json stdout.
func verifyOf(t *testing.T, stdout string) verifySection {
	t.Helper()
	var doc struct {
		Sections struct {
			Verify *verifySection `json:"verify"`
		} `json:"sections"`
	}
	if err := json.Unmarshal([]byte(stdout), &doc); err != nil || doc.Sections.Verify == nil {
		t.Fatalf("measure --verify JSON has no verify section: %v\n%s", err, stdout)
	}
	return *doc.Sections.Verify
}

// committedFixture is a copy of a fixture committed as the baseline's tree,
// plus the files extra writes (path -> content) first.
func committedFixture(t *testing.T, copy func(*testing.T) string, extra map[string]string) string {
	t.Helper()
	root := copy(t)
	for p, content := range extra {
		testutil.WriteFile(t, filepath.Join(root, filepath.FromSlash(p)), content)
	}
	testutil.InitRepo(t, root)
	testutil.WriteFile(t, filepath.Join(root, ".gitignore"),
		"/.coderefinery/*\n!/.coderefinery/config.json\n.venv\nnode_modules\ntarget\n__pycache__/\n")
	testutil.Git(t, root, "add", "-A")
	testutil.Git(t, root, "commit", "-qm", "base")
	return root
}

func TestVerifyAgreesWithTheWholeSuiteOnAnHonestChange(t *testing.T) {
	if testing.Short() {
		t.Skip("runs each fixture's suite three times")
	}
	pinAsdfNode(t)
	goMutants := []string{"--per-test", "--mutants", "--max-workers", "2", "--min-timeout", "120"}
	for _, tc := range []struct {
		fixture string
		copy    func(*testing.T) string
		call    affectedCall
		flags   []string
		change  func(*testing.T, string)
		mutants bool
	}{
		{"go-footprints", copied("go-footprints", []string{"go"}), affectedCall{".", "test", []string{"go", "test", "./..."}}, goMutants,
			edit("pricing/pricing.go", "\treturn total, nil", "\tt := total\n\treturn t, nil"), true},
		{"python-footprints", func(t *testing.T) string {
			root := copyFixture(t, "python-footprints")
			needPython(t, root)
			return root
		}, affectedCall{".", "test", pytestCall}, []string{"--per-test"},
			edit("src/shop/pricing.py", "            return round(total * self.vip_rate, 2)", "            rate = self.vip_rate\n            return round(total * rate, 2)"), false},
		{"ts-footprints", copied("ts-footprints", []string{"node"}, "node_modules"), affectedCall{".", "test", []string{"npx", "vitest", "run"}},
			[]string{"--per-test"}, edit("test/unit/pricing.test.ts", "price(0, false)).toBe(0);", "price(0, false)).toEqual(0);"), false},
	} {
		t.Run(tc.fixture, func(t *testing.T) {
			root := committedFixture(t, tc.copy, nil)
			callOK(t, root, tc.call.args(tc.flags...)...)
			tc.change(t, root)
			m := measureRun(t, root, tc.call.args(append([]string{"--base", "HEAD", "--affected", "--verify"}, tc.flags...)...)...)
			if m.code != 0 {
				t.Fatalf("--verify: exit %d, want 0 (the selection agrees)\n%s\n%s", m.code, m.stdout, m.stderr)
			}
			v := verifyOf(t, m.stdout)
			if !v.Compared || len(v.Misses) != 0 || len(v.Flaky) != 0 || len(v.Hints) != 0 {
				t.Fatalf("verify: %+v, want compared with no miss, no flaky test and no hint", v)
			}
			if v.Carried == 0 || v.Selected == 0 || v.Selected+v.Carried != v.Tests || v.Agree != v.Tests {
				t.Errorf("verify: selected %d, carried %d, agree %d of %d: want a real selection the full run agrees with",
					v.Selected, v.Carried, v.Agree, v.Tests)
			}
			if got := m.doc.Sections.Modules[0].Action; got != "verified" {
				t.Errorf("action %q, want verified", got)
			}
			if tc.mutants && (v.Mutants == nil || v.Mutants.Carried == 0 || v.Mutants.Ran == 0 || v.Mutants.Agree != v.Mutants.Sites) {
				t.Errorf("verify mutants: %+v, want sites carried and run, all agreeing", v.Mutants)
			}
			// smoke: the text block says so
			code, stdout, _ := runCapture(append([]string{"measure", "--root", root, "--quiet"},
				tc.call.args(append([]string{"--base", "HEAD", "--affected", "--verify"}, tc.flags...)...)...), "v0.0.0-test")
			if code != 0 || !strings.Contains(stdout, "Verify . test: --affected against the whole suite") ||
				!strings.Contains(stdout, "agrees: the selection stored what the whole suite stores") {
				t.Errorf("text: exit %d\n%s", code, stdout)
			}
		})
	}
}

func TestVerifyAgreesWithTheWholeSuiteWhenOnlyCommentsChanged(t *testing.T) {
	if testing.Short() {
		t.Skip("runs the suite and every mutant three times")
	}
	call := affectedCall{".", "test", []string{"go", "test", "./..."}}
	flags := []string{"--per-test", "--mutants", "--max-workers", "2", "--min-timeout", "120"}
	root := committedFixture(t, copied("go-footprints", []string{"go"}), nil)
	callOK(t, root, call.args(flags...)...)
	baseline := filepath.Join(filepath.Dir(root), "baseline.db")
	copyStore(t, store.DBPath(root), baseline)
	for _, tc := range []struct {
		name   string
		change func(*testing.T, string)
	}{
		// a covered function's comment and respacing: token digests say no function changed
		{"source comment", edit("pricing/pricing.go", "\tif vip {", "\t// the VIP rate applies\n\tif vip { // rounded to cents")},
		// a changed test file whose tests' bodies did not change: per-test selection carries them all
		{"test file comment", edit("pricing/pricing_test.go", "func TestBigOrdersShipFree", "// free shipping from 100 on\nfunc TestBigOrdersShipFree")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			resetTo(t, root)
			tc.change(t, root)
			copyStore(t, baseline, store.DBPath(root))
			m := measureRun(t, root, call.args(append([]string{"--base", "HEAD", "--affected", "--verify"}, flags...)...)...)
			if m.code != 0 {
				t.Fatalf("--verify: exit %d, want 0 (the full run agrees with carrying everything)\n%s\n%s", m.code, m.stdout, m.stderr)
			}
			v := verifyOf(t, m.stdout)
			if !v.Compared || len(v.Misses) != 0 || len(v.Flaky) != 0 || len(v.Hints) != 0 {
				t.Fatalf("verify: %+v, want compared with no miss, no flaky test and no hint", v)
			}
			if v.Selected != 0 || v.Tests == 0 || v.Carried != v.Tests || v.Agree != v.Tests {
				t.Errorf("verify: selected %d, carried %d, agree %d of %d: want every test carried and the full run agreeing",
					v.Selected, v.Carried, v.Agree, v.Tests)
			}
			if v.Mutants == nil || v.Mutants.Sites == 0 || v.Mutants.Ran != 0 || v.Mutants.Carried == 0 || v.Mutants.Agree != v.Mutants.Sites {
				t.Errorf("verify mutants: %+v, want no site mutated, the covered ones carried, every one agreeing", v.Mutants)
			}
			if mod := m.doc.Sections.Modules[0]; mod.Action != "verified" || mod.Tests.Fail != 0 || mod.Tests.Pass != v.Tests {
				t.Errorf("module %+v, want verified with the full run's %d passing tests", mod, v.Tests)
			}
		})
	}
}

// ratesTest reads a data file outside the svc project: no footprint
// executes it, so the selection never sees it change.
const ratesTest = `package svc

import (
	"os"
	"strings"
	"testing"
)

func TestTheRatesFileHoldsTheVATRate(t *testing.T) {
	b, err := os.ReadFile("../data/rates.txt")
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.TrimSpace(string(b)); got != "vat=20" {
		t.Fatalf("rates: %q", got)
	}
}
`

func TestVerifyReportsATestTheSelectionCarriedPastAChangedDataFile(t *testing.T) {
	if testing.Short() {
		t.Skip("runs the suite three times")
	}
	root := committedFixture(t, copied("monorepo-go", []string{"go"}),
		map[string]string{"data/rates.txt": "vat=20\n", "svc/rates_test.go": ratesTest})
	svc := affectedCall{"svc", "unit", []string{"go", "test", "./..."}}
	callOK(t, root, svc.args("--per-test")...)
	testutil.WriteFile(t, filepath.Join(root, "data", "rates.txt"), "vat=21\n")

	m := measureRun(t, root, svc.args("--base", "HEAD", "--affected", "--verify")...)
	if m.code != 5 {
		t.Fatalf("--verify: exit %d, want 5 (a selection miss)\n%s\n%s", m.code, m.stdout, m.stderr)
	}
	v := verifyOf(t, m.stdout)
	want := verifyItem{Kind: "test", Name: "example.com/mono/svc::TestTheRatesFileHoldsTheVATRate",
		Differs: "fail in the full run, pass in the selection (re-run alone: fail)",
		Why:     "carried: no change concerns the suite; changed outside its scope: data/rates.txt"}
	if len(v.Misses) != 1 || v.Misses[0] != want {
		t.Fatalf("misses %+v, want exactly %+v", v.Misses, want)
	}
	if v.Selected != 0 || v.Carried != 4 || v.Tests != 4 || v.Agree != 3 || len(v.Flaky) != 0 {
		t.Errorf("verify: %+v, want 0 selected, 4 carried, 3 of 4 agreeing, nothing flaky", v)
	}
	// the file is no input of the hash either: a plain measure would reuse the baseline's run
	if len(v.Hints) != 2 || !strings.HasPrefix(v.Hints[0], "data/rates.txt changed outside the suite's scope") ||
		!strings.Contains(v.Hints[0], "measure.inputs") || !strings.HasPrefix(v.Hints[1], "the whole suite's inputs hash as the baseline's") {
		t.Errorf("hints %q, want data/rates.txt with measure.inputs, then the input hash it escapes", v.Hints)
	}
	if mod := m.doc.Sections.Modules[0]; mod.Tests.Fail != 1 || mod.Tests.Pass != 3 {
		t.Errorf("the call reports %+v, want the full run's 3 passed, 1 failed", mod.Tests)
	}

	// the snapshot stores the full run, never the selection
	verified := judged(t, root)
	dropStore(t, root)
	if full := measureRun(t, root, svc.args("--per-test")...); full.code != 2 {
		t.Fatalf("the full run: exit %d, want 2 (the rates test fails)\n%s", full.code, full.stderr)
	}
	fullSide := judged(t, root)
	for _, layer := range []string{"runs", "results", "coverage", "footprints", "targets"} {
		if a, b := onlyIn(verified.layers[layer], fullSide.layers[layer]); len(a)+len(b) > 0 {
			t.Errorf("layer %s differs:\n--verify only %s\nfull only     %s", layer, a, b)
		}
	}
	if !strings.Contains(strings.Join(verified.layers["results"], "\n"), `"status":"fail"`) {
		t.Errorf("smoke: the verified snapshot holds no failing test:\n%s", strings.Join(verified.layers["results"], "\n"))
	}

	// the hint's fix: with the file in measure.inputs, its change runs the
	// suite whole (the failure is the change's: exit 2), nothing to verify
	inputs := `measure.inputs=["data/rates.txt"]`
	testutil.Git(t, root, "checkout", "--", "data/rates.txt")
	callOK(t, root, svc.args("--per-test", "--set", inputs)...)
	testutil.WriteFile(t, filepath.Join(root, "data", "rates.txt"), "vat=21\n")
	fixed := measureRun(t, root, svc.args("--base", "HEAD", "--affected", "--verify", "--set", inputs)...)
	if fv := verifyOf(t, fixed.stdout); fixed.code != 2 || fv.Compared || len(fv.Misses) != 0 || !strings.Contains(fv.Note, "data/rates.txt changed") {
		t.Errorf("with measure.inputs: exit %d, verify %+v: want the suite run whole (exit 2), nothing to compare", fixed.code, fv)
	}
}

func TestVerifyCallsATestThatFailsOnlyOnceFlakyNotAMiss(t *testing.T) {
	if testing.Short() {
		t.Skip("runs the suite three times")
	}
	marker := filepath.Join(t.TempDir(), "marker")
	flakyTest := "import os\n\nfrom shop.pricing import PricingService\n\nMARKER = " + `"` + marker + `"` + `


def test_fails_once_when_the_marker_is_there():
    total = PricingService().shipping(10)
    if os.path.exists(MARKER):
        os.remove(MARKER)
        assert False, "the marker was there"
    assert total == 5
`
	root := committedFixture(t, func(t *testing.T) string {
		root := copyFixture(t, "python-footprints")
		needPython(t, root)
		return root
	}, map[string]string{"tests/test_flaky.py": flakyTest})
	call := affectedCall{".", "test", pytestCall}
	callOK(t, root, call.args("--per-test")...)
	edit("tests/unit/test_pricing.py", "== 25", "== 25.0")(t, root)
	if err := os.WriteFile(marker, nil, 0o666); err != nil { // the next run of the test fails, the one after passes
		t.Fatal(err)
	}

	m := measureRun(t, root, call.args("--base", "HEAD", "--affected", "--verify")...)
	if m.code != 0 {
		t.Fatalf("--verify: exit %d, want 0 (a flaky test is no miss, and is stored flaky)\n%s\n%s", m.code, m.stdout, m.stderr)
	}
	v := verifyOf(t, m.stdout)
	if len(v.Misses) != 0 || len(v.Flaky) != 1 {
		t.Fatalf("verify: misses %+v, flaky %+v: want one flaky test, no miss", v.Misses, v.Flaky)
	}
	want := verifyItem{Kind: "test", Name: "tests/test_flaky.py::test_fails_once_when_the_marker_is_there",
		Differs: "fail in the full run, pass in the selection (re-run alone: pass)",
		Why:     "carried: its baseline footprint executes none of the changed files (tests/unit/test_pricing.py)"}
	if v.Flaky[0] != want {
		t.Errorf("flaky %+v, want %+v", v.Flaky[0], want)
	}
	if v.Agree != v.Tests-1 || v.Carried == 0 {
		t.Errorf("verify: %+v, want every test but the flaky one agreeing", v)
	}
	if mod := m.doc.Sections.Modules[0]; mod.Tests.Flaky != 1 || mod.Tests.Fail != 1 {
		t.Errorf("the stored results count %+v, want the failure stored flaky", mod.Tests)
	}
	s := openStore(t, root)
	run := runOf(t, s, m.doc.Snapshot.ID, ".", store.Results)
	if run.Status != store.RunOK {
		t.Errorf("results run %s (%s), want ok: a flaky failure does not fail the run", run.Status, run.Note)
	}
}

func TestVerifyWithoutAffectedIsAUsageError(t *testing.T) {
	root := t.TempDir()
	for _, tc := range []struct {
		flags []string
		want  string
	}{
		{[]string{"--verify"}, "--verify needs --affected"},
		{[]string{"--base", "HEAD", "--verify"}, "--verify needs --affected"},
		{[]string{"--base", "HEAD", "--affected", "--verify", "--plan"}, "--plan runs nothing"},
		{[]string{"--base", "HEAD", "--affected", "--verify", "--fresh"}, "there is no selection to verify"},
	} {
		args := append(append([]string{"measure", "--root", root, "--suite", "unit"}, tc.flags...), "--", "go", "test", "./...")
		code, stdout, stderr := runCapture(args, "v0.0.0-test")
		if code != 1 || stdout != "" || !strings.Contains(stderr, tc.want) || !strings.Contains(stderr, `Run "coderefinery measure --help"`) {
			t.Errorf("%v: exit %d, stdout %q, stderr %q: want exit 1 with %q and the usage pointer", tc.flags, code, stdout, stderr, tc.want)
		}
	}
	code, _, stderr := runCapture([]string{"measure", "--root", root, "--verify"}, "v0.0.0-test")
	if code != 1 || !strings.Contains(stderr, "--verify needs --suite") {
		t.Errorf("a bare --verify: exit %d, %q: want exit 1 naming --suite", code, stderr)
	}
}
