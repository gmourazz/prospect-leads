// Package outreach holds template rendering and the send-side domain rules.
package outreach

import (
	"math/rand"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// saoPauloLocation is loaded once; a missing tzdata falls back to UTC rather
// than failing the render (a slightly-off greeting beats a broken send).
var saoPauloLocation = func() *time.Location {
	loc, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return time.UTC
	}
	return loc
}()

// Greeting returns "Bom dia" / "Boa tarde" / "Boa noite" for the current
// time in Brasília — used by {{saudacao}}, which is deliberately NOT part of
// BuildVars: BuildVars gets computed once and persisted with the campaign
// target, while a greeting must reflect the moment each message actually
// goes out, so Render resolves it fresh on every call instead.
func Greeting(now time.Time) string {
	switch hour := now.In(saoPauloLocation).Hour(); {
	case hour < 12:
		return "Bom dia"
	case hour < 18:
		return "Boa tarde"
	default:
		return "Boa noite"
	}
}

var variablePattern = regexp.MustCompile(`\{\{\s*([a-z0-9_]+)\s*\}\}`)

// imageTokenPattern marks WHERE an attached image goes in the message, e.g.
// {{imagem_1}} for the first image in the template's Images list (1-based,
// matching the order they're shown/uploaded in the editor). A template with
// no such token keeps today's behavior: every attached image just rides
// along as a plain attachment, in list order, position unspecified.
var danglingComma = regexp.MustCompile(`[ 	]*,[ 	]*([!?.,])`)

var imageTokenPattern = regexp.MustCompile(`\{\{\s*imagem_(\d+)\s*\}\}`)

// HasImageTokens reports whether the body places at least one attached image
// at a specific spot instead of leaving all of them implicit attachments.
func HasImageTokens(body string) bool {
	return imageTokenPattern.MatchString(body)
}

// ImageTokenIndexes returns the 1-based image indexes referenced by {{imagem_N}}
// tokens in the body, in the order they appear.
func ImageTokenIndexes(body string) []int {
	var out []int
	for _, m := range imageTokenPattern.FindAllStringSubmatch(body, -1) {
		if n, err := strconv.Atoi(m[1]); err == nil && n > 0 {
			out = append(out, n)
		}
	}
	return out
}

// KnownVariables is the catalogue offered in the template editor.
var KnownVariables = []string{
	"nome_empresa",
	"nome_curto",
	"segmento",
	"cidade",
	"estado",
	"saudacao",
}

// ExtractVariables returns the sorted, deduplicated variable names used in a
// template body.
func ExtractVariables(body string) []string {
	seen := map[string]bool{}
	for _, m := range variablePattern.FindAllStringSubmatch(body, -1) {
		seen[m[1]] = true
	}
	out := make([]string, 0, len(seen))
	for v := range seen {
		out = append(out, v)
	}
	sort.Strings(out)
	return out
}

// UnknownVariables reports variables in the body that the system cannot fill.
func UnknownVariables(body string) []string {
	known := map[string]bool{}
	for _, v := range KnownVariables {
		known[v] = true
	}
	var out []string
	for _, v := range ExtractVariables(body) {
		if known[v] || imageTokenPattern.MatchString("{{"+v+"}}") {
			continue
		}
		out = append(out, v)
	}
	return out
}

// Render substitutes variables. A variable with no value is replaced by an
// empty string rather than left as literal "{{...}}" text, because a raw
// placeholder reaching a real person is worse than a missing word.
func Render(body string, vars map[string]string) string {
	out := variablePattern.ReplaceAllStringFunc(body, func(match string) string {
		// {{imagem_N}} is not a text variable — it marks where an attached
		// image goes and is left in place for the messaging gateway to
		// resolve against the template's actual image list.
		if imageTokenPattern.MatchString(match) {
			return match
		}
		name := variablePattern.FindStringSubmatch(match)[1]
		if name == "saudacao" {
			return Greeting(time.Now())
		}
		return vars[name]
	})
	// An empty name must not leave "Oi, !" behind: drop the dangling comma.
	out = danglingComma.ReplaceAllString(out, "$1")
	// Collapse the double spaces an empty substitution can leave behind.
	lines := strings.Split(out, "\n")
	for i, line := range lines {
		lines[i] = strings.TrimRight(regexp.MustCompile(`[ \t]{2,}`).ReplaceAllString(line, " "), " \t")
	}
	return strings.Join(lines, "\n")
}

// spinPattern matches a single-brace alternation like {Oi|Olá|Bom dia}. The
// required "|" is what keeps it from colliding with {{variavel}} syntax: a
// variable never contains a pipe, so the two can share the same body.
var spinPattern = regexp.MustCompile(`\{([^{}|]*\|[^{}]*)\}`)

