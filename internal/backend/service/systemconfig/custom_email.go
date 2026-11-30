package systemconfig

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"gorm.io/gorm"
	"tarsgo-backend/config"
	"tarsgo-backend/model"
	"tarsgo-backend/service/email"
)

const maxCustomRecipients = 300
const customEmailAction = "custom_email_delivery"

type CustomEmailService struct {
	db     *gorm.DB
	mailer email.ReceiptMailer
}

func NewCustomEmailService(db *gorm.DB, cfg config.EmailConfig) *CustomEmailService {
	return &CustomEmailService{db: db, mailer: email.NewSender(cfg)}
}

type CustomRecipient struct {
	UserID    uint64 `json:"userId" gorm:"column:id"`
	Name      string `json:"name" gorm:"column:real_name"`
	Email     string `json:"email"`
	StudentID string `json:"studentId"`
}
type RecipientIssue struct {
	Value      string            `json:"value"`
	Message    string            `json:"message"`
	Candidates []CustomRecipient `json:"candidates,omitempty"`
}
type CustomRecipientPreview struct {
	Recipients []CustomRecipient `json:"recipients"`
	Issues     []RecipientIssue  `json:"issues"`
}
type CustomRecipientInput struct {
	Mode   string   `json:"mode"`
	Values []string `json:"values"`
}

func customBadRequest(message string) error {
	return &ServiceError{Status: http.StatusBadRequest, Message: message}
}

