package routes

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"Noooste/garage-ui/internal/middleware"
)

// The SPA fallback joins the request path onto the dist directory. Fiber's
// c.Path() is the raw request path, so dot segments must never let a
// request climb out of the frontend directory.
func TestRoutes_SPAFallback_NoPathTraversal(t *testing.T) {
	dir := writeFrontend(t, testIndexHTML)
	if err := os.WriteFile(filepath.Join(dir, "secret.txt"), []byte("TOP-SECRET"), 0o644); err != nil {
		t.Fatalf("write secret: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "frontend", "secret.txt"), []byte("TOP-SECRET"), 0o644); err != nil {
		t.Fatalf("write secret: %v", err)
	}
	f := newBasePathApp(t, "")

	for _, p := range []string{
		"/../secret.txt",
		"/../../secret.txt",
		"/assets/../../secret.txt",
		"/assets/../../../secret.txt",
		"/%2e%2e/secret.txt",
		"/%2e%2e/%2e%2e/secret.txt",
		"/..%2fsecret.txt",
		"/..%2f..%2fsecret.txt",
		"/..\\..\\secret.txt",
	} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.URL.Path = p
		req.URL.RawPath = p
		req.RequestURI = p
		resp, err := f.App.Test(req)
		if err != nil {
			t.Fatalf("app.Test(%s): %v", p, err)
		}
		body, _ := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		if strings.Contains(string(body), "TOP-SECRET") {
			t.Errorf("GET %s leaked a file outside the frontend directory", p)
		}
	}
}

// The SPA shell carries the CSP under any base path; static assets do not
// need it.
func TestRoutes_SPAShellCarriesCSP(t *testing.T) {
	writeFrontend(t, testIndexHTML)
	f := newBasePathApp(t, testBasePath)
	for _, p := range []string{"/", testBasePath + "/buckets/x", "/login"} {
		resp, err := f.App.Test(httptest.NewRequest(http.MethodGet, p, nil))
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
		if got := resp.Header.Get("Content-Security-Policy"); got != middleware.ContentSecurityPolicy {
			t.Errorf("GET %s: CSP = %q", p, got)
		}
	}
}
