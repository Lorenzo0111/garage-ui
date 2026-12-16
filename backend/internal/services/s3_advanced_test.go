package services

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"Noooste/garage-ui/internal/config"
	"Noooste/garage-ui/internal/models"
)

// s3Req is one S3 request seen by the fake server.
type s3Req struct {
	Method string
	Path   string
	Query  string
	Body   string
	Header http.Header
}

// fakeS3 is a minimal S3 endpoint that records every request and answers
// with a per-test handler. It also serves the Garage admin calls used for
// credential lookup, granting the configured permissions on every bucket.
type fakeS3 struct {
	mu       sync.Mutex
	requests []s3Req
}

func (f *fakeS3) last(method string) *s3Req {
	f.mu.Lock()
	defer f.mu.Unlock()
	for i := len(f.requests) - 1; i >= 0; i-- {
		if f.requests[i].Method == method {
			r := f.requests[i]
			return &r
		}
	}
	return nil
}

func (f *fakeS3) count(method, pathSuffix string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, r := range f.requests {
		if r.Method == method && strings.HasSuffix(r.Path, pathSuffix) {
			n++
		}
	}
	return n
}

var bucketCounter int
var bucketCounterMu sync.Mutex

// freshBucket returns a bucket name never used before in this process, so the
// global credential cache can't leak permissions between tests.
func freshBucket(prefix string) string {
	bucketCounterMu.Lock()
	defer bucketCounterMu.Unlock()
	bucketCounter++
	return prefix + "-" + fakeItoa(bucketCounter)
}

func fakeItoa(n int) string {
	if n == 0 {
		return "0"
	}
	var b []byte
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	return string(b)
}

func newFakeS3Service(t *testing.T, perms models.BucketKeyPermission, s3Handler http.HandlerFunc) (*S3Service, *fakeS3) {
	t.Helper()
	f := &fakeS3{}
	secret := "secret"
	mux := http.NewServeMux()
	mux.HandleFunc("/v2/GetBucketInfo", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(&models.GarageBucketInfo{
			ID:   "bid-" + r.URL.Query().Get("globalAlias"),
			Keys: []models.BucketKeyInfo{{AccessKeyID: "AK", Permissions: perms}},
		})
	})
	mux.HandleFunc("/v2/GetKeyInfo", func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(&models.GarageKeyInfo{AccessKeyID: "AK", SecretAccessKey: &secret})
	})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/v2/") {
			mux.ServeHTTP(w, r)
			return
		}
		body, _ := io.ReadAll(r.Body)
		f.mu.Lock()
		f.requests = append(f.requests, s3Req{r.Method, r.URL.Path, r.URL.RawQuery, string(body), r.Header.Clone()})
		f.mu.Unlock()
		s3Handler(w, r)
	}))
	t.Cleanup(srv.Close)
	admin := NewGarageV2AdminService(&config.GarageConfig{AdminEndpoint: srv.URL, AdminToken: "t"}, "")
	return NewS3Service(&config.GarageConfig{Endpoint: srv.URL, Region: "garage"}, admin), f
}

var ownerPerms = models.BucketKeyPermission{Read: true, Write: true, Owner: true}

func ctx3(t *testing.T) context.Context {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(cancel)
	return ctx
}

// ------------------------------------------------------------- lifecycle

func TestLifecycle_PutSendsGarageCompatibleXML(t *testing.T) {
	s, f := newFakeS3Service(t, ownerPerms, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })
	date := time.Date(2027, 3, 4, 15, 0, 0, 0, time.UTC)
	err := s.PutBucketLifecycle(ctx3(t), freshBucket("lc-put"), models.LifecycleConfiguration{Rules: []models.LifecycleRule{
		{ID: "logs", Enabled: true, Prefix: "logs/", ExpirationDays: 30},
		{ID: "big", Enabled: false, Prefix: "tmp/", ObjectSizeGreaterThan: 1024, ExpirationDate: &date},
		{Enabled: true, AbortIncompleteUploadsAfterDays: 7},
	}})
	if err != nil {
		t.Fatalf("PutBucketLifecycle: %v", err)
	}
	req := f.last(http.MethodPut)
	if req == nil || !strings.Contains(req.Query, "lifecycle") {
		t.Fatalf("expected PUT ?lifecycle, got %+v", req)
	}
	for _, want := range []string{
		"<ID>logs</ID>", "<Status>Enabled</Status>", "<Prefix>logs/</Prefix>", "<Days>30</Days>",
		"<ID>big</ID>", "<Status>Disabled</Status>", "<And>", "<ObjectSizeGreaterThan>1024</ObjectSizeGreaterThan>",
		"<Date>2027-03-04T00:00:00Z</Date>",
		"<ID>rule-3</ID>", "<DaysAfterInitiation>7</DaysAfterInitiation>",
	} {
		if !strings.Contains(req.Body, want) {
			t.Errorf("lifecycle XML missing %s\n%s", want, req.Body)
		}
	}
	for _, unwanted := range []string{"Transition", "Noncurrent", "<Tag>"} {
		if strings.Contains(req.Body, unwanted) {
			t.Errorf("lifecycle XML contains unsupported element %s\n%s", unwanted, req.Body)
		}
	}
}

