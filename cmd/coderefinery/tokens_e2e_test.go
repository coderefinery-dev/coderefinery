package main

// Token digests (docs/design-cli.md §4.4), the real binary on copies of
// the footprints fixtures, each test file given a fifth test before the
// baseline: measure --base HEAD --affected runs nothing and mutates
// nothing for a comment or a whitespace edit inside a covered function,
// runs exactly the edited test of a test file, the whole file when its
// imports change, the tests of a real change, and the tests of a
// line-sensitive file (impact.line-sensitive) for a comment edit. The
// equivalence of such runs with full runs is in affected_e2e_test.go.

import (
	"fmt"
	"path/filepath"
	"testing"

	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/testutil"
)

// tokenScenario is one change and what the --affected call must do:
// "ran R carried C", and how many mutants run (-1: not checked).
type tokenScenario struct {
	name    string
	apply   func(t *testing.T, root string)
	want    string
	mutants int
}

type tokenFixture struct {
	fixture   string
	copy      func(t *testing.T) string
	command   []string
	fifth     func(t *testing.T, root string) // adds a fifth test to a test file of four
	scenarios []tokenScenario
}

// lineSensitive writes a config whose impact.line-sensitive is glob (the
// store's dir is no change).
func lineSensitive(glob string) func(*testing.T, string) {
	return func(t *testing.T, root string) {
		testutil.WriteFile(t, filepath.Join(root, ".coderefinery", "config.json"), fmt.Sprintf(`{"impact": {"line-sensitive": [%q]}}`, glob))
	}
}

var tokenFixtures = []tokenFixture{
	{fixture: "go-footprints", copy: copied("go-footprints", []string{"go"}), command: []string{"go", "test", "./..."},
		fifth: edit("pricing/pricing_test.go", "func TestBigOrdersShipFree", "func TestSmallOrdersPayShipping(t *testing.T) {\n\tif got := New().Shipping(50); got != 5 {\n\t\tt.Errorf(\"Shipping(50) = %v\", got)\n\t}\n}\n\nfunc TestBigOrdersShipFree"),
		scenarios: []tokenScenario{
			{"comment", edit("pricing/pricing.go", "\tif vip {", "\t// the VIP rate applies\n\tif vip { // rounded to cents"), "ran 0 carried 9", 0},
			{"whitespace", edit("pricing/pricing.go", "\tif total < 0 {\n", "\n\tif total  <  0 {\n\n"), "ran 0 carried 9", 0},
			{"one test", edit("pricing/pricing_test.go", "got != 25 {", "got != 25.0 {"), "ran 1 carried 8", -1},
			{"test setup", edit("pricing/pricing_test.go", "import \"testing\"\n", "import \"testing\"\n\nconst cents = 100\n"), "ran 9 carried 0", -1},
			{"code", edit("pricing/pricing.go", "if total >= 100 {", "if 100 <= total {"), "ran 6 carried 3", -1},
			{"line-sensitive", both(lineSensitive("pricing_test.go"), edit("pricing/pricing.go", "\tif vip {", "\t// the VIP rate applies\n\tif vip {")),
				"ran 3 carried 6", 0},
		}},
	{fixture: "python-footprints", copy: func(t *testing.T) string {
		root := copyFixture(t, "python-footprints")
		needPython(t, root)
		return root
	}, command: pytestCall,
		fifth: edit("tests/unit/test_pricing.py", "def test_big_orders_ship_free", "def test_small_orders_pay_shipping():\n    assert PricingService().shipping(50) == 5\n\n\ndef test_big_orders_ship_free"),
		scenarios: []tokenScenario{
			{"comment", edit("src/shop/pricing.py", "        if vip:", "        # the VIP rate applies\n        if vip:  # rounded to cents"), "ran 0 carried 9", 0},
			{"whitespace", edit("src/shop/pricing.py", "        if total < 0:\n", "\n        if total  <  0:\n\n"), "ran 0 carried 9", 0},
			{"one test", edit("tests/unit/test_pricing.py", "== 25\n", "== 25.0\n"), "ran 1 carried 8", -1},
			{"test setup", edit("tests/unit/test_pricing.py", "import pytest\n", "import os\nimport pytest\n"), "ran 5 carried 4", -1},
			{"code", edit("src/shop/pricing.py", "if total >= 100:", "if 100 <= total:"), "ran 6 carried 3", -1},
			{"line-sensitive", both(lineSensitive("test_pricing.py"), edit("src/shop/pricing.py", "        if vip:", "        # the VIP rate applies\n        if vip:")),
				"ran 3 carried 6", 0},
		}},
	{fixture: "ts-footprints", copy: copied("ts-footprints", []string{"node"}, "node_modules"), command: []string{"npx", "vitest", "run"},
		fifth: edit("test/unit/pricing.test.ts", "  it(\"big orders ship free\"", "  it(\"small orders pay shipping\", () => {\n    expect(new PricingService(0.9).shipping(50)).toBe(5);\n  });\n\n  it(\"big orders ship free\""),
		scenarios: []tokenScenario{
			{"comment", edit("src/pricing.ts", "    if (vip) {", "    // the VIP rate applies\n    if (vip) { /* rounded to cents */"), "ran 0 carried 9", 0},
			{"whitespace", edit("src/pricing.ts", "    if (total < 0) {\n", "\n    if (total  <  0) {\n\n"), "ran 0 carried 9", 0},
			{"one test", edit("test/unit/pricing.test.ts", "price(0, false)).toBe(0);", "price(0, false)).toEqual(0);"), "ran 1 carried 8", -1},
			{"test setup", edit("test/unit/pricing.test.ts", "import { PricingService }", "import { QuoteService } from \"../../src/quote\";\nimport { PricingService }"), "ran 5 carried 4", -1},
			{"code", edit("src/pricing.ts", "if (total >= 100) {", "if (100 <= total) {"), "ran 6 carried 3", -1},
			{"line-sensitive", both(lineSensitive("pricing.test.ts"), edit("src/pricing.ts", "    if (vip) {", "    // the VIP rate applies\n    if (vip) {")),
				"ran 3 carried 6", 0},
		}},
}

