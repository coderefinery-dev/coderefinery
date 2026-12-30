package impact

// Selection (docs/design-cli.md §4.4 step 3, docs/design-monorepo.md §10):
// which tests of a call's suite a change can affect. A test runs when
//
//	(a) it lives in a new or changed test file: in a changed one, when its
//	    own code changed, when it is new, or when its describe's hooks
//	    changed (pertest.go); the whole file runs when anything else in it
//	    changed (imports, fixtures, setup, helpers) or a test cannot be
//	    mapped onto its function;
//	(b) its base footprint touches a changed function: a hunk's base-side
//	    lines, widened to every function enclosing them (a pure insertion
//	    uses its enclosing base function); hunk lines outside any function
//	    are matched line by line;
//	(c) it has no footprint in the base (nothing says what it runs);
//	(d) it touches a deleted source file.
//
// Changed is read through token digests (tokens.go): a function whose
// token stream the head keeps did not change, and a hunk that changed
// only comments, whitespace or blank lines changes nothing, however lines
// moved; the tests of a line-sensitive file (impact.line-sensitive: a
// snapshot, a traceback or a line number asserted) still run for them.
//
// The whole suite runs when a changed file matches impact.full-run-on, is
// not a source file (a data file a test may read), is a test helper no test
// lives in, or when the baseline has no per-test footprints for the suite
// (an unchanged suite keeps its runs by input hash). Files
// matching impact.ignore never count. When nothing is selected but a source
// file changed, the cheapest test runs (an anchor): the coverage tool must
// report the changed file's executable lines and arms; not for a file
// whose hunks are all neutral and whose base coverage and footprints map
// onto the head through its tokens (they are carried).

import (
	"context"
	"fmt"
	"os/exec"
	"path"
	"sort"
	"strings"

	"github.com/coderefinery-dev/coderefinery/internal/change"
	"github.com/coderefinery-dev/coderefinery/internal/crap"
	"github.com/coderefinery-dev/coderefinery/internal/discover"
	"github.com/coderefinery-dev/coderefinery/internal/model"
	"github.com/coderefinery-dev/coderefinery/internal/source"
	"github.com/coderefinery-dev/coderefinery/internal/store"
)

// Input is one call's suite to select for, in its project's module.
type Input struct {
	Root    string // absolute project root
	Base    *Base
	Runs    ModuleRuns
	Changes *change.Changes
	Module  string // module dir relative to the root, "." at the root
	Lang    string
	// Owns reports whether a repo-relative path concerns the suite: a
	// change elsewhere does not.
	Owns      func(path string) bool
	Ignore    []string // impact.ignore globs
	FullRunOn []string // impact.full-run-on globs
	// LineSensitive are impact.line-sensitive globs: the tests of a
	// matching test file are judged by line digests, as before token
	// digests.
	LineSensitive []string
	// Tokens is the change set's token analysis (NewTokens); nil judges
	// every changed line as changed.
	Tokens *Tokens
}

// Selection is what runs and what carries for one module.
type Selection struct {
	// Whole, when set, is why the whole module runs (no selection).
	Whole string `json:"whole,omitempty"`
	// Picks are the base tests that run, by key, each with why.
	Picks []Pick `json:"picks"`
	// Files are the head test files whose tests all run (new or changed).
	Files []string `json:"files"`
	// Whys says why a changed test file in Files runs whole instead of
	// per test.
	Whys map[string]string `json:"whys,omitempty"`
	// LineDigests are the changed files compared by their lines: no token
	// stream on one side (a language without a full parser: Clojure; a
	// parse error), so a comment or layout edit there counts as a change.
	LineDigests []string `json:"line_digests,omitempty"`
	// Dropped are base tests whose test file is gone: not carried.
	Dropped []string `json:"dropped,omitempty"`
	// Total is the base's test count (parent rows left out).
	Total int `json:"total"`
	// Changed are the module's changed paths (head side; deleted: base side).
	Changed []string `json:"changed"`

	tests      []store.Test            // the base results run
	footprints []store.Footprint       // the base footprints run
	inFiles    map[string]bool         // base tests living in a changed test file: they run with it
	changes    map[string]*change.File // the module's changed files by head path
	deleted    map[string]bool         // the module's deleted base paths
	fvOf       map[string]int64        // base file version by base path (footprinted files)
	picked     map[string]bool
	carried    map[string]bool // changed source files whose head coverage is carried (no run reports it)
	sensitive  map[string]bool // base tests of a line-sensitive file
	retested   map[string]bool // tests whose own code is new or changed (TestChanged)
	// codeChanged: a change is more than comments and layout (a deleted
	// file, a test that changed, a source file not carried): rule (c)
	// applies only then.
	codeChanged bool
}