func TestLifecycle_EmptyDeletes(t *testing.T) {
	s, f := newFakeS3Service(t, ownerPerms, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })
	if err := s.PutBucketLifecycle(ctx3(t), freshBucket("lc-del"), models.LifecycleConfiguration{}); err != nil {
		t.Fatalf("PutBucketLifecycle: %v", err)
	}
	if f.last(http.MethodDelete) == nil {
		t.Fatal("expected a DELETE ?lifecycle request")
	}
}

func TestLifecycle_GetParsesRules(t *testing.T) {
	xmlBody := `<?xml version="1.0" encoding="UTF-8"?>
<LifecycleConfiguration><Rule><ID>r1</ID><Status>Enabled</Status>
<Filter><And><Prefix>a/</Prefix><ObjectSizeLessThan>500</ObjectSizeLessThan></And></Filter>
<Expiration><Days>10</Days></Expiration></Rule>
<Rule><ID>r2</ID><Status>Disabled</Status><Filter><Prefix>b/</Prefix></Filter>
<AbortIncompleteMultipartUpload><DaysAfterInitiation>3</DaysAfterInitiation></AbortIncompleteMultipartUpload></Rule>
</LifecycleConfiguration>`
	s, _ := newFakeS3Service(t, ownerPerms, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/xml")
		_, _ = io.WriteString(w, xmlBody)
	})
	cfg, err := s.GetBucketLifecycle(ctx3(t), freshBucket("lc-get"))
	if err != nil {
		t.Fatalf("GetBucketLifecycle: %v", err)
	}
	if len(cfg.Rules) != 2 {
		t.Fatalf("got %d rules, want 2", len(cfg.Rules))
	}
	r1, r2 := cfg.Rules[0], cfg.Rules[1]
	if r1.ID != "r1" || !r1.Enabled || r1.Prefix != "a/" || r1.ObjectSizeLessThan != 500 || r1.ExpirationDays != 10 {
		t.Errorf("rule 1 = %+v", r1)
	}
	if r2.ID != "r2" || r2.Enabled || r2.Prefix != "b/" || r2.AbortIncompleteUploadsAfterDays != 3 {
		t.Errorf("rule 2 = %+v", r2)
	}
}

func TestLifecycle_GetMissingIsEmpty(t *testing.T) {
	s, _ := newFakeS3Service(t, ownerPerms, func(w http.ResponseWriter, r *http.Request) {
		s3ErrorXML(w, 404, "NoSuchLifecycleConfiguration", "none")
	})
	cfg, err := s.GetBucketLifecycle(ctx3(t), freshBucket("lc-none"))
	if err != nil {
		t.Fatalf("GetBucketLifecycle: %v", err)
	}
	if cfg.Rules == nil || len(cfg.Rules) != 0 {
		t.Fatalf("want empty non-nil rules, got %#v", cfg.Rules)
	}
}

func TestLifecycle_NeedsOwnerKey(t *testing.T) {
	s, _ := newFakeS3Service(t, models.BucketKeyPermission{Read: true, Write: true}, func(w http.ResponseWriter, r *http.Request) {})
	_, err := s.GetBucketLifecycle(ctx3(t), freshBucket("lc-noowner"))
	if !errors.Is(err, ErrNoOwnerKey) {
		t.Fatalf("err = %v, want ErrNoOwnerKey", err)
	}
}

