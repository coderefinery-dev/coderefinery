package measure

// Impact mode (docs/design-cli.md §2.2, §4.4 step 3): a module whose
// inputs match a stored run is carried as always; a changed module runs
// only the tests internal/impact selects, and every other test's results,
// coverage, footprints and targets are carried from the base snapshot onto
// the head, so the head snapshot is complete. A call measures in impact
// mode with --base REF --affected (affected.go, design-monorepo §10), per
// (project, suite).

import (
	"context"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"

	"github.com/coderefinery-dev/coderefinery/internal/change"
	"github.com/coderefinery-dev/coderefinery/internal/discover"
	"github.com/coderefinery-dev/coderefinery/internal/footprint"
	"github.com/coderefinery-dev/coderefinery/internal/impact"
	"github.com/coderefinery-dev/coderefinery/internal/logged"
	"github.com/coderefinery-dev/coderefinery/internal/runner"
	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/testresult"
)

// Impact actions.
const (
	ActionImpact      = "impact"  // ran the selected tests, carried the rest from the base
	ActionCarried     = "carried" // nothing to run: every test carried from the base
	ActionWouldImpact = "would run selected"
	ActionWouldCarry  = "would carry"
	ActionVerified    = "verified" // --verify: ran the selection and the whole suite, stored the whole suite's runs
)

// ImpactReport is a module's selection (report and --plan).
type ImpactReport struct {
	Base     string            `json:"base"`            // the base commit
	From     string            `json:"from"`            // store or bundle
	Whole    string            `json:"whole,omitempty"` // why the whole module runs
	Selected []impact.Pick     `json:"selected"`        // base tests that run, with why
	Files    []string          `json:"files"`           // new or changed test files that run whole
	Whys     map[string]string `json:"whys,omitempty"`  // why a changed test file runs whole (not per test)
	// LineDigests are the changed files compared by lines, not tokens (no
	// parser for the language, or a parse error).
	LineDigests []string `json:"line_digests,omitempty"`
	Dropped     []string `json:"dropped,omitempty"`  // base tests whose file is gone
	Changed     []string `json:"changed"`            // the module's changed files
	Total       int      `json:"total"`              // the base's tests
	Ran         int      `json:"ran"`                // tests the run reported (0 with --plan)
	Carried     int      `json:"carried"`            // tests carried from the base
	Fallback    string   `json:"fallback,omitempty"` // why the selected run was replaced by a whole run
}

// impactMode is one call's baseline and change set (openAffected).
type impactMode struct {
	base    *impact.Base
	changes *change.Changes
	tokens  *impact.Tokens // the change set's token analysis (tokenAnalysis)
	// selected is each job's selection (nil: its suite ran whole): which
	// tests' own code changed (mutants).
	selected map[*job]*impact.Selection
}

// tokenAnalysis is the change set read through token digests, made once
// per call: selection, carry and mutants judge "changed" by it.
func (im *impactMode) tokenAnalysis(root string) *impact.Tokens {
	if im.tokens == nil {
		im.tokens = impact.NewTokens(root, im.base.Commit, im.changes)
	}
	return im.tokens
}

// runsOf is the baseline's runs of the call's (project, suite) (ok false:
// the baseline never measured it).
func (im *impactMode) runsOf(j *job) (impact.ModuleRuns, bool) {
	return im.base.Suite(j.env.Module.Rel, j.env.Module.Lang, j.call.call.Suite)
}

// selection is the call's impact selection (ok false: the baseline never
// measured the suite, which then runs whole). The suite owns the changes
// of its scope (callScope), or runs whole for a reason it gives.
func (im *impactMode) selection(ctx context.Context, opts Options, j *job) (*impact.Selection, impact.Input, bool, error) {
	m := j.env.Module
	runs, ok := im.runsOf(j)
	in := impact.Input{Root: opts.Root, Base: im.base, Runs: runs, Changes: im.changes, Module: m.Rel, Lang: m.Lang,
		Ignore: opts.Config.Impact.Ignore, FullRunOn: opts.Config.Impact.FullRunOn, LineSensitive: opts.Config.Impact.LineSensitive,
		Tokens: im.tokenAnalysis(opts.Root)}
	if !ok {
		return nil, in, false, nil
	}
	owns, why, err := im.callScope(ctx, opts, j, runs)
	if err != nil {
		return nil, in, false, err
	}
	if why != "" {
		return &impact.Selection{Whole: why, Picks: []impact.Pick{}, Files: []string{}, Changed: []string{}}, in, true, nil
	}
	in.Owns = owns
	sel, err := impact.Select(ctx, in)
	if err != nil {
		return nil, in, false, err
	}
	if sel.Whole == "" && sel.Runs() && j.plan.Select == nil {
		sel.Whole = "the " + j.plan.Tool + " plan cannot run a selection of tests"
	}
	if sel.Whole == "" {
		if im.selected == nil {
			im.selected = map[*job]*impact.Selection{}
		}
		im.selected[j] = sel
	}
	return sel, in, true, nil
}

