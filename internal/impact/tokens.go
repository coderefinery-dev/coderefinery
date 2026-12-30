package impact

// The change set read through token digests (internal/digest, docs/
// design-cli.md §4.4): a hunk that only changed comments, whitespace or
// blank lines is neutral (it changes no function, no test, no line a
// coverage tool reports), a function whose token stream the head keeps is
// unchanged however its lines moved, and the lines of a neutral hunk map
// onto the head through their tokens, so what ran there is carried. The
// git line map stays the map of every line outside the hunks.
//
// A file is cut into regions: its outermost functions (crap's readers)
// and the rest (the code outside every function, each function left
// out). Two versions' tokens are paired where a region's stream is the
// same in both (all of them when the whole file's is). A hunk is neutral
// when every region it touches, on either side, is the same, and every
// token on its lines is paired. A file without a token stream on either
// side (no parser: Clojure; a parse error) has no neutral hunk, and its
// functions compare by line digest, as before token digests.

import (
	"sort"

	"github.com/coderefinery-dev/coderefinery/internal/change"
	"github.com/coderefinery-dev/coderefinery/internal/crap"
	"github.com/coderefinery-dev/coderefinery/internal/digest"
	"github.com/coderefinery-dev/coderefinery/internal/discover"
	"github.com/coderefinery-dev/coderefinery/internal/model"
	"github.com/coderefinery-dev/coderefinery/internal/source"
	"github.com/coderefinery-dev/coderefinery/internal/syntax"
)

// Tokens is a change set's token analysis, per changed file on demand.
// One serves a whole measure call: selection, carry and the mutants
// request read the same verdicts.
type Tokens struct {
	root, commit string
	changes      *change.Changes
	files        map[string]*tokenFile // by head path
}

// NewTokens reads the change set against commit through token digests.
func NewTokens(root, commit string, changes *change.Changes) *Tokens {
	return &Tokens{root: root, commit: commit, changes: changes, files: map[string]*tokenFile{}}
}

// tokenFile is one changed file's two versions.
type tokenFile struct {
	f          *change.File
	base, head *digest.File
	baseFns    []model.Function
	headFns    []model.Function
	// same holds each base function (by index) whose digest the head keeps
	same    map[int]bool
	neutral []bool       // per hunk of f
	lines   map[int]int  // base line -> head line on the lines of neutral hunks
	offsets map[int]int  // base offset -> head offset of the tokens' starts and ends there
	clashes map[int]bool // base offsets two head places claim (token ends meeting starts)
}

// file is the analysis of a head path (nil: unchanged, added or renamed,
// whose lines all count).
func (t *Tokens) file(p string) *tokenFile {
	if t == nil {
		return nil
	}
	if tf, ok := t.files[p]; ok {
		return tf
	}
	var tf *tokenFile
	if f := t.changes.Files[p]; f != nil && !f.Whole && f.OldPath == p && len(f.Hunks) > 0 && discover.LanguageOf(p) != "" {
		tf = t.analyze(p, f)
	}
	t.files[p] = tf
	return tf
}

func (t *Tokens) analyze(p string, f *change.File) *tokenFile {
	baseText := showBase(t.root, t.commit, p)
	headText := readHead(t.root, p)
	tf := &tokenFile{f: f, same: map[int]bool{}, neutral: make([]bool, len(f.Hunks)), lines: map[int]int{},
		offsets: map[int]int{}, clashes: map[int]bool{}}
	tf.base, tf.head = digest.Parse(p, baseText), digest.Parse(p, headText)
	tf.baseFns = functionsOf(t.root, p, baseText)
	tf.headFns = functionsOf(t.root, p, headText)
	pairs := pairFunctions(tf.baseFns, tf.headFns)
	for i, j := range pairs {
		if tf.base.Digest(spanOf(tf.baseFns[i])) == tf.head.Digest(spanOf(tf.headFns[j])) {
			tf.same[i] = true
		}
	}
	if tf.base.Tokens() && tf.head.Tokens() {
		tf.pair(pairs)
	}
	return tf
}