func TestValidateLifecycle(t *testing.T) {
	d := time.Now()
	cases := []struct {
		name string
		rule models.LifecycleRule
		ok   bool
	}{
		{"no action", models.LifecycleRule{ID: "a"}, false},
		{"days and date", models.LifecycleRule{ExpirationDays: 1, ExpirationDate: &d}, false},
		{"negative days", models.LifecycleRule{ExpirationDays: -1}, false},
		{"negative size", models.LifecycleRule{ExpirationDays: 1, ObjectSizeLessThan: -1}, false},
		{"bad size range", models.LifecycleRule{ExpirationDays: 1, ObjectSizeGreaterThan: 10, ObjectSizeLessThan: 5}, false},
		{"ok expiration", models.LifecycleRule{ExpirationDays: 1}, true},
		{"ok abort", models.LifecycleRule{AbortIncompleteUploadsAfterDays: 2}, true},
	}
	for _, c := range cases {
		err := ValidateLifecycle(models.LifecycleConfiguration{Rules: []models.LifecycleRule{c.rule}})
		if (err == nil) != c.ok {
			t.Errorf("%s: err = %v, want ok=%v", c.name, err, c.ok)
		}
	}
	dup := models.LifecycleConfiguration{Rules: []models.LifecycleRule{{ID: "x", ExpirationDays: 1}, {ID: "x", ExpirationDays: 2}}}
	if ValidateLifecycle(dup) == nil {
		t.Error("duplicate IDs should fail")
	}
}

// ------------------------------------------------------------------ CORS

func TestCORS_PutAndGet(t *testing.T) {
	stored := ""
	s, f := newFakeS3Service(t, ownerPerms, func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPut:
			stored = "set" // body was already consumed by the recorder
			w.WriteHeader(200)
		case http.MethodGet:
			if stored == "" {
				s3ErrorXML(w, 404, "NoSuchCORSConfiguration", "none")
				return
			}
			_, _ = io.WriteString(w, `<CORSConfiguration><CORSRule><AllowedOrigin>https://app.example</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>PUT</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><MaxAgeSeconds>600</MaxAgeSeconds></CORSRule></CORSConfiguration>`)
		case http.MethodDelete:
			w.WriteHeader(204)
		}
	})
	bucket := freshBucket("cors")
	cfg, err := s.GetBucketCORS(ctx3(t), bucket)
	if err != nil || len(cfg.Rules) != 0 {
		t.Fatalf("initial GetBucketCORS = %+v, %v", cfg, err)
	}
	err = s.PutBucketCORS(ctx3(t), bucket, models.CORSConfiguration{Rules: []models.CORSRule{{
		AllowedOrigins: []string{"https://app.example", " "},
		AllowedMethods: []string{"get", "put"},
		AllowedHeaders: []string{"*"},
		ExposeHeaders:  []string{"ETag"},
		MaxAgeSeconds:  600,
	}}})
	if err != nil {
		t.Fatalf("PutBucketCORS: %v", err)
	}
	put := f.last(http.MethodPut)
	if !strings.Contains(put.Query, "cors") || !strings.Contains(put.Body, "<AllowedMethod>GET</AllowedMethod>") {
		t.Errorf("unexpected PUT: %+v", put)
	}
	if strings.Contains(put.Body, "<AllowedOrigin> </AllowedOrigin>") {
		t.Error("blank origins should be dropped")
	}
	cfg, err = s.GetBucketCORS(ctx3(t), bucket)
	if err != nil || len(cfg.Rules) != 1 || cfg.Rules[0].MaxAgeSeconds != 600 || len(cfg.Rules[0].AllowedMethods) != 2 {
		t.Fatalf("GetBucketCORS = %+v, %v", cfg, err)
	}
	if err := s.PutBucketCORS(ctx3(t), bucket, models.CORSConfiguration{}); err != nil {
		t.Fatalf("delete CORS: %v", err)
	}
	if f.last(http.MethodDelete) == nil {
		t.Error("empty CORS should send DELETE")
	}
}

func TestValidateCORS(t *testing.T) {
	bad := []models.CORSRule{
		{AllowedMethods: []string{"GET"}},
		{AllowedOrigins: []string{"*"}},
		{AllowedOrigins: []string{"*"}, AllowedMethods: []string{"PATCH"}},
		{AllowedOrigins: []string{"*"}, AllowedMethods: []string{"GET"}, MaxAgeSeconds: -1},
	}
	for i, r := range bad {
		if ValidateCORS(models.CORSConfiguration{Rules: []models.CORSRule{r}}) == nil {
			t.Errorf("case %d should fail", i)
		}
	}
	if err := ValidateCORS(models.CORSConfiguration{Rules: []models.CORSRule{{AllowedOrigins: []string{"*"}, AllowedMethods: []string{"get"}}}}); err != nil {
		t.Errorf("valid rule rejected: %v", err)
	}
}

// --------------------------------------------------------- multipart

