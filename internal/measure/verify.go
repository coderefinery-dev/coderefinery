package measure

// measure --base REF --affected --verify (docs/design-cli.md §2.2): the
// soundness check of the selection. The call runs the --affected selection
// and carry as always and keeps the merged outcome in memory; then it runs
// the whole suite (and, with --mutants, every site of the same scope) and
// stores that, so a verify run never leaves the selection's data in the
// store. Every difference between the two is a selection miss, reported
// with the selection's own reason for what it did (a carried test: its
// baseline footprint executes none of the changed functions). A test whose
// status differs, and differs again from the full run when re-run alone, is
// flaky, not a miss; so is a mutant whose killers differ only by tests the
// mutants runs or the store hold as flaky. A miss exits 5
// (report.ExitVerify).

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/coderefinery-dev/coderefinery/internal/discover"
	"github.com/coderefinery-dev/coderefinery/internal/footprint"
	"github.com/coderefinery-dev/coderefinery/internal/impact"
	"github.com/coderefinery-dev/coderefinery/internal/runner"
	"github.com/coderefinery-dev/coderefinery/internal/store"
	"github.com/coderefinery-dev/coderefinery/internal/testresult"
)

// VerifyReport is --verify's comparison of the selection with the whole
// suite (the JSON document's verify section).
type VerifyReport struct {
	// Compared is false when no selection ran (Note says why): the suite
	// ran whole, so there was nothing to check.
	Compared bool   `json:"compared"`
	Note     string `json:"note,omitempty"`
	Selected int    `json:"selected"` // tests the selection ran
	Carried  int    `json:"carried"`  // tests the selection carried from the baseline
	Tests    int    `json:"tests"`    // tests of the full run (parent rows left out)
	Agree    int    `json:"agree"`    // of Tests, those whose status and footprint the selection matched
	// Mutants is the comparison of the mutants runs (nil without --mutants).
	Mutants *VerifyMutants `json:"mutants,omitempty"`
	Misses  []VerifyItem   `json:"misses"`
	Flaky   []VerifyItem   `json:"flaky"`
	// Hints are what to do about the misses: the changed files no baseline
	// footprint executes (a test may read one) and the config that makes
	// the suite run whole when one changes, or a bug report.
	Hints            []string `json:"hints,omitempty"`
	SelectionSeconds float64  `json:"selection_seconds"`
	FullSeconds      float64  `json:"full_seconds"`

	explain *explainer      // the selection's reasons (nil: not compared)
	flaky   map[string]bool // tests classified flaky
	// sameKey: the whole suite's results run has the baseline's run key (no
	// input the hash folds changed), so a plain measure reuses the
	// baseline's runs on this tree and storing this run replaced them in
	// the baseline snapshot (store.Tx.NewRun)
	sameKey bool
}

// VerifyMutants compares the selection's mutants run with the full one.
type VerifyMutants struct {
	Sites   int    `json:"sites"`   // sites of the full mutants run
	Ran     int    `json:"ran"`     // sites the selection's run mutated (an uncovered site is neither mutated nor carried)
	Carried int    `json:"carried"` // sites the selection's run carried
	Agree   int    `json:"agree"`   // of Sites, those with the selection's outcome and killers
	Note    string `json:"note,omitempty"`
}

// VerifyItem is one difference between the selection and the full run.
type VerifyItem struct {
	Kind    string `json:"kind"`    // test, footprint, coverage or mutant
	Name    string `json:"name"`    // the test id, the file, or the site (file:line mutation)
	Differs string `json:"differs"` // what differs, the full run's side first
	Why     string `json:"why"`     // the selection's reason for what it did
}

// Verify item kinds.
const (
	VerifyTest      = "test"
	VerifyFootprint = "footprint"
	VerifyCoverage  = "coverage"
	VerifyMutant    = "mutant"
)

// Disagrees reports whether the selection missed something (exit 5).
func (v *VerifyReport) Disagrees() bool { return v != nil && len(v.Misses) > 0 }

// newVerify is a call's verify report before anything ran: whole is why no
// selection runs ("" when one does), hint why the suite cannot be measured.
func newVerify(whole, hint string) *VerifyReport {
	v := &VerifyReport{Misses: []VerifyItem{}, Flaky: []VerifyItem{}, flaky: map[string]bool{}}
	switch {
	case hint != "":
		v.Note = "the suite cannot be measured: " + hint
	case whole != "":
		v.Note = "no selection to verify: the suite ran whole (" + whole + ")"
	}
	return v
}

