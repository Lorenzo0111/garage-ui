package handlers

import (
	"errors"
	"strconv"
	"strings"
	"time"

	"Noooste/garage-ui/internal/authz"
	"Noooste/garage-ui/internal/models"
	"Noooste/garage-ui/internal/services"

	"github.com/gofiber/fiber/v3"
)

// BucketConfigHandler serves the S3 features beyond the object browser:
// lifecycle rules, CORS, incomplete multipart uploads, aliases, server-side
// copy/move and object metadata editing.
type BucketConfigHandler struct {
	adminService services.AdminService
	s3           services.S3BucketOps
}

// NewBucketConfigHandler creates a BucketConfigHandler.
func NewBucketConfigHandler(adminService services.AdminService, s3 services.S3BucketOps) *BucketConfigHandler {
	return &BucketConfigHandler{adminService: adminService, s3: s3}
}

func badRequest(c fiber.Ctx, msg string) error {
	return c.Status(fiber.StatusBadRequest).JSON(models.ErrorResponse(models.ErrCodeBadRequest, msg))
}

// s3Error maps a service error to an HTTP response. Validation errors from
// the service are reported as 400, missing owner keys as 409 so the UI can
// explain how to fix it.
func s3Error(c fiber.Ctx, prefix string, err error) error {
	switch {
	case errors.Is(err, services.ErrNoOwnerKey):
		return c.Status(fiber.StatusConflict).JSON(models.ErrorResponse("NO_OWNER_KEY", err.Error()))
	case errors.Is(err, services.ErrDestinationExists):
		return c.Status(fiber.StatusConflict).JSON(models.ErrorResponse(models.ErrCodeConflict, err.Error()))
	case errors.Is(err, services.ErrInvalidRequest):
		return badRequest(c, strings.TrimPrefix(err.Error(), services.ErrInvalidRequest.Error()+": "))
	case errors.Is(err, services.ErrUnsupported):
		return c.Status(fiber.StatusNotImplemented).JSON(models.ErrorResponse(models.ErrCodeUnsupported, err.Error()))
	}
	return c.Status(fiber.StatusInternalServerError).JSON(models.ErrorResponse(models.ErrCodeInternalError, prefix+": "+err.Error()))
}

// GetLifecycle returns the lifecycle rules of a bucket.
//
//	@Summary		Get bucket lifecycle rules
//	@Description	Returns the lifecycle rules (expiration and incomplete-upload cleanup). Needs a key with the owner flag on the bucket.
//	@Tags			Bucket configuration
//	@Produce		json
//	@Param			name	path		string	true	"Bucket name"
//	@Success		200		{object}	models.APIResponse{data=models.LifecycleConfiguration}
//	@Failure		409		{object}	models.APIResponse{error=models.APIError}	"No key with owner permission"
//	@Router			/api/v1/buckets/{name}/lifecycle [get]
func (h *BucketConfigHandler) GetLifecycle(c fiber.Ctx) error {
	cfg, err := h.s3.GetBucketLifecycle(c.Context(), c.Params("name"))
	if err != nil {
		return s3Error(c, "Failed to read lifecycle rules", err)
	}
	return c.JSON(models.SuccessResponse(cfg))
}

// PutLifecycle replaces the lifecycle rules of a bucket.
//
//	@Summary		Replace bucket lifecycle rules
//	@Description	Replaces every lifecycle rule. An empty list removes the configuration.
//	@Tags			Bucket configuration
//	@Accept			json
//	@Produce		json
//	@Param			name	path		string							true	"Bucket name"
//	@Param			request	body		models.LifecycleConfiguration	true	"Rules"
//	@Success		200		{object}	models.APIResponse{data=models.LifecycleConfiguration}
//	@Failure		400		{object}	models.APIResponse{error=models.APIError}
//	@Router			/api/v1/buckets/{name}/lifecycle [put]
func (h *BucketConfigHandler) PutLifecycle(c fiber.Ctx) error {
	var req models.LifecycleConfiguration
	if err := c.Bind().JSON(&req); err != nil {
		return badRequest(c, "Invalid request body: "+err.Error())
	}
	if err := services.ValidateLifecycle(req); err != nil {
		return badRequest(c, err.Error())
	}
	if err := h.s3.PutBucketLifecycle(c.Context(), c.Params("name"), req); err != nil {
		return s3Error(c, "Failed to save lifecycle rules", err)
	}
	return h.GetLifecycle(c)
}

