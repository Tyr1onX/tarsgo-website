package router

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"tarsgo-backend/config"
	"tarsgo-backend/database"
	"tarsgo-backend/model"
	"tarsgo-backend/service/assignment"
)

// The reader creates actual, deterministic bytes on demand, without allocating the file.
type uploadTestReader struct {
	remaining int64
	seed      byte
}

func (r *uploadTestReader) Read(p []byte) (int, error) {
	if r.remaining == 0 {
		return 0, io.EOF
	}
	n := int(min(int64(len(p)), r.remaining))
	for i := range p[:n] {
		p[i] = r.seed
	}
	r.remaining -= int64(n)
	return n, nil
}

func TestMariaDBAssignmentChunkUploads(t *testing.T) {
	dsn := os.Getenv("TARSGO_QA_TEST_DSN")
	if dsn == "" {
		t.Skip("requires isolated MariaDB")
	}
	if !strings.Contains(dsn, "@tcp(127.0.0.1:3317)/tarsgo_acceptance?") && !strings.Contains(dsn, "@tcp(127.0.0.1:3318)/tarsgo_acceptance?") {
		t.Fatal("isolated database required")
	}
	db, err := gorm.Open(mysql.Open(dsn), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(dsn, ":3318)") {
		var dir string
		if err := db.Raw("SELECT @@datadir").Scan(&dir).Error; err != nil || !(strings.HasPrefix(dir, "/tmp/tarsgo-assignment-") || strings.HasPrefix(dir, "/private/tmp/tarsgo-assignment-")) {
			t.Fatal("unexpected isolated database directory", dir, err)
		}
	}
	sqlDB, _ := db.DB()
	defer sqlDB.Close()
	if err := database.RunMigrations(context.Background(), db, "test"); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	t.Chdir(root)
	var group model.UserGroup
	if err := db.Where("name = ?", "机械组").First(&group).Error; err != nil {
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			t.Fatal(err)
		}
		group = model.UserGroup{Name: "机械组", Status: model.UserGroupStatusActive}
		if err := db.Create(&group).Error; err != nil {
			t.Fatal(err)
		}
		defer func() {
			if err := db.Delete(&group).Error; err != nil {
				t.Error(err)
			}
		}()
	}
	marker := time.Now().UnixNano()
	var users []model.User
	var tokens []string
	var assignmentIDs []uint64
	defer func() {
		for _, id := range assignmentIDs {
			subs := db.Model(&model.AssignmentSubmission{}).Select("id").Where("assignment_id = ?", id)
			for _, m := range []any{&model.AssignmentReviewImage{}, &model.AssignmentReview{}, &model.AssignmentSubmissionFile{}} {
				if e := db.Where("submission_id IN (?)", subs).Delete(m).Error; e != nil {
					t.Error(e)
				}
			}
			for _, m := range []any{&model.AssignmentSubmission{}, &model.AssignmentTarget{}, &model.AssignmentMaterialFile{}} {
				if e := db.Where("assignment_id = ?", id).Delete(m).Error; e != nil {
					t.Error(e)
				}
			}
			if e := db.Delete(&model.Assignment{}, id).Error; e != nil {
				t.Error(e)
			}
		}
		for _, u := range users {
			db.Where("actor_id = ?", u.ID).Delete(&model.AuditLog{})
			db.Where("user_id = ?", u.ID).Delete(&model.AuthSession{})
			db.Where("user_id = ?", u.ID).Delete(&model.UserGroupMember{})
			if e := db.Delete(&model.User{}, u.ID).Error; e != nil {
				t.Error(e)
			}
		}
	}()
	for i, roleName := range []string{model.RoleNameSuperAdmin, model.RoleNameUser, model.RoleNameUser} {
		var role model.Role
		if e := db.Where("name = ?", roleName).First(&role).Error; e != nil {
			t.Fatal(e)
		}
		now := time.Now()
		u := model.User{RoleID: role.ID, Name: "[TEST_UPLOAD]", Email: fmt.Sprintf("upload-%d-%d@tarsgo.test", marker, i), Status: 1, LastLoginAt: &now}
		if e := db.Create(&u).Error; e != nil {
			t.Fatal(e)
		}
		users = append(users, u)
		if e := db.Create(&model.UserGroupMember{UserID: u.ID, GroupID: group.ID}).Error; e != nil {
			t.Fatal(e)
		}
		token := fmt.Sprintf("assignment-upload-test-%d-%d", marker, i)
		hash := sha256.Sum256([]byte(token))
		if e := db.Create(&model.AuthSession{UserID: u.ID, TokenHash: hex.EncodeToString(hash[:]), ExpiresAt: now.Add(time.Hour)}).Error; e != nil {
			t.Fatal(e)
		}
		tokens = append(tokens, token)
	}
	cfg := &config.Config{App: config.AppConfig{Env: "test", GinMode: "test"}, Auth: config.AuthConfig{JWTSecret: strings.Repeat("s", 32), CookieName: "upload_test_session", TokenTTL: time.Hour}}
	server := httptest.NewServer(New(cfg, db))
	defer server.Close()
	client := server.Client()
	client.Timeout = 2 * time.Minute
	request := func(method, path string, actor int, body io.Reader, n int64, contentType string) (*http.Response, error) {
		req, e := http.NewRequest(method, server.URL+path, body)
		if e != nil {
			return nil, e
		}
		if n >= 0 {
			req.ContentLength = n
		}
		req.Header.Set("Origin", server.URL)
		if path == "/api/admin/assignments/publish" {
			req.Header.Set("Idempotency-Key", fmt.Sprintf("10000000-0000-4000-8000-%012x", marker&0xffffffffffff))
		}
		if contentType != "" {
			req.Header.Set("Content-Type", contentType)
		}
		if actor >= 0 {
			req.AddCookie(&http.Cookie{Name: cfg.Auth.CookieName, Value: tokens[actor]})
		}
		return client.Do(req)
	}
	jsonReq := func(t *testing.T, method, path string, actor int, body any, status int, dest any) {
		t.Helper()
		data, _ := json.Marshal(body)
		res, e := request(method, path, actor, bytes.NewReader(data), int64(len(data)), "application/json")
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		var envelope struct {
			Data    json.RawMessage
			Message string
		}
		if e := json.NewDecoder(res.Body).Decode(&envelope); e != nil {
			t.Fatal(e)
		}
		if res.StatusCode != status {
			t.Fatalf("%s %s status=%d want=%d: %s", method, path, res.StatusCode, status, envelope.Message)
		}
		if dest != nil {
			if e := json.Unmarshal(envelope.Data, dest); e != nil {
				t.Fatal(e)
			}
		}
	}
	item := model.Assignment{GroupID: group.ID, CreatorID: users[0].ID, Title: "[TEST_UPLOAD] streaming", Description: "synthetic upload acceptance", DueAt: time.Now().UTC().Add(24 * time.Hour), PublicationStatus: "published", IsGroupWide: true}
	if e := db.Create(&item).Error; e != nil {
		t.Fatal(e)
	}
	assignmentIDs = append(assignmentIDs, item.ID)
	memberBase := "/api/assignment-uploads"
	adminBase := "/api/admin/assignment-uploads"
	submitPath := fmt.Sprintf("/api/assignments/%d/submissions", item.ID)
	materialPath := fmt.Sprintf("/api/admin/assignments/%d/materials", item.ID)
	begin := func(t *testing.T, base, purpose string, actor int, sizes []int64) assignment.UploadTicket {
		t.Helper()
		files := make([]assignment.UploadFileInput, len(sizes))
		for i, n := range sizes {
			files[i] = assignment.UploadFileInput{Name: fmt.Sprintf("test-%d.bin", i), Size: n}
		}
		var ticket assignment.UploadTicket
		scope := item.ID
		if purpose == "publish" {
			scope = group.ID
		}
		jsonReq(t, "POST", base, actor, assignment.UploadInput{Purpose: purpose, ScopeID: scope, Files: files}, 201, &ticket)
		if ticket.ID == "" || ticket.ChunkSize <= 0 || ticket.ChunkSize > 32<<20 {
			t.Fatal("invalid ticket", ticket)
		}
		return ticket
	}
	appendChunk := func(t *testing.T, base string, ticket assignment.UploadTicket, actor, index int, offset, n int64, seed byte, status int) {
		t.Helper()
		res, e := request("PUT", fmt.Sprintf("%s/%s/%d?offset=%d", base, ticket.ID, index, offset), actor, &uploadTestReader{n, seed}, n, "application/octet-stream")
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			data, _ := io.ReadAll(res.Body)
			t.Fatalf("chunk status=%d want=%d: %s", res.StatusCode, status, data)
		}
		io.Copy(io.Discard, res.Body)
	}
	transfer := func(t *testing.T, base, purpose string, actor int, sizes []int64) assignment.UploadTicket {
		t.Helper()
		ticket := begin(t, base, purpose, actor, sizes)
		for i, size := range sizes {
			for offset := int64(0); offset < size; {
				n := min(int64(ticket.ChunkSize), size-offset)
				appendChunk(t, base, ticket, actor, i, offset, n, byte(i+17), 200)
				offset += n
			}
		}
		return ticket
	}
	verify := func(t *testing.T, path string, actor int, size int64, seed byte) {
		t.Helper()
		res, e := request("GET", path, actor, nil, 0, "")
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		if res.StatusCode != 200 {
			t.Fatal("download", res.StatusCode)
		}
		h := sha256.New()
		n, e := io.Copy(h, res.Body)
		if e != nil || n != size {
			t.Fatalf("download %d want %d err=%v", n, size, e)
		}
		want := sha256.New()
		io.Copy(want, &uploadTestReader{size, seed})
		if !bytes.Equal(h.Sum(nil), want.Sum(nil)) {
			t.Fatal("download SHA-256 mismatch")
		}
	}
	countSubmissions := func(t *testing.T) int64 {
		t.Helper()
		var n int64
		if e := db.Model(&model.AssignmentSubmission{}).Where("assignment_id = ?", item.ID).Count(&n).Error; e != nil {
			t.Fatal(e)
		}
		return n
	}
	stageBytes := func() int64 {
		var n int64
		for _, dir := range []string{"upload/assignments/.staging", "upload/assignment-materials/.staging"} {
			_ = filepath.Walk(dir, func(_ string, info os.FileInfo, err error) error {
				if err == nil && info.Mode().IsRegular() {
					n += info.Size()
				}
				return nil
			})
		}
		return n
	}
	var peak atomic.Uint64
	var peakStaging atomic.Int64
	done := make(chan struct{})
	var sampler sync.WaitGroup
	sampler.Add(1)
	go func() {
		defer sampler.Done()
		ticker := time.NewTicker(20 * time.Millisecond)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				var m runtime.MemStats
				runtime.ReadMemStats(&m)
				if n := stageBytes(); n > peakStaging.Load() {
					peakStaging.Store(n)
				}
				for old := peak.Load(); m.HeapAlloc > old && !peak.CompareAndSwap(old, m.HeapAlloc); old = peak.Load() {
				}
			}
		}
	}()
	defer func() {
		close(done)
		sampler.Wait()
		t.Logf("sampled Go heap peak (HTTP client and server in same process): %.2f MiB; sampled staging peak: %d bytes", float64(peak.Load())/(1<<20), peakStaging.Load())
	}()
	// File and aggregate sizes are not capped. Run the full-size matrix on demand.
	sizes := []int64{1 << 20, 9 << 20}
	if os.Getenv("TARSGO_LARGE_UPLOAD_ACCEPTANCE") == "1" {
		sizes = []int64{1 << 20, 112407347, 500 << 20, 1 << 30}
	}
	// Real HTTP atomic publication with an admitted recruitment cohort.
	form := model.RegistrationForm{CreatorID: users[0].ID, Title: "[TEST_UPLOAD] cohort", FieldsSchema: []model.FormField{}, Status: model.RegistrationFormStatusClosed}
	if e := db.Create(&form).Error; e != nil {
		t.Fatal(e)
	}
	defer func() {
		if e := db.Where("form_id = ?", form.ID).Delete(&model.Registration{}).Error; e != nil {
			t.Error(e)
		}
		if e := db.Delete(&form).Error; e != nil {
			t.Error(e)
		}
	}()
	for _, u := range users[1:] {
		if e := db.Create(&model.Registration{FormID: form.ID, UserID: u.ID, FormData: map[string]any{}, RecruitmentStatus: model.RecruitmentStatusAdmitted}).Error; e != nil {
			t.Fatal(e)
		}
	}
	publishInput := map[string]any{"groupId": group.ID, "title": "[TEST_UPLOAD] atomic publish", "description": "Synthetic test", "dueAt": time.Now().Add(24 * time.Hour).Format(time.RFC3339), "cohortFormIds": []uint64{form.ID}}
	publishSize := sizes[0]
	if os.Getenv("TARSGO_LARGE_UPLOAD_ACCEPTANCE") == "1" {
		publishSize = 112407347
	}
	var published assignment.AssignmentPublishResult
	publishTicket := transfer(t, adminBase, "publish", 0, []int64{publishSize})
	jsonReq(t, "POST", "/api/admin/assignments/publish", 0, map[string]any{"assignment": publishInput, "uploadId": publishTicket.ID}, 201, &published)
	assignmentIDs = append(assignmentIDs, published.Assignment.ID)
	if len(published.MaterialFiles) != 1 || published.MaterialFiles[0].Size != publishSize {
		t.Fatal("published materials metadata")
	}
	verify(t, published.MaterialFiles[0].DownloadURL, 1, publishSize, 17)
	publishReplay := transfer(t, adminBase, "publish", 0, []int64{publishSize})
	var replay assignment.AssignmentPublishResult
	jsonReq(t, "POST", "/api/admin/assignments/publish", 0, map[string]any{"assignment": publishInput, "uploadId": publishReplay.ID}, 201, &replay)
	if replay.Assignment.ID != published.Assignment.ID || len(replay.MaterialFiles) != 1 || replay.MaterialFiles[0].ID != published.MaterialFiles[0].ID {
		t.Fatal("publish replay duplicated")
	}
	if stageBytes() != 0 {
		t.Fatal("publish staging not cleaned")
	}
	t.Logf("atomic publish and idempotent replay: %d bytes, exact download hash", publishSize)
	// Admin materials must be attached before members submit.
	materialSize := sizes[len(sizes)-1]
	started := time.Now()
	mt := transfer(t, adminBase, "materials", 0, []int64{materialSize})
	var materials []assignment.MaterialFileView
	jsonReq(t, "POST", materialPath, 0, map[string]string{"uploadId": mt.ID}, 201, &materials)
	if len(materials) != 1 || materials[0].Size != materialSize {
		t.Fatal("materials metadata", materials)
	}
	verify(t, materials[0].DownloadURL, 1, materialSize, 17)
	if stageBytes() != 0 {
		t.Fatal("materials staging not cleaned")
	}
	t.Logf("teaching materials: %d bytes, upload + commit + download/hash %s", materialSize, time.Since(started))
	// Reject cross-account chunks, incomplete completion and nonexistent tickets.
	ticket := begin(t, memberBase, "submission", 1, []int64{2 << 20})
	appendChunk(t, memberBase, ticket, 2, 0, 0, 1<<20, 17, 404)
	appendChunk(t, memberBase, ticket, 1, 0, 0, 1<<20, 17, 200)
	jsonReq(t, "POST", submitPath, 1, map[string]string{"uploadId": ticket.ID}, 400, nil)
	jsonReq(t, "DELETE", memberBase+"/"+ticket.ID, 1, nil, 200, nil)
	if stageBytes() != 0 || countSubmissions(t) != 0 {
		t.Fatal("cancelled batch left data")
	}
	// No filesystem filling: declare more than the available volume and expect an actionable 507.
	jsonReq(t, "POST", memberBase, 1, assignment.UploadInput{Purpose: "submission", ScopeID: item.ID, Files: []assignment.UploadFileInput{{Name: "impossible.bin", Size: 1 << 60}}}, 507, nil)
	// Abort a real HTTP body after partial data; Content-Length deliberately exceeds actual bytes.
	ticket = begin(t, memberBase, "submission", 1, []int64{2 << 20})
	req, _ := http.NewRequest("PUT", fmt.Sprintf("%s%s/%s/0?offset=0", server.URL, memberBase, ticket.ID), &uploadTestReader{1 << 20, 17})
	req.ContentLength = 2 << 20
	req.Header.Set("Origin", server.URL)
	req.Header.Set("Content-Type", "application/octet-stream")
	req.AddCookie(&http.Cookie{Name: cfg.Auth.CookieName, Value: tokens[1]})
	res, e := client.Do(req)
	if e == nil {
		res.Body.Close()
		t.Fatal("expected interrupted body to fail")
	}
	// A fresh begin replaces any abandoned session even if the failed response was lost.
	replacement := begin(t, memberBase, "submission", 1, []int64{1 << 20})
	jsonReq(t, "DELETE", memberBase+"/"+replacement.ID, 1, nil, 200, nil)
	if stageBytes() != 0 || countSubmissions(t) != 0 {
		t.Fatal("interrupted batch left data")
	}
	runSubmit := func(t *testing.T, actor int, amounts []int64) {
		t.Helper()
		start := time.Now()
		ticket := transfer(t, memberBase, "submission", actor, amounts)
		uploaded := time.Since(start)
		var detail assignment.MyAssignmentDetail
		commitStart := time.Now()
		jsonReq(t, "POST", submitPath, actor, map[string]string{"uploadId": ticket.ID}, 200, &detail)
		commit := time.Since(commitStart)
		if detail.Assignment.LatestSubmission == nil || len(detail.Assignment.LatestSubmission.Files) != len(amounts) {
			t.Fatal("submission metadata")
		}
		for i, f := range detail.Assignment.LatestSubmission.Files {
			if f.Size != amounts[i] {
				t.Fatal("file size mismatch")
			}
			verify(t, f.DownloadURL, actor, amounts[i], byte(i+17))
		}
		t.Logf("member %d files=%v upload=%s commit=%s total incl download/hash=%s", actor, amounts, uploaded, commit, time.Since(start))
	}
	for _, size := range sizes {
		t.Run(fmt.Sprint(size), func(t *testing.T) { runSubmit(t, 1, []int64{size}) })
	}
	// Parallel users on the same assignment; one submission has multiple large files.
	t.Run("concurrent", func(t *testing.T) {
		t.Run("member1", func(t *testing.T) { t.Parallel(); runSubmit(t, 1, []int64{sizes[len(sizes)-1], sizes[0]}) })
		t.Run("member2", func(t *testing.T) { t.Parallel(); runSubmit(t, 2, []int64{sizes[len(sizes)-1]}) })
	})
	if stageBytes() != 0 {
		t.Fatal("successful batches left staged bytes")
	}
	for _, path := range []string{"upload/assignments/.staging", "upload/assignment-materials/.staging"} {
		entries, e := os.ReadDir(path)
		if e != nil || len(entries) != 0 {
			t.Fatalf("staging directory %s not empty: %v %v", path, entries, e)
		}
	}
	if got := countSubmissions(t); got != int64(len(sizes)+2) {
		t.Fatal("unexpected submission count", got)
	}
	var last model.AssignmentSubmission
	if e := db.Where("assignment_id = ? AND user_id = ?", item.ID, users[1].ID).Order("id desc").First(&last).Error; e != nil {
		t.Fatal(e)
	}
	jsonReq(t, "POST", fmt.Sprintf("/api/admin/assignments/submissions/%d/reviews", last.ID), 0, map[string]any{"score": 95, "decision": "passed", "comment": "synthetic review"}, 200, nil)
	jsonReq(t, "POST", memberBase, 1, assignment.UploadInput{Purpose: "submission", ScopeID: item.ID, Files: []assignment.UploadFileInput{{Name: "retry.bin", Size: 1}}}, 409, nil)
	var stored int64
	if e := db.Model(&model.AssignmentSubmissionFile{}).Where("submission_id IN (?)", db.Model(&model.AssignmentSubmission{}).Select("id").Where("assignment_id = ?", item.ID)).Select("COALESCE(SUM(size),0)").Scan(&stored).Error; e != nil {
		t.Fatal(e)
	}
	t.Logf("final staging bytes=%d; committed file bytes=%d (submissions + materials); successful submissions=%d; failed/cancelled submissions=0", stageBytes(), stored+materialSize+publishSize, countSubmissions(t))
}
