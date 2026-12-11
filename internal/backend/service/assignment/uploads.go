package assignment

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"io"
	"log"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"golang.org/x/sys/unix"
	"gorm.io/gorm"
	"tarsgo-backend/model"
)

const (
	UploadChunkSize   = 8 << 20
	uploadIdleTimeout = 30 * time.Minute
	uploadDiskReserve = 1 << 30
)

type UploadFileInput struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
}
type UploadInput struct {
	Purpose string            `json:"purpose"`
	ScopeID uint64            `json:"scopeId"`
	Files   []UploadFileInput `json:"files"`
}
type UploadTicket struct {
	ID        string `json:"id"`
	ChunkSize int    `json:"chunkSize"`
}

type uploadBatch struct {
	mu        sync.Mutex
	id        string
	owner     uint64
	purpose   string
	scope     uint64
	dir       string
	files     []validatedUpload
	received  []int64
	hashes    []hash.Hash
	remaining int64 // protected by Service.uploadMu
	touched   time.Time
	timer     *time.Timer
	closed    bool
}

func uploadStorageError(err error) *ServiceError {
	if errors.Is(err, unix.ENOSPC) || errors.Is(err, unix.EDQUOT) {
		return &ServiceError{Status: http.StatusInsufficientStorage, Message: "服务器存储空间不足，请联系管理员后重试", Err: err}
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return badRequest("上传已中断，请重新提交")
	}
	return internalError("保存附件失败，请稍后重试", err)
}

func (s *Service) checkUploadAccess(ctx context.Context, actor Actor, purpose string, scope uint64) (*assignmentFileStore, error) {
	if actor.ID == 0 || scope == 0 {
		return nil, badRequest("上传对象不合法")
	}
	switch purpose {
	case "submission":
		detail, err := s.GetMine(ctx, actor, scope)
		if err != nil {
			return nil, err
		}
		if detail.Assignment.Status == "passed" {
			return nil, conflict("作业已通过，不能再次提交")
		}
		if s.now().After(detail.Assignment.DueAt) {
			return nil, conflict("提交时间已截止，请联系管理员延长截止时间")
		}
		return s.files, nil
	case "materials":
		if err := requireAdmin(actor); err != nil {
			return nil, err
		}
		var item model.Assignment
		if err := s.db.WithContext(ctx).First(&item, scope).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, notFound("作业不存在")
			}
			return nil, internalError("读取作业失败", err)
		}
		if err := s.requireManagerGroupAccess(ctx, actor, item.GroupID); err != nil {
			return nil, err
		}
		var n int64
		if err := s.db.WithContext(ctx).Model(&model.AssignmentSubmission{}).Where("assignment_id = ?", scope).Count(&n).Error; err != nil {
			return nil, internalError("读取作业提交状态失败", err)
		}
		if n > 0 {
			return nil, conflict("已有成员提交，不能再修改教学资料")
		}
		return s.materials, nil
	case "publish":
		if err := s.requireManagerGroupAccess(ctx, actor, scope); err != nil {
			return nil, err
		}
		return s.materials, nil
	default:
		return nil, badRequest("上传用途不合法")
	}
}

// The only total-size boundary is available disk space, including reservations
// for concurrent incomplete uploads. Each individual request stays below the
// production proxy limits.
func (s *Service) BeginUpload(ctx context.Context, actor Actor, input UploadInput) (*UploadTicket, error) {
	store, err := s.checkUploadAccess(ctx, actor, input.Purpose, input.ScopeID)
	if err != nil {
		return nil, err
	}
	if len(input.Files) == 0 || len(input.Files) > maxAssignmentFiles {
		return nil, badRequest("请上传 1 至 10 个附件")
	}
	batch := &uploadBatch{owner: actor.ID, purpose: input.Purpose, scope: input.ScopeID, touched: time.Now()}
	var total int64
	for _, file := range input.Files {
		name := cleanAssignmentFileName(file.Name)
		if file.Size <= 0 || file.Size > math.MaxInt64-total || name == "" {
			return nil, badRequest("附件名称或大小不合法")
		}
		total += file.Size
		batch.files = append(batch.files, validatedUpload{fileName: name, contentType: "application/octet-stream", size: file.Size})
		batch.received = append(batch.received, 0)
		batch.hashes = append(batch.hashes, sha256.New())
	}
	root, err := store.stageRoot()
	if err != nil {
		return nil, uploadStorageError(err)
	}
	// Replace this actor's abandoned batch, including when the begin response was lost.
	for {
		s.uploadMu.Lock()
		var previous *uploadBatch
		for _, other := range s.uploads {
			if other.owner == actor.ID {
				previous = other
				break
			}
		}
		if previous == nil {
			break
		}
		s.uploadMu.Unlock()
		previous.mu.Lock()
		s.closeUpload(previous)
		previous.mu.Unlock()
		if err := ctx.Err(); err != nil {
			return nil, uploadStorageError(err)
		}
	}
	defer s.uploadMu.Unlock()
	if s.uploads == nil {
		s.uploads = make(map[string]*uploadBatch)
	}
	var reserved int64
	for _, other := range s.uploads {
		reserved += other.remaining
	}
	if err := checkUploadDisk(root, total, reserved); err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, uploadStorageError(err)
	}
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return nil, internalError("初始化附件上传失败", err)
	}
	batch.id = hex.EncodeToString(random[:])
	batch.dir = filepath.Join(root, batch.id)
	if err := os.Mkdir(batch.dir, 0700); err != nil {
		return nil, uploadStorageError(err)
	}
	for i := range batch.files {
		batch.files[i].stagedPath = filepath.Join(batch.dir, fmt.Sprint(i))
	}
	batch.remaining = total
	s.uploads[batch.id] = batch
	batch.timer = time.AfterFunc(uploadIdleTimeout, func() { s.expireUpload(batch) })
	return &UploadTicket{ID: batch.id, ChunkSize: UploadChunkSize}, nil
}

