package dry

import (
	"regexp"
	"strings"

	"github.com/coderefinery-dev/coderefinery/internal/discover"
	"github.com/coderefinery-dev/coderefinery/internal/lang"
	"github.com/coderefinery-dev/coderefinery/internal/syntax"
	"github.com/coderefinery-dev/coderefinery/internal/testcode"
)

// Test files too (refine --only dups, docs/design-tests.md §7): the selection walk keeps test
// directories and test files. Pairing and threshold are dryer's; test
// spans just appear as path:start-end.

func hasLanguage(path string) bool { return LanguageOf(path) != "" }

func iterWithTests(roots []string) []string { return discover.IterFilesWith(roots, hasLanguage, true) }

// TestCandidates is Candidates restricted to what the language's test
// runner discovers as a test: helpers in a test file (ripgrep's
// tests/json.rs `unwrap_*` accessors) are not tests, and a Jest/Vitest
// case is the callback passed to it()/test(), which Candidates never
// picks. The rules, per language:
//
//   - Go: TestX, FuzzX, ExampleX functions and methods (testify suites);
//   - Python: pytest's default python_functions, a def named test*;
//   - Java: a method annotated @Test, @ParameterizedTest, @RepeatedTest,
//     @TestFactory, @TestTemplate, @Property or @Theory, or a JUnit 3
//     test* method;
//   - Rust: a fn with a #[test], #[<crate>::test], #[rstest],
//     #[test_case(..)] or #[quickcheck] attribute, unit tests in
//     `mod tests` included;
//   - TypeScript/JavaScript: the function passed to it(), test() or
//     specify() (.only, .each(..), .concurrent too; skip, todo, xit and
//     xtest are disabled, not tests);
//   - Clojure: deftest and defspec forms.
func TestCandidates(language, text, path string) ([]Candidate, string, error) {
	if language == "clojure" {
		forms, warning := ReadClojure(text)
		var out []Candidate
		for _, f := range forms {
			if IsCandidateForm(f) && cljTestForm(f) {
				out = append(out, Candidate{StartLine: f.Line, EndLine: MaxLine(f), Norm: NormalizeClojure(f)})
			}
		}
		return out, warning, nil
	}
	pick, ok := testPickers[language]
	if !ok {
		return nil, "", nil
	}
	tree, err := lang.ParseText(grammarOf(language, path), text)
	if err != nil {
		return nil, "", err
	}
	var cands []Candidate
	for _, n := range pick(tree.Source, tree.Root) {
		if v := Normalize(n, tree.Source); v != nil {
			cands = append(cands, Candidate{StartLine: n.StartLine(), EndLine: n.EndLine(), Norm: v})
		}
	}
	return cands, "", nil
}

// ScanTests is ScanFiles over the test functions and cases of the files
// (TestCandidates).
func ScanTests(files []string, root string, minLines, minNodes int) ([]Entry, []string, error) {
	entries, warnings, ambiguous, err := scanFiles(files, root, minLines, minNodes, nil, TestCandidates)
	if err != nil || len(ambiguous) == 0 {
		return entries, warnings, err
	}
	entries, warnings, _, err = scanFiles(files, root, minLines, minNodes, ambiguous, TestCandidates)
	return entries, warnings, err
}

var testPickers = map[string]func([]byte, *syntax.Node) []*syntax.Node{
	"go":         filterNodes(goNodes, goTest),
	"python":     filterNodes(pythonNodes, pythonTest),
	"java":       filterNodes(javaNodes, testcode.JavaTest),
	"rust":       rustTestNodes,
	"typescript": jsTestNodes,
}

func filterNodes(pick func([]byte, *syntax.Node) []*syntax.Node, keep func([]byte, *syntax.Node) bool) func([]byte, *syntax.Node) []*syntax.Node {
	return func(src []byte, root *syntax.Node) []*syntax.Node {
		var out []*syntax.Node
		for _, n := range pick(src, root) {
			if keep(src, n) {
				out = append(out, n)
			}
		}
		return out
	}
}