func (im *impactMode) report(sel *impact.Selection) *ImpactReport {
	return &ImpactReport{Base: im.base.Commit, From: im.base.From, Whole: sel.Whole, Selected: sel.Picks, Files: sel.Files, Whys: sel.Whys, LineDigests: sel.LineDigests,
		Dropped: sel.Dropped, Changed: sel.Changed, Total: sel.Total}
}

// lineDigestNote is the note of a selection that compared changed files
// by their lines ("" when every changed file had a token stream).
func lineDigestNote(sel *impact.Selection) string {
	if len(sel.LineDigests) == 0 {
		return ""
	}
	return "affected: " + strings.Join(sel.LineDigests, ", ") + " compared by lines, not tokens (no parser for the language, or a parse error): a comment or layout edit there counts as a change"
}

// runImpact runs the selection (none when every test carries), carries the
// rest and stores the merged runs. Whatever cannot be carried exactly makes
// the whole module run instead.
func runImpact(ctx context.Context, s *store.Store, tree *Tree, opts Options, j *job, mr *ModuleReport, stderr io.Writer,
	sel *impact.Selection, in impact.Input) error {
	o, doc, why, err := runSelection(ctx, tree, opts, j, mr, stderr, sel, in)
	if err != nil {
		return err
	}
	if why != "" {
		return whole(ctx, s, tree, opts, j, mr, stderr, why)
	}
	j.plan.Footprints = func() (*footprint.Doc, error) { return doc, nil }
	callOutcome(tree, opts, j, mr, o)
	return store1(ctx, s, tree, j, layerWrites(j.env, j.plan, o, newFiles(tree), j.opts), o.seconds)
}

// runSelection runs the selection (none when every test carries) and
// merges the carried tests into its outcome and footprints: what --affected
// stores. why, when set, is what could not be run or carried exactly: the
// module must be measured whole instead.
func runSelection(ctx context.Context, tree *Tree, opts Options, j *job, mr *ModuleReport, stderr io.Writer,
	sel *impact.Selection, in impact.Input) (outcome, *footprint.Doc, string, error) {
	var o outcome
	fresh := &impact.Fresh{Tests: map[string]bool{}, Files: map[string]*impact.FileCov{}}
	var doc *footprint.Doc
	if sel.Runs() { // measureModule applied the selection to the plan
		var fpErr string
		var err error
		if o, doc, fpErr, err = runSelected(tree, opts, j, mr, stderr); err != nil {
			return o, nil, "", err
		}
		// a layer the selected run lacks cannot be merged with the base's: the
		// module is measured whole instead of storing the selection alone
		// (2026-11-09 re-benchmark, bug 6: ripgrep's head kept 323 of 437
		// tests and no footprints, exit 0)
		switch {
		case o.results == nil:
			return o, nil, "the selected run wrote no results: " + joinNotes(o.resultErr, exitNote(o.exit)), nil
		case o.coverage == nil:
			return o, nil, "the selected run stored no coverage: " + o.covErr, nil
		case doc == nil:
			return o, nil, "the selected run stored no footprints: " + fpErr, nil
		}
		dropFiltered(o.results, doc, sel)
		for _, c := range o.results.Cases {
			fresh.Tests[c.ID] = true
		}
		for id := range doc.Tests {
			fresh.Tests[id] = true
		}
		fresh.Files, fresh.Methods = freshCoverage(o.coverage) // before FillUnloaded: the carry names what the run loaded
		fresh.Universe = doc.Files
	} else {
		o = outcome{results: &testresult.Run{Tool: j.plan.Tool}, coverage: &Coverage{Tool: j.plan.Tool, Files: map[string]*CoverageFile{}},
			flaky: map[string]bool{}}
		doc = &footprint.Doc{Format: footprint.Format, Language: j.env.Module.Lang, Module: j.env.Module.Rel,
			Files: map[string]*footprint.File{}, Tests: map[string]*footprint.Test{}}
	}
	merged, err := impact.Carry(ctx, in, sel, fresh)
	if err != nil {
		return o, nil, "", err
	}
	if len(merged.Unresolved) > 0 {
		why := merged.Unresolved[0]
		if n := len(merged.Unresolved); n > 1 {
			why += fmt.Sprintf(" (and %d more)", n-1)
		}
		return o, nil, why, nil
	}
	mr.Impact.Ran, mr.Impact.Carried = impactCounts(o.results, fresh.Tests, merged.Tests)
	if j.env.Level.Logs {
		if o.carriedLogs, err = carriedLogs(ctx, in, merged.Tests, sel.Runs()); err != nil {
			return o, nil, "", err
		}
	}
	merge(&o, doc, merged)
	mr.Note = joinNotes(mr.Note, fmt.Sprintf("affected: ran %d of %d %s (%d carried from the baseline %s)", mr.Impact.Ran,
		mr.Impact.Ran+mr.Impact.Carried, plural(mr.Impact.Ran+mr.Impact.Carried, "test", "tests"), mr.Impact.Carried,
		impact.Short(mr.Impact.Base)))
	return o, doc, "", nil
}

