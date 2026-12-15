package attachmentmirror

import (
	"bytes"
	"context"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func testKey() string { return base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{42}, 32)) }
func testTicket(s *Server, scope, key string, size int64, expiration time.Time) string {
	return s.signer.sign(Ticket{Scope: scope, Key: key, Size: size, ID: 17, Name: "测试.zip", Exp: expiration.Unix()})
}
func request(s *Server, method, path, token string, body []byte, rangeHeader string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, bytes.NewReader(body))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if rangeHeader != "" {
		r.Header.Set("Range", rangeHeader)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}
func TestPrivateCacheProtocol(t *testing.T) {
	s, err := NewServer(t.TempDir(), "https://origin.example", testKey(), 3<<20, 0)
	if err != nil {
		t.Fatal(err)
	}
	key := strings.Repeat("a", 64)
	payload := bytes.Repeat([]byte("x"), int(MinFileSize))
	write := testTicket(s, "write", key, MinFileSize, time.Now().Add(writeTTL))
	read := testTicket(s, "read", key, MinFileSize, time.Now().Add(readTTL))
	path := "/v1/download?t=" + url.QueryEscape(read)
	if got := request(s, http.MethodGet, "/v1/download", "", nil, "").Code; got != 403 {
		t.Fatal("unauthenticated", got)
	}
	if got := request(s, http.MethodGet, "/v1/download?t="+write, "", nil, "").Code; got != 403 {
		t.Fatal("write ticket used for read", got)
	}
	if got := request(s, http.MethodPut, "/v1/cache", read, payload, "").Code; got != 403 {
		t.Fatal("read ticket used for write", got)
	}
	if got := request(s, http.MethodHead, path, "", nil, "").Code; got != 404 {
		t.Fatal("cold probe", got)
	}
	if w := request(s, http.MethodGet, path, "", nil, ""); w.Code != 307 || w.Header().Get("Location") != "https://origin.example/api/assignment-files/17?source=origin" {
		t.Fatal("cache miss fallback", w.Code, w.Header())
	}
	if got := request(s, http.MethodPut, "/v1/cache", write, payload[:100], "").Code; got != 400 {
		t.Fatal("partial upload", got)
	}
	if got := request(s, http.MethodPut, "/v1/cache", write, payload, "").Code; got != 201 {
		t.Fatal("cache upload", got)
	}
	if w := request(s, http.MethodHead, path, "", nil, ""); w.Code != 200 || w.Header().Get("Content-Length") != "1048576" || w.Body.Len() != 0 {
		t.Fatal("probe", w.Code, w.Header())
	}
	if w := request(s, http.MethodGet, path, "", nil, "bytes=16-31"); w.Code != 206 || w.Body.String() != strings.Repeat("x", 16) || w.Header().Get("Content-Range") != "bytes 16-31/1048576" || !strings.Contains(w.Header().Get("Cache-Control"), "no-store") {
		t.Fatal("range", w.Code, w.Header(), w.Body.Len())
	}
	if w := request(s, http.MethodGet, path, "", nil, ""); w.Code != 200 || !bytes.Equal(w.Body.Bytes(), payload) || !strings.Contains(w.Header().Get("Content-Disposition"), "%E6%B5%8B") {
		t.Fatal("download", w.Code, w.Header())
	}
	if got := request(s, http.MethodGet, path+"x", "", nil, "").Code; got != 403 {
		t.Fatal("tampered ticket", got)
	}
	expired := testTicket(s, "read", key, MinFileSize, time.Now().Add(-time.Second))
	if got := request(s, http.MethodGet, "/v1/download?t="+expired, "", nil, "").Code; got != 403 {
		t.Fatal("expired ticket", got)
	}
}
func TestCacheBoundAndTTL(t *testing.T) {
	s, err := NewServer(t.TempDir(), "https://origin.example", testKey(), 2<<20, 0)
	if err != nil {
		t.Fatal(err)
	}
	payload := bytes.Repeat([]byte("x"), int(MinFileSize))
	for i, key := range []string{strings.Repeat("a", 64), strings.Repeat("b", 64), strings.Repeat("c", 64)} {
		write := testTicket(s, "write", key, MinFileSize, time.Now().Add(writeTTL))
		if got := request(s, http.MethodPut, "/v1/cache", write, payload, "").Code; got != 201 {
			t.Fatal("write", got)
		}
		stamp := time.Now().Add(time.Duration(i-10) * time.Hour)
		if err := os.Chtimes(filepath.Join(s.root, key), stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := os.Stat(filepath.Join(s.root, strings.Repeat("a", 64))); !os.IsNotExist(err) {
		t.Fatal("oldest entry not evicted", err)
	}
	old := time.Now().Add(-CacheAge - time.Hour)
	if err := os.Chtimes(filepath.Join(s.root, strings.Repeat("b", 64)), old, old); err != nil {
		t.Fatal(err)
	}
	if err := s.Trim(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(s.root, strings.Repeat("b", 64))); !os.IsNotExist(err) {
		t.Fatal("expired entry not evicted", err)
	}
}
func TestClientColdWarmAndFailure(t *testing.T) {
	s, err := NewServer(t.TempDir(), "https://origin.example", testKey(), 3<<20, 0)
	if err != nil {
		t.Fatal(err)
	}
	remote := httptest.NewTLSServer(s)
	client, err := NewClient(remote.URL, testKey())
	if err != nil {
		t.Fatal(err)
	}
	// Use the test server's trusted TLS transport; production never disables verification.
	client.probe.Transport = remote.Client().Transport
	client.transfer.Transport = remote.Client().Transport
	path := filepath.Join(t.TempDir(), "synthetic.zip")
	payload := bytes.Repeat([]byte("a"), int(MinFileSize))
	if err = os.WriteFile(path, payload, 0600); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	entry := NewEntry("1/2/synthetic.zip", path, info.Size(), info.ModTime())
	if got := client.Redirect(context.Background(), entry, 17, "synthetic.zip"); got != "" {
		t.Fatal("cold cache should use source")
	}
	deadline := time.Now().Add(5 * time.Second)
	var target string
	for time.Now().Before(deadline) {
		target = client.Redirect(context.Background(), entry, 17, "synthetic.zip")
		if target != "" {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if target == "" {
		t.Fatal("cache did not warm")
	}
	resp, err := remote.Client().Get(target)
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(resp.Body)
	resp.Body.Close()
	if err != nil || resp.StatusCode != 200 || !bytes.Equal(got, payload) {
		t.Fatal("warm cache data mismatch", resp.StatusCode, err)
	}
	remote.Close()
	if got := client.Redirect(context.Background(), entry, 17, "synthetic.zip"); got != "" {
		t.Fatal("unreachable node should use source")
	}
}
func TestInvalidConfiguration(t *testing.T) {
	if _, err := NewClient("http://example.com", testKey()); err == nil {
		t.Fatal("accepted insecure HTTP")
	}
	if _, err := NewClient("https://example.com", "short"); err == nil {
		t.Fatal("accepted invalid secret")
	}
	if _, err := NewClient("https://example.com/path", testKey()); err == nil {
		t.Fatal("accepted path")
	}
	var disabled *Client
	if disabled.Redirect(context.Background(), Entry{}, 1, "x") != "" {
		t.Fatal("disabled redirected")
	}
	disabled.Enqueue(Entry{})
}