// functionsOf is crap's functions of one version of a file (nil when its
// reader cannot read it).
func functionsOf(root, p, text string) []model.Function {
	if text == "" {
		return nil
	}
	fns, err := crap.FunctionsInFile(discover.LanguageOf(p), source.DecodeReplace([]byte(text)), p, root)
	if err != nil {
		return nil
	}
	return fns
}

func spanOf(fn model.Function) digest.Span {
	return digest.Span{StartLine: fn.StartLine, EndLine: fn.EndLine, StartByte: fn.StartByte, EndByte: fn.EndByte}
}

// fnKey is a function's identity across versions: its name in its
// namespace and its rank among the functions of that name.
type fnKey struct {
	ns, name string
	nth      int
}

func keysOf(fns []model.Function) []fnKey {
	seen := map[[2]string]int{}
	out := make([]fnKey, len(fns))
	for i, fn := range fns {
		k := [2]string{fn.Namespace, fn.Name}
		out[i] = fnKey{fn.Namespace, fn.Name, seen[k]}
		seen[k]++
	}
	return out
}

// pairFunctions pairs base functions (by index) with the head's of the
// same identity.
func pairFunctions(base, head []model.Function) map[int]int {
	at := map[fnKey]int{}
	for j, k := range keysOf(head) {
		at[k] = j
	}
	out := map[int]int{}
	for i, k := range keysOf(base) {
		if j, ok := at[k]; ok {
			out[i] = j
		}
	}
	return out
}

// region is an outermost function's byte span (or several overlapping
// ones) and the event range it holds.
type region struct {
	lo, hi int   // bytes
	events []int // its own events (syntax.Inside), by index
	fns    []int // the functions it holds, by index
}

// regionsOf merges the functions' byte spans into disjoint regions.
func regionsOf(f *digest.File, fns []model.Function) []region {
	idx := make([]int, len(fns))
	for i := range idx {
		idx[i] = i
	}
	spans := make([][2]int, len(fns))
	for i, fn := range fns {
		spans[i][0], spans[i][1] = f.Bytes(spanOf(fn))
	}
	sort.SliceStable(idx, func(a, b int) bool { return spans[idx[a]][0] < spans[idx[b]][0] })
	var out []region
	for _, i := range idx {
		lo, hi := spans[i][0], spans[i][1]
		if n := len(out); n > 0 && lo < out[n-1].hi {
			out[n-1].hi = max(out[n-1].hi, hi)
			out[n-1].fns = append(out[n-1].fns, i)
			continue
		}
		out = append(out, region{lo: lo, hi: hi, fns: []int{i}})
	}
	for k := range out {
		i, j := digest.Within(f.Events(), out[k].lo, out[k].hi)
		out[k].events = syntax.Inside(f.Events(), i, j, out[k].lo, out[k].hi)
	}
	return out
}

// rest is the events outside every region, by index.
func rest(n int, regions []region) []int {
	in := map[int]bool{}
	for _, r := range regions {
		for _, e := range r.events {
			in[e] = true
		}
	}
	out := make([]int, 0, n-len(in))
	for e := 0; e < n; e++ {
		if !in[e] {
			out = append(out, e)
		}
	}
	return out
}