// carriedLogs are the baseline's log rows of the carried tests, their
// locations moved through the change's renames (a deleted file's dropped),
// and, when nothing ran, the baseline suite's own rows.
func carriedLogs(ctx context.Context, in impact.Input, carried []store.Test, ran bool) ([]store.Log, error) {
	if !in.Runs.Has(store.Results) || !store.LogsCaptured(in.Runs.Results) {
		return nil, nil
	}
	logs, err := in.Base.Store.Logs(ctx, in.Runs.Results.ID)
	if err != nil {
		return nil, err
	}
	keep := map[string]bool{logged.SuiteTest: !ran}
	for _, t := range carried {
		keep[t.Key] = true
	}
	var out []store.Log
	for _, l := range logs {
		if !keep[l.Test] {
			continue
		}
		if in.Changes != nil && l.File != "" {
			if to, ok := in.Changes.Renames[l.File]; ok {
				l.File = to
			} else if in.Changes.Deleted[l.File] {
				l.File, l.Line = "", 0
			}
		}
		out = append(out, l)
	}
	return out, nil
}

// impactCounts is the tests the selected run reported and those carried
// from the base, parent rows (Go tests holding subtests) left out as the
// base's Total leaves them out (final benchmark 2026-11-09, bug 3: fzf
// "ran 1, carried 293" of 286).
func impactCounts(run *testresult.Run, fresh map[string]bool, carried []store.Test) (int, int) {
	parents := map[string]bool{}
	for _, c := range run.Cases {
		parents[c.ID] = parents[c.ID] || c.Parent
	}
	ran, kept := 0, 0
	for id := range fresh {
		if !parents[id] {
			ran++
		}
	}
	for _, t := range carried {
		if !t.Parent {
			kept++
		}
	}
	return ran, kept
}

// whole measures the module in full instead of the selection (why: what
// could not be carried or merged exactly).
func whole(ctx context.Context, s *store.Store, tree *Tree, opts Options, j *job, mr *ModuleReport, stderr io.Writer, why string) error {
	mr.Impact.Fallback = why
	mr.Note = joinNotes(mr.Note, wholeNote(why))
	mr.Action = ActionRan
	j.plan = invocationPlan(j.inv, j.env.Level)
	return run(ctx, s, tree, opts, j, mr, stderr)
}

