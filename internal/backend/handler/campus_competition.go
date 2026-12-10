package handler

import (
	"database/sql"
	"encoding/csv"
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"tarsgo-backend/database"
	"tarsgo-backend/middleware"
	"tarsgo-backend/model"
)

type CampusCompetitionHandler struct{ db *gorm.DB }

func NewCampusCompetitionHandler(db *gorm.DB) *CampusCompetitionHandler {
	return &CampusCompetitionHandler{db: db}
}

type campusError struct {
	status  int
	message string
}

func (e campusError) Error() string { return e.message }
func campusReply(c *gin.Context, data any, err error) {
	if err == nil {
		writeAPI(c, 200, "操作成功", data)
		return
	}
	var e campusError
	switch {
	case errors.As(err, &e):
		writeAPIError(c, e.status, e.message)
	case errors.Is(err, gorm.ErrRecordNotFound):
		writeAPIError(c, 404, "赛事或队伍不存在")
	case database.IsDuplicateKeyError(err):
		writeAPIError(c, 409, "成员已在本届赛事报名")
	default:
		_ = c.Error(err)
		writeAPIError(c, 500, "操作失败，请稍后重试")
	}
}

type campusMemberInput struct {
	UserID   uint64 `json:"userId"`
	Position string `json:"position"`
}
type campusTeamInput struct {
	Name      string              `json:"name"`
	BadgeURL  string              `json:"badgeUrl"`
	Slogan    string              `json:"slogan"`
	CaptainID uint64              `json:"captainId"`
	Members   []campusMemberInput `json:"members"`
	Consent   bool                `json:"consent"`
}
type campusMemberView struct {
	UserID   uint64 `json:"userId"`
	Name     string `json:"name"`
	Position string `json:"position"`
}
type campusTeamView struct {
	ID        uint64             `json:"id"`
	Name      string             `json:"name"`
	BadgeURL  string             `json:"badgeUrl"`
	Slogan    string             `json:"slogan"`
	Counts    map[string]int     `json:"counts"`
	Total     int                `json:"total"`
	CaptainID uint64             `json:"captainId,omitempty"`
	Members   []campusMemberView `json:"members,omitempty"`
}
type campusTeamList struct {
	ViewerID  uint64           `json:"viewerId,omitempty"`
	MyTeamID  uint64           `json:"myTeamId,omitempty"`
	IsCaptain bool             `json:"isCaptain"`
	Teams     []campusTeamView `json:"teams"`
}

func campusActor(c *gin.Context) (uint64, bool) {
	u, ok := middleware.CurrentSessionUser(c)
	if !ok || u == nil {
		return 0, false
	}
	return u.ID, u.Role.Name == model.RoleNameAdmin || u.Role.Name == model.RoleNameSuperAdmin
}

func (h *CampusCompetitionHandler) Events(c *gin.Context) {
	events := []model.CampusCompetition{}
	err := h.db.WithContext(c.Request.Context()).Order("id DESC").Find(&events).Error
	campusReply(c, events, err)
}

func (h *CampusCompetitionHandler) SaveEvent(c *gin.Context) {
	var input struct {
		Name             string `json:"name"`
		Season           string `json:"season"`
		RegistrationOpen bool   `json:"registrationOpen"`
	}
	if c.ShouldBindJSON(&input) != nil {
		campusReply(c, nil, campusError{400, "赛事信息无效"})
		return
	}
	input.Name, input.Season = strings.TrimSpace(input.Name), strings.TrimSpace(input.Season)
	if input.Name == "" || input.Season == "" || utf8.RuneCountInString(input.Name) > 200 || utf8.RuneCountInString(input.Season) > 80 {
		campusReply(c, nil, campusError{400, "请填写有效的赛事名称及赛季"})
		return
	}
	db := h.db.WithContext(c.Request.Context())
	event := model.CampusCompetition{Name: input.Name, Season: input.Season, RegistrationOpen: input.RegistrationOpen}
	if c.Param("id") == "" {
		campusReply(c, &event, db.Create(&event).Error)
		return
	}
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	err := db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&event, id).Error; err != nil {
			return err
		}
		event.Name, event.Season, event.RegistrationOpen = input.Name, input.Season, input.RegistrationOpen
		return tx.Save(&event).Error
	})
	campusReply(c, &event, err)
}

func (h *CampusCompetitionHandler) Teams(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	actor, admin := campusActor(c)
	result, err := h.teamList(h.db.WithContext(c.Request.Context()), id, actor, admin)
	campusReply(c, result, err)
}

