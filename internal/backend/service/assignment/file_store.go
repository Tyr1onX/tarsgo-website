package assignment

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"os"
	"path/filepath"
	"strings"
	"time"

	"tarsgo-backend/service/attachmentmirror"
	"tarsgo-backend/service/privatefile"
)

const (
	maxAssignmentFiles = privatefile.MaxFiles
)

type assignmentFileStore struct{ store *privatefile.Store }

type validatedUpload struct {
	header      *multipart.FileHeader
	source      io.Reader
	fileName    string
	contentType string
	contentHash string
	stagedPath  string
	size        int64
}

type storedUpload struct {
	fileName    string
	storagePath string
	contentType string
	size        int64
}

func newAssignmentFileStore(rootDir string) (*assignmentFileStore, error) {
	baseDir := strings.TrimSpace(rootDir)
	if baseDir == "" {
		baseDir = filepath.Join("upload", "assignments")
	}
	store, err := privatefile.NewStore(baseDir)
	if err != nil {
		return nil, fmt.Errorf("resolve assignment upload root: %w", err)
	}
	return &assignmentFileStore{store: store}, nil
}

func (s *assignmentFileStore) save(ctx context.Context, assignmentID, userID uint64, file validatedUpload, _ time.Time, allowLarge bool) (*storedUpload, error) {
	if file.stagedPath != "" {
		if !allowLarge {
			return nil, fmt.Errorf("staged attachment not supported for review images")
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		return s.commitPrepared(assignmentID, userID, file)
	}
	stored, err := s.store.Save(ctx, assignmentID, userID, privatefile.Upload{
		Header: file.header, FileName: file.fileName, ContentType: file.contentType, ContentHash: file.contentHash, AllowLarge: allowLarge,
	})
	if err != nil {
		return nil, err
	}
	return &storedUpload{fileName: stored.FileName, storagePath: stored.StoragePath, contentType: stored.ContentType, size: stored.Size}, nil
}

func (s *assignmentFileStore) remove(relativePath string) error { return s.store.Remove(relativePath) }

func (s *assignmentFileStore) open(relativePath string) (*os.File, error) {
	path, err := s.store.ResolvePath(relativePath)
	if err != nil {
		return nil, err
	}
	return os.Open(path)
}

func (s *assignmentFileStore) download(path, name, contentType string) (*Download, error) {
	file, err := s.open(path)
	if err != nil {
		return nil, err
	}
	info, err := file.Stat()
	if err != nil {
		file.Close()
		return nil, err
	}
	if !info.Mode().IsRegular() {
		file.Close()
		return nil, fmt.Errorf("attachment is not a regular file")
	}
	return &Download{FileName: name, ContentType: contentType, Reader: file, Size: info.Size(), MirrorEntry: attachmentmirror.NewEntry(path, file.Name(), info.Size(), info.ModTime())}, nil
}

func (s *assignmentFileStore) resolve(relativePath string) (string, error) {
	return s.store.ResolvePath(relativePath)
}

func validateUploads(headers []*multipart.FileHeader, allowLarge bool) ([]validatedUpload, error) {
	files, err := privatefile.ValidateUploads(headers, allowLarge)
	if err != nil {
		return nil, badRequest(err.Error())
	}
	validated := make([]validatedUpload, 0, len(files))
	for _, file := range files {
		validated = append(validated, validatedUpload{header: file.Header, fileName: file.FileName, contentType: file.ContentType, size: file.Header.Size})
	}
	return validated, nil
}

func cleanAssignmentFileName(name string) string { return privatefile.CleanFileName(name) }

// Prepared files live on the destination volume. The transaction only renames
// completed files, never reads or copies large payloads under a database lock.
func (s *assignmentFileStore) stageRoot() (string, error) {
	root, err := s.store.ResolvePath(".staging")
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return "", err
	}
	return root, nil
}

// A single assignment service owns its staging roots. Batches are intentionally
// not resumable across a process restart; no prior staging data is committed.
func (s *assignmentFileStore) cleanAbandonedStaging() error {
	root, err := s.store.ResolvePath(".staging")
	if err != nil {
		return err
	}
	entries, err := os.ReadDir(root)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		decoded, decodeErr := hex.DecodeString(entry.Name())
		if !strings.HasPrefix(entry.Name(), "multipart-") && (decodeErr != nil || len(decoded) != 16) {
			continue
		}
		if err := os.RemoveAll(filepath.Join(root, entry.Name())); err != nil {
			return err
		}
	}
	return nil
}

func (s *assignmentFileStore) prepare(ctx context.Context, uploads []validatedUpload) ([]validatedUpload, func(), error) {
	if len(uploads) == 0 {
		return uploads, func() {}, nil
	}
	root, err := s.stageRoot()
	if err != nil {
		return nil, func() {}, uploadStorageError(err)
	}
	dir, err := os.MkdirTemp(root, "multipart-")
	if err != nil {
		return nil, func() {}, uploadStorageError(err)
	}
	cleanup := func() {
		if err := os.RemoveAll(dir); err != nil {
			log.Printf("assignment staging cleanup: %v", err)
		}
	}
	for index := range uploads {
		upload := &uploads[index]
		path := filepath.Join(dir, fmt.Sprint(index))
		if err := checkUploadDisk(root, upload.size, 0); err != nil {
			cleanup()
			return nil, func() {}, err
		}
		source := upload.source
		var opened multipart.File
		if source == nil {
			opened, err = upload.header.Open()
			if err != nil {
				cleanup()
				return nil, func() {}, badRequest("附件内容读取失败，请重新选择文件")
			}
			source = opened
		}
		dest, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			if opened != nil {
				opened.Close()
			}
			cleanup()
			return nil, func() {}, uploadStorageError(err)
		}
		hash := sha256.New()
		n, copyErr := io.Copy(io.MultiWriter(dest, hash), io.LimitReader(&uploadContextReader{ctx: ctx, source: source}, upload.size+1))
		if opened != nil {
			opened.Close()
		}
		closeErr := dest.Close()
		if copyErr != nil || closeErr != nil || n != upload.size {
			cleanup()
			if copyErr != nil {
				return nil, func() {}, uploadStorageError(copyErr)
			}
			if closeErr != nil {
				return nil, func() {}, uploadStorageError(closeErr)
			}
			return nil, func() {}, badRequest("附件数据不完整，请重新上传")
		}
		upload.stagedPath = path
		upload.size = n
		upload.contentHash = hex.EncodeToString(hash.Sum(nil))
	}
	return uploads, cleanup, nil
}

func (s *assignmentFileStore) commitPrepared(assignmentID, userID uint64, file validatedUpload) (*storedUpload, error) {
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return nil, err
	}
	rel := filepath.ToSlash(filepath.Join(fmt.Sprint(assignmentID), fmt.Sprint(userID), hex.EncodeToString(random[:])+strings.ToLower(filepath.Ext(file.fileName))))
	target, err := s.store.ResolvePath(rel)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
		return nil, uploadStorageError(err)
	}
	info, err := os.Stat(file.stagedPath)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() != file.size {
		return nil, badRequest("附件数据不完整，请重新上传")
	}
	if err := os.Rename(file.stagedPath, target); err != nil {
		return nil, uploadStorageError(err)
	}
	return &storedUpload{fileName: file.fileName, storagePath: rel, contentType: file.contentType, size: file.size}, nil
}

type uploadContextReader struct {
	ctx    context.Context
	source io.Reader
}

func (r *uploadContextReader) Read(p []byte) (int, error) {
	if err := r.ctx.Err(); err != nil {
		return 0, err
	}
	return r.source.Read(p)
}