// runVerify runs the selection and keeps its merged outcome, then runs the
// whole suite, compares the two, re-runs the tests whose status differs and
// stores the whole suite's runs (a test the re-run calls flaky stored
// flaky, as --repeat stores one).
func runVerify(ctx context.Context, s *store.Store, tree *Tree, opts Options, j *job, mr *ModuleReport, stderr io.Writer,
	sel *impact.Selection, in impact.Input) error {
	v := mr.Verify
	start := time.Now()
	so, sdoc, why, err := runSelection(ctx, tree, opts, j, mr, stderr, sel, in)
	if err != nil {
		return err
	}
	if why != "" {
		v.Note = "no selection to verify: it fell back to a whole run (" + why + ")"
		return whole(ctx, s, tree, opts, j, mr, stderr, why)
	}
	v.SelectionSeconds = time.Since(start).Seconds()
	v.Selected, v.Carried = mr.Impact.Ran, mr.Impact.Carried
	// before the full run is stored: a run with the baseline's run key (its
	// inputs hash the same) replaces it in every snapshot (store.Tx.NewRun)
	if v.explain, err = newExplainer(ctx, in, sel); err != nil {
		return err
	}
	if !opts.Quiet {
		fmt.Fprintf(stderr, "%s: verify: running the whole suite\n", j.label())
	}
	if err := clearCallRaw(j); err != nil {
		return err
	}
	j.plan = invocationPlan(j.inv, j.env.Level)
	full, fdoc, _, err := runSelected(tree, opts, j, mr, stderr)
	if err != nil {
		return err
	}
	v.FullSeconds = full.seconds
	if fdoc != nil {
		j.plan.Footprints = func() (*footprint.Doc, error) { return fdoc, nil }
	}
	mr.Note = joinNotes(mr.Note, "verify: ran the whole suite too; the snapshot stores its runs")
	callOutcome(tree, opts, j, mr, full)
	v.sameKey = in.Runs.Has(store.Results) && in.Runs.Results.Key == j.key(in.Runs.Results.Key.Module, store.Results)
	if full.results == nil {
		v.Note = "nothing to compare: the whole suite wrote no results (" + joinNotes(full.resultErr, exitNote(full.exit)) + ")"
	} else {
		if err := compareRuns(opts, tree, j, stderr, v, so, sdoc, full, fdoc); err != nil {
			return err
		}
	}
	return store1(ctx, s, tree, j, layerWrites(j.env, j.plan, full, newFiles(tree), j.opts), full.seconds)
}

// compareRuns compares the selection's outcome so (footprints sdoc) with
// the whole suite's full (fdoc) into v, the tests whose status differs
// re-run once: those the re-run calls flaky are marked flaky in full.
func compareRuns(opts Options, tree *Tree, j *job, stderr io.Writer, v *VerifyReport, so outcome, sdoc *footprint.Doc,
	full outcome, fdoc *footprint.Doc) error {
	if so.coverage != nil {
		FillUnloaded(opts.Root, so.coverage, SourceFilesOf(opts.Root, j.env.Module.Lang, opts.Config.Paths.Exclude))
	}
	fs := newFiles(tree)
	c := &comparison{ex: v.explain, exists: func(p string) bool { return !strings.HasPrefix(p, ".coderefinery/") && fs.info(p).err == nil }}
	c.tests(so.results, full.results)
	c.footprints(sdoc, fdoc)
	if so.coverage != nil && full.coverage != nil {
		c.coverage(so.coverage, full.coverage, sdoc, fdoc)
	}
	again, err := rerun(j, opts, stderr, c.rerun)
	if err != nil {
		return err
	}
	c.settle(v, again)
	for id := range v.flaky {
		full.flaky[id] = true
	}
	v.Compared = true
	v.Tests = c.total
	v.settleHints()
	if !opts.Quiet {
		fmt.Fprintf(stderr, "%s: %s\n", j.label(), v.line())
	}
	return nil
}