// TestChanged reports whether a test's own code is new or changed: it
// lives in a test file that runs whole, or per-test selection found its
// code (or its describe's hooks) changed. A test of a changed test file
// whose code did not change is not (mutants carry its kills).
func (s *Selection) TestChanged(key string) bool { return s.retested[key] }

// Pick is one selected base test.
type Pick struct {
	Key string `json:"key"`
	Why string `json:"why"`
}

// Keys is the selected base test keys, sorted.
func (s *Selection) Keys() []string {
	out := make([]string, len(s.Picks))
	for i, p := range s.Picks {
		out[i] = p.Key
	}
	return out
}

// Runs reports whether anything must run: a selection, test files, or a
// changed source file whose head coverage only a run can tell.
func (s *Selection) Runs() bool { return s.Whole != "" || len(s.Picks) > 0 || len(s.Files) > 0 }

// carries reports whether a base test is carried onto the head: neither
// selected nor in a changed or deleted test file.
func (s *Selection) carries(t store.Test) bool {
	return !s.picked[t.Key] && !s.inFiles[t.Key] && !contains(s.Dropped, t.Key)
}

func (s *Selection) pick(key, why string) {
	if s.picked[key] || s.inFiles[key] {
		return
	}
	s.picked[key] = true
	s.Picks = append(s.Picks, Pick{Key: key, Why: why})
}

// Select picks the module's tests for the change.
func Select(ctx context.Context, in Input) (*Selection, error) {
	sel := &Selection{Picks: []Pick{}, Files: []string{}, Changed: []string{}, inFiles: map[string]bool{},
		changes: map[string]*change.File{}, deleted: map[string]bool{}, fvOf: map[string]int64{}, picked: map[string]bool{},
		carried: map[string]bool{}, sensitive: map[string]bool{}, retested: map[string]bool{}}
	for p, f := range in.Changes.Files {
		if (in.Owns(p) || f.OldPath != "" && in.Owns(f.OldPath)) && !Matches(in.Ignore, in.Module, p) {
			sel.changes[p] = f
			sel.Changed = append(sel.Changed, p)
		}
	}
	for p := range in.Changes.Deleted {
		if in.Owns(p) && !Matches(in.Ignore, in.Module, p) {
			sel.deleted[p] = true
			sel.Changed = append(sel.Changed, p)
		}
	}
	sort.Strings(sel.Changed)
	if !in.Runs.Has(store.Results) {
		sel.Whole = "the base snapshot did not measure this suite"
		return sel, nil
	}
	var err error
	if sel.tests, err = in.Base.Store.Tests(ctx, in.Runs.Results.ID); err != nil {
		return nil, err
	}
	for _, t := range sel.tests {
		if !t.Parent {
			sel.Total++
		}
		if t.File != "" && Matches(in.LineSensitive, in.Module, t.File) {
			sel.sensitive[t.Key] = true
		}
	}
	if len(sel.Changed) == 0 {
		return sel, nil // nothing the module owns changed: every test carries
	}
	for _, p := range sel.Changed {
		if Matches(in.FullRunOn, in.Module, p) {
			sel.Whole = p + " changed (impact.full-run-on)"
			return sel, nil
		}
		if discover.LanguageOf(p) == "" || discover.IsToolConfig(p) {
			sel.Whole = p + " changed and is not a source file (a test may read it)"
			return sel, nil
		}
	}
	if !in.Runs.Has(store.Footprints) {
		sel.Whole = "the baseline holds no per-test footprints for this suite (measure the baseline with --per-test)"
		return sel, nil
	}
	if sel.footprints, err = in.Base.Store.Footprints(ctx, in.Runs.Footprints.ID); err != nil {
		return nil, err
	}
	for _, fp := range sel.footprints {
		sel.fvOf[fp.Path] = fp.FileVersion
	}
	if why := sel.testFiles(in); why != "" {
		sel.Whole = why
		return sel, nil
	}
	if err := sel.sources(ctx, in); err != nil {
		return nil, err
	}
	if err := sel.carriedFiles(ctx, in); err != nil {
		return nil, err
	}
	if sel.codeChanged || len(sel.deleted) > 0 || sel.sourceChanged() {
		sel.unfootprinted()
	}
	if in.Lang == "typescript" {
		if why := sel.loaded(ctx, in); why != "" {
			sel.Whole = why
			return sel, nil
		}
	}
	if len(sel.Picks) == 0 && len(sel.Files) == 0 && sel.sourceChanged() {
		sel.anchor(nil, "anchor: the cheapest test, so the run reports the changed files' coverage")
	}
	sort.Slice(sel.Picks, func(i, j int) bool { return sel.Picks[i].Key < sel.Picks[j].Key })
	sort.Strings(sel.Files)
	sort.Strings(sel.Dropped)
	for _, p := range sel.Changed {
		if tf := in.Tokens.file(p); tf != nil && !(tf.base.Tokens() && tf.head.Tokens()) {
			sel.LineDigests = append(sel.LineDigests, p)
		}
	}
	return sel, nil
}