func (s *CustomEmailService) Resolve(ctx context.Context, input CustomRecipientInput) (*CustomRecipientPreview, error) {
	preview := &CustomRecipientPreview{Recipients: []CustomRecipient{}, Issues: []RecipientIssue{}}
	values := make([]string, 0, len(input.Values))
	seenValues := map[string]bool{}
	for _, value := range input.Values {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		if len(value) > 255 {
			return nil, customBadRequest("收件人输入过长")
		}
		key := strings.ToLower(value)
		if !seenValues[key] {
			seenValues[key] = true
			values = append(values, value)
		}
	}
	if len(values) == 0 || len(values) > maxCustomRecipients {
		return nil, customBadRequest("请选择 1 至 300 个收件人或组别")
	}
	seen := map[string]bool{}
	add := func(r CustomRecipient) {
		key := strings.ToLower(strings.TrimSpace(r.Email))
		if !seen[key] && isValidEmail(r.Email) {
			seen[key] = true
			preview.Recipients = append(preview.Recipients, r)
		}
	}
	db := s.db.WithContext(ctx)
	query := func() *gorm.DB {
		return db.Table("users AS u").Select("u.id, COALESCE(u.real_name, '') AS real_name, u.email, u.student_id").Where("u.status = ?", model.UserStatusEnabled)
	}
	switch input.Mode {
	case "email":
		var users []CustomRecipient
		if err := query().Where("u.email IN ?", values).Find(&users).Error; err != nil {
			return nil, err
		}
		byEmail := map[string]CustomRecipient{}
		for _, u := range users {
			byEmail[strings.ToLower(u.Email)] = u
		}
		for _, value := range values {
			if !isValidEmail(value) {
				preview.Issues = append(preview.Issues, RecipientIssue{Value: value, Message: "邮箱格式不正确"})
				continue
			}
			if u, ok := byEmail[strings.ToLower(value)]; ok {
				add(u)
			} else {
				add(CustomRecipient{Email: value})
			}
		}
	case "student":
		var users []CustomRecipient
		if err := query().Where("u.student_id IN ?", values).Order("u.id").Find(&users).Error; err != nil {
			return nil, err
		}
		byStudent := map[string][]CustomRecipient{}
		for _, u := range users {
			if isValidEmail(u.Email) {
				byStudent[u.StudentID] = append(byStudent[u.StudentID], u)
			}
		}
		for _, value := range values {
			candidates := byStudent[value]
			switch len(candidates) {
			case 0:
				preview.Issues = append(preview.Issues, RecipientIssue{Value: value, Message: "未找到启用且有有效邮箱的账号"})
			case 1:
				add(candidates[0])
			default:
				preview.Issues = append(preview.Issues, RecipientIssue{Value: value, Message: "存在多个匹配账号，请选择一个", Candidates: candidates})
			}
		}
	case "group":
		groupIDs := make([]uint64, 0, len(values))
		for _, value := range values {
			id, err := strconv.ParseUint(value, 10, 64)
			if err != nil || id == 0 {
				return nil, customBadRequest("组别不合法")
			}
			groupIDs = append(groupIDs, id)
		}
		type groupRecipient struct {
			CustomRecipient
			GroupID uint64
		}
		var users []groupRecipient
		if err := query().Select("u.id, COALESCE(u.real_name, '') AS real_name, u.email, u.student_id, gm.group_id").Joins("JOIN user_group_members gm ON gm.user_id = u.id").Joins("JOIN user_groups g ON g.id = gm.group_id AND g.status = ?", model.UserGroupStatusActive).Where("gm.group_id IN ?", groupIDs).Order("u.id").Limit(maxCustomRecipients + 1).Find(&users).Error; err != nil {
			return nil, err
		}
		if len(users) > maxCustomRecipients {
			return nil, customBadRequest("所选组别超过 300 人，请分批发送")
		}
		matched := map[uint64]bool{}
		byStudent := map[string][]CustomRecipient{}
		var studentOrder []string
		for _, u := range users {
			if !isValidEmail(u.Email) {
				preview.Issues = append(preview.Issues, RecipientIssue{Value: u.Name, Message: "成员邮箱不合法"})
				continue
			}
			matched[u.GroupID] = true
			if u.StudentID == "" {
				add(u.CustomRecipient)
				continue
			}
			if len(byStudent[u.StudentID]) == 0 {
				studentOrder = append(studentOrder, u.StudentID)
			}
			byStudent[u.StudentID] = append(byStudent[u.StudentID], u.CustomRecipient)
		}
		for _, student := range studentOrder {
			candidates := byStudent[student]
			if len(candidates) == 1 {
				add(candidates[0])
			} else {
				preview.Issues = append(preview.Issues, RecipientIssue{Value: student, Message: "存在多个匹配账号，请选择一个", Candidates: candidates})
			}
		}
		for _, id := range groupIDs {
			if !matched[id] {
				preview.Issues = append(preview.Issues, RecipientIssue{Value: strconv.FormatUint(id, 10), Message: "组别没有可用收件人"})
			}
		}
	default:
		return nil, customBadRequest("收件人类型不合法")
	}
	return preview, nil
}

type CustomEmailInput struct {
	Recipient CustomRecipient `json:"recipient"`
	Subject   string          `json:"subject"`
	Body      string          `json:"body"`
	Image     []byte          `json:"image,omitempty"`
	RequestID string          `json:"requestId"`
}
type CustomEmailResult struct {
	Email     string    `json:"email"`
	Name      string    `json:"name"`
	Subject   string    `json:"subject"`
	Accepted  bool      `json:"accepted"`
	Receipt   string    `json:"receipt,omitempty"`
	Error     string    `json:"error,omitempty"`
	Recorded  bool      `json:"recorded"`
	RequestID string    `json:"requestId"`
	CreatedAt time.Time `json:"createdAt"`
}

var customRequestIDPattern = regexp.MustCompile(`^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$`)

func customEmailKey(requestID, address string) string {
	hash := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(address))))
	return "custom-email-" + requestID + "-" + hex.EncodeToString(hash[:])
}

