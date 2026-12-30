package syntax_test

import (
	"strings"
	"testing"

	"github.com/coderefinery-dev/coderefinery/internal/lang"
	"github.com/coderefinery-dev/coderefinery/internal/syntax"
)

func TestTokensSkipCommentsAndPlaceNodesAtTheirTokens(t *testing.T) {
	src := "package a\n\n// F adds.\nfunc F(x int) int {\n\treturn x + 1 // one\n}\n"
	tree, err := lang.ParseText("go", src)
	if err != nil {
		t.Fatal(err)
	}
	events := syntax.Tokens(tree.Root, tree.Source)
	var texts []string
	last := -1
	for _, e := range events {
		if e.Kind == syntax.Token {
			texts = append(texts, e.Text)
		}
		if e.Pos() < last {
			t.Fatalf("positions never decrease: %+v after %d", e, last)
		}
		last = e.Pos()
		if e.Type == "source_file" {
			t.Fatal("the root's own events are left out")
		}
	}
	if got := strings.Join(texts, " "); got != "package a func F ( x int ) int { return x + 1 }" {
		t.Fatalf("tokens %q", got)
	}
	// F's events: its Open sits at `func`, after the comment
	fn := strings.Index(src, "func")
	i, j := 0, len(events)
	own := syntax.Inside(events, i, j, fn, len(src))
	if first := events[own[0]]; first.Kind != syntax.Open || first.Type != "function_declaration" || first.Pos() != fn {
		t.Fatalf("first own event %+v", first)
	}
	for _, k := range own {
		if events[k].Type == "package_clause" {
			t.Fatal("the package clause lies outside F")
		}
	}
}