// GetCORS returns the CORS rules of a bucket.
//
//	@Summary		Get bucket CORS rules
//	@Tags			Bucket configuration
//	@Produce		json
//	@Param			name	path		string	true	"Bucket name"
//	@Success		200		{object}	models.APIResponse{data=models.CORSConfiguration}
//	@Router			/api/v1/buckets/{name}/cors [get]
func (h *BucketConfigHandler) GetCORS(c fiber.Ctx) error {
	cfg, err := h.s3.GetBucketCORS(c.Context(), c.Params("name"))
	if err != nil {
		return s3Error(c, "Failed to read CORS rules", err)
	}
	return c.JSON(models.SuccessResponse(cfg))
}

// PutCORS replaces the CORS rules of a bucket.
//
//	@Summary		Replace bucket CORS rules
//	@Description	Replaces every CORS rule. An empty list removes the configuration.
//	@Tags			Bucket configuration
//	@Accept			json
//	@Produce		json
//	@Param			name	path		string						true	"Bucket name"
//	@Param			request	body		models.CORSConfiguration	true	"Rules"
//	@Success		200		{object}	models.APIResponse{data=models.CORSConfiguration}
//	@Router			/api/v1/buckets/{name}/cors [put]
func (h *BucketConfigHandler) PutCORS(c fiber.Ctx) error {
	var req models.CORSConfiguration
	if err := c.Bind().JSON(&req); err != nil {
		return badRequest(c, "Invalid request body: "+err.Error())
	}
	if err := services.ValidateCORS(req); err != nil {
		return badRequest(c, err.Error())
	}
	if err := h.s3.PutBucketCORS(c.Context(), c.Params("name"), req); err != nil {
		return s3Error(c, "Failed to save CORS rules", err)
	}
	return h.GetCORS(c)
}

// ListUploads lists incomplete multipart uploads.
//
//	@Summary		List incomplete multipart uploads
//	@Tags			Bucket configuration
//	@Produce		json
//	@Param			name	path		string	true	"Bucket name"
//	@Param			prefix	query		string	false	"Key prefix"
//	@Success		200		{object}	models.APIResponse{data=models.MultipartUploadList}
//	@Router			/api/v1/buckets/{name}/uploads [get]
func (h *BucketConfigHandler) ListUploads(c fiber.Ctx) error {
	list, err := h.s3.ListMultipartUploads(c.Context(), c.Params("name"), c.Query("prefix"))
	if err != nil {
		return s3Error(c, "Failed to list incomplete uploads", err)
	}
	return c.JSON(models.SuccessResponse(list))
}

// AbortUpload aborts the incomplete uploads of one key.
//
//	@Summary		Abort incomplete uploads of an object
//	@Tags			Bucket configuration
//	@Accept			json
//	@Produce		json
//	@Param			name	path		string						true	"Bucket name"
//	@Param			request	body		models.AbortUploadRequest	true	"Object key"
//	@Success		200		{object}	models.APIResponse
//	@Router			/api/v1/buckets/{name}/uploads/abort [post]
func (h *BucketConfigHandler) AbortUpload(c fiber.Ctx) error {
	var req models.AbortUploadRequest
	if err := c.Bind().JSON(&req); err != nil || req.Key == "" {
		return badRequest(c, "An object key is required")
	}
	if err := h.s3.AbortMultipartUploads(c.Context(), c.Params("name"), req.Key); err != nil {
		return s3Error(c, "Failed to abort upload", err)
	}
	return c.JSON(models.SuccessResponse(fiber.Map{"key": req.Key}))
}

// CleanupUploads aborts all incomplete uploads older than a given age.
//
//	@Summary		Clean up old incomplete uploads
//	@Description	Aborts every incomplete multipart upload older than olderThanSeconds (Garage admin API v2).
//	@Tags			Bucket configuration
//	@Accept			json
//	@Produce		json
//	@Param			name	path		string							true	"Bucket name"
//	@Param			request	body		models.CleanupUploadsRequest	true	"Age threshold"
//	@Success		200		{object}	models.APIResponse{data=models.CleanupUploadsResponse}
//	@Router			/api/v1/buckets/{name}/uploads/cleanup [post]
func (h *BucketConfigHandler) CleanupUploads(c fiber.Ctx) error {
	var req models.CleanupUploadsRequest
	if err := c.Bind().JSON(&req); err != nil || req.OlderThanSeconds < 0 {
		return badRequest(c, "olderThanSeconds must be zero or positive")
	}
	info, err := h.adminService.GetBucketInfoByAlias(c.Context(), c.Params("name"))
	if err != nil || info == nil {
		return c.Status(fiber.StatusNotFound).JSON(models.ErrorResponse(models.ErrCodeBucketNotFound, "Bucket does not exist"))
	}
	n, err := h.adminService.CleanupIncompleteUploads(c.Context(), info.ID, time.Duration(req.OlderThanSeconds)*time.Second)
	if err != nil {
		return s3Error(c, "Failed to clean up uploads", err)
	}
	return c.JSON(models.SuccessResponse(models.CleanupUploadsResponse{UploadsDeleted: n}))
}