func (s *CustomEmailService) Send(ctx context.Context, actorID uint64, ip string, input CustomEmailInput) (*CustomEmailResult, error) {
	subject, body, address := strings.TrimSpace(input.Subject), strings.TrimSpace(input.Body), strings.TrimSpace(input.Recipient.Email)
	if !isValidEmail(address) || len(address) > 255 || subject == "" || utf8.RuneCountInString(subject) > 255 || strings.ContainsAny(subject, "\r\n") || body == "" || utf8.RuneCountInString(body) > 10000 || !customRequestIDPattern.MatchString(input.RequestID) {
		return nil, customBadRequest("收件人、主题或正文不合法")
	}
	mediaType := ""
	if len(input.Image) > 0 {
		var err error
		mediaType, _, err = email.ValidateInlineImage(input.Image, "邮件图片")
		if err != nil {
			return nil, customBadRequest(err.Error())
		}
	}
	name := ""
	if input.Recipient.UserID != 0 {
		var user model.User
		err := s.db.WithContext(ctx).Select("id", "email", "real_name", "status").Where("id = ? AND status = ?", input.Recipient.UserID, model.UserStatusEnabled).First(&user).Error
		if err == gorm.ErrRecordNotFound || (err == nil && !strings.EqualFold(user.Email, address)) {
			return nil, &ServiceError{Status: http.StatusConflict, Message: "收件人账号已变化，请重新匹配"}
		}
		if err != nil {
			return nil, err
		}
		if user.RealName != nil {
			name = *user.RealName
		}
	}
	displayName := name
	if displayName == "" {
		displayName = "同学"
	}
	subject = strings.ReplaceAll(subject, "{{name}}", displayName)
	body = strings.ReplaceAll(body, "{{name}}", displayName)
	if utf8.RuneCountInString(subject) > 255 || strings.ContainsAny(subject, "\r\n") || utf8.RuneCountInString(body) > 10000 {
		return nil, customBadRequest("替换姓名后的主题或正文过长")
	}
	key := customEmailKey(input.RequestID, address)
	// The existing provider supports idempotency. Persist accepted receipts in the
	// administrative audit trail so an accepted request is never sent again.
	var existing model.AuditLog
	lookupErr := s.db.WithContext(ctx).Where("action = ? AND status = ? AND JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.key')) = ?", customEmailAction, http.StatusOK, key).Order("id DESC").First(&existing).Error
	if lookupErr == nil {
		var result CustomEmailResult
		if err := json.Unmarshal([]byte(existing.Metadata), &result); err != nil {
			return nil, err
		}
		result.Recorded = true
		return &result, nil
	}
	if lookupErr != gorm.ErrRecordNotFound {
		return nil, lookupErr
	}
	result := &CustomEmailResult{Email: address, Name: name, Subject: subject, RequestID: input.RequestID, CreatedAt: time.Now()}
	receipt, sendErr := s.mailer.SendEmailWithReceipt(ctx, email.Message{To: address, Subject: subject, Text: body, InlineImage: input.Image, InlineImageType: mediaType}, key)
	status := http.StatusOK
	if sendErr != nil {
		result.Error = sendErr.Error()
		status = http.StatusBadGateway
	} else {
		result.Accepted = true
		result.Receipt = receipt
	}
	metadata, _ := json.Marshal(struct {
		*CustomEmailResult
		Key string `json:"key"`
	}{result, key})
	recordCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	result.Recorded = s.db.WithContext(recordCtx).Create(&model.AuditLog{ActorID: &actorID, Action: customEmailAction, Method: http.MethodPost, Path: "/api/admin/system-config/email/custom/send", Status: status, IPAddress: ip, Metadata: string(metadata)}).Error == nil
	return result, nil
}

func (s *CustomEmailService) History(ctx context.Context) ([]CustomEmailResult, error) {
	var logs []model.AuditLog
	if err := s.db.WithContext(ctx).Where("action = ?", customEmailAction).Order("id DESC").Limit(100).Find(&logs).Error; err != nil {
		return nil, err
	}
	results := make([]CustomEmailResult, 0, len(logs))
	for _, log := range logs {
		var result CustomEmailResult
		if err := json.Unmarshal([]byte(log.Metadata), &result); err != nil {
			return nil, fmt.Errorf("decode custom email record: %w", err)
		}
		result.Recorded = true
		result.CreatedAt = log.CreatedAt
		results = append(results, result)
	}
	return results, nil
}