func (h *CampusCompetitionHandler) teamList(db *gorm.DB, id, actor uint64, admin bool) (campusTeamList, error) {
	result := campusTeamList{ViewerID: actor, Teams: []campusTeamView{}}
	err := db.Transaction(func(db *gorm.DB) error {
		var event model.CampusCompetition
		if err := db.First(&event, id).Error; err != nil {
			return err
		}
		var teams []model.CampusCompetitionTeam
		if err := db.Where("competition_id = ?", id).Order("id ASC").Find(&teams).Error; err != nil {
			return err
		}
		var members []struct {
			TeamID   uint64
			UserID   uint64
			Position string
			Name     string
		}
		// Explicit projection: never serialize user accounts or contact/academic fields.
		if err := db.Table("campus_competition_members AS m").Select("m.team_id, m.user_id, m.position, COALESCE(users.real_name, '') AS name").
			Joins("JOIN users ON users.id = m.user_id").Where("m.competition_id = ?", id).Order("m.user_id").Scan(&members).Error; err != nil {
			return err
		}
		byTeam := make(map[uint64][]campusMemberView)
		for _, m := range members {
			if m.UserID == actor {
				result.MyTeamID = m.TeamID
			}
			byTeam[m.TeamID] = append(byTeam[m.TeamID], campusMemberView{m.UserID, m.Name, m.Position})
		}
		for _, t := range teams {
			roster := byTeam[t.ID]
			view := campusTeamView{ID: t.ID, Name: t.Name, BadgeURL: t.BadgeURL, Slogan: t.Slogan, Counts: map[string]int{}, Total: len(roster)}
			for _, m := range roster {
				view.Counts[m.Position]++
			}
			if admin || result.MyTeamID == t.ID {
				view.CaptainID, view.Members = t.CaptainID, roster
			}
			if result.MyTeamID == t.ID {
				result.IsCaptain = t.CaptainID == actor
			}
			result.Teams = append(result.Teams, view)
		}
		return nil
	}, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	return result, err
}

func (h *CampusCompetitionHandler) SearchMembers(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	actor, admin := campusActor(c)
	db := h.db.WithContext(c.Request.Context())
	teamID, err := campusEditorTeam(db, id, actor, admin)
	if err != nil {
		campusReply(c, nil, err)
		return
	}
	keyword := strings.TrimSpace(c.Query("q"))
	rows := []campusMemberView{}
	if keyword == "" || utf8.RuneCountInString(keyword) > 100 {
		campusReply(c, rows, nil)
		return
	}
	query := db.Table("users").Select("users.id AS user_id, users.real_name AS name").
		Where("users.status = ? AND LOCATE(?, users.real_name) > 0", model.UserStatusEnabled, keyword)
	if !admin {
		query = query.Where("NOT EXISTS (SELECT 1 FROM campus_competition_members m WHERE m.competition_id = ? AND m.user_id = users.id AND m.team_id <> ?)", id, teamID)
	}
	err = query.Order("users.real_name, users.id").Limit(30).Scan(&rows).Error
	campusReply(c, rows, err)
}

func campusValidPosition(value string) bool {
	switch value {
	case "mechanical", "electrical", "vision", "ai":
		return true
	}
	return false
}

func validateCampusTeam(input *campusTeamInput, captain uint64) error {
	input.Name, input.Slogan = strings.TrimSpace(input.Name), strings.TrimSpace(input.Slogan)
	if input.Name == "" || utf8.RuneCountInString(input.Name) > 100 || utf8.RuneCountInString(input.Slogan) > 300 {
		return campusError{400, "请填写有效的队伍名称及口号"}
	}
	seen := map[uint64]bool{}
	for _, m := range input.Members {
		if m.UserID == 0 || seen[m.UserID] || !campusValidPosition(m.Position) {
			return campusError{400, "成员重复或参赛岗位无效"}
		}
		seen[m.UserID] = true
	}
	if !seen[captain] {
		return campusError{400, "队长必须选择自己的参赛岗位"}
	}
	return nil
}

func (h *CampusCompetitionHandler) SaveTeam(c *gin.Context)      { h.saveTeamRequest(c, false) }
func (h *CampusCompetitionHandler) AdminSaveTeam(c *gin.Context) { h.saveTeamRequest(c, true) }

func (h *CampusCompetitionHandler) saveTeamRequest(c *gin.Context, admin bool) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	var teamID uint64
	if c.Param("teamId") != "" {
		teamID, ok = pathID(c, "teamId")
		if !ok {
			return
		}
	}
	actor, _ := campusActor(c)
	var input campusTeamInput
	if c.ShouldBindJSON(&input) != nil {
		campusReply(c, nil, campusError{400, "队伍信息无效"})
		return
	}
	team, err := h.saveTeam(h.db.WithContext(c.Request.Context()), id, teamID, actor, admin, input)
	campusReply(c, team, err)
}

