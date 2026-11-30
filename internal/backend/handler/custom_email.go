package handler

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"tarsgo-backend/middleware"
	"tarsgo-backend/service/systemconfig"
)

type CustomEmailHandler struct {
	service *systemconfig.CustomEmailService
}

func NewCustomEmailHandler(service *systemconfig.CustomEmailService) *CustomEmailHandler {
	return &CustomEmailHandler{service: service}
}

func (h *CustomEmailHandler) Resolve(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 100*1024)
	var input systemconfig.CustomRecipientInput
	if err := c.ShouldBindJSON(&input); err != nil {
		writeAPIError(c, http.StatusBadRequest, "收件人参数不合法")
		return
	}
	result, err := h.service.Resolve(c.Request.Context(), input)
	if err != nil {
		writeCustomEmailError(c, err)
		return
	}
	writeAPI(c, http.StatusOK, "收件人匹配完成", result)
}

func (h *CustomEmailHandler) Send(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 3*1024*1024)
	user, ok := middleware.CurrentSessionUser(c)
	if !ok || user == nil || user.ID == 0 {
		writeAPIError(c, http.StatusUnauthorized, "请先登录")
		return
	}
	var input systemconfig.CustomEmailInput
	if err := c.ShouldBindJSON(&input); err != nil {
		writeAPIError(c, http.StatusBadRequest, "邮件参数不合法或图片过大")
		return
	}
	result, err := h.service.Send(c.Request.Context(), user.ID, c.ClientIP(), input)
	if err != nil {
		writeCustomEmailError(c, err)
		return
	}
	writeAPI(c, http.StatusOK, "邮件发送结果", result)
}

func (h *CustomEmailHandler) History(c *gin.Context) {
	result, err := h.service.History(c.Request.Context())
	if err != nil {
		writeCustomEmailError(c, err)
		return
	}
	writeAPI(c, http.StatusOK, "发送记录", result)
}

func writeCustomEmailError(c *gin.Context, err error) {
	var serviceErr *systemconfig.ServiceError
	if errors.As(err, &serviceErr) {
		writeAPIError(c, serviceErr.Status, serviceErr.Message)
		return
	}
	writeAPIError(c, http.StatusInternalServerError, "邮件操作失败，请稍后重试")
}
