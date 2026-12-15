package assignment

import (
	"context"
	"time"

	"tarsgo-backend/model"
	"tarsgo-backend/service/attachmentmirror"
)

// SetDownloadMirror is called during router initialization, before serving
// requests. Only committed submission records are considered for prewarming.
func (s *Service) SetDownloadMirror(client *attachmentmirror.Client) {
	s.mirror = client
	if client == nil {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		var files []model.AssignmentSubmissionFile
		if s.db.WithContext(ctx).Where("size >= ? AND size <= ?", attachmentmirror.MinFileSize, attachmentmirror.MaxFileSize).Order("id DESC").Limit(100).Find(&files).Error != nil {
			return
		}
		var total int64
		for _, file := range files {
			if total+file.Size > 2<<30 {
				continue
			}
			total += file.Size
			s.queueMirrorFile(file.StoragePath)
		}
	}()
}
func (s *Service) queueMirrorFile(path string) {
	file, err := s.files.download(path, "", "application/octet-stream")
	if err != nil {
		return
	}
	file.Reader.Close()
	s.mirror.Enqueue(file.MirrorEntry)
}
func (s *Service) MirrorDownloadURL(ctx context.Context, file *Download, id uint64) string {
	return s.mirror.Redirect(ctx, file.MirrorEntry, id, file.FileName)
}
