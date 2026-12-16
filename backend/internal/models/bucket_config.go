package models

import "time"

// LifecycleRule is one bucket lifecycle rule, limited to what Garage
// implements: expiration (after N days or on a date) and aborting
// incomplete multipart uploads, filtered by prefix and object size.
type LifecycleRule struct {
	ID      string `json:"id"`
	Enabled bool   `json:"enabled"`

	// Filter. Empty prefix and zero sizes match every object.
	Prefix                string `json:"prefix,omitempty"`
	ObjectSizeGreaterThan int64  `json:"objectSizeGreaterThan,omitempty"`
	ObjectSizeLessThan    int64  `json:"objectSizeLessThan,omitempty"`

	// Actions. At least one must be set.
	ExpirationDays                  int        `json:"expirationDays,omitempty"`
	ExpirationDate                  *time.Time `json:"expirationDate,omitempty"`
	AbortIncompleteUploadsAfterDays int        `json:"abortIncompleteUploadsAfterDays,omitempty"`
}

// LifecycleConfiguration is the full set of lifecycle rules of a bucket.
type LifecycleConfiguration struct {
	Rules []LifecycleRule `json:"rules"`
}

// CORSRule is one bucket CORS rule.
type CORSRule struct {
	ID             string   `json:"id,omitempty"`
	AllowedOrigins []string `json:"allowedOrigins"`
	AllowedMethods []string `json:"allowedMethods"`
	AllowedHeaders []string `json:"allowedHeaders,omitempty"`
	ExposeHeaders  []string `json:"exposeHeaders,omitempty"`
	MaxAgeSeconds  int      `json:"maxAgeSeconds,omitempty"`
}

// CORSConfiguration is the full set of CORS rules of a bucket.
type CORSConfiguration struct {
	Rules []CORSRule `json:"rules"`
}

// MultipartUpload is an incomplete multipart upload.
type MultipartUpload struct {
	Key          string    `json:"key"`
	UploadID     string    `json:"uploadId"`
	Initiated    time.Time `json:"initiated"`
	Size         int64     `json:"size"`
	StorageClass string    `json:"storageClass,omitempty"`
}

// MultipartUploadList is the response for listing incomplete uploads.
type MultipartUploadList struct {
	Uploads []MultipartUpload `json:"uploads"`
}

// AbortUploadRequest aborts the incomplete uploads of one object key.
type AbortUploadRequest struct {
	Key string `json:"key"`
}

// CleanupUploadsRequest aborts every incomplete upload older than the given age.
type CleanupUploadsRequest struct {
	OlderThanSeconds int64 `json:"olderThanSeconds"`
}

// CleanupUploadsResponse reports how many uploads were aborted.
type CleanupUploadsResponse struct {
	UploadsDeleted int64 `json:"uploadsDeleted"`
}

// CopyObjectRequest copies (or moves) an object or a whole prefix.
// When SourceKey ends with "/", every object under that prefix is copied
// and DestinationKey is treated as the destination prefix.
type CopyObjectRequest struct {
	SourceKey         string `json:"sourceKey"`
	DestinationBucket string `json:"destinationBucket"`
	DestinationKey    string `json:"destinationKey"`
	// Move deletes the source after a successful copy (rename).
	Move bool `json:"move"`
	// Overwrite allows replacing an existing destination object.
	Overwrite bool `json:"overwrite"`
}

// CopyObjectResponse reports the outcome of a copy or move.
type CopyObjectResponse struct {
	Copied int      `json:"copied"`
	Failed []string `json:"failed,omitempty"`
}

// ObjectMetadataUpdate replaces the HTTP headers and user metadata of an
// object in place. Fields left empty are cleared.
type ObjectMetadataUpdate struct {
	ContentType        string            `json:"contentType"`
	CacheControl       string            `json:"cacheControl,omitempty"`
	ContentDisposition string            `json:"contentDisposition,omitempty"`
	ContentEncoding    string            `json:"contentEncoding,omitempty"`
	ContentLanguage    string            `json:"contentLanguage,omitempty"`
	UserMetadata       map[string]string `json:"userMetadata,omitempty"`
}

// BucketAliasRequest adds or removes a global alias, or a local alias
// in the namespace of one access key.
type BucketAliasRequest struct {
	GlobalAlias string `json:"globalAlias,omitempty"`
	LocalAlias  string `json:"localAlias,omitempty"`
	AccessKeyID string `json:"accessKeyId,omitempty"`
}

// PresignedUploadResponse is a presigned PUT URL clients can upload to.
type PresignedUploadResponse struct {
	URL       string    `json:"url"`
	Key       string    `json:"key"`
	ExpiresAt time.Time `json:"expiresAt"`
}