func TestMultipart_ListAndAbort(t *testing.T) {
	s, f := newFakeS3Service(t, ownerPerms, func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		switch {
		case r.Method == http.MethodGet && q.Has("uploads"):
			_, _ = io.WriteString(w, `<ListMultipartUploadsResult><Bucket>b</Bucket><IsTruncated>false</IsTruncated>
<Upload><Key>big.iso</Key><UploadId>u2</UploadId><Initiated>2026-01-02T00:00:00Z</Initiated></Upload>
<Upload><Key>old.bin</Key><UploadId>u1</UploadId><Initiated>2026-01-01T00:00:00Z</Initiated></Upload>
</ListMultipartUploadsResult>`)
		case r.Method == http.MethodGet && q.Has("uploadId"):
			_, _ = io.WriteString(w, `<ListPartsResult><IsTruncated>false</IsTruncated><Part><PartNumber>1</PartNumber><Size>100</Size><ETag>"x"</ETag></Part></ListPartsResult>`)
		case r.Method == http.MethodDelete:
			w.WriteHeader(204)
		default:
			w.WriteHeader(200)
		}
	})
	bucket := freshBucket("mpu")
	list, err := s.ListMultipartUploads(ctx3(t), bucket, "")
	if err != nil {
		t.Fatalf("ListMultipartUploads: %v", err)
	}
	if len(list.Uploads) != 2 || list.Uploads[0].Key != "old.bin" {
		t.Fatalf("uploads not sorted oldest first: %+v", list.Uploads)
	}
	if err := s.AbortMultipartUploads(ctx3(t), bucket, "big.iso"); err != nil {
		t.Fatalf("AbortMultipartUploads: %v", err)
	}
	if f.count(http.MethodDelete, "/big.iso") == 0 {
		t.Error("expected DELETE ?uploadId on big.iso")
	}
}

// -------------------------------------------------------------- copy

// copyHandler serves a tiny object store: HEAD reports existence from the
// `existing` set, PUT with x-amz-copy-source copies, DELETE removes.
func copyHandler(existing map[string]bool, list string) http.HandlerFunc {
	var mu sync.Mutex
	return func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		path := strings.TrimPrefix(r.URL.Path, "/")
		switch r.Method {
		case http.MethodHead:
			if existing[path] {
				w.Header().Set("Content-Length", "1")
				w.Header().Set("ETag", `"e"`)
				w.Header().Set("Last-Modified", time.Now().UTC().Format(http.TimeFormat))
				w.WriteHeader(200)
				return
			}
			w.WriteHeader(404)
		case http.MethodGet:
			w.Header().Set("Content-Type", "application/xml")
			_, _ = io.WriteString(w, list)
		case http.MethodPut:
			if r.Header.Get("X-Amz-Copy-Source") == "" {
				w.WriteHeader(400)
				return
			}
			existing[path] = true
			_, _ = io.WriteString(w, `<CopyObjectResult><ETag>"e"</ETag><LastModified>2026-01-01T00:00:00Z</LastModified></CopyObjectResult>`)
		case http.MethodDelete:
			delete(existing, path)
			w.WriteHeader(204)
		}
	}
}

func TestCopy_SingleObjectRename(t *testing.T) {
	bucket := freshBucket("cp")
	existing := map[string]bool{bucket + "/a.txt": true}
	s, f := newFakeS3Service(t, ownerPerms, copyHandler(existing, ""))
	resp, err := s.CopyObject(ctx3(t), bucket, models.CopyObjectRequest{SourceKey: "a.txt", DestinationKey: "b.txt", Move: true})
	if err != nil {
		t.Fatalf("CopyObject: %v", err)
	}
	if resp.Copied != 1 {
		t.Errorf("copied = %d", resp.Copied)
	}
	put := f.last(http.MethodPut)
	if put == nil || !strings.HasSuffix(put.Path, "/b.txt") || !strings.Contains(put.Header.Get("X-Amz-Copy-Source"), "a.txt") {
		t.Errorf("unexpected copy request %+v", put)
	}
	if existing[bucket+"/a.txt"] || !existing[bucket+"/b.txt"] {
		t.Errorf("after move: %v", existing)
	}
}

func TestCopy_RefusesOverwrite(t *testing.T) {
	bucket := freshBucket("cpo")
	existing := map[string]bool{bucket + "/a.txt": true, bucket + "/b.txt": true}
	s, _ := newFakeS3Service(t, ownerPerms, copyHandler(existing, ""))
	_, err := s.CopyObject(ctx3(t), bucket, models.CopyObjectRequest{SourceKey: "a.txt", DestinationKey: "b.txt"})
	if !errors.Is(err, ErrDestinationExists) {
		t.Fatalf("err = %v, want ErrDestinationExists", err)
	}
	_, err = s.CopyObject(ctx3(t), bucket, models.CopyObjectRequest{SourceKey: "a.txt", DestinationKey: "b.txt", Overwrite: true})
	if err != nil {
		t.Fatalf("overwrite copy: %v", err)
	}
}

