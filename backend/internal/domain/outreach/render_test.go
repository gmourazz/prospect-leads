package outreach

import (
	"testing"
	"time"
)

func TestGreeting(t *testing.T) {
	cases := []struct {
		hour int
		want string
	}{
		{0, "Bom dia"},
		{6, "Bom dia"},
		{11, "Bom dia"},
		{12, "Boa tarde"},
		{17, "Boa tarde"},
		{18, "Boa noite"},
		{23, "Boa noite"},
	}
	for _, c := range cases {
		now := time.Date(2026, 1, 15, c.hour, 0, 0, 0, saoPauloLocation)
		if got := Greeting(now); got != c.want {
			t.Errorf("Greeting at %dh = %q, want %q", c.hour, got, c.want)
		}
	}
}

func TestRender_Saudacao(t *testing.T) {
	out := Render("{{saudacao}}, {{nome_curto}}!", map[string]string{"nome_curto": "Imperial"})
	if out == "{{saudacao}}, Imperial!" {
		t.Fatal("saudacao was left as a literal token instead of being resolved")
	}
	valid := map[string]bool{"Bom dia": true, "Boa tarde": true, "Boa noite": true}
	greeting := out[:len(out)-len(", Imperial!")]
	if !valid[greeting] {
		t.Errorf("unexpected greeting %q in rendered output %q", greeting, out)
	}
}

func TestSpin_PicksOneAlternative(t *testing.T) {
	valid := map[string]bool{"Oi, Imperial!": true, "Olá, Imperial!": true, "Opa, Imperial!": true}
	seen := map[string]bool{}
	for i := 0; i < 200; i++ {
		got := Spin("{Oi|Olá|Opa}, Imperial!")
		if !valid[got] {
			t.Fatalf("Spin produced %q, which is not one of the alternatives", got)
		}
		seen[got] = true
	}
	// The whole point is variation: a spinner that always returns the first
	// option would pass the check above while defeating the feature.
	if len(seen) < 2 {
		t.Errorf("Spin never varied its output across 200 draws: %v", seen)
	}
}

func TestSpin_LeavesTemplateTokensAlone(t *testing.T) {
	// {{imagem_1}} survives Render and must survive Spin too — a pipe is what
	// marks an alternation, and a variable never contains one.
	body := "{{imagem_1}} e {{nome_empresa}}"
	if got := Spin(body); got != body {
		t.Errorf("Spin rewrote template tokens: %q", got)
	}
}

func TestSplitParts(t *testing.T) {
	imgs := []string{"/uploads/a.png", "/uploads/b.png"}

	t.Run("token places the image between texts", func(t *testing.T) {
		got := SplitParts("Oi!\n\nOlha 👇\n\n{{imagem_1}}\n\nPosso te mostrar?", imgs)
		want := []MessagePart{
			{Type: "text", Text: "Oi!\n\nOlha 👇"},
			{Type: "image", URL: "/uploads/a.png"},
			{Type: "text", Text: "Posso te mostrar?"},
		}
		assertParts(t, got, want)
	})

	t.Run("no token sends all images after the text", func(t *testing.T) {
		got := SplitParts("Oi!", imgs)
		want := []MessagePart{
			{Type: "text", Text: "Oi!"},
			{Type: "image", URL: "/uploads/a.png"},
			{Type: "image", URL: "/uploads/b.png"},
		}
		assertParts(t, got, want)
	})

	t.Run("token for a missing image is dropped, never sent as text", func(t *testing.T) {
		got := SplitParts("Oi! {{imagem_3}} tchau", imgs)
		want := []MessagePart{{Type: "text", Text: "Oi!"}, {Type: "text", Text: "tchau"}}
		assertParts(t, got, want)
	})

	t.Run("text only", func(t *testing.T) {
		assertParts(t, SplitParts("Oi!", nil), []MessagePart{{Type: "text", Text: "Oi!"}})
	})
}

func assertParts(t *testing.T, got, want []MessagePart) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("got %d parts %+v, want %d %+v", len(got), got, len(want), want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("part %d = %+v, want %+v", i, got[i], want[i])
		}
	}
}

func TestShortName(t *testing.T) {
	cases := map[string]string{
		"Barbearia Rayran":                         "Rayran",
		"Barbearia 348":                            "",
		"Barbearia :CORTE PRECISO":                 "Corte",
		"BARBEARIA NOSLIDER":                       "Noslider",
		"Consultório Odontológico Dra Juliana Que": "Juliana",
		"Clínica Odontológica DENTEBRAS Macapá":    "Dentebras",
		"Consultório Odontológico":                 "",
		"Escritório de Advocacia Dr. Joelton Leal": "Joelton",
		"Advogado Jean Dias":                       "Jean",
		"Dra. Ana Carolina Dias Cirurgiã-dentista": "Ana",
		"KS Infinit":                               "KS",
		"Imperial":                                 "Imperial",
	}
	for in, want := range cases {
		if got := ShortName(in); got != want {
			t.Errorf("ShortName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestRender_EmptyNameDropsComma(t *testing.T) {
	got := Render("Oi, {{nome_curto}}! Tudo bem?", map[string]string{"nome_curto": ""})
	if got != "Oi! Tudo bem?" {
		t.Errorf("got %q", got)
	}
}