// pair pairs the two versions' tokens where their regions match, then
// marks the neutral hunks and maps their lines and places.
func (tf *tokenFile) pair(pairs map[int]int) {
	be, he := tf.base.Events(), tf.head.Events()
	match := map[int]int{} // base event -> head event
	pairRange := func(b, h []int) bool {
		if len(b) != len(h) {
			return false
		}
		for k := range b {
			x, y := be[b[k]], he[h[k]]
			if x.Kind != y.Kind || x.Type != y.Type || x.Text != y.Text {
				return false
			}
		}
		for k := range b {
			match[b[k]] = h[k]
		}
		return true
	}
	baseOK, headOK := map[int]bool{}, map[int]bool{} // regions (by index) whose stream is the same
	br, hr := regionsOf(tf.base, tf.baseFns), regionsOf(tf.head, tf.headFns)
	restOK := digest.Equal(be, he) && pairRange(all(len(be)), all(len(he))) // the whole file is the same: every region too
	if restOK {
		for k := range br {
			baseOK[k] = true
		}
		for k := range hr {
			headOK[k] = true
		}
	} else {
		tf.pairRegions(br, hr, pairs, baseOK, headOK, pairRange)
		restOK = pairRange(rest(len(be), br), rest(len(he), hr))
	}
	baseLines := tf.territory(tf.base, br, baseOK, restOK, match, true)
	headLines := tf.territory(tf.head, hr, headOK, restOK, match, false)
	for k, h := range tf.f.Hunks {
		ok := true
		for l := h.OldStart; ok && l < h.OldStart+h.OldLines; l++ {
			ok = baseLines(l)
		}
		for l := h.NewStart; ok && l < h.NewStart+h.NewLines; l++ {
			ok = headLines(l)
		}
		tf.neutral[k] = ok
	}
	tf.mapLines(be, he, match)
}

// pairRegions pairs each base region with the head region holding the
// same functions, when their streams are the same.
func (tf *tokenFile) pairRegions(br, hr []region, pairs map[int]int, baseOK, headOK map[int]bool, pairRange func(b, h []int) bool) {
	headRegion := map[int]int{} // head function -> its region
	for k, r := range hr {
		for _, fn := range r.fns {
			headRegion[fn] = k
		}
	}
	for k, r := range br {
		other := -1
		for _, fn := range r.fns {
			j, ok := pairs[fn]
			if !ok || other >= 0 && headRegion[j] != other {
				other = -1
				break
			}
			other = headRegion[j]
		}
		if other >= 0 && len(hr[other].fns) == len(r.fns) && pairRange(r.events, hr[other].events) {
			baseOK[k], headOK[other] = true, true
		}
	}
}

// all is the indices 0..n-1.
func all(n int) []int {
	out := make([]int, n)
	for i := range out {
		out[i] = i
	}
	return out
}

// territory reports, per line of one version, whether its changes are
// neutral there: every region the line meets is the same in both
// versions, the rest too when the line lies outside the regions, and
// every token starting on it is paired.
func (tf *tokenFile) territory(f *digest.File, regions []region, ok map[int]bool, restOK bool, match map[int]int, base bool) func(int) bool {
	paired := map[int]bool{}
	for b, h := range match {
		if base {
			paired[b] = true
		} else {
			paired[h] = true
		}
	}
	events := f.Events()
	return func(line int) bool {
		lo, hi := f.Offset(line), f.Offset(line+1)
		inside := false
		for k, r := range regions {
			if r.lo < hi && lo < r.hi {
				if !ok[k] {
					return false
				}
				inside = inside || r.lo <= lo && hi <= r.hi
			}
		}
		if !inside && !restOK {
			return false
		}
		i, j := digest.Within(events, lo, hi)
		for e := i; e < j; e++ {
			if events[e].Kind == syntax.Token && !paired[e] {
				return false
			}
		}
		return true
	}
}