func (h *BucketConfigHandler) aliasRequest(c fiber.Ctx) (string, models.BucketAliasRequest, error) {
	var req models.BucketAliasRequest
	if err := c.Bind().JSON(&req); err != nil {
		return "", req, badRequest(c, "Invalid request body: "+err.Error())
	}
	req.GlobalAlias = strings.TrimSpace(req.GlobalAlias)
	req.LocalAlias = strings.TrimSpace(req.LocalAlias)
	if (req.GlobalAlias == "") == (req.LocalAlias == "") {
		return "", req, badRequest(c, "Give either a global alias, or a local alias with an access key")
	}
	if req.LocalAlias != "" && req.AccessKeyID == "" {
		return "", req, badRequest(c, "A local alias needs an access key")
	}
	info, err := h.adminService.GetBucketInfoByAlias(c.Context(), c.Params("name"))
	if err != nil || info == nil {
		return "", req, c.Status(fiber.StatusNotFound).JSON(models.ErrorResponse(models.ErrCodeBucketNotFound, "Bucket does not exist"))
	}
	return info.ID, req, nil
}

func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// AddAlias adds a global or local alias to a bucket.
//
//	@Summary		Add a bucket alias
//	@Tags			Bucket configuration
//	@Accept			json
//	@Produce		json
//	@Param			name	path		string						true	"Bucket name"
//	@Param			request	body		models.BucketAliasRequest	true	"Alias"
//	@Success		200		{object}	models.APIResponse{data=models.GarageBucketInfo}
//	@Router			/api/v1/buckets/{name}/aliases [post]
func (h *BucketConfigHandler) AddAlias(c fiber.Ctx) error {
	id, req, err := h.aliasRequest(c)
	if id == "" {
		return err
	}
	info, err := h.adminService.AddBucketAlias(c.Context(), models.AddBucketAliasRequest{
		BucketID: id, GlobalAlias: optional(req.GlobalAlias), LocalAlias: optional(req.LocalAlias), AccessKeyID: optional(req.AccessKeyID),
	})
	if err != nil {
		return s3Error(c, "Failed to add alias", err)
	}
	return c.JSON(models.SuccessResponse(info))
}

// RemoveAlias removes a global or local alias from a bucket.
//
//	@Summary		Remove a bucket alias
//	@Tags			Bucket configuration
//	@Accept			json
//	@Produce		json
//	@Param			name	path		string						true	"Bucket name"
//	@Param			request	body		models.BucketAliasRequest	true	"Alias"
//	@Success		200		{object}	models.APIResponse{data=models.GarageBucketInfo}
//	@Router			/api/v1/buckets/{name}/aliases/remove [post]
func (h *BucketConfigHandler) RemoveAlias(c fiber.Ctx) error {
	id, req, err := h.aliasRequest(c)
	if id == "" {
		return err
	}
	info, err := h.adminService.RemoveBucketAlias(c.Context(), models.RemoveBucketAliasRequest{
		BucketID: id, GlobalAlias: optional(req.GlobalAlias), LocalAlias: optional(req.LocalAlias), AccessKeyID: optional(req.AccessKeyID),
	})
	if err != nil {
		return s3Error(c, "Failed to remove alias", err)
	}
	return c.JSON(models.SuccessResponse(info))
}