func checkUploadDisk(path string, needed, reserved int64) error {
	var stat unix.Statfs_t
	if err := unix.Statfs(path, &stat); err != nil {
		return uploadStorageError(err)
	}
	free := int64(stat.Bavail) * int64(stat.Bsize)
	if free <= uploadDiskReserve || reserved > free-uploadDiskReserve || needed > free-uploadDiskReserve-reserved {
		return &ServiceError{Status: http.StatusInsufficientStorage, Message: "服务器可用存储空间不足，请联系管理员后重试"}
	}
	return nil
}

func (s *Service) lockedUpload(actor Actor, id string) (*uploadBatch, error) {
	s.uploadMu.Lock()
	b := s.uploads[id]
	s.uploadMu.Unlock()
	if b == nil || b.owner != actor.ID {
		return nil, notFound("上传任务不存在或已过期，请重新上传")
	}
	b.mu.Lock()
	if b.closed {
		b.mu.Unlock()
		return nil, notFound("上传任务已结束，请重新上传")
	}
	return b, nil
}

// Caller holds the batch mutex. All completion, cancellation and failure paths
// close the same session and remove the remaining temporary files.
func (s *Service) closeUpload(b *uploadBatch) {
	if b.closed {
		return
	}
	b.closed = true
	if b.timer != nil {
		b.timer.Stop()
	}
	if err := os.RemoveAll(b.dir); err != nil {
		log.Printf("assignment upload cleanup: %v", err)
	}
	s.uploadMu.Lock()
	delete(s.uploads, b.id)
	s.uploadMu.Unlock()
}
func (s *Service) expireUpload(b *uploadBatch) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.closed {
		return
	}
	if remaining := uploadIdleTimeout - time.Since(b.touched); remaining > 0 {
		b.timer.Reset(remaining)
		return
	}
	s.closeUpload(b)
}
func (s *Service) CancelUpload(actor Actor, id string) error {
	b, err := s.lockedUpload(actor, id)
	if err != nil {
		return err
	}
	defer b.mu.Unlock()
	s.closeUpload(b)
	return nil
}

func (s *Service) AppendUpload(ctx context.Context, actor Actor, id string, index int, offset, length int64, source io.Reader) error {
	b, err := s.lockedUpload(actor, id)
	if err != nil {
		return err
	}
	defer b.mu.Unlock()
	if index < 0 || index >= len(b.files) || offset != b.received[index] || length <= 0 || length > UploadChunkSize || length > b.files[index].size-offset {
		return badRequest("上传分片位置或大小不合法，请重新上传")
	}
	if err := checkUploadDisk(b.dir, length, 0); err != nil {
		s.closeUpload(b)
		return err
	}
	f, err := os.OpenFile(b.files[index].stagedPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0600)
	if err != nil {
		s.closeUpload(b)
		return uploadStorageError(err)
	}
	n, copyErr := io.Copy(io.MultiWriter(f, b.hashes[index]), io.LimitReader(&uploadContextReader{ctx: ctx, source: source}, length+1))
	closeErr := f.Close()
	if copyErr != nil || closeErr != nil || n != length {
		s.closeUpload(b)
		if copyErr != nil {
			return uploadStorageError(copyErr)
		}
		if closeErr != nil {
			return uploadStorageError(closeErr)
		}
		return badRequest("附件分片不完整，请重新上传")
	}
	b.received[index] += n
	b.touched = time.Now()
	b.timer.Reset(uploadIdleTimeout)
	s.uploadMu.Lock()
	b.remaining -= n
	s.uploadMu.Unlock()
	return nil
}

func (s *Service) takeUpload(actor Actor, id, purpose string, scope uint64) ([]validatedUpload, func(), error) {
	b, err := s.lockedUpload(actor, id)
	if err != nil {
		return nil, func() {}, err
	}
	if b.purpose != purpose || b.scope != scope {
		b.mu.Unlock()
		return nil, func() {}, forbidden("上传任务与当前作业不匹配")
	}
	for i := range b.files {
		if b.received[i] != b.files[i].size {
			b.mu.Unlock()
			return nil, func() {}, badRequest("附件尚未完整上传")
		}
		b.files[i].contentHash = hex.EncodeToString(b.hashes[i].Sum(nil))
	}
	return b.files, func() { s.closeUpload(b); b.mu.Unlock() }, nil
}

func (s *Service) SubmitUploaded(ctx context.Context, actor Actor, assignmentID uint64, uploadID string) (*MyAssignmentDetail, error) {
	files, cleanup, err := s.takeUpload(actor, uploadID, "submission", assignmentID)
	if err != nil {
		return nil, err
	}
	defer cleanup()
	return s.submitPrepared(ctx, actor, assignmentID, files)
}
func (s *Service) UploadPreparedMaterials(ctx context.Context, actor Actor, assignmentID uint64, uploadID string) ([]MaterialFileView, error) {
	files, cleanup, err := s.takeUpload(actor, uploadID, "materials", assignmentID)
	if err != nil {
		return nil, err
	}
	defer cleanup()
	return s.uploadPreparedMaterials(ctx, actor, assignmentID, files)
}
func (s *Service) PublishUploaded(ctx context.Context, actor Actor, input CreateInput, requestID, uploadID string) (*AssignmentPublishResult, error) {
	files, cleanup, err := s.takeUpload(actor, uploadID, "publish", input.GroupID)
	if err != nil {
		return nil, err
	}
	defer cleanup()
	return s.createWithPreparedMaterials(ctx, actor, input, requestID, files)
}
