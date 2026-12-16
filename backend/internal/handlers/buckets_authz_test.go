package handlers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"Noooste/garage-ui/internal/authz"
	"Noooste/garage-ui/internal/models"
	"Noooste/garage-ui/internal/services/mocks"

	"github.com/gofiber/fiber/v3"
)

func teamSubject() authz.Subject {
	return authz.Subject{
		ID: "alice",
		Bindings: []authz.Binding{{
			BucketPrefixes: []string{"backend-"},
			Permissions:    authz.PermSet{"bucket.list": {}, "bucket.read": {}, "object.read": {}},
		}},
	}
}

func TestFilterBucketsForSubject(t *testing.T) {
	buckets := []models.BucketInfo{
		{Name: "backend-api"},
		{Name: "backend-assets"},
		{Name: "data-warehouse"},
	}
	got := filterBucketsForSubject(buckets, teamSubject())
	if len(got) != 2 {
		t.Fatalf("filtered to %d buckets, want 2", len(got))
	}
	for _, b := range got {
		if b.Name == "data-warehouse" {
			t.Error("data-warehouse must be filtered out")
		}
		if len(b.EffectivePermissions) == 0 {
			t.Errorf("%s: effective_permissions must be populated", b.Name)
		}
	}
}

func TestFilterBucketsAdminSeesAll(t *testing.T) {
	buckets := []models.BucketInfo{{Name: "a"}, {Name: "b"}}
	got := filterBucketsForSubject(buckets, authz.AdminSubject("root"))
	if len(got) != 2 {
		t.Fatalf("admin sees %d buckets, want 2", len(got))
	}
}

// Bucket details are fetched only for buckets the subject may list, and in
// parallel rather than one admin call after another.
func TestListBuckets_FetchesDetailsOnlyForVisibleBucketsInParallel(t *testing.T) {
	admin := &mocks.AdminMock{}
	admin.ListBucketsFn = func(context.Context) ([]models.ListBucketsResponseItem, error) {
		return []models.ListBucketsResponseItem{
			{ID: "1", GlobalAliases: []string{"backend-a"}},
			{ID: "2", GlobalAliases: []string{"backend-b"}},
			{ID: "3", GlobalAliases: []string{"backend-c"}},
			{ID: "4", GlobalAliases: []string{"data-warehouse"}},
		}, nil
	}
	var mu sync.Mutex
	fetched := map[string]bool{}
	inFlight, maxInFlight := 0, 0
	release := make(chan struct{})
	admin.GetBucketInfoByAliasFn = func(_ context.Context, alias string) (*models.GarageBucketInfo, error) {
		mu.Lock()
		fetched[alias] = true
		inFlight++
		if inFlight > maxInFlight {
			maxInFlight = inFlight
		}
		if inFlight == 3 {
			close(release)
		}
		mu.Unlock()
		select {
		case <-release:
		case <-time.After(2 * time.Second):
		}
		mu.Lock()
		inFlight--
		mu.Unlock()
		return &models.GarageBucketInfo{ID: alias, Objects: 7}, nil
	}

	h := NewBucketHandler(admin, nil)
	app := fiber.New()
	app.Get("/buckets", func(c fiber.Ctx) error {
		c.Locals(authz.SubjectLocalsKey, teamSubject())
		return h.ListBuckets(c)
	})
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/buckets", nil))
	if err != nil {
		t.Fatal(err)
	}
	var body struct {
		Data models.BucketListResponse `json:"data"`
	}
	decodeJSON(t, resp.Body, &body)

	if fetched["data-warehouse"] {
		t.Error("details fetched for a bucket the subject cannot list")
	}
	if maxInFlight < 3 {
		t.Errorf("at most %d detail calls ran at once, want the 3 visible buckets in parallel", maxInFlight)
	}
	if body.Data.Count != 3 {
		t.Fatalf("count = %d, want 3", body.Data.Count)
	}
	for i, b := range body.Data.Buckets {
		if want := []string{"backend-a", "backend-b", "backend-c"}[i]; b.Name != want {
			t.Errorf("bucket %d = %s, want %s (order preserved)", i, b.Name, want)
		}
		if b.ObjectCount == nil || *b.ObjectCount != 7 {
			t.Errorf("%s: object count missing", b.Name)
		}
	}
}
