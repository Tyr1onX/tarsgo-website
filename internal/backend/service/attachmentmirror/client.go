package attachmentmirror

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

type Client struct {
	base       string
	signer     *Signer
	probe      *http.Client
	transfer   *http.Client
	queue      chan Entry
	mu         sync.Mutex
	pending    map[string]bool
	retryAfter time.Time
}

func httpsBase(raw string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") {
		return "", errors.New("attachment mirror requires an HTTPS origin without a path")
	}
	return strings.TrimRight(u.String(), "/"), nil
}
func NewClient(base, secret string) (*Client, error) {
	base, err := httpsBase(base)
	if err != nil {
		return nil, err
	}
	signer, err := NewSigner(secret)
	if err != nil {
		return nil, err
	}
	noRedirect := func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	c := &Client{base: base, signer: signer, probe: &http.Client{Timeout: 1200 * time.Millisecond, CheckRedirect: noRedirect}, transfer: &http.Client{Timeout: 12 * time.Minute, CheckRedirect: noRedirect}, queue: make(chan Entry, 128), pending: make(map[string]bool)}
	go c.run()
	return c, nil
}

// Redirect is called only after the original authorization and file open.
// No cache hit or node failure changes the normal source download.
func (c *Client) Redirect(ctx context.Context, e Entry, id uint64, name string) string {
	if c == nil || !e.eligible() {
		return ""
	}
	c.mu.Lock()
	backoff := time.Now().Before(c.retryAfter)
	c.mu.Unlock()
	if backoff {
		return ""
	}
	token := c.signer.sign(Ticket{Scope: "read", Key: e.Key, Size: e.Size, ID: id, Name: name, Exp: time.Now().Add(readTTL).Unix()})
	target := c.base + "/v1/download?t=" + url.QueryEscape(token)
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, target, nil)
	if err != nil {
		return ""
	}
	resp, err := c.probe.Do(req)
	if err != nil {
		c.cooldown()
		return ""
	}
	resp.Body.Close()
	if resp.StatusCode == http.StatusOK && resp.ContentLength == e.Size {
		return target
	}
	if resp.StatusCode == http.StatusNotFound {
		c.Enqueue(e)
	} else {
		c.cooldown()
	}
	return ""
}
func (c *Client) cooldown() {
	c.mu.Lock()
	c.retryAfter = time.Now().Add(15 * time.Second)
	c.mu.Unlock()
}

// Enqueue is deliberately bounded and never delays submissions. Lost jobs are
// recovered on a later download or restart prewarm. Source remains authoritative.
func (c *Client) Enqueue(e Entry) {
	if c == nil || !e.eligible() {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.pending[e.Key] {
		return
	}
	select {
	case c.queue <- e:
		c.pending[e.Key] = true
	default:
	}
}
func (c *Client) run() {
	for e := range c.queue {
		c.push(e)
		c.mu.Lock()
		delete(c.pending, e.Key)
		c.mu.Unlock()
	}
}
func (c *Client) push(e Entry) {
	f, err := os.Open(e.Path)
	if err != nil {
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() != e.Size || !info.ModTime().Equal(e.Modified) {
		return
	}
	token := c.signer.sign(Ticket{Scope: "write", Key: e.Key, Size: e.Size, Exp: time.Now().Add(writeTTL).Unix()})
	target := c.base + "/v1/cache"
	req, err := http.NewRequest(http.MethodHead, target, nil)
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := c.probe.Do(req)
	if err != nil {
		return
	}
	resp.Body.Close()
	if resp.StatusCode == http.StatusOK {
		return
	}
	if resp.StatusCode != http.StatusNotFound {
		return
	}
	req, err = http.NewRequest(http.MethodPut, target, io.NewSectionReader(f, 0, e.Size))
	if err != nil {
		return
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/octet-stream")
	req.ContentLength = e.Size
	if resp, err = c.transfer.Do(req); err == nil {
		resp.Body.Close()
	}
}
