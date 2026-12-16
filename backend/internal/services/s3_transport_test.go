package services

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"Noooste/garage-ui/internal/config"
)

// Every call builds a minio client; they must all reuse one connection pool
// instead of dialing Garage again per request.
func TestS3_PerRequestClientsShareConnections(t *testing.T) {
	var dials atomic.Int32
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	srv.Config.ConnState = func(_ net.Conn, state http.ConnState) {
		if state == http.StateNew {
			dials.Add(1)
		}
	}
	srv.Start()
	defer srv.Close()

	s3 := NewS3Service(&config.GarageConfig{
		Endpoint:    strings.TrimPrefix(srv.URL, "http://"),
		Region:      "garage",
		S3AccessKey: "GKtest",
		S3SecretKey: "secret",
	}, nil)

	for i := 0; i < 5; i++ {
		client, err := s3.getMinioClient(context.Background(), "bucket", OpRead)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := client.BucketExists(context.Background(), "bucket"); err != nil {
			t.Fatalf("BucketExists: %v", err)
		}
	}
	if n := dials.Load(); n != 1 {
		t.Errorf("opened %d connections for 5 sequential requests, want 1", n)
	}
}
