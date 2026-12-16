package middleware

import "github.com/gofiber/fiber/v3"

// ContentSecurityPolicy is sent with the SPA shell (index.html). It matches
// what the frontend build actually needs:
//
//   - scripts: only same-origin files. index.html loads theme-init.js as an
//     external file on purpose, and the Vite build emits no inline script.
//   - styles: 'unsafe-inline' because toasts and tooltips inject <style>
//     elements and React writes style attributes at runtime.
//   - img/media/frame/object: blob: for the object preview, which renders
//     downloaded objects (images, PDFs) from blob URLs; data: for inline
//     icons. Media previews stream from same-origin tokenized URLs.
//   - frame-ancestors 'self': no third-party site can frame the console.
//
// Blob documents inherit this policy, so an SVG opened from a preview blob
// cannot run inline scripts in the app's origin either.
const ContentSecurityPolicy = "default-src 'self'; " +
	"script-src 'self'; " +
	"style-src 'self' 'unsafe-inline'; " +
	"img-src 'self' data: blob:; " +
	"media-src 'self' blob:; " +
	"font-src 'self' data:; " +
	"connect-src 'self'; " +
	"frame-src 'self' blob:; " +
	"object-src 'self' blob:; " +
	"worker-src 'self' blob:; " +
	"base-uri 'self'; " +
	"form-action 'self'; " +
	"frame-ancestors 'self'"

// SecurityHeaders sets response headers that are safe for every route: the
// JSON API, object downloads, static assets and the SPA shell. The CSP is
// only attached to the SPA shell (see routes), since the Swagger UI relies
// on inline scripts.
func SecurityHeaders() fiber.Handler {
	return func(c fiber.Ctx) error {
		c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
		c.Set(fiber.HeaderReferrerPolicy, "same-origin")
		c.Set(fiber.HeaderXFrameOptions, "SAMEORIGIN")
		c.Set("Cross-Origin-Opener-Policy", "same-origin")
		return c.Next()
	}
}