// guardLayers is impact mode's invariant: the head snapshot holds every
// layer the base held for a module measured against it (at the levels this
// measure asked for). A layer the head lacks, or holds as an error run, is
// listed in the module's Lost and fails measure (exit 2): a layer is never
// dropped silently.
func (im *impactMode) guardLayers(opts Options, rep *Report, jobs []*job) {
	for i, j := range jobs {
		mr := &rep.Modules[i]
		base, ok := im.runsOf(j)
		if mr.Impact == nil || !ok {
			continue
		}
		have := map[store.Layer]bool{}
		for _, l := range mr.Layers {
			have[l.Layer] = have[l.Layer] || l.Status != store.RunError
		}
		asked := map[store.Layer]bool{store.Results: true, store.Coverage: !opts.NoCoverage, store.Footprints: opts.PerTest,
			store.Mutants: opts.Mutants != ""}
		var lost []string
		for _, l := range []store.Layer{store.Results, store.Coverage, store.Footprints, store.Mutants} {
			if asked[l] && base.Has(l) && !have[l] {
				mr.Lost = append(mr.Lost, l)
				lost = append(lost, string(l))
			}
		}
		if len(lost) > 0 {
			mr.Note = joinNotes(mr.Note, fmt.Sprintf("impact: the head snapshot lacks the base's %s (see the layer notes)", strings.Join(lost, ", ")))
		}
	}
}

// mutants fills a mutants request's impact fields: changed functions by
// the change set read through token digests (impact.Tokens: a comment or
// layout edit changes none, and a base site keeps its identity when its
// lines only moved), the base's mutants run, and the changed tests: those
// the base did not have, or whose own code changed (the selection's
// per-test verdict, impact.Selection.TestChanged; without a selection:
// living in a new or changed test file, a Rust unit test in a source file
// whose change touches its inline test code), or whose status differs
// from the base's (a test a change elsewhere broke kills nothing on the
// head: confirm-kills never credits it).
func (im *impactMode) mutants(ctx context.Context, s *store.Store, j *job, mr *ModuleReport, req *MutantsRequest) error {
	ch := im.changes
	tokens := im.tokenAnalysis(j.env.Root)
	req.Changed = tokens.Touches // comments and layout change no function
	req.BaseLine = tokens.MapLine
	req.Renames = ch.Renames
	req.ChangedTests = map[string]bool{}
	runs, ok := im.runsOf(j)
	if ok && runs.Has(store.Mutants) {
		req.BaseMutants = runs.Mutants.ID
	}
	var resultsRun int64
	for _, l := range mr.Layers {
		if l.Layer == store.Results {
			resultsRun = l.Run
		}
	}
	if resultsRun == 0 {
		return nil
	}
	head, err := s.Tests(ctx, resultsRun)
	if err != nil {
		return err
	}
	inBase := map[string]store.TestStatus{}
	if ok && runs.Has(store.Results) {
		base, err := im.base.Store.Tests(ctx, runs.Results.ID)
		if err != nil {
			return err
		}
		for _, t := range base {
			inBase[t.Key] = t.Status
		}
	}
	// a Rust unit test lives in a source file: it changed when the file's
	// change touches its inline test code, not when a source line changed
	testCode := map[string]bool{}
	if j.env.Module.Lang == "rust" {
		for p, f := range ch.Files {
			if strings.HasSuffix(p, ".rs") && !discover.IsTestFile(p) {
				testCode[p] = impact.RustTestChange(j.env.Root, im.base.Commit, p, f)
			}
		}
	}
	sel := im.selected[j]
	for _, t := range head {
		status, had := inBase[t.Key]
		inChanged := t.File != "" && ch.Files[t.File] != nil
		if sel != nil {
			inChanged = sel.TestChanged(t.Key) // per test: its own code changed
		}
		changed := !had || status != t.Status || inChanged
		if t.File == "" && j.env.Module.Lang == "rust" && sel == nil {
			for p, touched := range testCode {
				changed = changed || touched && impact.RustUnitTestIn(t.Key, strings.TrimPrefix(p, modulePrefix(j.env.Module.Rel)))
			}
		}
		if changed {
			req.ChangedTests[t.Key] = true
		}
	}
	return nil
}

// selectsFiles are the families whose selection may name a whole test
// file (pytest node ids, the JS runners' files).
var selectsFiles = map[string]bool{"pytest": true, "vitest": true, "jest": true, "node --test": true}

// narrowable lets the plan p of inv narrow to the tests impact mode
// selects (Plan.Select), and to the new or changed test files where the
// family can name a file; elsewhere such a selection runs whole (a
// superset is fine). A family that cannot select keeps Select nil.
func narrowable(inv runner.Invocation, level Level, p *Plan) {
	if p.Hint != "" || !selects[inv.Runner.Name] {
		return
	}
	p.Select = func(keys, files []string) {
		tests := keys
		if len(files) > 0 {
			if !selectsFiles[inv.Runner.Name] {
				return
			}
			tests = append(append([]string(nil), keys...), files...)
		}
		narrowed := familyPlan(inv, level, runner.Selection{Tests: tests})
		narrowed.Mutate, narrowed.Select = p.Mutate, p.Select
		*p = *narrowed
	}
}