// rerun runs the tests whose status differs once more, alone, at level 0
// (the whole suite when the runner cannot narrow), writing beside the full
// run's reports (still to be stored): their status there, or nil when
// nothing differs or the re-run wrote no results.
func rerun(j *job, opts Options, stderr io.Writer, ids []string) (map[string]testresult.Status, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	var sel runner.Selection
	if selects[j.inv.Runner.Name] {
		sel.Tests = ids
	}
	env, inv := j.env, j.inv
	env.Out = filepath.Join(j.env.Out, "verify-rerun")
	inv.Results, inv.CoverageDir = filepath.Join(env.Out, "results"), filepath.Join(env.Out, "coverage")
	p := familyPlan(inv, Level{}, sel)
	if p.Hint != "" {
		return nil, nil
	}
	if err := os.MkdirAll(env.Out, 0o777); err != nil {
		return nil, err
	}
	if p.Prepare != nil {
		if err := p.Prepare(); err != nil {
			return nil, fmt.Errorf("%s: preparing the verify re-run: %v", j.label(), err)
		}
	}
	if !opts.Quiet {
		fmt.Fprintf(stderr, "%s: verify: re-running %d %s whose status differs\n", j.label(), len(ids), plural(len(ids), "test", "tests"))
	}
	out := stderr
	if opts.Quiet {
		out = io.Discard
	}
	o := execute(env, p, 1, out, stderr, opts.Verbose)
	if o.results == nil {
		return nil, nil
	}
	got := map[string]testresult.Status{}
	for _, c := range o.results.Cases {
		got[c.ID] = c.Status
	}
	return got, nil
}

// difference is one VerifyItem before it is a miss or flaky.
type difference struct {
	item   VerifyItem
	status string   // a test whose status differs: its status in the full run (a re-run tells flaky from a miss)
	tests  []string // the tests a coverage or mutant difference is attributed to
}

// comparison compares a selection's merged outcome with the full run's.
type comparison struct {
	ex     *explainer
	exists func(path string) bool // a path the store keeps (the tree holds it)
	diffs  []difference
	rerun  []string        // tests whose status differs
	same   map[string]bool // tests whose status agrees (their footprints compare)
	off    map[string]bool // full-run tests some difference names
	total  int             // the full run's tests, parent rows left out
}

func cases(r *testresult.Run) map[string]testresult.Case {
	out := map[string]testresult.Case{}
	for _, c := range r.Cases {
		if !c.Parent {
			out[c.ID] = c
		}
	}
	return out
}

