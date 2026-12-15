// Package attachmentmirror implements an optional private, disposable download cache.
package attachmentmirror

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

const (
	MaxFileSize int64 = 512 << 20
	MinFileSize int64 = 1 << 20
	readTTL           = 3 * time.Minute
	writeTTL          = 15 * time.Minute
)

type Entry struct {
	Key      string
	Size     int64
	Path     string // origin-only; never transmitted
	Modified time.Time
}

// Storage paths are unique, immutable per upload. Size and modification time
// also distinguish an administrative replacement of a file.
func NewEntry(relative, absolute string, size int64, modified time.Time) Entry {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s\x00%d\x00%d", relative, size, modified.UnixNano())))
	return Entry{Key: hex.EncodeToString(sum[:]), Size: size, Path: absolute, Modified: modified}
}
func validKey(key string) bool {
	if len(key) != 64 || strings.ToLower(key) != key {
		return false
	}
	_, err := hex.DecodeString(key)
	return err == nil
}
func (e Entry) eligible() bool {
	return validKey(e.Key) && e.Size >= MinFileSize && e.Size <= MaxFileSize && e.Path != ""
}

type Ticket struct {
	Scope string `json:"scope"`
	Key   string `json:"key"`
	Size  int64  `json:"size"`
	ID    uint64 `json:"id,omitempty"`
	Name  string `json:"name,omitempty"`
	Exp   int64  `json:"exp"`
}

type Signer struct{ secret []byte }

func NewSigner(encoded string) (*Signer, error) {
	key, err := base64.RawURLEncoding.DecodeString(strings.TrimSpace(encoded))
	if err != nil || len(key) != 32 {
		return nil, errors.New("attachment mirror key must be 32 random base64url bytes")
	}
	return &Signer{secret: key}, nil
}
func (s *Signer) sign(t Ticket) string {
	raw, _ := json.Marshal(t)
	encoded := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, s.secret)
	mac.Write([]byte("attachment-mirror-v1." + encoded))
	return encoded + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
func (s *Signer) verify(token, scope string, now time.Time) (Ticket, error) {
	var t Ticket
	invalid := errors.New("invalid or expired attachment ticket")
	if len(token) > 4096 {
		return t, invalid
	}
	payload, signature, ok := strings.Cut(token, ".")
	if !ok {
		return t, invalid
	}
	sig, err := base64.RawURLEncoding.DecodeString(signature)
	if err != nil {
		return t, invalid
	}
	mac := hmac.New(sha256.New, s.secret)
	mac.Write([]byte("attachment-mirror-v1." + payload))
	if !hmac.Equal(sig, mac.Sum(nil)) {
		return t, invalid
	}
	raw, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil || json.Unmarshal(raw, &t) != nil {
		return t, invalid
	}
	if t.Scope != scope || !validKey(t.Key) || t.Size < MinFileSize || t.Size > MaxFileSize || t.Exp <= now.Unix() || t.Exp > now.Add(writeTTL+time.Minute).Unix() {
		return Ticket{}, invalid
	}
	if scope == "read" && (t.ID == 0 || t.Name == "" || len(t.Name) > 1000 || strings.ContainsAny(t.Name, "\r\n\x00/\\") || t.Exp > now.Add(readTTL+time.Minute).Unix()) {
		return Ticket{}, invalid
	}
	return t, nil
}
