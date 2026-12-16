package services

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"Noooste/garage-ui/internal/models"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/cors"
	"github.com/minio/minio-go/v7/pkg/credentials"
	"github.com/minio/minio-go/v7/pkg/lifecycle"
)

// ErrNoOwnerKey is returned when a bucket configuration call needs a key with
// the owner flag and none is attached to the bucket.
var ErrNoOwnerKey = errors.New("no owner key")

// ErrDestinationExists is returned by CopyObject when the destination already
// exists and overwriting was not requested.
var ErrDestinationExists = errors.New("destination already exists")

// ErrInvalidRequest marks errors caused by the caller's input.
var ErrInvalidRequest = errors.New("invalid request")

// maxCopyPrefixObjects caps how many objects a single prefix copy/move may
// touch, so a stray click on a huge folder can't tie up the server for hours.
const maxCopyPrefixObjects = 10000

// S3BucketOps is the set of S3 bucket-configuration and object-management
// operations beyond the basic object browser: lifecycle, CORS, incomplete
// multipart uploads, server-side copy/move and metadata editing.
type S3BucketOps interface {
	GetBucketLifecycle(ctx context.Context, bucketName string) (*models.LifecycleConfiguration, error)
	PutBucketLifecycle(ctx context.Context, bucketName string, cfg models.LifecycleConfiguration) error
	GetBucketCORS(ctx context.Context, bucketName string) (*models.CORSConfiguration, error)
	PutBucketCORS(ctx context.Context, bucketName string, cfg models.CORSConfiguration) error
	ListMultipartUploads(ctx context.Context, bucketName, prefix string) (*models.MultipartUploadList, error)
	AbortMultipartUploads(ctx context.Context, bucketName, key string) error
	CopyObject(ctx context.Context, srcBucket string, req models.CopyObjectRequest) (*models.CopyObjectResponse, error)
	UpdateObjectMetadata(ctx context.Context, bucketName, key string, update models.ObjectMetadataUpdate) error
	PresignUpload(ctx context.Context, bucketName, key string, expiresIn time.Duration) (string, error)
}

var _ S3BucketOps = (*S3Service)(nil)

