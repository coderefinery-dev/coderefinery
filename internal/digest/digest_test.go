package digest

import (
	"strings"
	"testing"
)

// whole is the token digest of a whole file's text.
func whole(t *testing.T, path, text string) string {
	t.Helper()
	f := Parse(path, text)
	if !f.Tokens() {
		t.Fatalf("%s: no token stream for %q", path, text)
	}
	return f.Digest(Lines(1, strings.Count(text, "\n")+1))
}

type digestCase struct {
	name, path, base, head string
	same                   bool
}

func TestTokenDigestsIgnoreCommentsAndLayoutButNotCode(t *testing.T) {
	cases := []digestCase{
		{"go comment", "a.go", "package a\n\nfunc F(x int) int {\n\treturn x + 1\n}\n", "package a\n\n// F adds one.\nfunc F(x int) int {\n\t// one more\n\treturn x + 1 /* inline */\n}\n", true},
		{"go whitespace and blank lines", "a.go", "package a\n\nfunc F(x int) int {\n\treturn x + 1\n}\n", "package a\n\n\nfunc F(x int)   int {\n\n\treturn x+1\n}\n", true},
		{"go operator", "a.go", "package a\n\nfunc F(x int) int {\n\treturn x + 1\n}\n", "package a\n\nfunc F(x int) int {\n\treturn x - 1\n}\n", false},
		{"go token boundary", "a.go", "package a\n\nfunc F() { a := b; _ = a }\n", "package a\n\nfunc F() { ab := b; _ = ab }\n", false},
		{"go newline ends a statement", "a.go", "package a\n\nfunc F() int {\n\tx := 1\n\ty := 2\n\treturn x + y\n}\n", "package a\n\nfunc F() int {\n\tx := 1; y := 2\n\treturn x + y\n}\n", false},
		{"go string content", "a.go", "package a\n\nvar s = \"a b\"\n", "package a\n\nvar s = \"a  b\"\n", false},
		{"go raw string", "a.go", "package a\n\nvar s = `x\ny`\n", "package a\n\nvar s = `x\n y`\n", false},
		{"python comment and blank lines", "a.py", "def f(x):\n    return x + 1\n", "def f(x):\n    # add one\n\n    return x + 1  # inline\n", true},
		{"python dedent moves a statement out of a block", "a.py", "def f(x):\n    if x:\n        a()\n        b()\n", "def f(x):\n    if x:\n        a()\n    b()\n", false},
		{"python docstring content", "a.py", "def f():\n    \"\"\"One.\"\"\"\n    return 1\n", "def f():\n    \"\"\"Two.\"\"\"\n    return 1\n", false},
		{"python string escape", "a.py", "s = 'a\\tb'\n", "s = 'a\\nb'\n", false},
		{"python identifier", "a.py", "def f(x):\n    return x\n", "def f(y):\n    return y\n", false},
		{"python token boundary", "a.py", "x = not a\n", "x = nota\n", false},
		{"js comment and layout", "a.js", "function f(a) {\n  return a ? 1 : 2;\n}\n", "/** doc */\nfunction f(a) {\n  // why\n  return a\n    ? 1\n    : 2;\n}\n", true},
		{"js asi", "a.js", "function f(a) {\n  return a;\n}\n", "function f(a) {\n  return\n  a;\n}\n", false},
		{"js template literal", "a.js", "const s = `x ${a} y`;\n", "const s = `x ${a}  y`;\n", false},
		{"ts types count", "a.ts", "export function f(a: number): number { return a; }\n", "export function f(a: string): number { return a; }\n", false},
		{"java comment", "A.java", "class A {\n  int f() { return 1; }\n}\n", "class A {\n  /** one */\n  int f() {\n    return 1; // one\n  }\n}\n", true},
		{"rust comment", "a.rs", "fn f() -> u32 {\n    1\n}\n", "/// one\nfn f() -> u32 {\n    // one\n    1\n}\n", true},
		{"rust literal", "a.rs", "fn f() -> u32 {\n    1\n}\n", "fn f() -> u32 {\n    2\n}\n", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			base, head := whole(t, c.path, c.base), whole(t, c.path, c.head)
			if got := base == head; got != c.same {
				t.Fatalf("same = %v, want %v\nbase %q\nhead %q", got, c.same, c.base, c.head)
			}
			if !IsToken(base) || !IsToken(head) {
				t.Fatalf("smoke: not token digests: %s %s", base, head)
			}
			if c.same && Parse(c.path, c.base).LineDigest(1, 99) == Parse(c.path, c.head).LineDigest(1, 99) {
				t.Fatal("smoke: the line digests of these must differ")
			}
		})
	}
}

