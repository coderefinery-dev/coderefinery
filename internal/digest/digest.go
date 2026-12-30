// Package digest is what tells a changed function, test or file from an
// unchanged one (docs/design-cli.md §4.4, "token digests"): the digest of
// a span's token stream (syntax.Tokens over our own parser's tree), so a
// comment, whitespace or a blank line changes nothing, and the line digest
// of earlier versions for a language without a full parser (Clojure), a
// file the parser cannot read without errors, and the tests a project
// marks line-sensitive (impact.line-sensitive). One implementation: impact
// selection (--affected), the carry of test results, coverage and
// footprints, and mutant carry all decide "changed" through it.
package digest

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"sort"
	"strings"

	"github.com/coderefinery-dev/coderefinery/internal/coverage"
	"github.com/coderefinery-dev/coderefinery/internal/lang"
	"github.com/coderefinery-dev/coderefinery/internal/syntax"
)

// tokenPrefix marks a token digest; a line digest (the only digest before
// version t1) is bare hex. Stores keep both: a stored digest is compared
// with the head's digest of its own kind (Same).
const tokenPrefix = "t1:"

// IsToken reports whether a digest is a token digest.
func IsToken(d string) bool { return strings.HasPrefix(d, tokenPrefix) }

// File is one version of a source file, read for its digests.
type File struct {
	src    []byte
	lines  []string // coverage.SplitLines: the line digest's lines
	starts []int    // byte offset of each '\n' row
	events []syntax.Event
	tree   *syntax.Tree // nil without a token stream
	tokens bool         // events are the token stream (false: no parser, or a parse error)
}

// Parse reads text (decoded, as source.Read returns it) of the file at
// path: its token stream when our parser for the path's grammar reads it
// without an error, else only its lines.
func Parse(path, text string) *File {
	f := &File{src: []byte(text), lines: coverage.SplitLines(text), starts: []int{0}}
	for i, b := range f.src {
		if b == '\n' {
			f.starts = append(f.starts, i+1)
		}
	}
	grammar := lang.GrammarFor(path)
	if grammar == "" {
		return f
	}
	tree, err := lang.Parse(grammar, f.src)
	if err != nil || tree.Root.HasError() {
		return f
	}
	f.events, f.tree, f.tokens = syntax.Tokens(tree.Root, f.src), tree, true
	return f
}

// Tree is the file's syntax tree (nil without a token stream).
func (f *File) Tree() *syntax.Tree { return f.tree }

// Tokens reports whether the file has a token stream (else every digest
// of it is a line digest).
func (f *File) Tokens() bool { return f.tokens }

// Span is a function's (or a test's) place: 1-based inclusive lines, and
// its byte span when the reader records one (StartByte -1 otherwise).
type Span struct {
	StartLine, EndLine int
	StartByte, EndByte int
}

// Lines is a span of lines only.
func Lines(start, end int) Span {
	return Span{StartLine: start, EndLine: end, StartByte: -1, EndByte: -1}
}

// Bytes is the span's byte range [lo, hi): its own, else its lines'.
func (f *File) Bytes(s Span) (int, int) {
	if s.StartByte >= 0 && s.EndByte >= s.StartByte {
		return s.StartByte, s.EndByte
	}
	return f.Offset(s.StartLine), f.Offset(s.EndLine + 1)
}

// Offset is the byte offset of a 1-based line's first byte (the file's
// length past its last line).
func (f *File) Offset(line int) int {
	switch {
	case line < 1:
		return 0
	case line > len(f.starts):
		return len(f.src)
	}
	return f.starts[line-1]
}

// Line is the 1-based line of a byte offset.
func (f *File) Line(offset int) int {
	return sort.Search(len(f.starts), func(i int) bool { return f.starts[i] > offset })
}

// Column is the 0-based byte column of an offset.
func (f *File) Column(offset int) int { return offset - f.starts[f.Line(offset)-1] }

// Events is the file's token stream (nil without one).
func (f *File) Events() []syntax.Event { return f.events }

// Within is the index range [i, j) of the events inside the byte range
// [lo, hi): an event's position is monotonic along the stream.
func Within(events []syntax.Event, lo, hi int) (int, int) {
	i := sort.Search(len(events), func(k int) bool { return events[k].Pos() >= lo })
	j := sort.Search(len(events), func(k int) bool { return events[k].Pos() >= hi })
	return i, max(i, j)
}