// Spin picks one alternative per {a|b|c} group, so the same template produces
// a visibly different message every time.
//
// This is a WhatsApp-only concern and is applied only on that path. Sending
// hundreds of byte-identical messages from one number is the single loudest
// spam signal there is — far louder than the volume itself — because ordinary
// people never retype the same sentence perfectly. Email does not need it
// (and does not get it): inbox filters judge reputation and content, not
// repetition across unrelated recipients.
func Spin(body string) string {
	return spinPattern.ReplaceAllStringFunc(body, func(match string) string {
		options := strings.Split(match[1:len(match)-1], "|")
		return strings.TrimSpace(options[rand.Intn(len(options))])
	})
}

// ShortName picks the word a person would actually call the business by, for
// greetings like "Oi, Imperial!". Generic words ("Clínica", "Escritório",
// "Odontológico", "Barbearia") and tokens that are not names ("348") are
// skipped, and SHOUTED names are softened to "Noslider".
//
// When nothing name-like is left it returns "" on purpose: "Oi! Tudo bem?"
// reads like a person, "Oi, Odontológico!" reads like a script, and a
// recipient who feels spammed is the one who reports the number.
func ShortName(companyName string) string {
	for _, raw := range strings.Fields(companyName) {
		word := strings.TrimFunc(raw, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
		if !looksLikeName(word) || genericWords[strings.ToLower(word)] {
			continue
		}
		return softenCaps(word)
	}
	return ""
}

func looksLikeName(word string) bool {
	letters := 0
	for _, r := range word {
		if unicode.IsDigit(r) {
			return false
		}
		if unicode.IsLetter(r) {
			letters++
		}
	}
	return letters >= 2
}

// softenCaps turns "NOSLIDER" into "Noslider". Short all-caps words are
// usually initials ("KS", "KA") and stay as they are.
func softenCaps(word string) string {
	runes := []rune(word)
	if len(runes) <= 3 || strings.ToUpper(word) != word {
		return word
	}
	return string(runes[0]) + strings.ToLower(string(runes[1:]))
}

// genericWords are the business-type words that open so many Brazilian
// business names. Lowercase, with and without accents.
var genericWords = func() map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(`
		barbearia barber barbershop shop salao salão studio estudio estúdio espaco espaço centro
		clinica clínica consultorio consultório instituto laboratorio laboratório hospital
		odonto odontologia odontologico odontológico odontologica odontológica dentista ortho
		medicina medico médico medica médica med saude saúde vida popular
		escritorio escritório advocacia advogado advogada advogados adv juridico jurídico
		academia personal team fitness treinamento funcional assessoria esportiva
		dr dra drs doutor doutora sr sra
		de da do das dos e em
		loja casa grupo empresa
	`) {
		m[w] = true
	}
	return m
}()

// BuildVars assembles the substitution map for one target.
func BuildVars(companyName, segment, city, state string) map[string]string {
	return map[string]string{
		"nome_empresa": companyName,
		"nome_curto":   ShortName(companyName),
		"segmento":     strings.ToLower(segment),
		"cidade":       city,
		"estado":       state,
	}
}

// WhatsAppLink builds a click-to-chat URL (wa.me) with the message already
// typed into the compose box. It sends nothing by itself — the human presses
// send — which is exactly why opening it is never recorded as a delivered
// message.
func WhatsAppLink(phoneE164, body string) string {
	digits := strings.TrimPrefix(phoneE164, "+")
	return "https://wa.me/" + digits + "?text=" + url.QueryEscape(body)
}

// MessagePart is one bubble of a chat message: either text or an image.
// Email inlines images into one HTML body; WhatsApp has no such thing, so a
// template with images goes out as a short sequence of messages instead.
type MessagePart struct {
	Type string `json:"type"` // "text" | "image"
	Text string `json:"text,omitempty"`
	URL  string `json:"url,omitempty"`
}

// SplitParts turns a rendered body into chat bubbles, in reading order.
// Each {{imagem_N}} becomes the Nth image (1-based) at exactly that spot,
// and the text around it becomes the bubbles before and after. A body with
// no image token keeps every image, sent after the text. Tokens pointing at
// an image that does not exist are dropped rather than sent as literal text.
func SplitParts(body string, imageURLs []string) []MessagePart {
	parts := []MessagePart{}
	addText := func(s string) {
		if s = strings.TrimSpace(s); s != "" {
			parts = append(parts, MessagePart{Type: "text", Text: s})
		}
	}

	if !HasImageTokens(body) {
		addText(body)
		for _, u := range imageURLs {
			parts = append(parts, MessagePart{Type: "image", URL: u})
		}
		return parts
	}

	last := 0
	for _, m := range imageTokenPattern.FindAllStringSubmatchIndex(body, -1) {
		addText(body[last:m[0]])
		last = m[1]
		n, err := strconv.Atoi(body[m[2]:m[3]])
		if err == nil && n >= 1 && n <= len(imageURLs) {
			parts = append(parts, MessagePart{Type: "image", URL: imageURLs[n-1]})
		}
	}
	addText(body[last:])
	return parts
}