// mapLines maps the lines of neutral hunks through their paired tokens: a
// base line maps when its tokens all sit on one head line that holds no
// token from elsewhere. Token starts and ends map their places.
func (tf *tokenFile) mapLines(be, he []syntax.Event, match map[int]int) {
	inHunk := map[int]bool{}
	for k, h := range tf.f.Hunks {
		if !tf.neutral[k] {
			continue
		}
		for l := h.OldStart; l < h.OldStart+h.OldLines; l++ {
			inHunk[l] = true
		}
	}
	to := map[int]int{}   // base line -> head line (-1: more than one)
	from := map[int]int{} // head line -> base line (-1: more than one)
	claim := func(m map[int]int, k, v int) {
		if old, ok := m[k]; ok && old != v {
			m[k] = -1
			return
		}
		m[k] = v
	}
	offset := func(b, h int) {
		if old, ok := tf.offsets[b]; ok && old != h {
			tf.clashes[b] = true
		}
		tf.offsets[b] = h
	}
	for b, h := range match {
		e := be[b]
		if e.Kind != syntax.Token {
			continue
		}
		bl := tf.base.Line(e.Start)
		if !inHunk[bl] {
			continue
		}
		hl := tf.head.Line(he[h].Start)
		claim(to, bl, hl)
		offset(e.Start, he[h].Start)
		offset(e.End, he[h].End)
	}
	for b, h := range match {
		if be[b].Kind == syntax.Token {
			claim(from, tf.head.Line(he[h].Start), tf.base.Line(be[b].Start))
		}
	}
	for bl, hl := range to {
		if hl > 0 && from[hl] == bl {
			tf.lines[bl] = hl
		}
	}
}

// neutralAll reports whether every hunk of the file is neutral.
func (tf *tokenFile) neutralAll() bool {
	for _, n := range tf.neutral {
		if !n {
			return false
		}
	}
	return len(tf.neutral) > 0
}

// Neutral reports whether the change to the head file p changed only
// comments, whitespace and blank lines (every hunk neutral; false for a
// file compared by lines, or added, renamed or unchanged).
func (t *Tokens) Neutral(p string) bool {
	tf := t.file(p)
	return tf != nil && tf.neutralAll()
}

// lineMap maps a base file's lines and places onto the head: the change's
// line map, and on the lines of its neutral hunks the token analysis's.
type lineMap struct {
	f  *change.File
	tf *tokenFile
}

// mapOf is the line map of a base path whose head file is f (nil: unchanged).
func (t *Tokens) mapOf(head string, f *change.File) lineMap {
	m := lineMap{f: f}
	if f != nil {
		m.tf = t.file(head)
	}
	return m
}

func (m lineMap) identity() bool { return m.f == nil || len(m.f.Hunks) == 0 && !m.f.Whole }

// line maps a base line (ok false: it changed, or no token tells where it went).
func (m lineMap) line(old int) (int, bool) {
	if m.identity() {
		return old, true
	}
	if n, ok := m.f.MapLine(old); ok {
		return n, true
	}
	if m.tf != nil {
		n, ok := m.tf.lines[old]
		return n, ok
	}
	return 0, false
}

// pos maps a base line and 1-based byte column.
func (m lineMap) pos(line, col int) (int, int, bool) {
	if m.identity() {
		return line, col, true
	}
	if n, ok := m.f.MapLine(line); ok {
		return n, col, true
	}
	if m.tf == nil {
		return 0, 0, false
	}
	if _, ok := m.tf.lines[line]; !ok {
		return 0, 0, false
	}
	b := m.tf.base.Offset(line) + col - 1
	h, ok := m.tf.offsets[b]
	if !ok || m.tf.clashes[b] {
		return 0, 0, false
	}
	return m.tf.head.Line(h), m.tf.head.Column(h) + 1, true
}

// Touches reports whether a change to the head file p touches head lines
// lo..hi other than in comments and layout (change.File.Touches, neutral
// hunks left out).
func (t *Tokens) Touches(p string, lo, hi int) bool {
	f := t.changes.Files[p]
	if f == nil {
		return false
	}
	tf := t.file(p)
	if tf == nil {
		return f.Touches(lo, hi)
	}
	for k, h := range f.Hunks {
		if !tf.neutral[k] && h.Touches(lo, hi) {
			return true
		}
	}
	return false
}

// MapLine maps a line of the base version of a head path onto the head
// (ok false: the line changed).
func (t *Tokens) MapLine(p string, old int) (int, bool) {
	return t.mapOf(p, t.changes.Files[p]).line(old)
}