// Digest is the span's digest: its token stream's (prefixed), else its
// line digest.
func (f *File) Digest(s Span) string {
	if !f.tokens {
		return f.LineDigest(s.StartLine, s.EndLine)
	}
	return Hash(f.Pick(f.Span(s)))
}

// Span is the indices of a span's own events (syntax.Inside).
func (f *File) Span(s Span) []int {
	lo, hi := f.Bytes(s)
	i, j := Within(f.events, lo, hi)
	return syntax.Inside(f.events, i, j, lo, hi)
}

// Pick is the events at the indices.
func (f *File) Pick(idx []int) []syntax.Event {
	out := make([]syntax.Event, len(idx))
	for k, i := range idx {
		out[k] = f.events[i]
	}
	return out
}

// LineDigest is the digest of earlier versions: sha256 of the lines
// start..end, each right-stripped (Python's str.rstrip), joined by "\n".
func (f *File) LineDigest(start, end int) string { return LineDigest(f.lines, start, end) }

// LineDigest is File.LineDigest over lines already split.
func LineDigest(lines []string, start, end int) string {
	lo, hi := max(start-1, 0), min(end, len(lines))
	var parts []string
	if lo < hi {
		parts = make([]string, hi-lo)
		for i, l := range lines[lo:hi] {
			parts[i] = strings.TrimRightFunc(l, IsPySpace)
		}
	}
	return SHA256(strings.Join(parts, "\n"))
}

// Hash is the token digest of a stream: each event's kind, type and text
// (lengths first, so no two streams write the same bytes), never its place.
func Hash(events []syntax.Event) string {
	h := sha256.New()
	var buf [binary.MaxVarintLen64]byte
	put := func(s string) {
		h.Write(buf[:binary.PutUvarint(buf[:], uint64(len(s)))])
		h.Write([]byte(s))
	}
	for _, e := range events {
		h.Write([]byte{byte(e.Kind)})
		put(e.Type)
		put(e.Text)
	}
	return tokenPrefix + hex.EncodeToString(h.Sum(nil))
}

// Equal reports whether two streams are the same tokens in the same tree
// shape (their places aside).
func Equal(a, b []syntax.Event) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i].Kind != b[i].Kind || a[i].Type != b[i].Type || a[i].Text != b[i].Text {
			return false
		}
	}
	return true
}

// LineEvents is the file as a stream of lines, one Token per '\n' row
// (right-stripped, blank rows kept): the stream line-sensitive tests are
// judged by, where any edit of a line, or a line added or removed, is a
// change.
func (f *File) LineEvents() []syntax.Event {
	out := make([]syntax.Event, len(f.starts))
	for i, start := range f.starts {
		end := len(f.src)
		if i+1 < len(f.starts) {
			end = f.starts[i+1] - 1
		}
		out[i] = syntax.Event{Kind: syntax.Token, Text: strings.TrimRightFunc(string(f.src[start:end]), IsPySpace), Start: start, End: end, At: start}
	}
	return out
}

// SHA256 is the hex sha256 of s.
func SHA256(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// IsPySpace is Python's str.isspace for one character.
func IsPySpace(r rune) bool {
	switch r {
	case ' ', '\t', '\n', '\v', '\f', '\r', 0x1c, 0x1d, 0x1e, 0x1f, 0x85, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000:
		return true
	}
	return r >= 0x2000 && r <= 0x200a
}

// Same reports whether a stored digest (a function's, or a form's) still
// holds for the head, whose digests of either kind are token and line:
// the stored digest is compared with the head's of its own kind, so a
// store written before token digests keeps carrying (by its line digest).
func Same(stored, token, line string) bool {
	if IsToken(stored) {
		return stored == token
	}
	return stored == line
}

// Combine is the digest of a group of digests (a form's functions, in
// order): sha256 of their concatenation, a token digest when every part
// is one.
func Combine(parts []string) string {
	token := len(parts) > 0
	for _, p := range parts {
		token = token && IsToken(p)
	}
	sum := SHA256(strings.Join(parts, ""))
	if token {
		return tokenPrefix + sum
	}
	return sum
}
