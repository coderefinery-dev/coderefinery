package testcode

// The tests of a test file and the groups they are declared in, read from
// its syntax tree: what per-test change selection (internal/impact) maps
// stored test ids onto, and what refine's duplicated tests (internal/dry)
// pick as test cases. The rules, per language:
//
//   - Go: TestX, FuzzX and ExampleX functions but TestMain, the package's
//     setup (a subtest is its top function's);
//   - Python: pytest's default python_functions, a def named test*, at the
//     top or in a class (a group) named Test*;
//   - Java: a method annotated @Test, @ParameterizedTest, @RepeatedTest,
//     @TestFactory, @TestTemplate, @Property or @Theory, or a JUnit 3
//     test* method, in its class (a group);
//   - Rust: a fn with a test attribute (#[test], #[tokio::test], #[rstest],
//     #[test_case(..)], #[quickcheck]), in its mods (groups);
//   - TypeScript/JavaScript: an it(), test() or specify() call (.only,
//     .each(..), .concurrent too; skip and todo are not tests) with a
//     literal title, in its describe()/context()/suite() calls (groups).

import (
	"regexp"
	"strings"

	"github.com/coderefinery-dev/coderefinery/internal/syntax"
)

// Kind is what a Scope is.
type Kind uint8

const (
	File Kind = iota
	Group
	Test
)

// Scope is a test file, a group of tests or a test, with its byte span.
// Suite is the names of the enclosing groups, outermost first; Name the
// group's or test's own name ("" when it is not a literal: such a test
// cannot be named). Rerun marks a group whose own code (hooks: a
// describe's beforeEach) is the setup of its tests alone: a change to it
// reruns them; a change to any other group's own code (a class's fields
// and fixtures, a mod's helpers) reruns the whole file.
type Scope struct {
	Kind       Kind
	Suite      []string
	Name       string
	Start, End int
	Rerun      bool
	Children   []*Scope
}

// Tests is the scope tree of a test file in a grammar's tree (nil when the
// grammar has no test rules).
func Tests(grammar string, root *syntax.Node, src []byte) *Scope {
	walk, ok := scopeWalkers[grammar]
	if !ok {
		return nil
	}
	file := &Scope{Kind: File, Start: root.StartByte, End: root.EndByte}
	walk(src, root, file)
	return file
}

var scopeWalkers = map[string]func([]byte, *syntax.Node, *Scope){
	"go":         goScopes,
	"python":     pythonScopes,
	"java":       javaScopes,
	"rust":       rustScopes,
	"typescript": jsScopes,
	"tsx":        jsScopes,
	"javascript": jsScopes,
}

// add appends a child scope of s over node n (from its first byte, or
// from start when it is not negative).
func (s *Scope) add(kind Kind, name string, n *syntax.Node, start int) *Scope {
	suite := append([]string(nil), s.Suite...)
	if s.Kind == Group {
		suite = append(suite, s.Name)
	}
	if start < 0 {
		start = n.StartByte
	}
	c := &Scope{Kind: kind, Suite: suite, Name: name, Start: start, End: n.EndByte}
	s.Children = append(s.Children, c)
	return c
}

func nameOf(src []byte, n *syntax.Node) string {
	if id := n.ChildByFieldName("name"); id != nil {
		return id.Text(src)
	}
	return ""
}

// GoTestName is a go test function's name: TestX, FuzzX, ExampleX.
var GoTestName = regexp.MustCompile(`^(Test|Fuzz|Example)($|[^\p{Ll}])`)

func goScopes(src []byte, root *syntax.Node, file *Scope) {
	for _, n := range root.Children {
		if name := nameOf(src, n); n.Type == "function_declaration" && n.HasChildOfType("block") && GoTestName.MatchString(name) && name != "TestMain" {
			file.add(Test, name, n, -1)
		}
	}
}

func pythonScopes(src []byte, root *syntax.Node, file *Scope) {
	var walk func(list *syntax.Node, in *Scope)
	walk = func(list *syntax.Node, in *Scope) {
		for _, n := range list.Children {
			def := n
			if n.Type == "decorated_definition" {
				def = n.ChildByFieldName("definition")
			}
			if def == nil {
				continue
			}
			name := nameOf(src, def)
			switch {
			case def.Type == "function_definition" && strings.HasPrefix(name, "test"):
				in.add(Test, name, n, -1)
			case def.Type == "class_definition" && strings.HasPrefix(name, "Test"):
				if body := def.ChildByFieldName("body"); body != nil {
					walk(body, in.add(Group, name, n, -1))
				}
			}
		}
	}
	walk(root, file)
}

var javaTestAnnotation = regexp.MustCompile(`^@(\w+\.)*(Test|ParameterizedTest|RepeatedTest|TestFactory|TestTemplate|Property|Theory)\b`)