func (h *CampusCompetitionHandler) saveTeam(db *gorm.DB, id, teamID, actor uint64, admin bool, input campusTeamInput) (model.CampusCompetitionTeam, error) {
	var team model.CampusCompetitionTeam
	err := db.Transaction(func(tx *gorm.DB) error {
		// All roster writes and registration status changes serialize on the same
		// event row; the member composite primary key also prevents duplicates.
		var event model.CampusCompetition
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&event, id).Error; err != nil {
			return err
		}
		if !admin && !event.RegistrationOpen {
			return campusError{403, "报名已关闭"}
		}
		if !admin && !input.Consent {
			return campusError{400, "请确认已获得所有参赛成员同意"}
		}
		if actor == 0 {
			return campusError{401, "未登录"}
		}
		oldMembers := []model.CampusCompetitionMember{}
		if teamID == 0 {
			team = model.CampusCompetitionTeam{CompetitionID: id, CaptainID: actor}
		} else {
			if err := tx.Where("competition_id = ?", id).First(&team, teamID).Error; err != nil {
				return err
			}
			if !admin && team.CaptainID != actor {
				return campusError{403, "仅队长可以修改自己的队伍"}
			}
			if err := tx.Where("competition_id = ? AND team_id = ?", id, teamID).Find(&oldMembers).Error; err != nil {
				return err
			}
			if admin && input.CaptainID != 0 {
				team.CaptainID = input.CaptainID
			}
		}
		if err := validateCampusTeam(&input, team.CaptainID); err != nil {
			return err
		}
		ids := make([]uint64, 0, len(input.Members))
		for _, m := range input.Members {
			ids = append(ids, m.UserID)
		}
		var users []struct {
			ID     uint64
			Status uint8
		}
		if err := tx.Model(&model.User{}).Select("id,status").Where("id IN ?", ids).Find(&users).Error; err != nil {
			return err
		}
		if len(users) != len(ids) {
			return campusError{400, "部分成员账号不存在"}
		}
		existing := map[uint64]bool{}
		for _, m := range oldMembers {
			existing[m.UserID] = true
		}
		for _, u := range users {
			if u.Status != model.UserStatusEnabled && !existing[u.ID] {
				return campusError{400, "不能添加已停用账号"}
			}
		}
		var conflicts int64
		if err := tx.Model(&model.CampusCompetitionMember{}).Where("competition_id = ? AND user_id IN ? AND team_id <> ?", id, ids, teamID).Count(&conflicts).Error; err != nil {
			return err
		}
		if conflicts > 0 {
			return campusError{409, "部分成员已加入本届其他队伍"}
		}
		team.Name, team.Slogan = input.Name, input.Slogan
		if input.BadgeURL != team.BadgeURL && input.BadgeURL != "" && !validCampusBadge(input.BadgeURL) {
			return campusError{400, "队徽地址无效"}
		}
		team.BadgeURL = input.BadgeURL
		if err := tx.Save(&team).Error; err != nil {
			return err
		}
		if err := tx.Where("competition_id = ? AND team_id = ?", id, team.ID).Delete(&model.CampusCompetitionMember{}).Error; err != nil {
			return err
		}
		members := make([]model.CampusCompetitionMember, 0, len(input.Members))
		for _, m := range input.Members {
			members = append(members, model.CampusCompetitionMember{CompetitionID: id, TeamID: team.ID, UserID: m.UserID, Position: m.Position})
		}
		return tx.CreateInBatches(&members, 100).Error
	})
	return team, err
}

func (h *CampusCompetitionHandler) CancelTeam(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	teamID, ok := pathID(c, "teamId")
	if !ok {
		return
	}
	err := h.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		var event model.CampusCompetition
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&event, id).Error; err != nil {
			return err
		}
		var team model.CampusCompetitionTeam
		if err := tx.Where("competition_id = ?", id).First(&team, teamID).Error; err != nil {
			return err
		}
		if err := tx.Where("competition_id = ? AND team_id = ?", id, teamID).Delete(&model.CampusCompetitionMember{}).Error; err != nil {
			return err
		}
		return tx.Delete(&team).Error
	})
	campusReply(c, nil, err)
}

func (h *CampusCompetitionHandler) Export(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	list, err := h.teamList(h.db.WithContext(c.Request.Context()), id, 0, true)
	if err != nil {
		campusReply(c, nil, err)
		return
	}
	c.Header("Content-Type", "text/csv; charset=utf-8")
	c.Header("Content-Disposition", `attachment; filename="campus-competition-roster.csv"`)
	c.Status(http.StatusOK)
	_, _ = c.Writer.Write([]byte{0xef, 0xbb, 0xbf})
	w := csv.NewWriter(c.Writer)
	_ = w.Write([]string{"队伍", "姓名", "参赛岗位", "队长"})
	positions := map[string]string{"mechanical": "机械", "electrical": "电控", "vision": "视觉", "ai": "AI"}
	for _, t := range list.Teams {
		for _, m := range t.Members {
			captain := ""
			if t.CaptainID == m.UserID {
				captain = "是"
			}
			_ = w.Write([]string{salonCSVCell(t.Name), salonCSVCell(m.Name), positions[m.Position], captain})
		}
	}
	w.Flush()
	if err := w.Error(); err != nil {
		_ = c.Error(err)
	}
}
