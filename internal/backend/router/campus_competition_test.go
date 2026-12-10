package router

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"tarsgo-backend/config"
	"tarsgo-backend/database"
	"tarsgo-backend/model"
)

func TestMariaDBCampusCompetition(t *testing.T) {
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
	sqlDB, _ := db.DB()
	t.Cleanup(func() { sqlDB.Close() })
	if strings.Contains(dsn, ":3318)") {
		var dir string
		if err := db.Raw("SELECT @@datadir").Scan(&dir).Error; err != nil || !(strings.HasPrefix(dir, "/tmp/tarsgo-campus-") || strings.HasPrefix(dir, "/private/tmp/tarsgo-campus-")) {
			t.Fatalf("unexpected local test database: %s %v", dir, err)
		}
	}
	if err := database.RunMigrations(context.Background(), db, "test"); err != nil {
		t.Fatal(err)
	}
	t.Chdir(t.TempDir())
	cfg := &config.Config{App: config.AppConfig{Env: "test", GinMode: "test"}, Auth: config.AuthConfig{JWTSecret: strings.Repeat("s", 32), CookieName: "campus_test_session", TokenTTL: 72 * time.Hour}}
	engine := New(cfg, db)
	var users []model.User
	var tokens []string
	var events []uint64
	t.Cleanup(func() {
		for _, id := range events {
			db.Where("competition_id = ?", id).Delete(&model.CampusCompetitionMember{})
			db.Where("competition_id = ?", id).Delete(&model.CampusCompetitionTeam{})
			db.Delete(&model.CampusCompetition{}, id)
		}
		for _, u := range users {
			db.Where("actor_id = ?", u.ID).Delete(&model.AuditLog{})
			db.Where("user_id = ?", u.ID).Delete(&model.AuthSession{})
			db.Delete(&model.User{}, u.ID)
		}
	})
	marker := time.Now().UnixNano()
	for i, roleName := range []string{model.RoleNameSuperAdmin, model.RoleNameUser, model.RoleNameUser, model.RoleNameUser, model.RoleNameUser, model.RoleNameUser, model.RoleNameAdmin} {
		var role model.Role
		if err := db.Where("name = ?", roleName).First(&role).Error; err != nil {
			t.Fatal(err)
		}
		name := fmt.Sprintf("校内赛测试-%d-%d", marker, i)
		u := model.User{RoleID: role.ID, Email: fmt.Sprintf("campus-%d-%d@tarsgo.test", marker, i), Status: 1}
		if err := db.Create(&u).Error; err != nil {
			t.Fatal(err)
		}
		users = append(users, u)
		if err := db.Model(&u).Update("real_name", name).Error; err != nil {
			t.Fatal(err)
		}
		token := fmt.Sprintf("campus-session-%d-%d", marker, i)
		hash := sha256.Sum256([]byte(token))
		if err := db.Create(&model.AuthSession{UserID: u.ID, TokenHash: hex.EncodeToString(hash[:]), ExpiresAt: time.Now().Add(72 * time.Hour)}).Error; err != nil {
			t.Fatal(err)
		}
		tokens = append(tokens, token)
	}
	req := func(method, path string, body any, actor int) *httptest.ResponseRecorder {
		raw, _ := json.Marshal(body)
		r := httptest.NewRequest(method, "http://campus.test"+path, bytes.NewReader(raw))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", "http://campus.test")
		if actor >= 0 {
			r.AddCookie(&http.Cookie{Name: cfg.Auth.CookieName, Value: tokens[actor]})
		}
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, r)
		return w
	}
	expect := func(w *httptest.ResponseRecorder, status int) {
		t.Helper()
		if w.Code != status {
			t.Fatalf("status %d want %d: %s", w.Code, status, w.Body.String())
		}
	}
	idOf := func(w *httptest.ResponseRecorder) uint64 {
		t.Helper()
		expect(w, 200)
		var v struct{ Data struct{ ID uint64 } }
		if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil || v.Data.ID == 0 {
			t.Fatalf("missing id: %s", w.Body.String())
		}
		return v.Data.ID
	}
	admin := "/api/admin/campus-competition/events"
	pub := "/api/campus-competition/events"
	event := map[string]any{"name": "测试校内赛", "season": "2027", "registrationOpen": true}
	expect(req("POST", admin, event, 1), 403)
	expect(req("POST", admin, event, 6), 403)
	expect(req("GET", admin, nil, 6), 403)
	id := idOf(req("POST", admin, event, 0))
	events = append(events, id)
	p := fmt.Sprintf("%s/%d", pub, id)
	a := fmt.Sprintf("%s/%d", admin, id)
	expect(req("GET", pub, nil, -1), 200)
	expect(req("GET", p+"/members?q=测试", nil, -1), 401)
	w := req("GET", p+"/members?q="+fmt.Sprintf("%d-2", marker), nil, 1)
	expect(w, 200)
	if !strings.Contains(w.Body.String(), fmt.Sprint(users[2].ID)) || strings.Contains(w.Body.String(), "@tarsgo.test") {
		t.Fatal("member search projection", w.Body.String())
	}
	var img bytes.Buffer
	if err := png.Encode(&img, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	var upload bytes.Buffer
	mw := multipart.NewWriter(&upload)
	part, err := mw.CreateFormFile("badge", "badge.png")
	if err != nil {
		t.Fatal(err)
	}
	part.Write(img.Bytes())
	mw.Close()
	r := httptest.NewRequest("POST", "http://campus.test"+p+"/badge", &upload)
	r.Header.Set("Content-Type", mw.FormDataContentType())
	r.Header.Set("Origin", "http://campus.test")
	r.AddCookie(&http.Cookie{Name: cfg.Auth.CookieName, Value: tokens[1]})
	w = httptest.NewRecorder()
	engine.ServeHTTP(w, r)
	expect(w, 200)
	var badge struct{ Data struct{ BadgeURL string } }
	if err := json.Unmarshal(w.Body.Bytes(), &badge); err != nil || badge.Data.BadgeURL == "" {
		t.Fatal("badge upload", w.Body.String())
	}
	w = req("GET", badge.Data.BadgeURL, nil, -1)
	expect(w, 200)
	if !bytes.Equal(w.Body.Bytes(), img.Bytes()) {
		t.Fatal("incorrect badge bytes")
	}
	member := func(i int, pos string) map[string]any { return map[string]any{"userId": users[i].ID, "position": pos} }
	payload := func(name string, ms ...map[string]any) map[string]any {
		return map[string]any{"name": name, "members": ms, "consent": true}
	}
	team := payload("第一队", member(1, "mechanical"), member(2, "mechanical"))
	team["badgeUrl"] = badge.Data.BadgeURL
	expect(req("POST", p+"/teams", team, -1), 401)
	team["consent"] = false
	expect(req("POST", p+"/teams", team, 1), 400)
	team["consent"] = true
	tid := idOf(req("POST", p+"/teams", team, 1))
	tp := fmt.Sprintf("%s/teams/%d", p, tid)
	at := fmt.Sprintf("%s/teams/%d", a, tid)
	expect(req("POST", p+"/teams", team, 1), 409)
	expect(req("POST", p+"/teams", payload("重复", member(2, "ai")), 2), 409)
	expect(req("PUT", tp, team, 2), 403)
	expect(req("PUT", tp, team, 3), 403)
	for _, actor := range []int{-1, 3, 6} {
		w = req("GET", p+"/teams", nil, actor)
		expect(w, 200)
		for _, secret := range []string{`"members"`, `"captainId"`, "校内赛测试-", "@tarsgo.test", `"studentId"`, `"phone"`} {
			if strings.Contains(w.Body.String(), secret) {
				t.Fatalf("roster leak %s: %s", secret, w.Body.String())
			}
		}
		if !strings.Contains(w.Body.String(), `"mechanical":2`) {
			t.Fatal("public counts missing", w.Body.String())
		}
	}
	w = req("GET", p+"/teams", nil, 2)
	expect(w, 200)
	if !strings.Contains(w.Body.String(), `"members"`) || !strings.Contains(w.Body.String(), fmt.Sprintf(`"myTeamId":%d`, tid)) {
		t.Fatal("member roster missing", w.Body.String())
	}
	team["name"] = "第一队更新"
	expect(req("PUT", tp, team, 1), 200)
	// Two simultaneous teams compete for the same member.
	var wg sync.WaitGroup
	statuses := make(chan int, 2)
	for _, i := range []int{3, 4} {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			statuses <- req("POST", p+"/teams", payload(fmt.Sprintf("并发%d", i), member(i, "ai"), member(5, "vision")), i).Code
		}(i)
	}
	wg.Wait()
	close(statuses)
	counts := map[int]int{}
	for code := range statuses {
		counts[code]++
	}
	if counts[200] != 1 || counts[409] != 1 {
		t.Fatalf("concurrent registration: %v", counts)
	}
	var n int64
	if err := db.Model(&model.CampusCompetitionMember{}).Where("competition_id = ? AND user_id = ?", id, users[5].ID).Count(&n).Error; err != nil || n != 1 {
		t.Fatalf("duplicate membership count %d: %v", n, err)
	}
	if err := db.Create(&model.CampusCompetitionMember{CompetitionID: id, TeamID: tid, UserID: users[5].ID, Position: "ai"}).Error; !database.IsDuplicateKeyError(err) {
		t.Fatalf("database uniqueness not enforced: %v", err)
	}
	second := idOf(req("POST", admin, map[string]any{"name": "历史独立赛事", "season": "2026", "registrationOpen": true}, 0))
	events = append(events, second)
	idOf(req("POST", fmt.Sprintf("%s/%d/teams", pub, second), payload("普通管理员参赛", member(6, "ai")), 6))
	idOf(req("POST", fmt.Sprintf("%s/%d/teams", pub, second), payload("跨届", member(1, "vision")), 1))
	event["registrationOpen"] = false
	expect(req("PUT", a, event, 0), 200)
	expect(req("PUT", tp, team, 1), 403)
	expect(req("PUT", at, team, 1), 403)
	expect(req("PUT", a, event, 6), 403)
	expect(req("PUT", at, team, 6), 403)
	expect(req("DELETE", at, nil, 6), 403)
	expect(req("GET", a+"/teams", nil, 6), 403)
	expect(req("GET", a+"/members?q=测试", nil, 6), 403)
	expect(req("POST", a+"/badge", nil, 6), 403)
	expect(req("GET", a+"/export", nil, 6), 403)
	expect(req("GET", p+"/members?q=测试", nil, 6), 403)
	team["name"] = "=修正"
	team["captainId"] = users[2].ID
	team["members"] = []map[string]any{member(1, "vision"), member(2, "ai")}
	expect(req("PUT", at, team, 0), 200)
	w = req("GET", a+"/export", nil, 0)
	expect(w, 200)
	if !strings.Contains(w.Body.String(), "'=修正") || !strings.Contains(w.Body.String(), "视觉") || !strings.Contains(w.Header().Get("Content-Type"), "text/csv") {
		t.Fatal("export", w.Body.String())
	}
	expect(req("GET", a+"/export", nil, 1), 403)
	expect(req("PATCH", fmt.Sprintf("/api/admin/users/%d", users[1].ID), map[string]any{"roleId": users[1].RoleID, "email": users[1].Email, "status": model.UserStatusDisabled}, 0), 200)
	w = req("GET", a+"/teams", nil, 0)
	expect(w, 200)
	if !strings.Contains(w.Body.String(), fmt.Sprintf(`"userId":%d`, users[1].ID)) {
		t.Fatal("disabled user history lost")
	}
	if err := db.Delete(&model.User{}, users[1].ID).Error; err == nil {
		t.Fatal("historical user deletion should be restricted")
	}
	for _, u := range users {
		var actual model.User
		if err := db.First(&actual, u.ID).Error; err != nil || actual.RoleID != u.RoleID {
			t.Fatal("user role changed", err)
		}
	}
	if err := db.Model(&model.UserGroupMember{}).Where("user_id IN ?", []uint64{users[1].ID, users[2].ID}).Count(&n).Error; err != nil || n != 0 {
		t.Fatal("technical group changed", err)
	}
	expect(req("DELETE", at, nil, 0), 200)
	if err := db.Model(&model.CampusCompetitionMember{}).Where("team_id = ?", tid).Count(&n).Error; err != nil || n != 0 {
		t.Fatal("cancel did not release slots", err)
	}
}