func TestAFunctionsDigestIgnoresLinesThatMoved(t *testing.T) {
	base := Parse("a.go", "package a\n\nfunc F() int {\n\treturn 1\n}\n\nfunc G() int {\n\treturn 2\n}\n")
	head := Parse("a.go", "package a\n\n// F is one.\n// It stays one.\nfunc F() int {\n\treturn 1\n}\n\nfunc G() int {\n\treturn 3\n}\n")
	if b, h := base.Digest(Lines(3, 5)), head.Digest(Lines(5, 7)); b != h {
		t.Errorf("F moved by two lines: %s != %s", b, h)
	}
	if b, h := base.Digest(Lines(7, 9)), head.Digest(Lines(9, 11)); b == h {
		t.Error("G changed: the digests must differ")
	}
	if base.Digest(Lines(3, 5)) == base.Digest(Lines(7, 9)) {
		t.Error("smoke: F and G differ")
	}
}

func TestByteSpansNarrowAFunctionOnASharedLine(t *testing.T) {
	src := "const a = () => 1; const b = () => 2;\n"
	f := Parse("a.js", src)
	a := Span{StartLine: 1, EndLine: 1, StartByte: strings.Index(src, "()"), EndByte: strings.Index(src, ";")}
	b := Span{StartLine: 1, EndLine: 1, StartByte: strings.LastIndex(src, "()"), EndByte: strings.LastIndex(src, ";")}
	if f.Digest(a) == f.Digest(b) || f.Digest(a) == f.Digest(Lines(1, 1)) {
		t.Fatal("byte spans: each arrow has its own digest")
	}
	edited := "const a = () => 1; const b = () => 3;\n"
	if Parse("a.js", edited).Digest(a) != f.Digest(a) {
		t.Fatal("editing b keeps a's digest")
	}
}

func TestLanguagesWithoutAParserFallBackToLineDigests(t *testing.T) {
	clj := Parse("a.clj", "(defn f [x]\n  (inc x))\n")
	if clj.Tokens() || IsToken(clj.Digest(Lines(1, 2))) {
		t.Fatal("clojure has no token stream: line digest")
	}
	if clj.Digest(Lines(1, 2)) != LineDigest([]string{"(defn f [x]", "  (inc x))"}, 1, 2) {
		t.Fatal("the fallback is the line digest of earlier versions")
	}
	broken := Parse("a.go", "package a\n\nfunc F( {\n")
	if broken.Tokens() {
		t.Fatal("a file with a parse error has no token stream")
	}
	if !Parse("a.go", "package a\n").Tokens() {
		t.Fatal("smoke: a clean go file has one")
	}
}

func TestSameComparesAStoredDigestWithTheHeadsOfItsKind(t *testing.T) {
	f := Parse("a.py", "def f():\n    return 1\n")
	token, line := f.Digest(Lines(1, 2)), f.LineDigest(1, 2)
	switch {
	case !Same(token, token, line), !Same(line, token, line):
		t.Fatal("a stored digest of either kind matches the head's of its kind")
	case Same(line, line+"x", token), Same(token, "t1:other", token):
		t.Fatal("a different digest does not")
	}
	if Combine([]string{token, token}) == Combine([]string{line, line}) || !IsToken(Combine([]string{token})) || IsToken(Combine([]string{line})) {
		t.Fatal("Combine keeps the kind of its parts")
	}
}

func TestLineEventsAreTheRightStrippedRows(t *testing.T) {
	f := Parse("a.py", "a = 1  \n\nb = 2\n")
	ev := f.LineEvents()
	var texts []string
	for _, e := range ev {
		texts = append(texts, e.Text)
	}
	if strings.Join(texts, "|") != "a = 1||b = 2|" {
		t.Fatalf("rows %q", texts)
	}
	if f.Line(ev[2].Start) != 3 || f.Column(ev[2].Start+2) != 2 {
		t.Fatal("rows sit at their lines")
	}
}
