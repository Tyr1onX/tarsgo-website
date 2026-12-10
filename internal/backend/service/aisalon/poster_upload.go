package aisalon

import (
	"context"
	"errors"
	"mime/multipart"
	"path/filepath"
	"strings"

	"tarsgo-backend/service/publicimage"
)

const MaxPosterUploadBytes = publicimage.MaxUploadBytes

func (s *Service) UploadPoster(ctx context.Context, file *multipart.FileHeader) (string, error) {
	return savePosterUpload(ctx, filepath.Join("upload", "ai-salon", "posters"), file)
}

func savePosterUpload(ctx context.Context, rootDir string, file *multipart.FileHeader) (string, error) {
	url, err := publicimage.Save(ctx, rootDir, salonPosterURLPrefix, file)
	var invalid publicimage.InvalidImage
	if errors.As(err, &invalid) {
		return "", fail(400, strings.ReplaceAll(invalid.Message, "图片", "海报图片"))
	}
	return url, err
}