// JavaTest reports whether a method declaration is a test: annotated as
// one, or a JUnit 3 test* method.
func JavaTest(src []byte, n *syntax.Node) bool {
	if strings.HasPrefix(nameOf(src, n), "test") {
		return true
	}
	if mods := n.ChildOfType("modifiers"); mods != nil {
		for _, m := range mods.NamedChildren() {
			if javaTestAnnotation.MatchString(m.Text(src)) {
				return true
			}
		}
	}
	return false
}

func javaScopes(src []byte, root *syntax.Node, file *Scope) {
	var walk func(n *syntax.Node, in *Scope)
	walk = func(n *syntax.Node, in *Scope) {
		for _, c := range n.Children {
			switch c.Type {
			case "class_declaration", "enum_declaration", "record_declaration":
				if body := c.ChildByFieldName("body"); body != nil {
					walk(body, in.add(Group, nameOf(src, c), c, -1))
				}
			case "method_declaration":
				if in.Kind == Group && c.HasChildOfType("block") && JavaTest(src, c) {
					in.add(Test, nameOf(src, c), c, -1)
				}
			}
		}
	}
	walk(root, file)
}

func rustScopes(src []byte, root *syntax.Node, file *Scope) {
	var walk func(list *syntax.Node, in *Scope)
	walk = func(list *syntax.Node, in *Scope) {
		first := -1 // the first attribute of the item to come
		for _, n := range list.Children {
			switch {
			case n.Type == "attribute_item":
				if first < 0 {
					first = n.StartByte
				}
				continue
			case syntax.Skipped(n):
				continue
			case n.Type == "mod_item":
				if body := n.ChildByFieldName("body"); body != nil {
					walk(body, in.add(Group, nameOf(src, n), n, first))
				}
			case n.Type == "function_item" && n.HasChildOfType("block") && rustTestFn(n, src):
				in.add(Test, nameOf(src, n), n, first)
			}
			first = -1
		}
	}
	walk(root, file)
}

// rustTestFn reports whether a fn item's attributes (its preceding
// siblings) hold a test attribute.
func rustTestFn(fn *syntax.Node, src []byte) bool {
	for p := fn.PrevSibling(); p != nil; p = p.PrevSibling() {
		if syntax.Skipped(p) {
			continue
		}
		if p.Type != "attribute_item" {
			return false
		}
		if attr := p.ChildOfType("attribute"); attr != nil && attr.ChildCount() > 0 && rustTestAttribute.MatchString(attr.Children[0].Text(src)) {
			return true
		}
	}
	return false
}

func jsScopes(src []byte, root *syntax.Node, file *Scope) {
	var walk func(n *syntax.Node, in *Scope)
	walk = func(n *syntax.Node, in *Scope) {
		if n.Type == "call_expression" {
			callee, args := n.ChildByFieldName("function"), n.ChildByFieldName("arguments")
			var title string
			titled := false
			if args != nil && len(args.NamedChildren()) > 0 {
				title, titled = JSTitle(src, args.NamedChildren()[0])
			}
			if !titled {
				title = ""
			}
			switch {
			case JSTestCall(src, callee):
				in.add(Test, title, n, -1)
				return
			case JSSuiteCall(src, callee):
				g := in.add(Group, title, n, -1)
				g.Rerun = true
				for _, c := range n.Children {
					walk(c, g)
				}
				return
			}
		}
		for _, c := range n.Children {
			walk(c, in)
		}
	}
	walk(root, file)
}

// JSTestCall: the callee is it/test/specify, possibly through members and
// calls (test.each(table), it.only, test.concurrent), none of them skip or
// todo.
func JSTestCall(src []byte, callee *syntax.Node) bool {
	for callee != nil {
		switch callee.Type {
		case "identifier":
			switch callee.Text(src) {
			case "it", "test", "specify":
				return true
			}
			return false
		case "member_expression":
			if p := callee.ChildByFieldName("property"); p != nil {
				switch p.Text(src) {
				case "skip", "todo":
					return false
				}
			}
			callee = callee.ChildByFieldName("object")
		case "call_expression":
			callee = callee.ChildByFieldName("function")
		default:
			return false
		}
	}
	return false
}

// JSSuiteCall: describe/context/suite, through members and calls (describe.each(t)).
func JSSuiteCall(src []byte, callee *syntax.Node) bool {
	for callee != nil {
		switch callee.Type {
		case "identifier":
			switch callee.Text(src) {
			case "describe", "context", "suite":
				return true
			}
			return false
		case "member_expression":
			callee = callee.ChildByFieldName("object")
		case "call_expression":
			callee = callee.ChildByFieldName("function")
		default:
			return false
		}
	}
	return false
}

// JSTitle is a test or suite call's title: the text of a string or
// template literal, quotes left out (ok false for anything else).
func JSTitle(src []byte, n *syntax.Node) (string, bool) {
	switch n.Type {
	case "string", "template_string":
		t := n.Text(src)
		return t[1 : len(t)-1], len(t) >= 2
	}
	return "", false
}