// testFiles handles changed test files: a new or changed one runs whole;
// a deleted one drops its tests; a changed or deleted test helper no test
// lives in makes the whole module run ("" when none).
func (s *Selection) testFiles(in Input) string {
	living := map[string][]string{} // base test file -> its tests
	for _, t := range s.tests {
		if t.File != "" {
			living[t.File] = append(living[t.File], t.Key)
		}
	}
	for p := range s.deleted {
		if !discover.IsTestFile(p) {
			continue
		}
		if len(living[p]) == 0 {
			return "test helper " + p + " was deleted (which tests use it is not recorded)"
		}
		s.Dropped = append(s.Dropped, living[p]...)
	}
	for p, f := range s.changes {
		if !s.isTestChange(in, p, f) {
			continue
		}
		old := f.OldPath
		if !f.Whole && len(living[old]) == 0 && discover.IsTestFile(p) {
			return "test helper " + p + " changed (which tests use it is not recorded)"
		}
		if why := s.perTest(in, p, f); why != "" {
			if s.Whys == nil {
				s.Whys = map[string]string{}
			}
			s.Whys[p] = why
		} else {
			continue
		}
		s.codeChanged = true
		s.Files = append(s.Files, p)
		for _, k := range living[old] {
			s.inFiles[k], s.retested[k] = true, true
		}
		if in.Lang == "rust" && !discover.IsTestFile(p) && old != "" {
			for _, t := range s.tests { // unit tests have no file: their module path names it
				if t.File == "" && RustUnitTestIn(t.Key, trimModule(in.Module, old)) {
					s.inFiles[t.Key], s.retested[t.Key] = true, true
				}
			}
		}
	}
	return ""
}

// perTest selects the tests of a changed test file one by one (pertest.go):
// the tests whose code changed or that are new run, the gone ones drop,
// the others carry. It returns why the whole file runs instead ("" when
// it does not).
func (s *Selection) perTest(in Input, p string, f *change.File) string {
	if in.Tokens == nil || f.Whole || f.OldPath != p {
		return "new or renamed"
	}
	var tests []store.Test
	prefix := ""
	switch {
	case discover.IsTestFile(p):
		for _, t := range s.tests {
			if t.File == p {
				tests = append(tests, t)
			}
		}
	case in.Lang == "rust": // a crate source file's unit tests: their module path names it
		rel := trimModule(in.Module, p)
		for _, t := range s.tests {
			if t.File == "" && RustUnitTestIn(t.Key, rel) {
				tests = append(tests, t)
			}
		}
		if mod := RustModulePath(rel); mod != "" {
			prefix = mod + "::"
		}
	}
	if len(tests) == 0 {
		return "no stored test lives in it"
	}
	v := in.Tokens.testsOf(p, Matches(in.LineSensitive, in.Module, p), tests, prefix)
	if v.whole != "" {
		return v.whole
	}
	for _, u := range v.units {
		s.pick(u.Key, u.Why)
		s.retested[u.Key] = true
	}
	for k := range v.run {
		s.retested[k] = true
		if !s.picked[k] {
			s.inFiles[k] = true // runs with its function's id (all its cases)
		}
	}
	s.Dropped = append(s.Dropped, v.dropped...)
	s.codeChanged = s.codeChanged || len(v.run)+len(v.units)+len(v.dropped) > 0
	return ""
}

// RustModulePath is the module path of a crate source file relative to the
// crate dir: src/lib.rs and src/main.rs "", src/a.rs and src/a/mod.rs "a",
// src/a/b.rs "a::b".
func RustModulePath(rel string) string {
	if i := strings.LastIndex("/"+rel, "/src/"); i >= 0 { // a workspace member's crates/x/src/...
		rel = rel[i+len("src/"):]
	}
	rel = strings.TrimSuffix(strings.TrimSuffix(rel, ".rs"), "/mod")
	if rel == "lib" || rel == "main" {
		return ""
	}
	return strings.ReplaceAll(rel, "/", "::")
}