// CopyObject copies, moves or renames an object or folder.
//
//	@Summary		Copy, move or rename objects
//	@Description	Server-side copy of one object, or every object under a prefix when sourceKey ends with "/". With move=true the source is deleted afterwards.
//	@Tags			Objects
//	@Accept			json
//	@Produce		json
//	@Param			bucket	path		string						true	"Source bucket"
//	@Param			request	body		models.CopyObjectRequest	true	"Copy request"
//	@Success		200		{object}	models.APIResponse{data=models.CopyObjectResponse}
//	@Failure		409		{object}	models.APIResponse{error=models.APIError}	"Destination exists"
//	@Router			/api/v1/buckets/{bucket}/objects/copy [post]
func (h *BucketConfigHandler) CopyObject(c fiber.Ctx) error {
	var req models.CopyObjectRequest
	if err := c.Bind().JSON(&req); err != nil {
		return badRequest(c, "Invalid request body: "+err.Error())
	}
	src := c.Params("bucket")
	dst := req.DestinationBucket
	if dst == "" {
		dst = src
	}
	if subj, ok := authz.SubjectFrom(c); ok {
		// The route's Require already checked the destination; check again
		// against the bound request so a resolver/handler disagreement on
		// the body can never widen access.
		if d := authz.Decide(subj, authz.PermObjectWrite, authz.Resource{Bucket: dst}); !d.Allow {
			return c.Status(fiber.StatusForbidden).JSON(models.ErrorResponse(models.ErrCodeForbidden, "Missing permission: "+authz.PermObjectWrite))
		}
		// A move deletes the source, so it also needs object.delete there.
		if req.Move {
			if d := authz.Decide(subj, authz.PermObjectDelete, authz.Resource{Bucket: src}); !d.Allow {
				return c.Status(fiber.StatusForbidden).JSON(models.ErrorResponse(models.ErrCodeForbidden, "Missing permission: "+authz.PermObjectDelete))
			}
		}
	}
	resp, err := h.s3.CopyObject(c.Context(), src, req)
	if err != nil {
		return s3Error(c, "Copy failed", err)
	}
	return c.JSON(models.SuccessResponse(resp))
}

// UpdateMetadata replaces an object's headers and user metadata.
//
//	@Summary		Edit object metadata
//	@Description	Rewrites Content-Type, Cache-Control, Content-Disposition, Content-Encoding, Content-Language and x-amz-meta-* headers in place.
//	@Tags			Objects
//	@Accept			json
//	@Produce		json
//	@Param			bucket	path		string						true	"Bucket"
//	@Param			key		query		string						true	"Object key"
//	@Param			request	body		models.ObjectMetadataUpdate	true	"New metadata"
//	@Success		200		{object}	models.APIResponse
//	@Router			/api/v1/buckets/{bucket}/objects/metadata [put]
func (h *BucketConfigHandler) UpdateMetadata(c fiber.Ctx) error {
	key := c.Query("key")
	if key == "" {
		return badRequest(c, "The key query parameter is required")
	}
	var req models.ObjectMetadataUpdate
	if err := c.Bind().JSON(&req); err != nil {
		return badRequest(c, "Invalid request body: "+err.Error())
	}
	if err := h.s3.UpdateObjectMetadata(c.Context(), c.Params("bucket"), key, req); err != nil {
		return s3Error(c, "Failed to update metadata", err)
	}
	return c.JSON(models.SuccessResponse(fiber.Map{"key": key}))
}

// PresignUpload returns a presigned PUT URL.
//
//	@Summary		Create an upload link
//	@Description	Returns a presigned URL that accepts one HTTP PUT upload of the given key, without credentials.
//	@Tags			Objects
//	@Produce		json
//	@Param			bucket		path		string	true	"Bucket"
//	@Param			key			query		string	true	"Object key to upload to"
//	@Param			expires_in	query		int		false	"Validity in seconds (max 604800)"
//	@Success		200			{object}	models.APIResponse{data=models.PresignedUploadResponse}
//	@Router			/api/v1/buckets/{bucket}/objects/presign-upload [post]
func (h *BucketConfigHandler) PresignUpload(c fiber.Ctx) error {
	key := c.Query("key")
	if key == "" || strings.HasSuffix(key, "/") {
		return badRequest(c, "A file key is required")
	}
	secs, err := strconv.ParseInt(c.Query("expires_in", "3600"), 10, 64)
	if err != nil || secs <= 0 || secs > 604800 {
		return badRequest(c, "expires_in must be between 1 and 604800 seconds")
	}
	u, err := h.s3.PresignUpload(c.Context(), c.Params("bucket"), key, time.Duration(secs)*time.Second)
	if err != nil {
		return s3Error(c, "Failed to create upload link", err)
	}
	return c.JSON(models.SuccessResponse(models.PresignedUploadResponse{
		URL: u, Key: key, ExpiresAt: time.Now().Add(time.Duration(secs) * time.Second).UTC(),
	}))
}
