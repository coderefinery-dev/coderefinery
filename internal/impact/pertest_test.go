package impact

import (
	"reflect"
	"sort"
	"strings"
	"testing"

	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/testresult"
)

// storedTest is a stored test as testresult names it.
func storedTest(locator string, suite []string, name, base string) store.Test {
	return store.Test{Key: testresult.MakeID(locator, suite, name), Locator: locator, File: locator, Suite: suite, Name: name,
		Base: testresult.MakeID(locator, suite, base)}
}

// verdict is testsOf's verdict in short: "whole" (why aside), else the
// tests that run and the ids picked, sorted, and the dropped ones.
func verdict(v testVerdict) string {
	if v.whole != "" {
		return "whole"
	}
	var run, units []string
	for k := range v.run {
		run = append(run, k)
	}
	for _, u := range v.units {
		units = append(units, u.Key+" ("+u.Why+")")
	}
	sort.Strings(run)
	sort.Strings(units)
	return "run " + strings.Join(run, ", ") + "; ids " + strings.Join(units, ", ") + "; dropped " + strings.Join(v.dropped, ", ")
}

type perTestCase struct {
	name, head string
	byLines    bool
	want       string
}

func checkPerTest(t *testing.T, path, base string, tests []store.Test, prefix string, cases []perTestCase) {
	t.Helper()
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			tk, _ := tokenRepo(t, map[string]string{path: base}, map[string]string{path: c.head})
			v := tk.testsOf(path, c.byLines, tests, prefix)
			if got := verdict(v); got != c.want {
				t.Fatalf("got  %s\nwant %s (whole: %s)", got, c.want, v.whole)
			}
		})
	}
}

const pyTests = `import pytest


@pytest.fixture
def rate():
    return 0.9


def test_a(rate):
    assert rate == 0.9


@pytest.mark.parametrize("n", [1, 2])
def test_b(n):
    assert n


class TestC:
    limit = 3

    def test_d(self):
        assert self.limit == 3
`

func TestPytestFunctionsAndMethodsRunOneByOne(t *testing.T) {
	const f = "tests/test_x.py"
	tests := []store.Test{storedTest(f, nil, "test_a", "test_a"), storedTest(f, nil, "test_b[1]", "test_b"),
		storedTest(f, nil, "test_b[2]", "test_b"), storedTest(f, []string{"TestC"}, "test_d", "test_d")}
	checkPerTest(t, f, pyTests, tests, "", []perTestCase{
		{"a test's body", strings.Replace(pyTests, "rate == 0.9", "rate == 0.90", 1), false, "run " + f + "::test_a; ids " + f + "::test_a (its code changed); dropped "},
		{"a parametrize decorator runs every case", strings.Replace(pyTests, "[1, 2]", "[1, 2, 3]", 1), false,
			"run " + f + "::test_b[1], " + f + "::test_b[2]; ids " + f + "::test_b (its code changed); dropped "},
		{"a method", strings.Replace(pyTests, "assert self.limit == 3", "assert self.limit >= 3", 1), false,
			"run " + f + "::TestC::test_d; ids " + f + "::TestC::test_d (its code changed); dropped "},
		{"a new test", pyTests + "\n\ndef test_e():\n    assert True\n", false, "run ; ids " + f + "::test_e (new test); dropped "},
		{"a gone test", strings.Replace(pyTests, "def test_a(rate):\n    assert rate == 0.9\n\n\n", "", 1), false, "run ; ids ; dropped " + f + "::test_a"},
		{"a comment and blank lines", strings.Replace(pyTests, "def test_a(rate):\n", "# the rate\ndef test_a(rate):\n\n", 1), false, "run ; ids ; dropped "},
		{"a fixture", strings.Replace(pyTests, "return 0.9", "return 0.8", 1), false, "whole"},
		{"an import", "import os\n" + pyTests, false, "whole"},
		{"a class attribute", strings.Replace(pyTests, "limit = 3", "limit = 4", 1), false, "whole"},
		{"line-sensitive: a comment counts", strings.Replace(pyTests, "    assert rate == 0.9\n", "    # same\n    assert rate == 0.9\n", 1), true,
			"run " + f + "::test_a; ids " + f + "::test_a (its code changed); dropped "},
	})
	t.Run("an unmappable id", func(t *testing.T) {
		tk, _ := tokenRepo(t, map[string]string{f: pyTests}, map[string]string{f: strings.Replace(pyTests, "rate == 0.9", "rate == 0.90", 1)})
		v := tk.testsOf(f, false, append(tests, storedTest(f, nil, "test_generated", "test_generated")), "")
		if v.whole == "" || !strings.Contains(v.whole, "cannot be mapped") {
			t.Fatalf("a test the tree does not hold runs the file whole: %+v", v)
		}
	})
}