// RustUnitTestIn reports whether a unit test id (<crate>::<module path>::
// ...::<name>) is defined in the crate source file rel.
func RustUnitTestIn(key, rel string) bool {
	_, testPath, ok := strings.Cut(key, "::")
	if !ok {
		return false
	}
	mod := RustModulePath(rel)
	return mod == "" || strings.HasPrefix(testPath, mod+"::")
}

// isTestChange: a test file, or a Rust source file whose change touches
// its inline test code (RustTestChange); a change to the source lines of
// such a file is selected by footprints like any other.
func (s *Selection) isTestChange(in Input, p string, f *change.File) bool {
	if discover.IsTestFile(p) {
		return true
	}
	return in.Lang == "rust" && RustTestChange(in.Root, in.Base.Commit, p, f)
}

// sources picks the tests touching changed or deleted source code.
func (s *Selection) sources(ctx context.Context, in Input) error {
	paths := make([]string, 0, len(s.deleted))
	for p := range s.deleted {
		paths = append(paths, p)
	}
	sort.Strings(paths)
	for _, p := range paths {
		if discover.IsTestFile(p) {
			continue
		}
		for _, k := range s.touchingFile(p) {
			s.pick(k, "uses "+p+", deleted")
		}
	}
	paths = paths[:0]
	for p, f := range s.changes {
		if !f.Whole && f.OldPath != "" && len(f.Hunks) > 0 && !discover.IsTestFile(p) {
			paths = append(paths, p)
		}
	}
	sort.Strings(paths)
	for _, p := range paths {
		f := s.changes[p]
		fv, ok := s.fvOf[f.OldPath]
		if !ok {
			continue // no test runs this file
		}
		tf := in.Tokens.file(p)
		fns := baseFunctions(in, f.OldPath)
		if tf != nil {
			fns = spans(tf.baseFns)
		}
		for _, r := range changedRanges(f, fns, tf) {
			if r.neutral && len(s.sensitive) == 0 {
				continue
			}
			keys, err := in.Base.Store.TestsTouching(ctx, in.Runs.Footprints.ID, fv, r.lo, r.hi)
			if err != nil {
				return err
			}
			for _, k := range keys {
				if !r.neutral || s.sensitive[k] {
					s.pick(k, r.why)
				}
			}
		}
	}
	return nil
}

// touchingFile is the base tests whose footprint touches the base file.
func (s *Selection) touchingFile(p string) []string {
	set := map[string]bool{}
	for _, fp := range s.footprints {
		if fp.Path == p && (len(fp.Lines) > 0 || len(fp.Units) > 0) {
			set[fp.Test] = true
		}
	}
	return sortedKeys(set)
}

// unfootprinted picks the base tests with no footprint (rule c): failing
// or passing tests the collector saw nothing of. Skipped tests carry.
func (s *Selection) unfootprinted() {
	has := map[string]bool{}
	for _, fp := range s.footprints {
		has[fp.Test] = true
	}
	for _, t := range s.tests {
		if t.Parent || has[t.Key] || t.Status == store.TestSkip || !s.carries(t) {
			continue
		}
		s.pick(t.Key, "no footprint in the base")
	}
}

// sourceChanged: a source file of the module was added, edited or renamed
// (its head coverage needs a run: lines and unit ids may differ), but for
// the files whose coverage carries through their tokens.
func (s *Selection) sourceChanged() bool {
	for p, f := range s.changes {
		if !discover.IsTestFile(p) && !s.carried[p] && (f.Whole || len(f.Hunks) > 0 || f.OldPath != p) {
			return true
		}
	}
	return false
}

// anchor picks the cheapest carried test (by base duration, then key),
// among those touching base (nil: any).
func (s *Selection) anchor(among map[string]bool, why string) bool {
	best := -1
	for i, t := range s.tests {
		if t.Parent || t.Status == store.TestSkip || !s.carries(t) || among != nil && !among[t.Key] {
			continue
		}
		if best < 0 || t.Duration < s.tests[best].Duration || t.Duration == s.tests[best].Duration && t.Key < s.tests[best].Key {
			best = i
		}
	}
	if best < 0 {
		return false
	}
	s.pick(s.tests[best].Key, why)
	return true
}