func TestCopy_Prefix(t *testing.T) {
	bucket := freshBucket("cpp")
	list := `<ListBucketResult><IsTruncated>false</IsTruncated>
<Contents><Key>photos/1.jpg</Key><Size>1</Size></Contents>
<Contents><Key>photos/sub/2.jpg</Key><Size>1</Size></Contents></ListBucketResult>`
	existing := map[string]bool{}
	s, _ := newFakeS3Service(t, ownerPerms, copyHandler(existing, list))
	resp, err := s.CopyObject(ctx3(t), bucket, models.CopyObjectRequest{SourceKey: "photos/", DestinationKey: "archive/2026"})
	if err != nil {
		t.Fatalf("CopyObject: %v", err)
	}
	if resp.Copied != 2 || !existing[bucket+"/archive/2026/1.jpg"] || !existing[bucket+"/archive/2026/sub/2.jpg"] {
		t.Fatalf("resp=%+v existing=%v", resp, existing)
	}
}

func TestCopy_InvalidRequests(t *testing.T) {
	s, _ := newFakeS3Service(t, ownerPerms, copyHandler(map[string]bool{}, ""))
	bucket := freshBucket("cpi")
	for _, req := range []models.CopyObjectRequest{
		{SourceKey: "", DestinationKey: "x"},
		{SourceKey: "a", DestinationKey: "a"},
		{SourceKey: "a/", DestinationKey: "a/b/"},
	} {
		if _, err := s.CopyObject(ctx3(t), bucket, req); !errors.Is(err, ErrInvalidRequest) {
			t.Errorf("%+v: err = %v, want ErrInvalidRequest", req, err)
		}
	}
}

func TestCopy_CrossBucket(t *testing.T) {
	src, dst := freshBucket("src"), freshBucket("dst")
	existing := map[string]bool{src + "/a.txt": true}
	s, _ := newFakeS3Service(t, ownerPerms, copyHandler(existing, ""))
	if _, err := s.CopyObject(ctx3(t), src, models.CopyObjectRequest{SourceKey: "a.txt", DestinationBucket: dst, DestinationKey: "a.txt"}); err != nil {
		t.Fatalf("cross-bucket copy: %v", err)
	}
	if !existing[dst+"/a.txt"] {
		t.Errorf("destination missing: %v", existing)
	}
}

// ------------------------------------------------------------ metadata

func TestUpdateObjectMetadata_ReplacesHeaders(t *testing.T) {
	bucket := freshBucket("meta")
	existing := map[string]bool{bucket + "/index.html": true}
	s, f := newFakeS3Service(t, ownerPerms, copyHandler(existing, ""))
	err := s.UpdateObjectMetadata(ctx3(t), bucket, "index.html", models.ObjectMetadataUpdate{
		ContentType:  "text/html",
		CacheControl: "max-age=60",
		UserMetadata: map[string]string{"X-Amz-Meta-Owner": "ops", " ": "skip"},
	})
	if err != nil {
		t.Fatalf("UpdateObjectMetadata: %v", err)
	}
	put := f.last(http.MethodPut)
	if put.Header.Get("X-Amz-Metadata-Directive") != "REPLACE" {
		t.Errorf("directive = %q", put.Header.Get("X-Amz-Metadata-Directive"))
	}
	if put.Header.Get("Content-Type") != "text/html" || put.Header.Get("Cache-Control") != "max-age=60" {
		t.Errorf("headers = %v", put.Header)
	}
	if put.Header.Get("X-Amz-Meta-Owner") != "ops" {
		t.Errorf("user metadata not sent: %v", put.Header)
	}
}

func TestPresignUpload(t *testing.T) {
	s, _ := newFakeS3Service(t, ownerPerms, func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `<LocationConstraint>garage</LocationConstraint>`)
	})
	u, err := s.PresignUpload(ctx3(t), freshBucket("ps"), "drop/file.zip", time.Hour)
	if err != nil {
		t.Fatalf("PresignUpload: %v", err)
	}
	if !strings.Contains(u, "drop/file.zip") || !strings.Contains(u, "X-Amz-Signature") {
		t.Errorf("url = %s", u)
	}
}