const goTests = `package p

import "testing"

func helper() int { return 1 }

func TestA(t *testing.T) {
	t.Run("sub", func(t *testing.T) {
		if helper() != 1 {
			t.Fail()
		}
	})
}

func TestB(t *testing.T) {
	if helper() != 1 {
		t.Fail()
	}
}
`

func TestGoTestsRunOneByOneAndSubtestsWithTheirParent(t *testing.T) {
	const f, pkg = "p/p_test.go", "example.com/p"
	tests := []store.Test{
		{Key: pkg + "::TestA", Locator: pkg, File: f, Name: "TestA", Base: pkg + "::TestA", Parent: true},
		{Key: pkg + "::TestA/sub", Locator: pkg, File: f, Name: "TestA/sub", Base: pkg + "::TestA"},
		{Key: pkg + "::TestB", Locator: pkg, File: f, Name: "TestB", Base: pkg + "::TestB"}}
	checkPerTest(t, f, goTests, tests, "", []perTestCase{
		{"a subtest's body", strings.Replace(goTests, "t.Fail()\n\t\t}\n\t})", "t.FailNow()\n\t\t}\n\t})", 1), false,
			"run " + pkg + "::TestA, " + pkg + "::TestA/sub; ids " + pkg + "::TestA (its code changed); dropped "},
		{"a comment", strings.Replace(goTests, "func TestB", "// TestB checks the helper.\nfunc TestB", 1), false, "run ; ids ; dropped "},
		{"a helper", strings.Replace(goTests, "return 1 }", "return 2 }", 1), false, "whole"},
		{"TestMain is the package's setup", goTests + "\nfunc TestMain(m *testing.M) { m.Run() }\n", false, "whole"},
		{"a new test", goTests + "\nfunc TestC(t *testing.T) {}\n", false, "run ; ids " + pkg + "::TestC (new test); dropped "},
	})
}

const jsTests = `import { describe, it, beforeEach, expect } from "vitest";

describe("cart", () => {
  let n = 0;
  beforeEach(() => {
    n = 1;
  });

  it("adds", () => {
    expect(n).toBe(1);
  });

  it("drops", () => {
    expect(n - 1).toBe(0);
  });
});

it("stands alone", () => {
  expect(1).toBe(1);
});
`

func TestJSTestsRunOneByOneAndADescribesHooksRerunIt(t *testing.T) {
	const f = "test/cart.test.ts"
	tests := []store.Test{storedTest(f, []string{"cart"}, "adds", "adds"), storedTest(f, []string{"cart"}, "drops", "drops"),
		storedTest(f, nil, "stands alone", "stands alone")}
	cart := func(name string) string { return f + "::cart::" + name }
	checkPerTest(t, f, jsTests, tests, "", []perTestCase{
		{"an it's body", strings.Replace(jsTests, "expect(1).toBe(1);", "expect(1).toEqual(1);", 1), false,
			"run " + f + "::stands alone; ids " + f + "::stands alone (its code changed); dropped "},
		{"a beforeEach reruns its describe", strings.Replace(jsTests, "n = 1;", "n = 2 - 1;", 1), false,
			"run " + cart("adds") + ", " + cart("drops") + "; ids " + cart("adds") + " (its describe's hooks changed (cart)), " +
				cart("drops") + " (its describe's hooks changed (cart)); dropped "},
		{"a title", strings.Replace(jsTests, `it("drops"`, `it("removes"`, 1), false,
			"run ; ids " + cart("removes") + " (new test); dropped " + cart("drops")},
		{"layout", strings.Replace(jsTests, "  it(\"adds\", () => {\n    expect(n).toBe(1);\n  });", "  // adds one\n  it(\"adds\", () => { expect(n).toBe(1); });", 1), false,
			"run ; ids ; dropped "},
		{"an import", strings.Replace(jsTests, "expect }", "expect, vi }", 1), false, "whole"},
	})
}

const rustTests = `use crate::calc;

fn helper() -> u32 {
    2
}

#[test]
fn adds() {
    assert_eq!(calc::add(1, 1), helper());
}

mod more {
    #[test]
    #[should_panic]
    fn panics() {
        panic!("no");
    }
}
`

