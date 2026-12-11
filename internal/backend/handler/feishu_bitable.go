package handler

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/gin-gonic/gin"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"net/url"
	"path/filepath"
	"strconv"
	"strings"
	"tarsgo-backend/model"
	"tarsgo-backend/service/assignment"
	"time"
)

const (
	feishuBitableURL        = "https://open.feishu.cn/open-apis/bitable/v1/apps"
	feishuBitableMediaURL   = "https://open.feishu.cn/open-apis/drive/v1/medias/upload_all"
	feishuBitablePrepareURL = "https://open.feishu.cn/open-apis/drive/v1/medias/upload_prepare"
	feishuBitablePartURL    = "https://open.feishu.cn/open-apis/drive/v1/medias/upload_part"
	feishuBitableFinishURL  = "https://open.feishu.cn/open-apis/drive/v1/medias/upload_finish"
	bitableMediaInterval    = 210 * time.Millisecond
	bitableMediaUploadLimit = 20 << 20
	bitableReviewTimeout    = 10 * time.Second

	bitableFieldAssignment   = "作业名称"
	bitableFieldSubmissionID = "提交 ID"
	bitableFieldAssignmentID = "作业 ID"
	bitableFieldGroup        = "所属组别"
	bitableFieldSubmitter    = "提交人"
	bitableFieldSubmittedAt  = "提交时间"
	bitableFieldAttempt      = "提交轮次"
	bitableFieldStatus       = "批改状态"
	bitableFieldScore        = "分数"
	bitableFieldComment      = "评语"
	bitableFieldCurrent      = "当前提交"
	bitableFieldAttachments  = "附件"
	bitableReaderRoleName    = "培训队员只读"
)

type bitableRecord struct {
	RecordID string                     `json:"record_id"`
	Fields   map[string]json.RawMessage `json:"fields"`
}

type bitableAttachment struct {
	FileToken string `json:"file_token"`
	Name      string `json:"name"`
	Size      int64  `json:"size"`
}

type bitableSyncStats struct {
	Created int `json:"created"`
	Updated int `json:"updated"`
	Failed  int `json:"failed"`
}

func (h *FeishuHandler) bitableEnabled() bool {
	return h.enabled() && h.cfg.BitableAppToken != "" && h.cfg.BitableTableID != ""
}

func (h *FeishuHandler) bitableRecords(ctx context.Context, token string, submissionID uint64) ([]bitableRecord, error) {
	var result []bitableRecord
	var pageToken string
	for {
		query := url.Values{}
		query.Set("page_size", "500")
		query.Set("filter", fmt.Sprintf("CurrentValue.[%s]=\"%d\"", bitableFieldSubmissionID, submissionID))
		if pageToken != "" {
			query.Set("page_token", pageToken)
		}
		path := fmt.Sprintf("%s/%s/tables/%s/records", feishuBitableURL, url.PathEscape(h.cfg.BitableAppToken), url.PathEscape(h.cfg.BitableTableID))
		var data struct {
			Items     []bitableRecord `json:"items"`
			HasMore   bool            `json:"has_more"`
			PageToken string          `json:"page_token"`
		}
		if err := h.bitableRequest(ctx, http.MethodGet, path, query, nil, "", token, &data); err != nil {
			return nil, err
		}
		result = append(result, data.Items...)
		if !data.HasMore || data.PageToken == "" {
			return result, nil
		}
		pageToken = data.PageToken
	}
}

