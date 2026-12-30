package syntax

import "strings"

// The token stream of a tree (docs/design-cli.md §4.4, "token digests"):
// what a change to the code is, with comments and layout left out. A
// function, a test or a whole file is unchanged when its stream is: the
// stream holds every leaf token's type and text and the tree's nesting,
// so `a b` and `ab` differ (two tokens, one), a Python statement moved
// into or out of a block differs (the block closes elsewhere), and a
// newline that ends a statement differs (Go, JavaScript); comments,
// whitespace and blank lines never enter it.

// CommentTypes are the comment node types of the pinned grammars: comments
// are code to no tool (dry's normal form drops them, token streams too).
var CommentTypes = map[string]bool{"comment": true, "line_comment": true, "block_comment": true,
	"documentation_comment": true, "doc_comment": true}

// atomicTypes are literals whose text is one token, read as it is: the
// content of a string matters, its inner nodes (escapes, fragments) and
// the bytes between them do not each make a token of their own.
var atomicTypes = map[string]bool{"string": true, "string_literal": true, "interpreted_string_literal": true,
	"raw_string_literal": true, "char_literal": true, "rune_literal": true, "character_literal": true,
	"template_string": true, "regex": true, "regex_literal": true, "text_block": true}

// EventKind is what a stream event is: a node opening, a node closing, or
// a token.
type EventKind uint8

const (
	Open EventKind = iota + 1
	Close
	Token
)

// Event is one entry of a token stream. Type is the node type; Text a
// token's text. Start and End are the token's or the node's byte span; At
// is where the event sits in the stream: a token at its start, an Open or
// a Close at the first or last token the node holds, so comments leading
// or trailing a node never move it, and At never decreases along a stream.
type Event struct {
	Kind       EventKind
	Type, Text string
	Start, End int
	At         int
}

// Pos is where the event sits (At).
func (e Event) Pos() int { return e.At }

// Skipped reports whether a node carries no code: a comment or another
// extra (a Python line continuation).
func Skipped(n *Node) bool { return n.Extra || CommentTypes[n.Type] }

// Tokens is the token stream of root in preorder: an Open, the children's
// events, a Close for each inner node but root; one Token per leaf, per atomic
// literal, and per run of text inside a node that no child covers but
// whitespace (a grammar leaving bytes outside its leaves). Comments and
// extras are left out with their subtrees.
func Tokens(root *Node, src []byte) []Event {
	var out []Event
	type frame struct {
		n    *Node
		next int // next child to visit
		pos  int // the byte after the last child visited
	}
	gap := func(from, to int) {
		if to <= from {
			return
		}
		text := string(src[from:to])
		trimmed := strings.TrimSpace(text)
		if trimmed == "" {
			return
		}
		start := from + strings.Index(text, trimmed)
		out = append(out, Event{Kind: Token, Text: trimmed, Start: start, End: start + len(trimmed), At: start})
	}
	leaf := func(n *Node) {
		out = append(out, Event{Kind: Token, Type: n.Type, Text: string(src[n.StartByte:n.EndByte]), Start: n.StartByte, End: n.EndByte, At: n.StartByte})
	}
	if Skipped(root) {
		return nil
	}
	if len(root.Children) == 0 || atomicTypes[root.Type] {
		leaf(root)
		return out
	}
	stack := []frame{{n: root, pos: root.StartByte}} // the root's own Open and Close are left out: it is the whole file
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		if top.next == len(top.n.Children) {
			gap(top.pos, top.n.EndByte)
			if len(stack) > 1 {
				out = append(out, Event{Kind: Close, Type: top.n.Type, Start: top.n.StartByte, End: top.n.EndByte})
			}
			stack = stack[:len(stack)-1]
			continue
		}
		c := top.n.Children[top.next]
		top.next++
		if Skipped(c) {
			top.pos = max(top.pos, c.EndByte)
			continue
		}
		gap(top.pos, c.StartByte)
		top.pos = max(top.pos, c.EndByte)
		if len(c.Children) == 0 || atomicTypes[c.Type] {
			leaf(c)
			continue
		}
		out = append(out, Event{Kind: Open, Type: c.Type, Start: c.StartByte, End: c.EndByte, At: -1})
		stack = append(stack, frame{n: c, pos: c.StartByte})
	}
	place(out, root.StartByte)
	return out
}

// place puts each Open at the token after it and each Close at the token
// before it (a node holding no token sits where the last token was).
func place(events []Event, start int) {
	next := -1
	for i := len(events) - 1; i >= 0; i-- {
		switch {
		case events[i].Kind == Token:
			next = events[i].At
		case events[i].Kind == Open && next >= 0:
			events[i].At = next
		}
	}
	last := start
	for i := range events {
		switch {
		case events[i].Kind == Token:
			last = events[i].At
		case events[i].Kind == Close, events[i].At < 0:
			events[i].At = last
		}
	}
}

// Inside is the indices of the events in [i, j) whose token starts, or
// whose node lies, within the byte range [lo, hi): a span's own events,
// without the Open and Close of the nodes enclosing it.
func Inside(events []Event, i, j, lo, hi int) []int {
	out := make([]int, 0, j-i)
	for k := i; k < j; k++ {
		e := events[k]
		if e.Kind == Token && e.Start >= lo && e.Start < hi || e.Kind != Token && e.Start >= lo && e.End <= hi {
			out = append(out, k)
		}
	}
	return out
}