func TestTokenDigestsRunOnlyWhatChanged(t *testing.T) {
	if testing.Short() {
		t.Skip("measures each fixture once per change")
	}
	pinAsdfNode(t)
	flags := []string{"--per-test", "--mutants", "--min-timeout", "120", "--max-workers", "2"}
	for _, fx := range tokenFixtures {
		t.Run(fx.fixture, func(t *testing.T) {
			root := fx.copy(t)
			fx.fifth(t, root)
			testutil.InitRepo(t, root)
			testutil.WriteFile(t, filepath.Join(root, ".gitignore"),
				"/.coderefinery/*\n!/.coderefinery/config.json\n.venv\nnode_modules\n__pycache__/\n")
			testutil.Git(t, root, "add", "-A")
			testutil.Git(t, root, "commit", "-qm", "base")
			call := affectedCall{".", "test", fx.command}
			base := callOK(t, root, call.args(flags...)...)
			if got := base.doc.Sections.Modules[0].Tests.Pass; got != 9 {
				t.Fatalf("smoke: the baseline passes %d tests, want 9 (the fifth added)", got)
			}
			baseline := filepath.Join(filepath.Dir(root), "baseline.db")
			copyStore(t, store.DBPath(root), baseline)
			for _, sc := range fx.scenarios {
				t.Run(sc.name, func(t *testing.T) {
					resetTo(t, root)
					sc.apply(t, root)
					copyStore(t, baseline, store.DBPath(root))
					m := callOK(t, root, call.args(append([]string{"--base", "HEAD", "--affected"}, flags...)...)...)
					sel := impactOf(t, m.stdout)
					if got := sel.outcome(); got != sc.want {
						t.Errorf("%s: %q, want %q (selected %+v)", sc.name, got, sc.want, sel.Impact)
					}
					if n := mutantsRun(m); sc.mutants >= 0 && n != sc.mutants {
						t.Errorf("%s: %d mutants ran, want %d", sc.name, n, sc.mutants)
					}
					if mods := m.doc.Sections.Modules; len(mods) != 1 || mods[0].Tests.Pass+mods[0].Tests.Fail != 9 {
						t.Errorf("smoke: the head snapshot must hold every test: %+v", mods)
					}
					t.Logf("%s/%s: %s, %d mutants ran", fx.fixture, sc.name, sel.outcome(), mutantsRun(m))
				})
			}
		})
	}
}
