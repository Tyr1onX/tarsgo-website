package handler

import (
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"tarsgo-backend/model"
	"tarsgo-backend/service/publicimage"
)

const campusBadgePrefix = "/upload/campus-competition/badges/"

func validCampusBadge(url string) bool {
	if !strings.HasPrefix(url, campusBadgePrefix) {
		return false
	}
	filename := strings.TrimPrefix(url, campusBadgePrefix)
	stem := strings.TrimSuffix(filename, filepath.Ext(filename))
	if filepath.Base(filename) != filename || filename != strings.ToLower(filename) || len(stem) != 32 {
		return false
	}
	if _, err := hex.DecodeString(stem); err != nil {
		return false
	}
	switch filepath.Ext(filename) {
	case ".jpg", ".png", ".webp":
	default:
		return false
	}
	info, err := os.Stat(filepath.Join("upload", "campus-competition", "badges", filename))
	return err == nil && info.Mode().IsRegular()
}

func campusEditorTeam(db *gorm.DB, id, actor uint64, admin bool) (uint64, error) {
	var event model.CampusCompetition
	if err := db.First(&event, id).Error; err != nil {
		return 0, err
	}
	if admin {
		return 0, nil
	}
	if actor == 0 {
		return 0, campusError{401, "未登录"}
	}
	if !event.RegistrationOpen {
		return 0, campusError{403, "报名已关闭"}
	}
	var membership model.CampusCompetitionMember
	err := db.Where("competition_id = ? AND user_id = ?", id, actor).First(&membership).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	var team model.CampusCompetitionTeam
	if err := db.First(&team, membership.TeamID).Error; err != nil {
		return 0, err
	}
	if team.CaptainID != actor {
		return 0, campusError{403, "仅队长可以管理队伍"}
	}
	return team.ID, nil
}

func (h *CampusCompetitionHandler) UploadBadge(c *gin.Context) {
	id, ok := pathID(c, "id")
	if !ok {
		return
	}
	actor, admin := campusActor(c)
	admin = admin && strings.HasPrefix(c.FullPath(), "/api/admin/")
	if _, err := campusEditorTeam(h.db.WithContext(c.Request.Context()), id, actor, admin); err != nil {
		campusReply(c, nil, err)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, publicimage.MaxUploadBytes+(1<<20))
	err := c.Request.ParseMultipartForm(1 << 20)
	if c.Request.MultipartForm != nil {
		defer c.Request.MultipartForm.RemoveAll()
	}
	if err != nil || c.Request.MultipartForm == nil {
		campusReply(c, nil, campusError{400, "请选择不超过 10 MB 的有效队徽图片"})
		return
	}
	files := c.Request.MultipartForm.File["badge"]
	if len(c.Request.MultipartForm.File) != 1 || len(files) != 1 {
		campusReply(c, nil, campusError{400, "请选择一张队徽图片"})
		return
	}
	url, err := publicimage.Save(c.Request.Context(), filepath.Join("upload", "campus-competition", "badges"), campusBadgePrefix, files[0])
	var invalid publicimage.InvalidImage
	if errors.As(err, &invalid) {
		err = campusError{400, invalid.Message}
	}
	campusReply(c, gin.H{"badgeUrl": url}, err)
}
