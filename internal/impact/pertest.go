package impact

// Per-test selection in a changed test file (docs/design-cli.md §4.4): a
// test runs when its own code changed (its token digest: comments and
// layout never count), when it is new, or when the code of a describe()
// enclosing it changed (its hooks are the test's setup); the base tests
// of the file whose code is gone are dropped; every other test of the
// file carries. The whole file runs instead when anything else in it
// changed (imports, fixtures, helpers, module-level code, a class's or
// a mod's own code: Go's TestMain, pytest fixtures, setup and teardown,
// Rust's mod attributes), when a stored test cannot be mapped onto its
// function in the tree (a generated name, a renamed file), or when the
// file has no per-test rules or does not parse. A line-sensitive test
// file (impact.line-sensitive) is judged by its lines instead of its
// tokens.

import (
	"fmt"
	"strings"

	"github.com/coderefinery-dev/coderefinery/internal/digest"
	"github.com/coderefinery-dev/coderefinery/internal/lang"
	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/syntax"
	"github.com/coderefinery-dev/coderefinery/internal/testcode"
)

// testVerdict is what of one changed test file runs.
type testVerdict struct {
	whole   string            // why the whole file runs ("" per test)
	run     map[string]string // base test key -> why it runs
	units   []Pick            // the ids of the changed and new tests' functions, so their every case runs
	dropped []string          // base tests whose code is gone
}

// scoped is a scope of one version with its own stream and identity.
type scoped struct {
	*testcode.Scope
	key    string // kind, suite, name and rank among equal siblings
	own    []syntax.Event
	parent *scoped
	kids   []*scoped
}

// path is a test's or a group's suite and name, "::"-joined.
func (s *scoped) path() string {
	return strings.Join(append(append([]string(nil), s.Suite...), s.Name), "::")
}

// scopes reads a version's scope tree with each scope's own stream: its
// events minus its children's (lines when byLines).
func scopes(f *digest.File, p string, byLines bool) *scoped {
	tree := f.Tree()
	if tree == nil {
		return nil
	}
	root := testcode.Tests(lang.GrammarFor(p), tree.Root, tree.Source)
	if root == nil {
		return nil
	}
	events := f.Events()
	if byLines {
		events = f.LineEvents()
	}
	span := func(s *testcode.Scope) (int, int) {
		if !byLines {
			return s.Start, s.End
		}
		return f.Offset(f.Line(s.Start)), f.Offset(f.Line(max(s.Start, s.End-1)) + 1)
	}
	inside := func(s *testcode.Scope) []int {
		lo, hi := span(s)
		i, j := digest.Within(events, lo, hi)
		return syntax.Inside(events, i, j, lo, hi)
	}
	var build func(s *testcode.Scope, parent *scoped) *scoped
	build = func(s *testcode.Scope, parent *scoped) *scoped {
		out := &scoped{Scope: s, parent: parent}
		taken := map[int]bool{}
		seen := map[string]int{}
		for _, c := range s.Children {
			for _, e := range inside(c) {
				taken[e] = true
			}
			kid := build(c, out)
			id := fmt.Sprintf("%d\x00%s", c.Kind, kid.path())
			kid.key = fmt.Sprintf("%s\x00%d", id, seen[id])
			seen[id]++
			out.kids = append(out.kids, kid)
		}
		for _, e := range inside(s) {
			if !taken[e] {
				out.own = append(out.own, events[e])
			}
		}
		return out
	}
	return build(root, nil)
}

// walk visits s and its subtree.
func (s *scoped) walk(visit func(*scoped)) {
	visit(s)
	for _, k := range s.kids {
		k.walk(visit)
	}
}

// byKey indexes a tree's groups and tests by key.
func (s *scoped) byKey() map[string]*scoped {
	out := map[string]*scoped{}
	s.walk(func(c *scoped) {
		if c.parent != nil {
			out[keyPath(c)] = c
		}
	})
	return out
}