func unionKeys[V any](maps ...map[string]V) []string {
	set := map[string]bool{}
	for _, m := range maps {
		for k := range m {
			set[k] = true
		}
	}
	out := make([]string, 0, len(set))
	for k := range set {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// tests compares statuses, and which tests each side has.
func (c *comparison) tests(sel, full *testresult.Run) {
	a, b := cases(sel), cases(full)
	c.total, c.same, c.off = len(b), map[string]bool{}, map[string]bool{}
	for _, id := range unionKeys(a, b) {
		x, inSel := a[id]
		y, inFull := b[id]
		d := difference{item: VerifyItem{Kind: VerifyTest, Name: id}}
		switch {
		case !inSel:
			d.item.Differs = fmt.Sprintf("%s in the full run; the selection has no such test", y.Status)
			d.item.Why = c.ex.test(id, y.File)
		case !inFull:
			d.item.Differs = fmt.Sprintf("%s in the selection; the full run has no such test", x.Status)
			d.item.Why = c.ex.test(id, x.File)
		case x.Status != y.Status:
			d.item.Differs = fmt.Sprintf("%s in the full run, %s in the selection", y.Status, x.Status)
			d.item.Why = c.ex.test(id, y.File)
			d.status = string(y.Status)
			c.rerun = append(c.rerun, id)
		default:
			c.same[id] = true
			continue
		}
		if inFull {
			c.off[id] = true
		}
		c.diffs = append(c.diffs, d)
	}
}

// footprintLines is what a test executed in a file as the store keeps it:
// nothing for a file outside the doc's universe or gone from the tree.
func (c *comparison) footprintLines(doc *footprint.Doc, t *footprint.Test, p string) store.Bits {
	cov := t.Covered[p]
	if cov == nil || doc.Files[p] == nil || !c.exists(p) {
		return nil
	}
	return bitsOf(cov.Lines)
}

// footprints compares the lines each test executed, file by file, where
// both sides have the test's footprint and its status agrees.
func (c *comparison) footprints(sel, full *footprint.Doc) {
	if sel == nil || full == nil {
		return
	}
	for _, id := range unionKeys(sel.Tests, full.Tests) {
		x, y := sel.Tests[id], full.Tests[id]
		if x == nil || y == nil || !c.same[id] {
			continue
		}
		var parts []string
		for _, p := range unionKeys(x.Covered, y.Covered) {
			if d := lineDiff("lines of "+p, c.footprintLines(sel, x, p), c.footprintLines(full, y, p)); d != "" {
				parts = append(parts, d)
			}
		}
		if len(parts) == 0 {
			continue
		}
		c.off[id] = true
		c.diffs = append(c.diffs, difference{item: VerifyItem{Kind: VerifyFootprint, Name: id, Differs: strings.Join(parts, "; "),
			Why: c.ex.test(id, "")}, tests: []string{id}})
	}
}

// coverage compares each file's hit lines and, where both sides hold the
// tool's (not our parser's), its executable lines: the union rules of
// internal/stats. A file one side lacks has no hit lines there.
func (c *comparison) coverage(sel, full *Coverage, sdoc, fdoc *footprint.Doc) {
	for _, p := range unionKeys(sel.Files, full.Files) {
		if !c.exists(p) {
			continue
		}
		x, y := sel.Files[p], full.Files[p]
		var xh, yh store.Bits
		if x != nil {
			xh = bitsOf(x.Hit)
		}
		if y != nil {
			yh = bitsOf(y.Hit)
		}
		parts := []string{}
		if d := lineDiff("hit lines", xh, yh); d != "" {
			parts = append(parts, d)
		}
		if x != nil && y != nil && !x.Parsed && !y.Parsed {
			if d := lineDiff("executable lines", bitsOf(x.Lines), bitsOf(y.Lines)); d != "" {
				parts = append(parts, d)
			}
		}
		if len(parts) == 0 {
			continue
		}
		odd := store.Or(store.AndNot(xh, yh), store.AndNot(yh, xh))
		tests := runBy(p, odd, sdoc, fdoc)
		c.diffs = append(c.diffs, difference{item: VerifyItem{Kind: VerifyCoverage, Name: p, Differs: strings.Join(parts, "; "),
			Why: c.ex.coverage(tests)}, tests: tests})
	}
}

// runBy is the tests whose footprint, on either side, executes one of the
// lines of p.
func runBy(p string, lines store.Bits, docs ...*footprint.Doc) []string {
	set := map[string]bool{}
	for _, doc := range docs {
		if doc == nil {
			continue
		}
		for id, t := range doc.Tests {
			if cov := t.Covered[p]; cov != nil && store.Any(bitsOf(cov.Lines), lines) {
				set[id] = true
			}
		}
	}
	return unionKeys(set)
}

// settle splits the differences into misses and flaky ones: a test whose
// status in the re-run (again) differs from the full run's is flaky, and
// so is a footprint or coverage difference only flaky tests account for.
func (c *comparison) settle(v *VerifyReport, again map[string]testresult.Status) {
	for _, d := range c.diffs {
		if s, ok := again[d.item.Name]; ok && d.status != "" && string(s) != d.status {
			v.flaky[d.item.Name] = true
		}
	}
	for _, d := range c.diffs {
		flaky := d.status != "" && v.flaky[d.item.Name]
		if d.status != "" {
			if s, ok := again[d.item.Name]; ok {
				d.item.Differs += fmt.Sprintf(" (re-run alone: %s)", s)
			}
		}
		if d.status == "" && len(d.tests) > 0 {
			flaky = true
			for _, t := range d.tests {
				flaky = flaky && v.flaky[t]
			}
		}
		if flaky {
			v.Flaky = append(v.Flaky, d.item)
		} else {
			v.Misses = append(v.Misses, d.item)
		}
	}
	v.Agree = c.total - len(c.off)
}

// lineDiff says how two line sets differ ("" when equal): "hit lines: 2
// only in the full run (12-13), 1 only in the selection (20)".
func lineDiff(what string, sel, full store.Bits) string {
	onlyFull, onlySel := store.AndNot(full, sel).Ints(), store.AndNot(sel, full).Ints()
	if len(onlyFull) == 0 && len(onlySel) == 0 {
		return ""
	}
	var parts []string
	if len(onlyFull) > 0 {
		parts = append(parts, fmt.Sprintf("%d only in the full run (%s)", len(onlyFull), ranges(onlyFull)))
	}
	if len(onlySel) > 0 {
		parts = append(parts, fmt.Sprintf("%d only in the selection (%s)", len(onlySel), ranges(onlySel)))
	}
	return what + ": " + strings.Join(parts, ", ")
}

// ranges prints sorted lines as ranges, the first eight of them: "3-5, 9".
func ranges(lines []int) string {
	var out []string
	for i := 0; i < len(lines); {
		k := i
		for k+1 < len(lines) && lines[k+1] == lines[k]+1 {
			k++
		}
		if len(out) == 8 {
			out = append(out, "…")
			break
		}
		r := strconv.Itoa(lines[i])
		if k > i {
			r += "-" + strconv.Itoa(lines[k])
		}
		out = append(out, r)
		i = k + 1
	}
	return strings.Join(out, ", ")
}

// explainer is the selection's reason for each test: what it selected and
// why, what it carried and what the carried test's baseline footprint
// executes, and the changed files it left out. It reads the change as the
// selection did, through token digests: a changed file whose hunks are
// all comments and layout changed nothing, and a test of a changed test
// file whose own code did not change carries.
type explainer struct {
	picks       map[string]string   // selected base test -> why
	files       map[string]bool     // new or changed test files that ran whole
	retested    func(string) bool   // a test whose own code changed (impact.Selection.TestChanged)
	fileOf      map[string]string   // base test -> its test file
	testFiles   map[string]bool     // changed test files the selection read per test
	neutral     map[string]bool     // changed files (head paths) whose hunks changed only comments and layout
	dropped     map[string]bool     // base tests of a deleted test file
	base        map[string]bool     // the baseline's tests
	footprinted map[string]bool     // base tests with a footprint
	touches     map[string][]string // base test -> the changed files (head paths) its footprint executes
	changed     []string            // the suite's changed files (Selection.Changed)
	outside     []string            // changed files outside the suite's scope
	ignored     []string            // changed files impact.ignore matches
	unrun       []string            // the suite's changed files, not test files, no baseline footprint executes
}

// newExplainer reads the baseline's tests and footprints of the suite and
// sorts the change set as the selection saw it.
func newExplainer(ctx context.Context, in impact.Input, sel *impact.Selection) (*explainer, error) {
	e := &explainer{picks: map[string]string{}, files: map[string]bool{}, retested: sel.TestChanged, fileOf: map[string]string{},
		testFiles: map[string]bool{}, neutral: map[string]bool{}, dropped: map[string]bool{}, base: map[string]bool{},
		footprinted: map[string]bool{}, touches: map[string][]string{}, changed: sel.Changed}
	for _, p := range sel.Picks {
		e.picks[p.Key] = p.Why
	}
	for _, f := range sel.Files {
		e.files[f] = true
	}
	for _, p := range sel.Changed {
		if discover.IsTestFile(p) && !e.files[p] {
			e.testFiles[p] = true
		}
		if in.Tokens.Neutral(p) {
			e.neutral[p] = true
		}
	}
	for _, k := range sel.Dropped {
		e.dropped[k] = true
	}
	if in.Runs.Has(store.Results) {
		tests, err := in.Base.Store.Tests(ctx, in.Runs.Results.ID)
		if err != nil {
			return nil, err
		}
		for _, t := range tests {
			e.base[t.Key] = true
			if t.File != "" {
				e.fileOf[t.Key] = t.File
			}
		}
	}
	headOf, mine := map[string]string{}, map[string]bool{} // a changed file's base path -> its head path
	for _, p := range sel.Changed {
		mine[p] = true
		headOf[p] = p
		if f := in.Changes.Files[p]; f != nil && f.OldPath != "" {
			headOf[f.OldPath] = p
		}
	}
	run := map[string]bool{} // changed head paths some baseline footprint executes
	if in.Runs.Has(store.Footprints) {
		fps, err := in.Base.Store.Footprints(ctx, in.Runs.Footprints.ID)
		if err != nil {
			return nil, err
		}
		for _, fp := range fps {
			e.footprinted[fp.Test] = true
			if h, ok := headOf[fp.Path]; ok && fp.Lines.Count() > 0 {
				run[h] = true
				if !contains(e.touches[fp.Test], h) {
					e.touches[fp.Test] = append(e.touches[fp.Test], h)
				}
			}
		}
	}
	all := map[string]bool{}
	for p := range in.Changes.Files {
		all[p] = true
	}
	for p := range in.Changes.Deleted {
		all[p] = true
	}
	for _, p := range unionKeys(all) {
		switch {
		case mine[p]:
			if !run[p] && !discover.IsTestFile(p) {
				e.unrun = append(e.unrun, p)
			}
		case impact.Matches(in.Ignore, in.Module, p):
			e.ignored = append(e.ignored, p)
		default:
			e.outside = append(e.outside, p)
		}
	}
	return e, nil
}

// left is what the selection left out of the change: "; changed outside
// its scope: data/rates.txt; ignored (impact.ignore): README.md".
func (e *explainer) left() string {
	s := ""
	if len(e.outside) > 0 {
		s += "; changed outside its scope: " + listed(e.outside)
	}
	if len(e.ignored) > 0 {
		s += "; ignored (impact.ignore): " + listed(e.ignored)
	}
	return s
}

// listed is at most four paths, then how many more.
func listed(paths []string) string {
	if len(paths) <= 4 {
		return strings.Join(paths, ", ")
	}
	return strings.Join(paths[:4], ", ") + fmt.Sprintf(" and %d more", len(paths)-4)
}

// test is why the selection ran or carried a test (file: its test file,
// "" when unknown: the baseline's).
func (e *explainer) test(id, file string) string {
	if file == "" {
		file = e.fileOf[id]
	}
	switch {
	case e.picks[id] != "":
		return "selected: " + e.picks[id]
	case file != "" && e.files[file]:
		return "ran with its new or changed test file " + file
	case e.dropped[id]:
		return "dropped: its test file was deleted"
	case e.retested != nil && e.retested(id):
		return "selected: its own code changed in " + file + " (it runs with its test function)"
	case !e.base[id]:
		return "not in the baseline and its test file did not change: the selection runs new tests only in changed test files"
	case len(e.changed) == 0:
		return "carried: no change concerns the suite" + e.left()
	case e.testFiles[file]:
		return "carried: test body unchanged (" + file + " changed elsewhere, or only in comments and layout)" + e.left()
	case !e.footprinted[id]:
		return "carried: no footprint in the baseline (skipped there)" + e.left()
	case len(e.touches[id]) == 0:
		return "carried: its baseline footprint executes none of the changed files (" + listed(e.changed) + ")" + e.left()
	}
	var code, layout []string
	for _, p := range e.touches[id] {
		if e.neutral[p] {
			layout = append(layout, p)
		} else {
			code = append(code, p)
		}
	}
	if len(code) == 0 {
		return "carried: only comments/whitespace changed in " + listed(layout) + e.left()
	}
	why := "carried: its baseline footprint executes " + listed(code) + " but none of the changed functions"
	if len(layout) > 0 {
		why += "; only comments/whitespace changed in " + listed(layout)
	}
	return why + e.left()
}

// coverage is why the selection's coverage of a file differs: the reason
// of the tests that run the differing lines.
func (e *explainer) coverage(tests []string) string {
	if len(tests) == 0 {
		return "no test's footprint runs these lines (run at import or load time): the selection carries the baseline's"
	}
	more := ""
	if len(tests) > 1 {
		more = fmt.Sprintf(" (and %d more)", len(tests)-1)
	}
	return "run by " + tests[0] + more + ": " + e.test(tests[0], "")
}

// hints are what to do about misses: each changed file no baseline
// footprint executes, with the config that runs the suite whole when it
// changes (a test may read it); else a selection bug to report.
func (e *explainer) hints() []string {
	var out []string
	for _, p := range e.outside {
		out = append(out, p+" changed outside the suite's scope: if a test reads it, list it in measure.inputs (every suite then runs whole when it changes)")
	}
	for _, p := range e.ignored {
		out = append(out, p+" changed and impact.ignore matches it: if a test reads it, take it out of impact.ignore and list it in impact.full-run-on")
	}
	for _, p := range e.unrun {
		out = append(out, p+" changed and no baseline footprint executes it: if a test reads it, list it in impact.full-run-on")
	}
	return out
}

// settleHints sets the hints once every miss is in: none without a miss,
// a bug report when no changed file escaped the footprints.
func (v *VerifyReport) settleHints() {
	v.Hints = nil
	if len(v.Misses) == 0 {
		return
	}
	if v.explain != nil {
		v.Hints = v.explain.hints()
	}
	if len(v.Hints) == 0 {
		v.Hints = []string{"no changed file escaped the baseline footprints: this is a selection bug; please report it with this block (--json)"}
	}
	if v.sameKey {
		v.Hints = append(v.Hints, "the whole suite's inputs hash as the baseline's: no input the hash folds changed, so a plain measure "+
			"reuses the baseline's runs on this tree (and this run replaced them in the baseline snapshot); measure.inputs folds a file into the hash")
	}
}

// line is the stderr summary of the comparison.
func (v *VerifyReport) line() string {
	switch {
	case !v.Compared:
		return "verify: " + v.Note
	case len(v.Misses) > 0:
		return fmt.Sprintf("verify: %d selection %s (see the verify block)", len(v.Misses), plural(len(v.Misses), "miss", "misses"))
	}
	return fmt.Sprintf("verify: the full run agrees on %d of %d %s", v.Agree, v.Tests, plural(v.Tests, "test", "tests"))
}

// verifyMutants runs the call's mutants twice: as --affected does (changed
// functions mutated, the others carried from the baseline), then every site
// of the same scope (MutantsAll, nothing carried), whose run replaces the
// first (same run key) and is what the snapshot keeps; it compares the two
// per site (store.SiteKey).
func verifyMutants(ctx context.Context, s *store.Store, opts Options, req MutantsRequest, mr *ModuleReport, stderr io.Writer) (MutantsResult, error) {
	v := mr.Verify
	first, err := opts.Mutator(ctx, s, req)
	if err != nil {
		return first, err
	}
	before, flakyBefore, err := readMutants(ctx, s, first.RunID)
	if err != nil {
		return first, err
	}
	full := req
	full.Mode = MutantsAll
	full.Changed, full.BaseLine, full.BaseMutants, full.Renames, full.ChangedTests = nil, nil, 0, nil, nil
	if !opts.Quiet {
		fmt.Fprintf(stderr, "%s: verify: mutating every site of the scope\n", mr.label())
	}
	res, err := opts.Mutator(ctx, s, full)
	if err != nil {
		return res, err
	}
	after, flakyAfter, err := readMutants(ctx, s, res.RunID)
	if err != nil {
		return res, err
	}
	suspects, err := s.FlakyTests(ctx, req.Module.ID, req.Suite)
	if err != nil {
		return res, err
	}
	flaky := map[string]bool{}
	for _, set := range []map[string]bool{flakyBefore, flakyAfter, suspects, v.flaky} {
		for k := range set {
			flaky[k] = true
		}
	}
	v.Mutants = v.compareMutants(before, after, flaky)
	if first.Carried {
		v.Mutants.Note = "the selection reused the stored mutants run of the same inputs"
	}
	v.settleHints()
	return res, nil
}

// compareMutants compares the selection's sites (before) with the full
// run's (after) by store.SiteKey: outcome and killers. A difference that
// only a kill by the machine's limits or flaky killers account for is
// flaky.
func (v *VerifyReport) compareMutants(before, after map[string]siteView, flaky map[string]bool) *VerifyMutants {
	vm := &VerifyMutants{Sites: len(after)}
	for _, m := range before {
		switch {
		case m.CarriedFrom != 0:
			vm.Carried++
		case m.Outcome != store.Uncovered:
			vm.Ran++
		}
	}
	for _, key := range unionKeys(before, after) {
		x, inSel := before[key]
		y, inFull := after[key]
		item := VerifyItem{Kind: VerifyMutant, Name: siteName(y)}
		switch {
		case !inSel:
			item.Differs = verdictOf(y.Mutant) + " in the full run; the selection's run has no such site"
			item.Why = "the selection's run has no such site"
		case !inFull:
			item.Name = siteName(x)
			item.Differs = verdictOf(x.Mutant) + " in the selection; the full run has no such site"
			item.Why = mutantWhy(x.Mutant)
		case verdictOf(x.Mutant) != verdictOf(y.Mutant):
			item.Differs = verdictOf(y.Mutant) + " in the full run, " + verdictOf(x.Mutant) + " in the selection"
			item.Why = mutantWhy(x.Mutant)
			if loadBound(x.Mutant) || loadBound(y.Mutant) || onlyFlaky(x.KilledBy, y.KilledBy, flaky) {
				v.Flaky = append(v.Flaky, item)
				continue
			}
		default:
			vm.Agree++
			continue
		}
		v.Misses = append(v.Misses, item)
	}
	return vm
}

// siteView is a stored mutant with its function.
type siteView struct {
	store.Mutant
	fn store.Func
}

// readMutants is a mutants run's sites by store.SiteKey, and the tests its
// flaky rows name.
func readMutants(ctx context.Context, s *store.Store, run int64) (map[string]siteView, map[string]bool, error) {
	sites, flaky := map[string]siteView{}, map[string]bool{}
	if run == 0 {
		return sites, flaky, nil
	}
	ms, err := s.Mutants(ctx, run)
	if err != nil {
		return nil, nil, err
	}
	funcs, err := s.MutantFuncs(ctx, run)
	if err != nil {
		return nil, nil, err
	}
	for _, m := range ms {
		sites[store.SiteKey(funcs[m.Func], m)] = siteView{Mutant: m, fn: funcs[m.Func]}
	}
	tests, err := s.Tests(ctx, run)
	if err != nil {
		return nil, nil, err
	}
	for _, t := range tests {
		if t.Flaky {
			flaky[t.Key] = true
		}
	}
	return sites, flaky, nil
}

// siteName names a site: "pricing/pricing.go:17 < -> <=".
func siteName(m siteView) string {
	mutation := m.Label
	if mutation == "" {
		mutation = m.Original + " -> " + m.Replacement
	}
	return fmt.Sprintf("%s:%d %s", m.fn.Path, m.Line, mutation)
}

// verdictOf is a site's outcome and killers: "killed by a, b", "killed
// by <timeout>", "survived".
func verdictOf(m store.Mutant) string {
	switch {
	case m.Outcome != store.Killed:
		return string(m.Outcome)
	case len(m.KilledBy) > 0:
		return "killed by " + strings.Join(m.KilledBy, ", ")
	}
	return "killed by " + m.Sentinel
}

// mutantWhy is the selection's reason for a site's outcome.
func mutantWhy(m store.Mutant) string {
	if m.CarriedFrom != 0 {
		return "carried from the baseline's mutants run: its function did not change and no changed test runs it"
	}
	return "mutated in the selection's run"
}

// loadBound reports a kill by the machine's limits (time, memory): it
// depends on the load, as a flaky test does.
func loadBound(m store.Mutant) bool {
	return m.Sentinel == store.SentinelTimeout || m.Sentinel == store.SentinelMemory
}

// onlyFlaky reports whether two killer lists differ only by flaky tests.
func onlyFlaky(a, b []string, flaky map[string]bool) bool {
	in := func(list []string) map[string]bool {
		out := map[string]bool{}
		for _, k := range list {
			out[k] = true
		}
		return out
	}
	x, y := in(a), in(b)
	odd := 0
	for _, k := range unionKeys(x, y) {
		if x[k] != y[k] {
			if !flaky[k] {
				return false
			}
			odd++
		}
	}
	return odd > 0
}

// writeVerify prints a call's verify block.
func writeVerify(w io.Writer, label string, v *VerifyReport) {
	fmt.Fprintf(w, "\nVerify %s: --affected against the whole suite (the snapshot stores the whole suite's runs)\n", label)
	if !v.Compared {
		fmt.Fprintf(w, "  %s\n", v.Note)
	} else {
		fmt.Fprintf(w, "  tests: selected %d, carried %d; the full run agrees on %d of %d (selection %.1fs, full run %.1fs)\n",
			v.Selected, v.Carried, v.Agree, v.Tests, v.SelectionSeconds, v.FullSeconds)
	}
	if m := v.Mutants; m != nil {
		fmt.Fprintf(w, "  mutants: ran %d, carried %d; the full run agrees on %d of %d %s\n", m.Ran, m.Carried, m.Agree, m.Sites,
			plural(m.Sites, "site", "sites"))
		if m.Note != "" {
			fmt.Fprintf(w, "  mutants: %s\n", m.Note)
		}
	}
	items := func(title string, list []VerifyItem) {
		if len(list) == 0 {
			return
		}
		fmt.Fprintf(w, "  %s:\n", title)
		for _, it := range list {
			fmt.Fprintf(w, "    %s %s: %s\n      why: %s\n", it.Kind, it.Name, it.Differs, it.Why)
		}
	}
	items(fmt.Sprintf("%d selection %s", len(v.Misses), plural(len(v.Misses), "miss", "misses")), v.Misses)
	items(fmt.Sprintf("%d flaky (not misses: they differ again when re-run)", len(v.Flaky)), v.Flaky)
	for _, h := range v.Hints {
		fmt.Fprintf(w, "  hint: %s\n", h)
	}
	if (v.Compared || v.Mutants != nil) && len(v.Misses) == 0 {
		fmt.Fprintln(w, "  agrees: the selection stored what the whole suite stores")
	}
}

// verifyOf is the call's verify report (nil without --verify).
func (r *Report) verifyOf() (string, *VerifyReport) {
	for _, m := range r.Modules {
		if m.Verify != nil {
			return m.label(), m.Verify
		}
	}
	return "", nil
}