func TestRustTestFunctionsRunOneByOne(t *testing.T) {
	const f = "tests/calc.rs"
	tests := []store.Test{{Key: f + "::adds", Locator: f, File: f, Name: "adds", Base: f + "::adds"},
		{Key: f + "::more::panics", Locator: f, File: f, Name: "more::panics", Base: f + "::more::panics"}}
	checkPerTest(t, f, rustTests, tests, "", []perTestCase{
		{"a test in a mod", strings.Replace(rustTests, `panic!("no")`, `panic!("never")`, 1), false,
			"run " + f + "::more::panics; ids " + f + "::more::panics (its code changed); dropped "},
		{"its attributes are its own", strings.Replace(rustTests, "    #[should_panic]\n", "", 1), false,
			"run " + f + "::more::panics; ids " + f + "::more::panics (its code changed); dropped "},
		{"a helper", strings.Replace(rustTests, "    2\n", "    3\n", 1), false, "whole"},
		{"a comment", strings.Replace(rustTests, "#[test]\nfn adds", "/// Adds.\n#[test]\nfn adds", 1), false, "run ; ids ; dropped "},
	})
	t.Run("unit tests in a source file", func(t *testing.T) {
		const src = "pub fn add(a: u32, b: u32) -> u32 {\n    a + b\n}\n\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn adds() {\n        assert_eq!(super::add(1, 1), 2);\n    }\n}\n"
		tk, _ := tokenRepo(t, map[string]string{"src/calc.rs": src}, map[string]string{"src/calc.rs": strings.Replace(src, "1, 1), 2", "2, 2), 4", 1)})
		unit := store.Test{Key: "crate::calc::tests::adds", Locator: "crate", Name: "calc::tests::adds", Base: "crate::calc::tests::adds"}
		if got := verdict(tk.testsOf("src/calc.rs", false, []store.Test{unit}, "calc::")); got != "run crate::calc::tests::adds; ids crate::calc::tests::adds (its code changed); dropped " {
			t.Fatalf("got %s", got)
		}
	})
}

const javaTests = `package shop;

import org.junit.jupiter.api.*;

class PriceTest {
    private int rate;

    @BeforeEach
    void setUp() {
        rate = 9;
    }

    @Test
    void vipRate() {
        Assertions.assertEquals(9, rate);
    }

    @Test
    void nothing() {
        Assertions.assertEquals(0, 0);
    }
}
`

func TestJavaTestMethodsRunOneByOne(t *testing.T) {
	const f = "src/test/java/shop/PriceTest.java"
	tests := []store.Test{storedTest(f, []string{"PriceTest"}, "vipRate", "vipRate"), storedTest(f, []string{"PriceTest"}, "nothing", "nothing")}
	checkPerTest(t, f, javaTests, tests, "", []perTestCase{
		{"a test method", strings.Replace(javaTests, "assertEquals(0, 0)", "assertEquals(1, 1)", 1), false,
			"run " + f + "::PriceTest::nothing; ids " + f + "::PriceTest::nothing (its code changed); dropped "},
		{"a @BeforeEach", strings.Replace(javaTests, "rate = 9;", "rate = 10 - 1;", 1), false, "whole"},
		{"a javadoc", strings.Replace(javaTests, "    @Test\n    void nothing", "    /** Nothing is zero. */\n    @Test\n    void nothing", 1), false, "run ; ids ; dropped "},
	})
}

func TestPerTestNeedsAChangedFileOfItsOwnPath(t *testing.T) {
	tk, _ := tokenRepo(t, map[string]string{"tests/test_x.py": pyTests}, map[string]string{"tests/test_y.py": "def test_y():\n    pass\n"})
	if v := tk.testsOf("tests/test_y.py", false, nil, ""); v.whole == "" {
		t.Fatal("a new file runs whole")
	}
	tk, _ = tokenRepo(t, map[string]string{"tests/test_x.py": pyTests}, map[string]string{"tests/test_x.py": pyTests + "def broken(:\n"})
	if v := tk.testsOf("tests/test_x.py", false, []store.Test{storedTest("tests/test_x.py", nil, "test_a", "test_a")}, ""); !reflect.DeepEqual(v.run, map[string]string(nil)) || v.whole == "" {
		t.Fatalf("a file that does not parse runs whole: %+v", v)
	}
}