// keyPath is a scope's key with its parents' (unique in its tree).
func keyPath(s *scoped) string {
	if s.parent == nil {
		return ""
	}
	return keyPath(s.parent) + "\x01" + s.key
}

// testPaths indexes a tree's tests by path, and names a path two tests
// share ("" when none does: a stored id names one test).
func testPaths(root *scoped) (map[string]*scoped, string) {
	out, dup := map[string]*scoped{}, ""
	root.walk(func(c *scoped) {
		if c.Kind != testcode.Test {
			return
		}
		if _, ok := out[c.path()]; ok {
			dup = c.path()
		}
		out[c.path()] = c
	})
	return out, dup
}

// testsOf judges a changed test file p (its base tests, each stored test's
// path within the file after prefix: a Rust unit test's module path).
func (t *Tokens) testsOf(p string, byLines bool, tests []store.Test, prefix string) testVerdict {
	whole := func(format string, args ...any) testVerdict { return testVerdict{whole: fmt.Sprintf(format, args...)} }
	f := t.changes.Files[p]
	if f == nil || f.Whole || f.OldPath != p {
		return whole("%s is new or renamed", p)
	}
	tf := t.file(p)
	if tf == nil || !tf.base.Tokens() || !tf.head.Tokens() {
		return whole("%s does not parse", p)
	}
	base, head := scopes(tf.base, p, byLines), scopes(tf.head, p, byLines)
	if base == nil || head == nil {
		return whole("%s: no per-test rules for its language", p)
	}
	if !digest.Equal(base.own, head.own) {
		return whole("%s changed outside its tests (imports, fixtures, helpers, setup)", p)
	}
	baseAt, headAt := base.byKey(), head.byKey()
	changed := map[string]string{} // head key path -> why its tests run
	var why string
	head.walk(func(h *scoped) {
		if h.parent == nil || why != "" {
			return
		}
		k := keyPath(h)
		b := baseAt[k]
		switch {
		case h.Kind == testcode.Test && b == nil:
			changed[k] = "new test"
		case h.Kind == testcode.Test && !digest.Equal(b.own, h.own):
			changed[k] = "its code changed"
		case h.Kind == testcode.Group && b != nil && !digest.Equal(b.own, h.own) && !h.Rerun:
			why = fmt.Sprintf("%s: %s changed outside its tests", p, h.path())
		case h.Kind == testcode.Group && b != nil && !digest.Equal(b.own, h.own):
			h.walk(func(c *scoped) {
				if c.Kind == testcode.Test {
					changed[keyPath(c)] = "its describe's hooks changed (" + h.path() + ")"
				}
			})
		}
	})
	if why != "" {
		return testVerdict{whole: why}
	}
	paths, dup := testPaths(base)
	if _, headDup := testPaths(head); dup != "" || headDup != "" {
		return whole("%s: two tests are named %s", p, dup+headDup)
	}
	v := testVerdict{run: map[string]string{}}
	locator := ""
	for _, tc := range tests {
		rel := strings.TrimPrefix(strings.TrimPrefix(tc.Base, tc.Locator+"::"), prefix)
		b, ok := paths[rel]
		if !ok || rel == tc.Base {
			return whole("%s: the test %s cannot be mapped onto its function", p, tc.Key)
		}
		locator = tc.Locator
		k := keyPath(b)
		switch {
		case headAt[k] == nil:
			v.dropped = append(v.dropped, tc.Key)
		case changed[k] != "":
			v.run[tc.Key] = changed[k]
		}
	}
	if locator == "" {
		return whole("%s: no stored test lives in it", p)
	}
	for k, reason := range changed {
		h := headAt[k]
		if h.Name == "" {
			return whole("%s: a changed test has no literal name", p)
		}
		v.units = append(v.units, Pick{Key: locator + "::" + prefix + h.path(), Why: reason})
	}
	return v
}
