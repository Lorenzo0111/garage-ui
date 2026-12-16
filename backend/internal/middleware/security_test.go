package middleware

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestSecurityHeaders(t *testing.T) {
	app := fiber.New()
	app.Use(SecurityHeaders())
	app.Get("/x", func(c fiber.Ctx) error { return c.SendString("ok") })

	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/x", nil))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"X-Content-Type-Options":     "nosniff",
		"Referrer-Policy":            "same-origin",
		"X-Frame-Options":            "SAMEORIGIN",
		"Cross-Origin-Opener-Policy": "same-origin",
	}
	for h, v := range want {
		if got := resp.Header.Get(h); got != v {
			t.Errorf("%s = %q, want %q", h, got, v)
		}
	}
}

func TestContentSecurityPolicy_NoInlineScripts(t *testing.T) {
	for _, directive := range strings.Split(ContentSecurityPolicy, ";") {
		d := strings.TrimSpace(directive)
		if strings.HasPrefix(d, "script-src") && (strings.Contains(d, "unsafe-inline") || strings.Contains(d, "unsafe-eval")) {
			t.Errorf("script-src must not allow inline or eval: %q", d)
		}
	}
	for _, must := range []string{"frame-ancestors 'self'", "base-uri 'self'", "default-src 'self'"} {
		if !strings.Contains(ContentSecurityPolicy, must) {
			t.Errorf("CSP lacks %q", must)
		}
	}
}
