package handler

import (
	"github.com/gin-gonic/gin"
	"net/http"

	"strconv"
	"tarsgo-backend/service/assignment"
)

func assignmentUploadID(c *gin.Context) (string, bool) {
	var body struct {
		UploadID string `json:"uploadId"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
	if c.ShouldBindJSON(&body) != nil || body.UploadID == "" {
		writeAPIError(c, http.StatusBadRequest, "上传任务不合法，请重新上传")
		return "", false
	}
	return body.UploadID, true
}

func (h *AssignmentHandler) BeginMemberUpload(c *gin.Context) { h.beginUpload(c, false) }
func (h *AssignmentHandler) BeginAdminUpload(c *gin.Context)  { h.beginUpload(c, true) }
func (h *AssignmentHandler) beginUpload(c *gin.Context, admin bool) {
	var input assignment.UploadInput
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
	if c.ShouldBindJSON(&input) != nil {
		writeAPIError(c, http.StatusBadRequest, "附件参数不合法")
		return
	}
	if (!admin && input.Purpose != "submission") || (admin && input.Purpose != "publish" && input.Purpose != "materials") {
		writeAPIError(c, http.StatusForbidden, "无权执行该上传操作")
		return
	}
	ticket, err := h.service.BeginUpload(c.Request.Context(), currentAssignmentActor(c), input)
	if err != nil {
		h.fail(c, err)
		return
	}
	writeAPI(c, http.StatusCreated, "上传任务已创建", ticket)
}
func (h *AssignmentHandler) AppendUpload(c *gin.Context) {
	index, err := strconv.Atoi(c.Param("index"))
	offset, offsetErr := strconv.ParseInt(c.Query("offset"), 10, 64)
	length := c.Request.ContentLength
	if err != nil || offsetErr != nil || offset < 0 || length <= 0 || length > assignment.UploadChunkSize {
		writeAPIError(c, http.StatusBadRequest, "分片位置或大小不合法")
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, assignment.UploadChunkSize)
	if err := h.service.AppendUpload(c.Request.Context(), currentAssignmentActor(c), c.Param("uploadId"), index, offset, length, c.Request.Body); err != nil {
		h.fail(c, err)
		return
	}
	writeAPI(c, http.StatusOK, "分片已保存", nil)
}
func (h *AssignmentHandler) CancelUpload(c *gin.Context) {
	if err := h.service.CancelUpload(currentAssignmentActor(c), c.Param("uploadId")); err != nil {
		h.fail(c, err)
		return
	}
	writeAPI(c, http.StatusOK, "上传已取消", nil)
}
