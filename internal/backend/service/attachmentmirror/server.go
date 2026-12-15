package attachmentmirror

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/unix"
)

const CacheAge = 7 * 24 * time.Hour

type Server struct {
	root, origin           string
	signer                 *Signer
	maxBytes, reserveBytes int64
	writeMu                sync.Mutex
}

func NewServer(root, origin, secret string, maxBytes, reserveBytes int64) (*Server, error) {
	origin, err := httpsBase(origin)
	if err != nil {
		return nil, err
	}
	signer, err := NewSigner(secret)
	if err != nil {
		return nil, err
	}
	if maxBytes < MinFileSize || reserveBytes < 0 {
		return nil, errors.New("invalid cache capacity")
	}
	if err = os.MkdirAll(root, 0700); err != nil {
		return nil, err
	}
	info, err := os.Lstat(root)
	if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
		return nil, errors.New("invalid cache directory")
	}
	if err = os.Chmod(root, 0700); err != nil {
		return nil, err
	}
	s := &Server{root: root, origin: origin, signer: signer, maxBytes: maxBytes, reserveBytes: reserveBytes}
	entries, err := os.ReadDir(root)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".part-") && e.Type().IsRegular() {
			if err = os.Remove(filepath.Join(root, e.Name())); err != nil {
				return nil, err
			}
		}
	}
	if err = s.makeRoom(0); err != nil {
		return nil, err
	}
	return s, nil
}
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	switch r.URL.Path {
	case "/healthz":
		if r.Method == http.MethodGet {
			w.WriteHeader(http.StatusNoContent)
			return
		}
	case "/v1/download":
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			s.download(w, r)
			return
		}
	case "/v1/cache":
		if r.Method == http.MethodPut || r.Method == http.MethodHead {
			s.cache(w, r)
			return
		}
	}
	http.NotFound(w, r)
}
func (s *Server) open(t Ticket) (*os.File, os.FileInfo, error) {
	path := filepath.Join(s.root, t.Key)
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() != t.Size {
		return nil, nil, os.ErrNotExist
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	info, err = f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() != t.Size {
		f.Close()
		return nil, nil, os.ErrNotExist
	}
	return f, info, nil
}
func (s *Server) download(w http.ResponseWriter, r *http.Request) {
	t, err := s.signer.verify(r.URL.Query().Get("t"), "read", time.Now())
	if err != nil {
		http.Error(w, "Invalid download ticket", http.StatusForbidden)
		return
	}
	f, _, err := s.open(t)
	if err != nil {
		if r.Method == http.MethodHead {
			http.NotFound(w, r)
			return
		}
		http.Redirect(w, r, s.origin+"/api/assignment-files/"+strconv.FormatUint(t.ID, 10)+"?source=origin", http.StatusTemporaryRedirect)
		return
	}
	defer f.Close()
	if r.Method == http.MethodGet {
		now := time.Now()
		_ = os.Chtimes(filepath.Join(s.root, t.Key), now, now)
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+url.PathEscape(t.Name))
	w.Header().Set("ETag", `"`+t.Key+`"`)
	http.ServeContent(w, r, t.Name, time.Time{}, f)
}
func (s *Server) cache(w http.ResponseWriter, r *http.Request) {
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok {
		http.Error(w, "Invalid cache ticket", http.StatusForbidden)
		return
	}
	t, err := s.signer.verify(token, "write", time.Now())
	if err != nil {
		http.Error(w, "Invalid cache ticket", http.StatusForbidden)
		return
	}
	if r.Method == http.MethodHead {
		f, _, err := s.open(t)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		f.Close()
		w.Header().Set("Content-Length", strconv.FormatInt(t.Size, 10))
		w.WriteHeader(http.StatusOK)
		return
	}
	if r.ContentLength != t.Size {
		http.Error(w, "Invalid length", http.StatusBadRequest)
		return
	}
	if !s.writeMu.TryLock() {
		http.Error(w, "Cache busy", http.StatusServiceUnavailable)
		return
	}
	defer s.writeMu.Unlock()
	if f, _, err := s.open(t); err == nil {
		f.Close()
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if err = s.makeRoom(t.Size); err != nil {
		http.Error(w, "Cache capacity unavailable", http.StatusInsufficientStorage)
		return
	}
	temp, err := os.CreateTemp(s.root, ".part-")
	if err != nil {
		http.Error(w, "Cache unavailable", http.StatusInsufficientStorage)
		return
	}
	defer os.Remove(temp.Name())
	n, copyErr := io.Copy(temp, io.LimitReader(r.Body, t.Size+1))
	closeErr := temp.Close()
	if copyErr != nil || closeErr != nil || n != t.Size {
		http.Error(w, "Incomplete cache transfer", http.StatusBadRequest)
		return
	}
	if err = os.Rename(temp.Name(), filepath.Join(s.root, t.Key)); err != nil {
		http.Error(w, "Cache unavailable", http.StatusInsufficientStorage)
		return
	}
	w.WriteHeader(http.StatusCreated)
}
func (s *Server) makeRoom(needed int64) error {
	if needed > s.maxBytes {
		return errors.New("cache object too large")
	}
	entries, err := os.ReadDir(s.root)
	if err != nil {
		return err
	}
	type item struct {
		name    string
		size    int64
		touched time.Time
	}
	var objects []item
	var total int64
	for _, entry := range entries {
		if !validKey(entry.Name()) {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() {
			continue
		}
		objects = append(objects, item{entry.Name(), info.Size(), info.ModTime()})
		total += info.Size()
	}
	sort.Slice(objects, func(i, j int) bool { return objects[i].touched.Before(objects[j].touched) })
	free := func() (int64, error) {
		var stat unix.Statfs_t
		if err := unix.Statfs(s.root, &stat); err != nil {
			return 0, err
		}
		return int64(stat.Bavail) * int64(stat.Bsize), nil
	}
	for _, obj := range objects {
		avail, err := free()
		if err != nil {
			return err
		}
		if total+needed <= s.maxBytes && avail-needed >= s.reserveBytes && time.Since(obj.touched) <= CacheAge {
			break
		}
		if err := os.Remove(filepath.Join(s.root, obj.name)); err != nil && !os.IsNotExist(err) {
			return err
		}
		total -= obj.size
	}
	avail, err := free()
	if err != nil {
		return err
	}
	if total+needed > s.maxBytes || avail-needed < s.reserveBytes {
		return fmt.Errorf("insufficient cache capacity")
	}
	return nil
}

// Trim runs periodically under the same writer lock as uploads.
func (s *Server) Trim() error { s.writeMu.Lock(); defer s.writeMu.Unlock(); return s.makeRoom(0) }