// loaded makes sure, for JS/TS (coverage tools report only the files a
// test file loads), that every changed source file the base reported is
// loaded by a selected test: else the cheapest test touching it runs. A
// file the base reports as executed that no test's footprint touches was
// run at load time only, by test files nobody recorded: the whole module
// runs ("" otherwise).
func (s *Selection) loaded(ctx context.Context, in Input) string {
	if !in.Runs.Has(store.Coverage) {
		return ""
	}
	rows, err := in.Base.Store.Coverage(ctx, in.Runs.Coverage.ID)
	if err != nil {
		return err.Error()
	}
	hit := map[string]bool{}
	for _, r := range rows {
		hit[r.Path] = len(r.Hit) > 0
	}
	paths := make([]string, 0, len(s.changes))
	for p, f := range s.changes {
		if !discover.IsTestFile(p) && !s.carried[p] && !f.Whole && (len(f.Hunks) > 0 || f.OldPath != p) {
			paths = append(paths, p)
		}
	}
	sort.Strings(paths)
	for _, p := range paths {
		old := s.changes[p].OldPath
		touching := map[string]bool{}
		for _, k := range s.touchingFile(old) {
			touching[k] = true
		}
		loadedBy := false
		for k := range touching {
			loadedBy = loadedBy || s.picked[k] || s.inFiles[k]
		}
		if loadedBy {
			continue
		}
		if len(touching) > 0 && s.anchor(touching, "loads "+p+" (the run must report its coverage)") {
			continue
		}
		if hit[old] {
			return p + " is run at load time only, by test files impact cannot name: the whole suite runs"
		}
	}
	return ""
}

// lineRange is base-side lines lo..hi and why tests touching them run.
// A neutral range changed only comments and layout (a function whose
// token digest the head keeps, a neutral hunk): only line-sensitive tests
// run for it.
type lineRange struct {
	lo, hi  int
	why     string
	neutral bool
}

// changedRanges is the base-side ranges a file's hunks change: each
// enclosing function whole, else the hunk lines themselves; tf (nil: none)
// marks the neutral ones.
func changedRanges(f *change.File, fns []span, tf *tokenFile) []lineRange {
	var out []lineRange
	seen := map[span]bool{}
	for k, h := range f.Hunks {
		lo, hi := h.OldStart, h.OldStart+h.OldLines-1
		insertion := h.OldLines == 0
		enclosing := false
		hunkNeutral := tf != nil && tf.neutral[k]
		for _, fn := range fns {
			inside := !insertion && fn.lo <= hi && fn.hi >= lo || insertion && fn.lo <= h.OldStart && h.OldStart+1 <= fn.hi
			if !inside {
				continue
			}
			enclosing = true
			if !seen[fn] {
				seen[fn] = true
				out = append(out, lineRange{fn.lo, fn.hi, fmt.Sprintf("changes %s (%s:%d)", fn.name, f.Path, mapOr(f, fn.lo)),
					tf != nil && tf.same[fn.index]})
			}
		}
		if !enclosing && !insertion {
			out = append(out, lineRange{lo, hi, fmt.Sprintf("changes %s:%d", f.Path, h.NewStart), hunkNeutral})
		}
	}
	return out
}

// mapOr is the head line of a base line, or the base line when it changed.
func mapOr(f *change.File, old int) int {
	if n, ok := f.MapLine(old); ok {
		return n
	}
	return old
}

// span is one base function (index: among crap's functions of the file).
type span struct {
	lo, hi int
	name   string
	index  int
}

// baseFunctions is the functions of the base version of a file (crap's
// readers), nil when the language has none or it cannot be read.
func baseFunctions(in Input, p string) []span {
	text := showBase(in.Root, in.Base.Commit, p)
	if text == "" {
		return nil
	}
	fns, err := crap.FunctionsInFile(discover.LanguageOf(p), source.DecodeReplace([]byte(text)), p, in.Root)
	if err != nil {
		return nil
	}
	return spans(fns)
}

// spans is crap's functions as spans.
func spans(fns []model.Function) []span {
	out := make([]span, 0, len(fns))
	for i, fn := range fns {
		name := fn.Name
		if fn.Namespace != "" {
			name = fn.Namespace + "/" + fn.Name
		}
		out = append(out, span{fn.StartLine, fn.EndLine, name, i})
	}
	return out
}

// showBase is `git show <commit>:./<p>` run in root ("" when it fails).
func showBase(root, commit, p string) string {
	out, err := exec.Command("git", "-C", root, "show", commit+":./"+p).Output()
	if err != nil {
		return ""
	}
	return string(out)
}

