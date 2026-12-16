package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"Noooste/garage-ui/internal/models"
	"Noooste/garage-ui/internal/services"
	"Noooste/garage-ui/internal/services/mocks"

	"github.com/gofiber/fiber/v3"
)

func newConfigApp(admin *mocks.AdminMock, s3 *mocks.S3Mock) *fiber.App {
	h := NewBucketConfigHandler(admin, s3)
	app := fiber.New()
	app.Get("/b/:name/lifecycle", h.GetLifecycle)
	app.Put("/b/:name/lifecycle", h.PutLifecycle)
	app.Get("/b/:name/cors", h.GetCORS)
	app.Put("/b/:name/cors", h.PutCORS)
	app.Get("/b/:name/uploads", h.ListUploads)
	app.Post("/b/:name/uploads/abort", h.AbortUpload)
	app.Post("/b/:name/uploads/cleanup", h.CleanupUploads)
	app.Post("/b/:name/aliases", h.AddAlias)
	app.Post("/b/:name/aliases/remove", h.RemoveAlias)
	app.Post("/o/:bucket/copy", h.CopyObject)
	app.Put("/o/:bucket/metadata", h.UpdateMetadata)
	app.Post("/o/:bucket/presign-upload", h.PresignUpload)
	return app
}

func doJSON(t *testing.T, app *fiber.App, method, path, body string) (int, map[string]any) {
	t.Helper()
	var r io.Reader
	if body != "" {
		r = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, path, r)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func TestLifecycleHandlers(t *testing.T) {
	var saved models.LifecycleConfiguration
	s3 := &mocks.S3Mock{
		GetBucketLifecycleFn: func(_ context.Context, b string) (*models.LifecycleConfiguration, error) {
			return &saved, nil
		},
		PutBucketLifecycleFn: func(_ context.Context, b string, cfg models.LifecycleConfiguration) error {
			saved = cfg
			return nil
		},
	}
	app := newConfigApp(&mocks.AdminMock{}, s3)

	code, _ := doJSON(t, app, http.MethodPut, "/b/x/lifecycle", `{"rules":[{"id":"a","enabled":true}]}`)
	if code != 400 {
		t.Errorf("rule without action: status %d, want 400", code)
	}
	code, body := doJSON(t, app, http.MethodPut, "/b/x/lifecycle", `{"rules":[{"id":"a","enabled":true,"prefix":"logs/","expirationDays":30}]}`)
	if code != 200 {
		t.Fatalf("PUT status %d: %v", code, body)
	}
	rules := body["data"].(map[string]any)["rules"].([]any)
	if len(rules) != 1 || rules[0].(map[string]any)["expirationDays"].(float64) != 30 {
		t.Errorf("response rules = %v", rules)
	}
	code, _ = doJSON(t, app, http.MethodPut, "/b/x/lifecycle", `not json`)
	if code != 400 {
		t.Errorf("bad JSON: status %d", code)
	}
}

func TestLifecycleHandlers_NoOwnerKeyIs409(t *testing.T) {
	s3 := &mocks.S3Mock{
		GetBucketLifecycleFn: func(context.Context, string) (*models.LifecycleConfiguration, error) {
			return nil, fmt.Errorf("%w: grant owner", services.ErrNoOwnerKey)
		},
	}
	code, body := doJSON(t, newConfigApp(&mocks.AdminMock{}, s3), http.MethodGet, "/b/x/lifecycle", "")
	if code != 409 || body["error"].(map[string]any)["code"] != "NO_OWNER_KEY" {
		t.Errorf("status %d body %v", code, body)
	}
}

func TestCORSHandlers(t *testing.T) {
	var saved models.CORSConfiguration
	s3 := &mocks.S3Mock{
		GetBucketCORSFn: func(context.Context, string) (*models.CORSConfiguration, error) { return &saved, nil },
		PutBucketCORSFn: func(_ context.Context, _ string, c models.CORSConfiguration) error { saved = c; return nil },
	}
	app := newConfigApp(&mocks.AdminMock{}, s3)
	if code, _ := doJSON(t, app, http.MethodPut, "/b/x/cors", `{"rules":[{"allowedOrigins":["*"],"allowedMethods":["TRACE"]}]}`); code != 400 {
		t.Errorf("invalid method: status %d", code)
	}
	code, body := doJSON(t, app, http.MethodPut, "/b/x/cors", `{"rules":[{"allowedOrigins":["*"],"allowedMethods":["GET"]}]}`)
	if code != 200 || len(saved.Rules) != 1 {
		t.Errorf("status %d body %v", code, body)
	}
	if code, _ := doJSON(t, app, http.MethodGet, "/b/x/cors", ""); code != 200 {
		t.Errorf("GET status %d", code)
	}
	s3.GetBucketCORSFn = func(context.Context, string) (*models.CORSConfiguration, error) { return nil, fmt.Errorf("boom") }
	if code, _ := doJSON(t, app, http.MethodGet, "/b/x/cors", ""); code != 500 {
		t.Errorf("error GET status %d", code)
	}
}

func TestUploadHandlers(t *testing.T) {
	aborted := ""
	var cleanupAge time.Duration
	s3 := &mocks.S3Mock{
		ListMultipartUploadsFn: func(_ context.Context, _, prefix string) (*models.MultipartUploadList, error) {
			return &models.MultipartUploadList{Uploads: []models.MultipartUpload{{Key: prefix + "f", UploadID: "u"}}}, nil
		},
		AbortMultipartUploadsFn: func(_ context.Context, _, key string) error { aborted = key; return nil },
	}
	admin := &mocks.AdminMock{
		GetBucketInfoByAliasFn: func(context.Context, string) (*models.GarageBucketInfo, error) {
			return &models.GarageBucketInfo{ID: "id1"}, nil
		},
		CleanupIncompleteUploadsFn: func(_ context.Context, id string, age time.Duration) (int64, error) {
			cleanupAge = age
			return 4, nil
		},
	}
	app := newConfigApp(admin, s3)
	code, body := doJSON(t, app, http.MethodGet, "/b/x/uploads?prefix=p/", "")
	if code != 200 || !strings.Contains(fmt.Sprint(body), "p/f") {
		t.Errorf("list: %d %v", code, body)
	}
	if code, _ := doJSON(t, app, http.MethodPost, "/b/x/uploads/abort", `{}`); code != 400 {
		t.Errorf("abort without key: %d", code)
	}
	if code, _ := doJSON(t, app, http.MethodPost, "/b/x/uploads/abort", `{"key":"big.iso"}`); code != 200 || aborted != "big.iso" {
		t.Errorf("abort: %d %q", code, aborted)
	}
	code, body = doJSON(t, app, http.MethodPost, "/b/x/uploads/cleanup", `{"olderThanSeconds":86400}`)
	if code != 200 || cleanupAge != 24*time.Hour || body["data"].(map[string]any)["uploadsDeleted"].(float64) != 4 {
		t.Errorf("cleanup: %d %v %v", code, body, cleanupAge)
	}
	admin.CleanupIncompleteUploadsFn = func(context.Context, string, time.Duration) (int64, error) { return 0, services.ErrUnsupported }
	if code, _ := doJSON(t, app, http.MethodPost, "/b/x/uploads/cleanup", `{"olderThanSeconds":1}`); code != 501 {
		t.Errorf("unsupported cleanup: %d", code)
	}
}

func TestAliasHandlers(t *testing.T) {
	var added models.AddBucketAliasRequest
	var removed models.RemoveBucketAliasRequest
	admin := &mocks.AdminMock{
		GetBucketInfoByAliasFn: func(context.Context, string) (*models.GarageBucketInfo, error) {
			return &models.GarageBucketInfo{ID: "id1"}, nil
		},
		AddBucketAliasFn: func(_ context.Context, r models.AddBucketAliasRequest) (*models.GarageBucketInfo, error) {
			added = r
			return &models.GarageBucketInfo{ID: "id1"}, nil
		},
		RemoveBucketAliasFn: func(_ context.Context, r models.RemoveBucketAliasRequest) (*models.GarageBucketInfo, error) {
			removed = r
			return &models.GarageBucketInfo{ID: "id1"}, nil
		},
	}
	app := newConfigApp(admin, &mocks.S3Mock{})
	for _, bad := range []string{`{}`, `{"globalAlias":"a","localAlias":"b","accessKeyId":"k"}`, `{"localAlias":"b"}`} {
		if code, _ := doJSON(t, app, http.MethodPost, "/b/x/aliases", bad); code != 400 {
			t.Errorf("%s: status %d", bad, code)
		}
	}
	if code, _ := doJSON(t, app, http.MethodPost, "/b/x/aliases", `{"globalAlias":" www "}`); code != 200 || added.BucketID != "id1" || *added.GlobalAlias != "www" {
		t.Errorf("add global: %d %+v", code, added)
	}
	if code, _ := doJSON(t, app, http.MethodPost, "/b/x/aliases/remove", `{"localAlias":"mine","accessKeyId":"GK1"}`); code != 200 || *removed.LocalAlias != "mine" || *removed.AccessKeyID != "GK1" {
		t.Errorf("remove local: %d %+v", code, removed)
	}
	admin.GetBucketInfoByAliasFn = func(context.Context, string) (*models.GarageBucketInfo, error) { return nil, fmt.Errorf("nope") }
	if code, _ := doJSON(t, app, http.MethodPost, "/b/x/aliases", `{"globalAlias":"www"}`); code != 404 {
		t.Errorf("unknown bucket: %d", code)
	}
}

func TestCopyHandler(t *testing.T) {
	var got models.CopyObjectRequest
	s3 := &mocks.S3Mock{
		CopyObjectFn: func(_ context.Context, src string, r models.CopyObjectRequest) (*models.CopyObjectResponse, error) {
			got = r
			switch r.DestinationKey {
			case "exists":
				return nil, fmt.Errorf("%w: exists", services.ErrDestinationExists)
			case "same":
				return nil, fmt.Errorf("%w: source and destination are the same", services.ErrInvalidRequest)
			}
			return &models.CopyObjectResponse{Copied: 1}, nil
		},
	}
	app := newConfigApp(&mocks.AdminMock{}, s3)
	code, body := doJSON(t, app, http.MethodPost, "/o/b/copy", `{"sourceKey":"a","destinationKey":"b","move":true}`)
	if code != 200 || !got.Move || body["data"].(map[string]any)["copied"].(float64) != 1 {
		t.Errorf("copy: %d %v", code, body)
	}
	if code, _ := doJSON(t, app, http.MethodPost, "/o/b/copy", `{"sourceKey":"a","destinationKey":"exists"}`); code != 409 {
		t.Errorf("exists: %d", code)
	}
	code, body = doJSON(t, app, http.MethodPost, "/o/b/copy", `{"sourceKey":"a","destinationKey":"same"}`)
	if code != 400 || body["error"].(map[string]any)["message"] != "source and destination are the same" {
		t.Errorf("invalid: %d %v", code, body)
	}
}

func TestMetadataAndPresignUploadHandlers(t *testing.T) {
	var meta models.ObjectMetadataUpdate
	s3 := &mocks.S3Mock{
		UpdateObjectMetadataFn: func(_ context.Context, _, key string, u models.ObjectMetadataUpdate) error { meta = u; return nil },
		PresignUploadFn: func(_ context.Context, _, key string, d time.Duration) (string, error) {
			return "https://s3/" + key + "?sig", nil
		},
	}
	app := newConfigApp(&mocks.AdminMock{}, s3)
	if code, _ := doJSON(t, app, http.MethodPut, "/o/b/metadata", `{}`); code != 400 {
		t.Errorf("missing key: %d", code)
	}
	if code, _ := doJSON(t, app, http.MethodPut, "/o/b/metadata?key=a.html", `{"contentType":"text/html","userMetadata":{"k":"v"}}`); code != 200 || meta.ContentType != "text/html" || meta.UserMetadata["k"] != "v" {
		t.Errorf("metadata: %d %+v", code, meta)
	}
	for _, q := range []string{"", "?key=dir/", "?key=a&expires_in=0", "?key=a&expires_in=999999999"} {
		if code, _ := doJSON(t, app, http.MethodPost, "/o/b/presign-upload"+q, ""); code != 400 {
			t.Errorf("presign %q: %d", q, code)
		}
	}
	code, body := doJSON(t, app, http.MethodPost, "/o/b/presign-upload?key=in/x.zip&expires_in=600", "")
	if code != 200 || body["data"].(map[string]any)["url"] != "https://s3/in/x.zip?sig" {
		t.Errorf("presign: %d %v", code, body)
	}
}