// isS3Code reports whether err is an S3 error response with the given code.
func isS3Code(err error, codes ...string) bool {
	resp := minio.ToErrorResponse(err)
	for _, c := range codes {
		if resp.Code == c {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------- lifecycle

func lifecycleToModel(cfg *lifecycle.Configuration) *models.LifecycleConfiguration {
	out := &models.LifecycleConfiguration{Rules: []models.LifecycleRule{}}
	if cfg == nil {
		return out
	}
	for _, r := range cfg.Rules {
		rule := models.LifecycleRule{
			ID:      r.ID,
			Enabled: strings.EqualFold(r.Status, "Enabled"),
			Prefix:  r.Prefix,
		}
		f := r.RuleFilter
		switch {
		case f.And.Prefix != "" || f.And.ObjectSizeGreaterThan != 0 || f.And.ObjectSizeLessThan != 0:
			rule.Prefix = f.And.Prefix
			rule.ObjectSizeGreaterThan = f.And.ObjectSizeGreaterThan
			rule.ObjectSizeLessThan = f.And.ObjectSizeLessThan
		default:
			if f.Prefix != "" {
				rule.Prefix = f.Prefix
			}
			rule.ObjectSizeGreaterThan = f.ObjectSizeGreaterThan
			rule.ObjectSizeLessThan = f.ObjectSizeLessThan
		}
		if d := int(r.Expiration.Days); d > 0 {
			rule.ExpirationDays = d
		}
		if !r.Expiration.Date.IsZero() {
			t := r.Expiration.Date.Time
			rule.ExpirationDate = &t
		}
		if d := int(r.AbortIncompleteMultipartUpload.DaysAfterInitiation); d > 0 {
			rule.AbortIncompleteUploadsAfterDays = d
		}
		out.Rules = append(out.Rules, rule)
	}
	return out
}

// ValidateLifecycle checks a configuration against what Garage supports.
func ValidateLifecycle(cfg models.LifecycleConfiguration) error {
	seen := map[string]bool{}
	for i, r := range cfg.Rules {
		name := r.ID
		if name == "" {
			name = fmt.Sprintf("#%d", i+1)
		}
		if r.ID != "" {
			if seen[r.ID] {
				return fmt.Errorf("rule %s: duplicate rule ID", name)
			}
			seen[r.ID] = true
		}
		if r.ExpirationDays == 0 && r.ExpirationDate == nil && r.AbortIncompleteUploadsAfterDays == 0 {
			return fmt.Errorf("rule %s: set an expiration or an incomplete-upload cleanup", name)
		}
		if r.ExpirationDays != 0 && r.ExpirationDate != nil {
			return fmt.Errorf("rule %s: use either expiration days or an expiration date, not both", name)
		}
		if r.ExpirationDays < 0 || r.AbortIncompleteUploadsAfterDays < 0 {
			return fmt.Errorf("rule %s: day counts must be positive", name)
		}
		if r.ObjectSizeGreaterThan < 0 || r.ObjectSizeLessThan < 0 {
			return fmt.Errorf("rule %s: object sizes must be positive", name)
		}
		if r.ObjectSizeLessThan > 0 && r.ObjectSizeGreaterThan >= r.ObjectSizeLessThan {
			return fmt.Errorf("rule %s: the minimum size must be smaller than the maximum size", name)
		}
	}
	return nil
}

func lifecycleFromModel(cfg models.LifecycleConfiguration) *lifecycle.Configuration {
	out := lifecycle.NewConfiguration()
	for i, r := range cfg.Rules {
		id := r.ID
		if id == "" {
			id = fmt.Sprintf("rule-%d", i+1)
		}
		status := "Disabled"
		if r.Enabled {
			status = "Enabled"
		}
		rule := lifecycle.Rule{ID: id, Status: status}

		// Garage wants a single condition at the Filter level, or several
		// combined in an <And> block.
		conds := 0
		if r.Prefix != "" {
			conds++
		}
		if r.ObjectSizeGreaterThan > 0 {
			conds++
		}
		if r.ObjectSizeLessThan > 0 {
			conds++
		}
		if conds > 1 {
			rule.RuleFilter.And = lifecycle.And{
				Prefix:                r.Prefix,
				ObjectSizeGreaterThan: r.ObjectSizeGreaterThan,
				ObjectSizeLessThan:    r.ObjectSizeLessThan,
			}
		} else {
			rule.RuleFilter.Prefix = r.Prefix
			rule.RuleFilter.ObjectSizeGreaterThan = r.ObjectSizeGreaterThan
			rule.RuleFilter.ObjectSizeLessThan = r.ObjectSizeLessThan
		}

		if r.ExpirationDays > 0 {
			rule.Expiration.Days = lifecycle.ExpirationDays(r.ExpirationDays)
		}
		if r.ExpirationDate != nil {
			d := r.ExpirationDate.UTC()
			midnight := time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)
			rule.Expiration.Date = lifecycle.ExpirationDate{Time: midnight}
		}
		if r.AbortIncompleteUploadsAfterDays > 0 {
			rule.AbortIncompleteMultipartUpload.DaysAfterInitiation = lifecycle.ExpirationDays(r.AbortIncompleteUploadsAfterDays)
		}
		out.Rules = append(out.Rules, rule)
	}
	return out
}

// GetBucketLifecycle returns the lifecycle rules of a bucket (empty when none).
func (s *S3Service) GetBucketLifecycle(ctx context.Context, bucketName string) (*models.LifecycleConfiguration, error) {
	client, err := s.getMinioClient(ctx, bucketName, OpOwner)
	if err != nil {
		return nil, err
	}
	cfg, err := client.GetBucketLifecycle(ctx, bucketName)
	if err != nil {
		if isS3Code(err, "NoSuchLifecycleConfiguration") {
			return lifecycleToModel(nil), nil
		}
		return nil, fmt.Errorf("failed to get lifecycle configuration: %w", err)
	}
	return lifecycleToModel(cfg), nil
}

// PutBucketLifecycle replaces the lifecycle rules of a bucket. An empty rule
// list deletes the configuration.
func (s *S3Service) PutBucketLifecycle(ctx context.Context, bucketName string, cfg models.LifecycleConfiguration) error {
	if err := ValidateLifecycle(cfg); err != nil {
		return err
	}
	client, err := s.getMinioClient(ctx, bucketName, OpOwner)
	if err != nil {
		return err
	}
	// minio-go sends DeleteBucketLifecycle when the configuration is empty.
	if err := client.SetBucketLifecycle(ctx, bucketName, lifecycleFromModel(cfg)); err != nil {
		return fmt.Errorf("failed to set lifecycle configuration: %w", err)
	}
	return nil
}

// --------------------------------------------------------------------- CORS

var validCORSMethods = map[string]bool{"GET": true, "PUT": true, "POST": true, "DELETE": true, "HEAD": true}

// ValidateCORS checks a CORS configuration before sending it to Garage.
func ValidateCORS(cfg models.CORSConfiguration) error {
	for i, r := range cfg.Rules {
		if len(r.AllowedOrigins) == 0 {
			return fmt.Errorf("rule #%d: add at least one allowed origin", i+1)
		}
		if len(r.AllowedMethods) == 0 {
			return fmt.Errorf("rule #%d: add at least one allowed method", i+1)
		}
		for _, m := range r.AllowedMethods {
			if !validCORSMethods[strings.ToUpper(m)] {
				return fmt.Errorf("rule #%d: %q is not a valid CORS method", i+1, m)
			}
		}
		if r.MaxAgeSeconds < 0 {
			return fmt.Errorf("rule #%d: max age must be positive", i+1)
		}
	}
	return nil
}

func nonEmpty(in []string) []string {
	out := make([]string, 0, len(in))
	for _, v := range in {
		if v = strings.TrimSpace(v); v != "" {
			out = append(out, v)
		}
	}
	return out
}

// GetBucketCORS returns the CORS rules of a bucket (empty when none).
func (s *S3Service) GetBucketCORS(ctx context.Context, bucketName string) (*models.CORSConfiguration, error) {
	client, err := s.getMinioClient(ctx, bucketName, OpOwner)
	if err != nil {
		return nil, err
	}
	out := &models.CORSConfiguration{Rules: []models.CORSRule{}}
	cfg, err := client.GetBucketCors(ctx, bucketName)
	if err != nil {
		if isS3Code(err, "NoSuchCORSConfiguration") {
			return out, nil
		}
		return nil, fmt.Errorf("failed to get CORS configuration: %w", err)
	}
	if cfg == nil {
		return out, nil
	}
	for _, r := range cfg.CORSRules {
		out.Rules = append(out.Rules, models.CORSRule{
			ID:             r.ID,
			AllowedOrigins: r.AllowedOrigin,
			AllowedMethods: r.AllowedMethod,
			AllowedHeaders: r.AllowedHeader,
			ExposeHeaders:  r.ExposeHeader,
			MaxAgeSeconds:  r.MaxAgeSeconds,
		})
	}
	return out, nil
}

// PutBucketCORS replaces the CORS rules of a bucket. An empty rule list
// deletes the configuration.
func (s *S3Service) PutBucketCORS(ctx context.Context, bucketName string, cfg models.CORSConfiguration) error {
	if err := ValidateCORS(cfg); err != nil {
		return err
	}
	client, err := s.getMinioClient(ctx, bucketName, OpOwner)
	if err != nil {
		return err
	}
	if len(cfg.Rules) == 0 {
		// minio-go deletes the configuration when given nil.
		if err := client.SetBucketCors(ctx, bucketName, nil); err != nil && !isS3Code(err, "NoSuchCORSConfiguration") {
			return fmt.Errorf("failed to delete CORS configuration: %w", err)
		}
		return nil
	}
	rules := make([]cors.Rule, 0, len(cfg.Rules))
	for _, r := range cfg.Rules {
		methods := nonEmpty(r.AllowedMethods)
		for i := range methods {
			methods[i] = strings.ToUpper(methods[i])
		}
		rules = append(rules, cors.Rule{
			ID:            r.ID,
			AllowedOrigin: nonEmpty(r.AllowedOrigins),
			AllowedMethod: methods,
			AllowedHeader: nonEmpty(r.AllowedHeaders),
			ExposeHeader:  nonEmpty(r.ExposeHeaders),
			MaxAgeSeconds: r.MaxAgeSeconds,
		})
	}
	if err := client.SetBucketCors(ctx, bucketName, cors.NewConfig(rules)); err != nil {
		return fmt.Errorf("failed to set CORS configuration: %w", err)
	}
	return nil
}

// ------------------------------------------------------ multipart uploads

// ListMultipartUploads lists the incomplete multipart uploads of a bucket.
func (s *S3Service) ListMultipartUploads(ctx context.Context, bucketName, prefix string) (*models.MultipartUploadList, error) {
	client, err := s.getMinioClient(ctx, bucketName, OpRead)
	if err != nil {
		return nil, err
	}
	out := &models.MultipartUploadList{Uploads: []models.MultipartUpload{}}
	for u := range client.ListIncompleteUploads(ctx, bucketName, prefix, true) {
		if u.Err != nil {
			return nil, fmt.Errorf("failed to list incomplete uploads: %w", u.Err)
		}
		out.Uploads = append(out.Uploads, models.MultipartUpload{
			Key:          u.Key,
			UploadID:     u.UploadID,
			Initiated:    u.Initiated,
			Size:         u.Size,
			StorageClass: u.StorageClass,
		})
	}
	sort.Slice(out.Uploads, func(i, j int) bool { return out.Uploads[i].Initiated.Before(out.Uploads[j].Initiated) })
	return out, nil
}

// AbortMultipartUploads aborts every incomplete upload of one object key.
func (s *S3Service) AbortMultipartUploads(ctx context.Context, bucketName, key string) error {
	client, err := s.getMinioClient(ctx, bucketName, OpWrite)
	if err != nil {
		return err
	}
	if err := client.RemoveIncompleteUpload(ctx, bucketName, key); err != nil {
		return fmt.Errorf("failed to abort upload of %s: %w", key, err)
	}
	return nil
}

// ------------------------------------------------------------- copy / move

func (s *S3Service) objectExistsWith(ctx context.Context, client *minio.Client, bucket, key string) (bool, error) {
	_, err := client.StatObject(ctx, bucket, key, minio.StatObjectOptions{})
	if err == nil {
		return true, nil
	}
	if isS3Code(err, "NoSuchKey", "NotFound") || minio.ToErrorResponse(err).StatusCode == http.StatusNotFound {
		return false, nil
	}
	return false, err
}

// CopyObject copies or moves one object, or every object under a prefix when
// SourceKey ends with "/". The source and destination may be different buckets.
func (s *S3Service) CopyObject(ctx context.Context, srcBucket string, req models.CopyObjectRequest) (*models.CopyObjectResponse, error) {
	dstBucket := req.DestinationBucket
	if dstBucket == "" {
		dstBucket = srcBucket
	}
	if req.SourceKey == "" || req.DestinationKey == "" {
		return nil, fmt.Errorf("%w: source and destination keys are required", ErrInvalidRequest)
	}
	isPrefix := strings.HasSuffix(req.SourceKey, "/")
	if isPrefix && !strings.HasSuffix(req.DestinationKey, "/") {
		req.DestinationKey += "/"
	}
	if dstBucket == srcBucket && req.SourceKey == req.DestinationKey {
		return nil, fmt.Errorf("%w: source and destination are the same", ErrInvalidRequest)
	}
	if isPrefix && dstBucket == srcBucket && strings.HasPrefix(req.DestinationKey, req.SourceKey) {
		return nil, fmt.Errorf("%w: cannot copy a folder into itself", ErrInvalidRequest)
	}

	srcOp := OpRead
	if req.Move {
		srcOp |= OpWrite
	}
	var srcClient, dstClient *minio.Client
	var err error
	if dstBucket == srcBucket {
		op := srcOp | OpWrite
		srcClient, err = s.getMinioClient(ctx, srcBucket, op)
		dstClient = srcClient
	} else {
		// Garage checks both buckets against the key signing the
		// CopyObject request, so one key needs access to both.
		srcClient, err = s.getCrossBucketClient(ctx, srcBucket, srcOp, dstBucket, OpRead|OpWrite)
		dstClient = srcClient
	}
	if err != nil {
		return nil, err
	}

	type pair struct{ src, dst string }
	var pairs []pair
	if isPrefix {
		for obj := range srcClient.ListObjects(ctx, srcBucket, minio.ListObjectsOptions{Prefix: req.SourceKey, Recursive: true}) {
			if obj.Err != nil {
				return nil, fmt.Errorf("failed to list %s: %w", req.SourceKey, obj.Err)
			}
			pairs = append(pairs, pair{obj.Key, req.DestinationKey + strings.TrimPrefix(obj.Key, req.SourceKey)})
			if len(pairs) > maxCopyPrefixObjects {
				return nil, fmt.Errorf("%w: folder holds more than %d objects; use the S3 CLI for copies this large", ErrInvalidRequest, maxCopyPrefixObjects)
			}
		}
		if len(pairs) == 0 {
			return nil, fmt.Errorf("%w: folder %s is empty", ErrInvalidRequest, req.SourceKey)
		}
	} else {
		pairs = []pair{{req.SourceKey, req.DestinationKey}}
	}

	if !req.Overwrite {
		for _, p := range pairs {
			exists, err := s.objectExistsWith(ctx, dstClient, dstBucket, p.dst)
			if err != nil {
				return nil, fmt.Errorf("failed to check destination %s: %w", p.dst, err)
			}
			if exists {
				return nil, fmt.Errorf("%w: %s", ErrDestinationExists, p.dst)
			}
		}
	}

	resp := &models.CopyObjectResponse{}
	for _, p := range pairs {
		_, err := dstClient.CopyObject(ctx,
			minio.CopyDestOptions{Bucket: dstBucket, Object: p.dst},
			minio.CopySrcOptions{Bucket: srcBucket, Object: p.src},
		)
		if err != nil {
			resp.Failed = append(resp.Failed, p.src)
			continue
		}
		if req.Move {
			if err := srcClient.RemoveObject(ctx, srcBucket, p.src, minio.RemoveObjectOptions{}); err != nil {
				resp.Failed = append(resp.Failed, p.src)
				continue
			}
		}
		resp.Copied++
	}
	if resp.Copied == 0 && len(resp.Failed) > 0 {
		return resp, fmt.Errorf("could not copy any object; the access key may lack read access to %s or write access to %s", srcBucket, dstBucket)
	}
	return resp, nil
}

// --------------------------------------------------------------- metadata

// UpdateObjectMetadata rewrites the headers and user metadata of an object
// with a server-side copy onto itself (REPLACE directive).
func (s *S3Service) UpdateObjectMetadata(ctx context.Context, bucketName, key string, update models.ObjectMetadataUpdate) error {
	client, err := s.getMinioClient(ctx, bucketName, OpRead|OpWrite)
	if err != nil {
		return err
	}
	meta := map[string]string{}
	for k, v := range update.UserMetadata {
		k = strings.TrimSpace(k)
		if k == "" {
			continue
		}
		k = strings.TrimPrefix(strings.ToLower(k), "x-amz-meta-")
		meta[k] = v
	}
	contentType := update.ContentType
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	_, err = client.CopyObject(ctx,
		minio.CopyDestOptions{
			Bucket:             bucketName,
			Object:             key,
			ReplaceMetadata:    true,
			UserMetadata:       meta,
			ContentType:        contentType,
			CacheControl:       update.CacheControl,
			ContentDisposition: update.ContentDisposition,
			ContentEncoding:    update.ContentEncoding,
			ContentLanguage:    update.ContentLanguage,
		},
		minio.CopySrcOptions{Bucket: bucketName, Object: key},
	)
	if err != nil {
		return fmt.Errorf("failed to update metadata of %s: %w", key, err)
	}
	return nil
}

// PresignUpload returns a presigned PUT URL for uploading one object.
func (s *S3Service) PresignUpload(ctx context.Context, bucketName, key string, expiresIn time.Duration) (string, error) {
	client, err := s.getMinioClient(ctx, bucketName, OpWrite)
	if err != nil {
		return "", err
	}
	u, err := client.PresignedPutObject(ctx, bucketName, key, expiresIn)
	if err != nil {
		return "", fmt.Errorf("failed to presign upload: %w", err)
	}
	return u.String(), nil
}

// getCrossBucketClient returns a client signed with one key that satisfies
// srcOp on srcBucket and dstOp on dstBucket.
func (s *S3Service) getCrossBucketClient(ctx context.Context, srcBucket string, srcOp Operation, dstBucket string, dstOp Operation) (*minio.Client, error) {
	if s.config.S3AccessKey != "" {
		return s.getMinioClient(ctx, srcBucket, srcOp)
	}
	srcInfo, err := s.adminService.GetBucketInfoByAlias(ctx, srcBucket)
	if err != nil {
		return nil, fmt.Errorf("failed to get bucket info: %w", err)
	}
	dstInfo, err := s.adminService.GetBucketInfoByAlias(ctx, dstBucket)
	if err != nil {
		return nil, fmt.Errorf("failed to get bucket info: %w", err)
	}
	dstPerms := map[string]models.BucketKeyPermission{}
	for _, k := range dstInfo.Keys {
		dstPerms[k.AccessKeyID] = k.Permissions
	}
	for _, k := range srcInfo.Keys {
		dp, ok := dstPerms[k.AccessKeyID]
		if !ok || !srcOp.satisfies(k.Permissions) || !dstOp.satisfies(dp) {
			continue
		}
		details, err := s.adminService.GetKeyInfo(ctx, k.AccessKeyID, true)
		if err != nil || details.SecretAccessKey == nil {
			continue
		}
		return minio.New(s.config.Endpoint, &minio.Options{
			Creds:  credentials.NewStaticV4(details.AccessKeyID, *details.SecretAccessKey, ""),
			Secure: s.config.UseSSL,
			Region: s.config.Region,
		})
	}
	return nil, fmt.Errorf("no single access key can read %s and write %s; give one key access to both buckets", srcBucket, dstBucket)
}