func readHead(root, p string) string {
	text, err := source.Read(path.Join(root, p))
	if err != nil {
		return ""
	}
	return text
}

func sortedKeys(set map[string]bool) []string {
	out := make([]string, 0, len(set))
	for k := range set {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// Matches reports whether a repo-relative path matches one of the globs:
// a glob without "/" matches the base name at any depth; one with "/"
// matches the path from the root or from the module dir; "**" spans any
// number of directories.
func Matches(globs []string, module, p string) bool {
	rel := trimModule(module, p)
	for _, g := range globs {
		if !strings.Contains(g, "/") {
			if ok, _ := path.Match(g, path.Base(p)); ok {
				return true
			}
			continue
		}
		if globMatch(g, p) || rel != p && globMatch(g, rel) {
			return true
		}
	}
	return false
}

// globMatch is path.Match per segment with "**" matching zero or more segments.
func globMatch(glob, p string) bool {
	return segMatch(strings.Split(glob, "/"), strings.Split(p, "/"))
}

func segMatch(g, p []string) bool {
	for len(g) > 0 {
		if g[0] == "**" {
			for i := 0; i <= len(p); i++ {
				if segMatch(g[1:], p[i:]) {
					return true
				}
			}
			return false
		}
		if len(p) == 0 {
			return false
		}
		if ok, _ := path.Match(g[0], p[0]); !ok {
			return false
		}
		g, p = g[1:], p[1:]
	}
	return len(p) == 0
}

// carriedFiles marks the changed source files whose head coverage carries
// without a run: every hunk is neutral (tokens.go), and the base's
// executable lines and units, the footprints and the targets in the file
// all map onto the head through its tokens.
func (s *Selection) carriedFiles(ctx context.Context, in Input) error {
	var rows map[string]store.FileCoverage
	units := map[int64][]store.Unit{}
	var targets []store.Target
	loaded := false
	for p, f := range s.changes {
		if in.Tokens == nil || discover.IsTestFile(p) || f.Whole || f.OldPath != p {
			continue
		}
		tf := in.Tokens.file(p)
		if tf == nil || !tf.neutralAll() {
			continue
		}
		if !loaded {
			loaded = true
			rows = map[string]store.FileCoverage{}
			if in.Runs.Has(store.Coverage) {
				list, err := in.Base.Store.Coverage(ctx, in.Runs.Coverage.ID)
				if err != nil {
					return err
				}
				for _, r := range list {
					rows[r.Path] = r
				}
			}
			var err error
			if targets, err = in.Base.Store.Targets(ctx, in.Runs.Footprints.ID); err != nil {
				return err
			}
		}
		unitsOf := func(fv int64) ([]store.Unit, error) {
			if u, ok := units[fv]; ok {
				return u, nil
			}
			u, err := in.Base.Store.Units(ctx, fv)
			units[fv] = u
			return u, err
		}
		m := lineMap{f: f, tf: tf}
		ok, err := carriesThrough(p, m, rows, s.footprints, targets, unitsOf)
		if err != nil {
			return err
		}
		s.carried[p] = ok
	}
	return nil
}

// carriesThrough reports whether what the base measured of the file p
// maps onto the head through m.
func carriesThrough(p string, m lineMap, rows map[string]store.FileCoverage, fps []store.Footprint, targets []store.Target,
	unitsOf func(int64) ([]store.Unit, error)) (bool, error) {
	if row, ok := rows[p]; ok {
		units, err := unitsOf(row.FileVersion)
		if err != nil {
			return false, err
		}
		if _, ok := moveFile(units, row, true, m); !ok {
			return false, nil
		}
	}
	moved := map[int64]bool{}
	for _, fp := range fps {
		if fp.Path != p {
			continue
		}
		if !moved[fp.FileVersion] {
			units, err := unitsOf(fp.FileVersion)
			if err != nil {
				return false, err
			}
			if _, ok := moveFile(units, store.FileCoverage{}, false, m); !ok {
				return false, nil
			}
			moved[fp.FileVersion] = true
		}
		for _, b := range []store.Bits{fp.Lines, fp.SetupLines} {
			if _, ok := mapStrict(b.Ints(), m); !ok {
				return false, nil
			}
		}
	}
	for _, t := range targets {
		if t.Path == p && t.Line > 0 {
			if _, ok := m.line(t.Line); !ok {
				return false, nil
			}
		}
	}
	return true, nil
}