func (h *FeishuHandler) bitableRequest(ctx context.Context, method, endpoint string, query url.Values, body io.Reader, contentType, token string, into any) error {
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, body)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	res, err := h.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	var envelope struct {
		Code int             `json:"code"`
		Msg  string          `json:"msg"`
		Data json.RawMessage `json:"data"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&envelope); err != nil {
		return fmt.Errorf("decode Feishu Bitable response (HTTP %d): %w", res.StatusCode, err)
	}
	if res.StatusCode != http.StatusOK || envelope.Code != 0 {
		message := strings.TrimSpace(envelope.Msg)
		if len(message) > 300 {
			message = message[:300]
		}
		return fmt.Errorf("Feishu Bitable request HTTP %d code=%d: %s", res.StatusCode, envelope.Code, message)
	}
	if into != nil && len(envelope.Data) > 0 && string(envelope.Data) != "null" {
		if err := json.Unmarshal(envelope.Data, into); err != nil {
			return fmt.Errorf("decode Feishu Bitable data: %w", err)
		}
	}
	return nil
}

func (h *FeishuHandler) syncBitableHistory(ctx context.Context, token string, actor assignment.Actor, item assignment.AssignmentView, member assignment.AssignmentMemberView) (int, int, error) {
	if !h.bitableEnabled() || member.LatestSubmission == nil {
		return 0, 0, nil
	}
	// The latest row is written first so a failure cannot hide an existing pending item
	// by marking its predecessor as superseded before its replacement exists.
	history := make([]assignment.SubmissionView, 0, len(member.Submissions))
	history = append(history, *member.LatestSubmission)
	for _, submission := range member.Submissions {
		if submission.ID != member.LatestSubmission.ID {
			history = append(history, submission)
		}
	}

	h.notifyMu.Lock()
	defer h.notifyMu.Unlock()
	created, updated := 0, 0
	var failures []error
	for index := range history {
		current := index == 0
		wasCreated, err := h.upsertBitableSubmission(ctx, token, actor, item, member, history[index], current, true, h.assignments.OpenFile)
		if wasCreated {
			created++
		} else if err == nil {
			updated++
		}
		if err != nil {
			failures = append(failures, fmt.Errorf("submission %d: %w", history[index].ID, err))
			if current {
				return created, updated, errors.Join(failures...)
			}
			continue
		}
	}
	return created, updated, errors.Join(failures...)
}

func (h *FeishuHandler) upsertBitableSubmission(ctx context.Context, token string, actor assignment.Actor, item assignment.AssignmentView, member assignment.AssignmentMemberView, submission assignment.SubmissionView, current, syncAttachments bool, openFile func(context.Context, assignment.Actor, uint64) (*assignment.Download, error)) (bool, error) {
	records, err := h.bitableRecords(ctx, token, submission.ID)
	if err != nil {
		return false, err
	}
	var existing *bitableRecord
	if len(records) > 0 {
		existing = &records[0]
		if len(records) > 1 {
			log.Printf("feishu bitable duplicate submission id=%d records=%d; updating first record", submission.ID, len(records))
		}
	}

	fields := map[string]any{
		bitableFieldAssignment:   item.Title,
		bitableFieldSubmissionID: strconv.FormatUint(submission.ID, 10),
		bitableFieldAssignmentID: item.ID,
		bitableFieldGroup:        item.GroupName,
		bitableFieldSubmitter:    member.Name,
		bitableFieldSubmittedAt:  submission.SubmittedAt.UnixMilli(),
		bitableFieldAttempt:      submission.Attempt,
		bitableFieldCurrent:      current,
	}
	status, score, comment := bitableReviewValues(submission)
	fields[bitableFieldStatus] = status
	if score != nil {
		fields[bitableFieldScore] = score
	}
	if comment != "" {
		fields[bitableFieldComment] = comment
	}

	var previousAttachments json.RawMessage
	if existing != nil {
		previousAttachments = existing.Fields[bitableFieldAttachments]
	}
	var attachmentErr error
	if syncAttachments && (existing == nil || !bitableAttachmentsMatch(previousAttachments, submission.Files)) {
		attachments := h.uploadBitableAttachments(ctx, token, actor, submission, openFile, previousAttachments)
		fields[bitableFieldAttachments] = attachments.tokens
		attachmentErr = attachments.err
	}

	path := fmt.Sprintf("%s/%s/tables/%s/records", feishuBitableURL, url.PathEscape(h.cfg.BitableAppToken), url.PathEscape(h.cfg.BitableTableID))
	body, err := json.Marshal(map[string]any{"fields": fields})
	if err != nil {
		return false, err
	}
	if existing == nil {
		query := url.Values{}
		query.Set("client_token", bitableClientToken(submission.ID))
		if err := h.bitableRequest(ctx, http.MethodPost, path, query, bytes.NewReader(body), "application/json; charset=utf-8", token, nil); err != nil {
			return false, errors.Join(err, attachmentErr)
		}
		return true, attachmentErr
	}
	path += "/" + url.PathEscape(existing.RecordID)
	if err := h.bitableRequest(ctx, http.MethodPut, path, nil, bytes.NewReader(body), "application/json; charset=utf-8", token, nil); err != nil {
		return false, errors.Join(err, attachmentErr)
	}
	return false, attachmentErr
}

func (h *FeishuHandler) syncBitableReview(ctx context.Context, actor assignment.Actor, item assignment.AssignmentView, member assignment.AssignmentMemberView) error {
	if !h.bitableEnabled() || member.LatestSubmission == nil {
		return nil
	}
	token, err := h.tenantToken(ctx)
	if err != nil {
		return err
	}
	h.notifyMu.Lock()
	defer h.notifyMu.Unlock()
	_, err = h.upsertBitableSubmission(ctx, token, actor, item, member, *member.LatestSubmission, true, false, nil)
	return err
}

func (h *FeishuHandler) syncBitableReviewAsync(actor assignment.Actor, item assignment.AssignmentView, member assignment.AssignmentMemberView) {
	if member.LatestSubmission == nil {
		return
	}
	submissionID := member.LatestSubmission.ID
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), bitableReviewTimeout)
		defer cancel()
		if err := h.syncBitableReview(ctx, actor, item, member); err != nil {
			log.Printf("feishu bitable review sync failed submission=%d: %v", submissionID, err)
		}
	}()
}

type bitableAttachmentUpload struct {
	tokens []map[string]string
	err    error
}

func (h *FeishuHandler) uploadBitableAttachments(ctx context.Context, token string, actor assignment.Actor, submission assignment.SubmissionView, openFile func(context.Context, assignment.Actor, uint64) (*assignment.Download, error), previousRaw json.RawMessage) bitableAttachmentUpload {
	result := bitableAttachmentUpload{tokens: make([]map[string]string, 0, len(submission.Files))}
	var failures []error
	var lastUpload time.Time
	var previous []bitableAttachment
	_ = json.Unmarshal(previousRaw, &previous)
	used := make([]bool, len(previous))
	for _, file := range submission.Files {
		if token := takeBitableAttachment(previous, used, file); token != "" {
			result.tokens = append(result.tokens, map[string]string{"file_token": token})
			continue
		}
		download, err := openFile(ctx, actor, file.ID)
		if err == nil && (download == nil || download.Size != file.Size || download.Reader == nil) {
			err = errors.New("assignment attachment content does not match its stored size")
		}
		if err == nil {
			err = waitForBitableMediaSlot(ctx, lastUpload)
		}
		if err == nil {
			var fileToken string
			fileToken, err = h.uploadBitableFile(ctx, token, file, download.Reader)
			lastUpload = time.Now()
			if err == nil {
				result.tokens = append(result.tokens, map[string]string{"file_token": fileToken})
			}
		}
		if download != nil && download.Reader != nil {
			_ = download.Reader.Close()
		}
		if err != nil {
			log.Printf("feishu bitable attachment failed submission=%d file=%d: %v", submission.ID, file.ID, err)
			failures = append(failures, fmt.Errorf("file %d: %w", file.ID, err))
		}
	}
	result.err = errors.Join(failures...)
	return result
}

func waitForBitableMediaSlot(ctx context.Context, lastUpload time.Time) error {
	if lastUpload.IsZero() {
		return nil
	}
	wait := time.Until(lastUpload.Add(bitableMediaInterval))
	if wait <= 0 {
		return nil
	}
	timer := time.NewTimer(wait)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func takeBitableAttachment(previous []bitableAttachment, used []bool, file assignment.FileView) string {
	for index, attachment := range previous {
		if index < len(used) && !used[index] && attachment.FileToken != "" && attachment.Name == file.FileName && attachment.Size == file.Size {
			used[index] = true
			return attachment.FileToken
		}
	}
	return ""
}

func (h *FeishuHandler) uploadBitableFile(ctx context.Context, token string, file assignment.FileView, content io.Reader) (string, error) {
	parentType := "bitable_file"
	ext := strings.ToLower(filepath.Ext(file.FileName))
	if isFeishuImageExtension(ext) {
		parentType = "bitable_image"
	}
	extra, err := bitableMediaExtra(h.cfg.BitableAppToken)
	if err != nil {
		return "", err
	}
	if file.Size > bitableMediaUploadLimit {
		return h.uploadBitableFileChunked(ctx, token, file, parentType, extra, content)
	}
	return h.uploadBitableFileSingle(ctx, token, file, parentType, extra, content)
}

func bitableMediaExtra(appToken string) (string, error) {
	extra, err := json.Marshal(map[string]string{"drive_route_token": appToken})
	if err != nil {
		return "", err
	}
	return string(extra), nil
}

func (h *FeishuHandler) uploadBitableFileSingle(ctx context.Context, token string, file assignment.FileView, parentType, extra string, content io.Reader) (string, error) {
	var body bytes.Buffer
	body.Grow(int(file.Size) + 4096)
	writer := multipart.NewWriter(&body)
	for name, value := range map[string]string{
		"file_name":   file.FileName,
		"parent_type": parentType,
		"parent_node": h.cfg.BitableAppToken,
		"size":        strconv.FormatInt(file.Size, 10),
		"extra":       extra,
	} {
		if err := writer.WriteField(name, value); err != nil {
			return "", err
		}
	}
	part, err := writer.CreateFormFile("file", file.FileName)
	if err != nil {
		return "", err
	}
	if _, err := io.CopyN(part, content, file.Size); err != nil {
		return "", err
	}
	if err := writer.Close(); err != nil {
		return "", err
	}
	var result struct {
		FileToken string `json:"file_token"`
	}
	if err := h.bitableRequest(ctx, http.MethodPost, feishuBitableMediaURL, nil, &body, writer.FormDataContentType(), token, &result); err != nil {
		return "", err
	}
	if result.FileToken == "" {
		return "", errors.New("Feishu Bitable upload returned no file token")
	}
	return result.FileToken, nil
}

func (h *FeishuHandler) uploadBitableFileChunked(ctx context.Context, token string, file assignment.FileView, parentType, extra string, content io.Reader) (string, error) {
	prepareBody, err := json.Marshal(map[string]any{
		"file_name":   file.FileName,
		"parent_type": parentType,
		"parent_node": h.cfg.BitableAppToken,
		"size":        file.Size,
		"extra":       extra,
	})
	if err != nil {
		return "", err
	}
	var prepared struct {
		UploadID  string `json:"upload_id"`
		BlockSize int    `json:"block_size"`
		BlockNum  int    `json:"block_num"`
	}
	if err := h.bitableRequest(ctx, http.MethodPost, feishuBitablePrepareURL, nil, bytes.NewReader(prepareBody), "application/json; charset=utf-8", token, &prepared); err != nil {
		return "", err
	}
	if prepared.UploadID == "" || prepared.BlockSize <= 0 || prepared.BlockSize > bitableMediaUploadLimit || prepared.BlockNum <= 0 {
		return "", errors.New("Feishu Bitable chunked upload returned an invalid upload plan")
	}
	expectedBlockNum := 1 + (file.Size-1)/int64(prepared.BlockSize)
	if int64(prepared.BlockNum) != expectedBlockNum {
		return "", fmt.Errorf("Feishu Bitable chunked upload returned %d blocks for %d expected", prepared.BlockNum, expectedBlockNum)
	}

	lastRequest := time.Now()
	for seq := 0; seq < prepared.BlockNum; seq++ {
		if err := waitForBitableMediaSlot(ctx, lastRequest); err != nil {
			return "", err
		}
		partSize := min(int64(prepared.BlockSize), file.Size-int64(seq)*int64(prepared.BlockSize))
		var partBody bytes.Buffer
		partBody.Grow(int(partSize) + 4096)
		writer := multipart.NewWriter(&partBody)
		for name, value := range map[string]string{
			"upload_id": prepared.UploadID,
			"seq":       strconv.Itoa(seq),
			"size":      strconv.FormatInt(partSize, 10),
		} {
			if err := writer.WriteField(name, value); err != nil {
				return "", err
			}
		}
		part, err := writer.CreateFormFile("file", file.FileName)
		if err != nil {
			return "", err
		}
		if _, err := io.CopyN(part, content, partSize); err != nil {
			return "", err
		}
		if err := writer.Close(); err != nil {
			return "", err
		}
		if err := h.bitableRequest(ctx, http.MethodPost, feishuBitablePartURL, nil, &partBody, writer.FormDataContentType(), token, nil); err != nil {
			return "", fmt.Errorf("upload Bitable attachment chunk %d/%d: %w", seq+1, prepared.BlockNum, err)
		}
		lastRequest = time.Now()
	}

	if err := waitForBitableMediaSlot(ctx, lastRequest); err != nil {
		return "", err
	}
	finishBody, err := json.Marshal(map[string]any{"upload_id": prepared.UploadID, "block_num": prepared.BlockNum})
	if err != nil {
		return "", err
	}
	var result struct {
		FileToken string `json:"file_token"`
	}
	if err := h.bitableRequest(ctx, http.MethodPost, feishuBitableFinishURL, nil, bytes.NewReader(finishBody), "application/json; charset=utf-8", token, &result); err != nil {
		return "", err
	}
	if result.FileToken == "" {
		return "", errors.New("Feishu Bitable chunked upload returned no file token")
	}
	return result.FileToken, nil
}

func bitableReviewValues(submission assignment.SubmissionView) (string, any, string) {
	if len(submission.Reviews) == 0 {
		return "待批改", nil, ""
	}
	review := submission.Reviews[len(submission.Reviews)-1]
	status := "需返修"
	if review.Decision == model.AssignmentReviewPassed {
		status = "通过"
	}
	var score any
	if review.Score != nil {
		score = *review.Score
	}
	return status, score, review.Comment
}

func bitableAttachmentsMatch(raw json.RawMessage, files []assignment.FileView) bool {
	var existing []bitableAttachment
	if err := json.Unmarshal(raw, &existing); err != nil || len(existing) != len(files) {
		return false
	}
	for i, attachment := range existing {
		if attachment.FileToken == "" || attachment.Name != files[i].FileName || attachment.Size != files[i].Size {
			return false
		}
	}
	return true
}

func bitableClientToken(submissionID uint64) string {
	digest := sha256.Sum256([]byte("Tyr1onX/tarsgo-website/feishu-bitable/submission/" + strconv.FormatUint(submissionID, 10)))
	value := hex.EncodeToString(digest[:16])
	value = value[:12] + "4" + value[13:16] + "8" + value[17:]
	return value[:8] + "-" + value[8:12] + "-" + value[12:16] + "-" + value[16:20] + "-" + value[20:]
}

func (h *FeishuHandler) ReconcileBitable(c *gin.Context) {
	if !h.bitableEnabled() {
		writeAPIError(c, http.StatusServiceUnavailable, "飞书多维表格尚未配置")
		return
	}
	assignmentID, memberID, ok := parseBitableReconcileScope(c.Request.URL.Query())
	if !ok {
		writeAPIError(c, http.StatusBadRequest, "作业和成员参数不合法")
		return
	}
	// Keep each request below the production proxy's 60-second read timeout.
	ctx, cancel := context.WithTimeout(c.Request.Context(), 50*time.Second)
	defer cancel()
	actor := currentAssignmentActor(c)
	detail, err := h.assignments.GetAdmin(ctx, actor, assignmentID)
	if err != nil {
		writeAPIError(c, http.StatusForbidden, "无法读取当前管理员有权限管理的作业")
		return
	}
	stats := bitableSyncStats{}
	var target *assignment.AssignmentMemberView
	for index := range detail.Members {
		if detail.Members[index].UserID == memberID {
			target = &detail.Members[index]
			break
		}
	}
	if target == nil || target.LatestSubmission == nil {
		writeAPIError(c, http.StatusNotFound, "该成员没有当前作业提交记录")
		return
	}
	token, err := h.tenantToken(ctx)
	if err != nil {
		log.Printf("feishu bitable reconcile auth failed assignment=%d member=%d: %v", assignmentID, memberID, err)
		writeAPIError(c, http.StatusBadGateway, "飞书鉴权失败")
		return
	}
	created, updated, err := h.syncBitableHistory(ctx, token, actor, detail.Assignment, *target)
	stats.Created += created
	stats.Updated += updated
	if err != nil {
		stats.Failed++
		log.Printf("feishu bitable reconcile member failed assignment=%d member=%d: %v", assignmentID, memberID, err)
	}
	message := "飞书多维表格重新对账完成"
	if stats.Failed > 0 {
		message = "重新对账已完成，但有部分记录失败；查看服务日志后可再次执行"
	}
	writeAPI(c, http.StatusOK, message, stats)
}

func parseBitableReconcileScope(query url.Values) (uint64, uint64, bool) {
	assignmentID, assignmentErr := strconv.ParseUint(strings.TrimSpace(query.Get("assignmentId")), 10, 64)
	memberID, memberErr := strconv.ParseUint(strings.TrimSpace(query.Get("memberId")), 10, 64)
	return assignmentID, memberID, assignmentErr == nil && memberErr == nil && assignmentID > 0 && memberID > 0
}

func isFeishuImageExtension(ext string) bool {
	switch strings.ToLower(ext) {
	case ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".ico", ".heic":
		return true
	default:
		return false
	}
}