// dropFiltered removes the tests a name filter skipped (Jest and Vitest
// report a test --testNamePattern left out as skipped): neither selected
// nor in a selected file, they are carried from the base instead.
func dropFiltered(r *testresult.Run, doc *footprint.Doc, sel *impact.Selection) {
	picked, files := map[string]bool{}, map[string]bool{}
	for _, k := range sel.Keys() {
		picked[k] = true
	}
	for _, f := range sel.Files {
		files[f] = true
	}
	kept := r.Cases[:0]
	for _, c := range r.Cases {
		if c.Status == testresult.Skip && !picked[c.ID] && !files[c.File] {
			delete(doc.Tests, c.ID)
			continue
		}
		kept = append(kept, c)
	}
	r.Cases = kept
}

// runSelected prepares and executes the plan, then reads its footprints
// (nil, and why, when it has none).
func runSelected(tree *Tree, opts Options, j *job, mr *ModuleReport, stderr io.Writer) (outcome, *footprint.Doc, string, error) {
	if err := os.MkdirAll(j.env.Out, 0o777); err != nil { // as run does: a plan without Prepare writes there too
		return outcome{}, nil, "", err
	}
	if err := prepareRun(j); err != nil {
		return outcome{}, nil, "", err
	}
	out := stderr
	if opts.Quiet {
		out = io.Discard
	}
	o := execute(j.env, j.plan, opts.Repeat, out, stderr, opts.Verbose)
	if j.plan.Footprints == nil || o.results == nil {
		return o, nil, "the plan has no per-test collector", nil
	}
	doc, err := j.plan.Footprints()
	if err != nil {
		return o, nil, err.Error(), nil
	}
	return o, doc, "", nil
}

// freshCoverage is the run's coverage in impact's shape.
func freshCoverage(c *Coverage) (map[string]*impact.FileCov, []impact.Method) {
	files := make(map[string]*impact.FileCov, len(c.Files))
	for p, f := range c.Files {
		g := f.Granularity
		if g == "" {
			g = c.Granularity
		}
		files[p] = &impact.FileCov{Granularity: g, Lines: f.Lines, Units: f.Units, Hit: f.Hit, Taken: f.Taken, Parsed: f.Parsed}
	}
	methods := make([]impact.Method, len(c.Methods))
	for i, m := range c.Methods {
		methods[i] = impact.Method{File: m.File, Name: m.Name, Line: m.Line, Covered: m.Covered, Missed: m.Missed}
	}
	return files, methods
}

// merge puts the carried tests, the merged coverage and the carried
// footprints into the outcome and the footprint doc.
func merge(o *outcome, doc *footprint.Doc, m *impact.Merged) {
	for _, t := range m.Tests {
		o.results.Cases = append(o.results.Cases, testresult.Case{ID: t.Key, Locator: t.Locator, File: t.File, Suite: t.Suite,
			Name: t.Name, Base: t.Base, Parent: t.Parent, Status: testresult.Status(t.Status), Duration: t.Duration, Failure: t.Failure})
		if t.Flaky {
			if o.flaky == nil {
				o.flaky = map[string]bool{}
			}
			o.flaky[t.Key] = true
		}
	}
	sort.Slice(o.results.Cases, func(a, b int) bool { return o.results.Cases[a].ID < o.results.Cases[b].ID })
	o.coverage.Files = make(map[string]*CoverageFile, len(m.Files))
	for p, f := range m.Files {
		o.coverage.Files[p] = &CoverageFile{Granularity: f.Granularity, Lines: f.Lines, Hit: f.Hit, Units: f.Units, Taken: f.Taken, Parsed: f.Parsed}
	}
	o.coverage.Methods = o.coverage.Methods[:0]
	for _, mm := range m.Methods {
		o.coverage.Methods = append(o.coverage.Methods, MethodCount{File: mm.File, Name: mm.Name, Line: mm.Line, Covered: mm.Covered, Missed: mm.Missed})
	}
	for id, t := range m.Footprints {
		doc.Tests[id] = t
	}
	for p, f := range m.Universe {
		if doc.Files[p] == nil {
			doc.Files[p] = f
		}
	}
}