func nameOf(src []byte, n *syntax.Node) string {
	if id := n.ChildByFieldName("name"); id != nil {
		return id.Text(src)
	}
	return ""
}

func goTest(src []byte, n *syntax.Node) bool { return testcode.GoTestName.MatchString(nameOf(src, n)) }

func pythonTest(src []byte, n *syntax.Node) bool { return strings.HasPrefix(nameOf(src, n), "test") }

var rustTestAttribute = regexp.MustCompile(`^#\[\s*((\w+::)*test|rstest|test_case|quickcheck)\b`)

// rustTestNodes: every fn item with a body (not one inside a block) that a
// test attribute marks; the attributes are the item's preceding siblings.
func rustTestNodes(src []byte, root *syntax.Node) []*syntax.Node {
	return descendantsWhere(root, func(n *syntax.Node) *syntax.Node {
		if n.Type != "function_item" || !n.HasChildOfType("block") || n.Parent == nil || n.Parent.Type == "block" {
			return nil
		}
		at := -1
		for i, c := range n.Parent.Children {
			if c == n {
				at = i
			}
		}
		for i := at - 1; i >= 0; i-- {
			c := n.Parent.Children[i]
			if c.Type == "line_comment" || c.Type == "block_comment" {
				continue
			}
			if c.Type != "attribute_item" {
				break
			}
			if rustTestAttribute.MatchString(c.Text(src)) {
				return n
			}
		}
		return nil
	})
}

// jsTestNodes: the function argument of a test call, outside other test
// cases.
func jsTestNodes(src []byte, root *syntax.Node) []*syntax.Node {
	var out []*syntax.Node
	var walk func(n *syntax.Node)
	walk = func(n *syntax.Node) {
		if n.Type == "call_expression" && testcode.JSTestCall(src, n.ChildByFieldName("function")) {
			if args := n.ChildByFieldName("arguments"); args != nil {
				named := args.NamedChildren()
				if len(named) > 0 {
					if last := named[len(named)-1]; last.Type == "arrow_function" || last.Type == "function_expression" || last.Type == "function" {
						out = append(out, last)
						return
					}
				}
			}
		}
		for _, c := range n.Children {
			walk(c)
		}
	}
	walk(root)
	return out
}

func cljTestForm(f *Form) bool {
	h := f.Items[0]
	if h.Kind != FormSym {
		return false
	}
	name := h.Name[strings.LastIndex(h.Name, "/")+1:]
	return name == "deftest" || name == "defspec"
}

// TestTitles names the test cases a TypeScript/JavaScript test file holds,
// whose functions are anonymous: per TestCandidates span (start and end
// line), the titles of the enclosing describe()/context()/suite() blocks
// and the case's own title, outermost first. Other languages name their
// tests by their functions (nil).
func TestTitles(language, text, path string) map[[2]int][]string {
	if language != "typescript" {
		return nil
	}
	tree, err := lang.ParseText(grammarOf(language, path), text)
	if err != nil {
		return nil
	}
	src := tree.Source
	out := map[[2]int][]string{}
	for _, fn := range jsTestNodes(src, tree.Root) {
		var titles []string
		for p := fn.Parent; p != nil; p = p.Parent {
			if p.Type != "call_expression" {
				continue
			}
			args := p.ChildByFieldName("arguments")
			if args == nil || len(args.NamedChildren()) == 0 {
				continue
			}
			title, ok := testcode.JSTitle(src, args.NamedChildren()[0])
			if !ok || p != fn.Parent.Parent && !testcode.JSSuiteCall(src, p.ChildByFieldName("function")) {
				continue
			}
			titles = append([]string{title}, titles...)
		}
		if len(titles) > 0 {
			out[[2]int{fn.StartLine(), fn.EndLine()}] = titles
		}
	}
	return out
}
