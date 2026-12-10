package database

import (
	"context"
	"fmt"
	"time"

	"gorm.io/gorm"

	"tarsgo-backend/model"
)

type migration struct {
	version uint64
	apply   func(db *gorm.DB) error
}

// teamIdentityChangeV41 preserves the schema created by historical migration 41.
// It is not used by runtime identity management and migration 45 drops the table.
type teamIdentityChangeV41 struct {
	ID                           uint64    `gorm:"type:bigint unsigned;primaryKey;autoIncrement"`
	UserID                       uint64    `gorm:"column:user_id;type:bigint unsigned;not null;index:idx_team_identity_user_created"`
	ActorUserID                  uint64    `gorm:"column:actor_user_id;type:bigint unsigned;not null"`
	ActorName                    string    `gorm:"column:actor_name;size:120;not null;default:''"`
	PreviousStatus               string    `gorm:"column:previous_status;size:32;not null"`
	NextStatus                   string    `gorm:"column:next_status;size:32;not null"`
	Reason                       string    `gorm:"type:varchar(500);not null"`
	AssessmentPassed             bool      `gorm:"column:assessment_passed;not null;default:false"`
	LeaderConfirmed              bool      `gorm:"column:leader_confirmed;not null;default:false"`
	PriorFormalMembershipConfirm bool      `gorm:"column:prior_formal_membership_confirmed;not null;default:false"`
	CreatedAt                    time.Time `gorm:"column:created_at;type:datetime;not null;default:CURRENT_TIMESTAMP;index:idx_team_identity_user_created"`
}

func (teamIdentityChangeV41) TableName() string { return "team_identity_changes" }

// Historical v64 schema, retained only so a fresh database can replay migrations.
type assignmentLateWindowV64 struct {
	AssignmentID uint64    `gorm:"column:assignment_id;type:bigint unsigned;primaryKey"`
	UserID       uint64    `gorm:"column:user_id;type:bigint unsigned;primaryKey"`
	DueAt        time.Time `gorm:"column:due_at;type:datetime;not null"`
	GrantedBy    uint64    `gorm:"column:granted_by;type:bigint unsigned;not null"`
	UpdatedAt    time.Time `gorm:"column:updated_at;type:datetime;not null"`
}

func (assignmentLateWindowV64) TableName() string { return "assignment_late_windows" }

func migrationRegistry(appEnv string) []migration {
	return []migration{
		{version: 1, apply: func(db *gorm.DB) error { return AutoMigrate(db, appEnv) }},
		{version: 2, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.Announcement{},
				&model.AnnouncementTargetGroup{},
			)
		}},
		{version: 3, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.TeamEvent{},
				&model.TeamEventTargetGroup{},
			)
		}},
		{version: 4, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.PortalLink{},
				&model.PortalLinkTargetGroup{},
			)
		}},
		{version: 5, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.ActivityEvent{})
		}},
		{version: 6, apply: migrateAdminScopes},
		{version: 7, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.Registration{}, &model.RegistrationInterview{})
		}},
		{version: 8, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.UserGroup{})
		}},
		{version: 9, apply: migrateRecruitmentWorkflow},
		{version: 10, apply: migrateInterviewScheduling},
		{version: 11, apply: migrateInterviewSessionFormAssociation},
		{version: 12, apply: migrateInterviewResultNotifications},
		{version: 13, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.AuthSession{},
				&model.AccountVault{},
				&model.AccountVaultEntry{},
			)
		}},
		{version: 14, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&dailySignalV14{})
		}},
		{version: 15, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.WeeklyReport{})
		}},
		{version: 16, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.LeaveProfile{},
				&model.SchoolLeaveRequest{},
				&model.SchoolLeaveRun{},
				&model.SchoolLeaveGroupResult{},
				&model.LeaveAdminRead{},
				&model.DailyLeaveWindow{},
				&model.DailyLeaveEntry{},
				&model.DailyLeaveDocumentRequest{},
				&model.CampLeaveEvent{},
				&model.CampLeaveParticipant{},
			)
		}},
		{version: 17, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.LeaveAccessRequest{})
		}},
		{version: 18, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.Assignment{},
				&model.AssignmentTarget{},
				&model.AssignmentSubmission{},
				&model.AssignmentSubmissionFile{},
				&model.AssignmentReview{},
			)
		}},
		{version: 19, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.TrainingQuestion{},
				&model.TrainingQuestionPost{},
				&model.TrainingQuestionAttachment{},
			)
		}},
		{version: 20, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.TrainingQuestionGrowthEvent{})
		}},
		{version: 21, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&skillNodeLegacy{},
				&skillNodePrerequisiteLegacy{},
				&skillNodeAssignmentLegacy{},
				&skillNodeProgressLegacy{},
				&skillReviewEventLegacy{},
			)
		}},
		{version: 22, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.ExpeditionProject{},
				&model.ExpeditionProjectMilestone{},
				&model.ExpeditionProjectParticipant{},
				&model.ExpeditionProjectEvent{},
			)
		}},
		{version: 23, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.ExpeditionProjectMilestone{})
		}},
		{version: 24, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.AssignmentMaterialFile{})
		}},
		{version: 25, apply: migrateAssignmentPublishIdempotency},
		{version: 26, apply: migrateAssignmentGroupWideDefault},
		{version: 27, apply: migrateAssignmentPublicationStatus},
		{version: 28, apply: migrateWeeklyReportExperienceFields},
		{version: 29, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.Timetable{})
		}},
		{version: 30, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.PracticeProject{}, &model.PracticeEntry{}, &model.PracticeSubmission{}, &model.PracticeFile{},
			)
		}},
		{version: 31, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&capabilityDimensionLegacy{}, &capabilityDimensionSourceLegacy{}, &capabilityManualReviewLegacy{},
			)
		}},
		{version: 32, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.MemberCultivationRecord{})
		}},
		{version: 33, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.WeeklyReportAttachment{})
		}},
		{version: 34, apply: migrateCanonicalUserNames},
		{version: 35, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.CoBuilderContribution{})
		}},
		{version: 36, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.CoBuilderBadgeUnlockState{})
		}},
		{version: 37, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.TrainingQuestion{},
				&model.TrainingQuestionPost{},
				&model.CommunityPostReaction{},
			)
		}},
		{version: 38, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.TrainingQuestion{},
				&model.CommunityCommentReaction{},
				&model.CommunityCheckIn{},
				&model.CommunityExperienceEvent{},
			)
		}},
		{version: 39, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.CommunityMemberProfile{})
		}},
		{version: 40, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.CommunityPostViewRecord{})
		}},
		{version: 41, apply: func(db *gorm.DB) error {
			return migrateTeamIdentity(db)
		}},
		{version: 42, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.TrainingQuestion{},
				&model.TrainingQuestionPost{},
			)
		}},
		{version: 43, apply: migrateCommunityAvatarExperienceBackfill},
		{version: 44, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.EmailCode{}, &model.User{})
		}},
		{version: 45, apply: dropTeamIdentityChanges},
		{version: 46, apply: migrateWeeklyUniqueV46},
		{version: 47, apply: migrateCheckinIndexV47},
		{version: 48, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.User{}, &model.AISalonEvent{}, &model.AISalonRegistration{})
		}},
		{version: 49, apply: clearRetiredLearningData},
		{version: 50, apply: createLegacyRecruitmentArchive},
		{version: 51, apply: archiveRetiredRecruitment},
		{version: 52, apply: func(db *gorm.DB) error {
			for _, table := range []string{"users", "ai_salon_registrations"} {
				if !db.Migrator().HasColumn(table, "is_student") {
					if err := db.Exec("ALTER TABLE `" + table + "` ADD COLUMN is_student TINYINT(1) NULL DEFAULT NULL").Error; err != nil {
						return err
					}
				}
			}
			return nil
		}},
		{version: 53, apply: func(db *gorm.DB) error {
			for _, field := range []string{"Online", "MeetingURL"} {
				if !db.Migrator().HasColumn(&model.AISalonEvent{}, field) {
					if err := db.Migrator().AddColumn(&model.AISalonEvent{}, field); err != nil {
						return err
					}
				}
			}
			return nil
		}},
		{version: 54, apply: func(db *gorm.DB) error {
			if !db.Migrator().HasColumn(&model.AISalonEvent{}, "RegistrationClicks") {
				return db.Migrator().AddColumn(&model.AISalonEvent{}, "RegistrationClicks")
			}
			return nil
		}},
		{version: 55, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.User{})
		}},
		{version: 56, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.AssignmentReviewImage{})
		}},
		{version: 57, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.TrainingGrade{}, &model.CapabilityDimension{}, &model.CapabilityRating{},
			)
		}},
		{version: 58, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.CollectionForm{}, &model.CollectionSubmission{},
			)
		}},
		{version: 59, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.OperationsProgressItem{}, &model.OperationsProgressUpdate{},
			)
		}},
		{version: 60, apply: migrateOperationsProgressV60},
		{version: 61, apply: migrateOperationsPublicMetricsV61},
		{version: 62, apply: clearRMerTrialStageHistoryV62},
		{version: 63, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.LeaveAccessRequest{})
		}},
		{version: 64, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&assignmentLateWindowV64{})
		}},
		{version: 65, apply: func(db *gorm.DB) error {
			if !db.Migrator().HasTable(&assignmentLateWindowV64{}) {
				return nil
			}
			// Preserve previously granted extensions as one shared assignment deadline.
			return db.Exec(`UPDATE assignments a
				JOIN (SELECT assignment_id, MAX(due_at) AS due_at FROM assignment_late_windows GROUP BY assignment_id) w
				ON w.assignment_id = a.id
				SET a.due_at = GREATEST(a.due_at, w.due_at)`).Error
		}},
		{version: 66, apply: func(db *gorm.DB) error {
			return db.Migrator().DropTable(&assignmentLateWindowV64{})
		}},
		{version: 67, apply: migrateOperationsStepsV67},
		{version: 68, apply: migrateWeChatOperationsV68},
		{version: 69, apply: migrateDouyinOperationsV69},
		{version: 70, apply: func(db *gorm.DB) error { return db.AutoMigrate(&model.OperationsPlatformPost{}) }},
		{version: 71, apply: migrateWeChatHistoryV71},
		{version: 72, apply: migrateOperationsProductionV72},
		{version: 73, apply: func(db *gorm.DB) error { return db.AutoMigrate(&model.OperationsAccountSnapshot{}) }},
		{version: 74, apply: func(db *gorm.DB) error { return db.AutoMigrate(&model.Assignment{}) }},
		{version: 75, apply: func(db *gorm.DB) error { return db.AutoMigrate(&legacyAssignmentTargetArchiveV75{}) }},
		{version: 76, apply: migrateLegacyAssignmentRecipientsV76},
		{version: 77, apply: auditLegacyAssignmentCohortsV77},
		{version: 78, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.JoinInterest{})
		}},
		// The feature was retired in PR #478; its records are no longer needed.
		{version: 79, apply: func(db *gorm.DB) error {
			return db.Exec("DROP TABLE IF EXISTS daily_signals").Error
		}},
		{version: 80, apply: migrateOperationsContentV80},
		{version: 81, apply: func(db *gorm.DB) error { return db.AutoMigrate(&model.OperationsProgressItem{}) }},
		{version: 82, apply: func(db *gorm.DB) error { return db.AutoMigrate(&model.OperationsPlatformPost{}) }},
		{version: 83, apply: migrateOperationsContentBacklogV83},
		{version: 84, apply: migrateOperationsMerchandiseItemsV84},
		{version: 85, apply: migrateWeChatVideoMetricsV85},
		{version: 86, apply: retireDefaultMemberGroupV86},
		{version: 87, apply: purgeUnreferencedDefaultGroupsV87},
		{version: 88, apply: enforceUniqueUserGroupMembershipV88},
		{version: 89, apply: normalizeRetiredDefaultGroupReferencesV89},
		{version: 90, apply: finalizeRetiredDefaultGroupV90},
		{version: 91, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.CommunityMemberProfile{})
		}},
		{version: 92, apply: func(db *gorm.DB) error {
			return db.Exec("UPDATE community_member_profiles SET avatar_frame_key = 'auto' WHERE avatar_frame_key IN ('group_mech', 'group_elec', 'group_vision', 'group_ai', 'group_ops')").Error
		}},
		{version: 93, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").
				AutoMigrate(&model.PixelHome{})
		}},
		{version: 94, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.PixelAchievement{})
		}},
		{version: 95, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.PixelCast{}, &model.PixelItem{})
		}},
		{version: 96, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.PixelPet{}, &model.PixelFoodUse{})
		}},
		{version: 97, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.PixelPlant{}, &model.PixelGather{})
		}},
		{version: 98, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.RMUCLessonProgress{})
		}},
		{version: 99, apply: func(db *gorm.DB) error {
			return db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
				&model.CampusCompetition{}, &model.CampusCompetitionTeam{}, &model.CampusCompetitionMember{},
			)
		}},
	}
}

// A user can have at most one current organization group. Reject ambiguous
// historical rows: they must be reconciled and backed up before adding the index.
func enforceUniqueUserGroupMembershipV88(db *gorm.DB) error {
	var duplicate struct{ UserID uint64 }
	result := db.Model(&model.UserGroupMember{}).
		Select("user_id").
		Group("user_id").
		Having("COUNT(*) > 1").
		Limit(1).
		Scan(&duplicate)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected > 0 {
		return fmt.Errorf("cannot enforce unique user group: unresolved multiple memberships remain")
	}
	if db.Migrator().HasIndex(&model.UserGroupMember{}, "uk_user_group_membership") {
		return nil
	}
	return db.Migrator().CreateIndex(&model.UserGroupMember{}, "uk_user_group_membership")
}

// Keep the historical group row for recruitment/report references, but remove
// its live membership relations. No user should be assigned to a default group.
func retireDefaultMemberGroupV86(db *gorm.DB) error {
	if err := db.Exec(`DELETE members FROM user_group_members AS members
		JOIN user_groups AS groups ON groups.id = members.group_id
		WHERE groups.is_default = 1`).Error; err != nil {
		return err
	}
	return db.Exec("UPDATE user_groups SET status = 0, `show` = 0 WHERE is_default = 1").Error
}

func dropTeamIdentityChanges(db *gorm.DB) error {
	return db.Exec("DROP TABLE IF EXISTS team_identity_changes").Error
}

func migrateCommunityAvatarExperienceBackfill(db *gorm.DB) error {
	return db.Exec(`
		INSERT INTO community_experience_events
			(user_id, actor_id, source_type, source_id, related_id, source_key, points, created_at)
		SELECT id, NULL, 'avatar', id, 0, CONCAT('avatar:first:', id), 20, UTC_TIMESTAMP()
		FROM users
		WHERE avatar_url LIKE '/upload/avatars/%'
		ON DUPLICATE KEY UPDATE source_key = VALUES(source_key)
	`).Error
}

func migrateTeamIdentity(db *gorm.DB) error {
	if err := db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&teamIdentityChangeV41{}); err != nil {
		return err
	}
	if !db.Migrator().HasColumn(&model.User{}, "TeamIdentityStatus") {
		if err := db.Migrator().AddColumn(&model.User{}, "TeamIdentityStatus"); err != nil {
			return err
		}
	}
	if !db.Migrator().HasIndex(&model.User{}, "idx_team_identity_status") {
		if err := db.Migrator().CreateIndex(&model.User{}, "TeamIdentityStatus"); err != nil {
			return err
		}
	}
	return nil
}

func migrateCanonicalUserNames(db *gorm.DB) error {
	// Keep historical migration version 34 in place, but do not infer identity
	// data. Accounts with missing real names must be checked against an authority.
	return nil
}

func migrateWeeklyReportExperienceFields(db *gorm.DB) error {
	return migrateWeeklyReportExperienceFieldsForTable(db, model.WeeklyReport{}.TableName())
}

func migrateWeeklyReportExperienceFieldsForTable(db *gorm.DB, tableName string) error {
	if tableName == "" {
		return fmt.Errorf("weekly report table name is empty")
	}
	for _, character := range tableName {
		if !(character == '_' || character >= 'a' && character <= 'z' || character >= 'A' && character <= 'Z' || character >= '0' && character <= '9') {
			return fmt.Errorf("invalid weekly report table name")
		}
	}
	quotedTable := "`" + tableName + "`"
	if !db.Migrator().HasColumn(tableName, "gains") {
		if err := db.Exec("ALTER TABLE " + quotedTable + " ADD COLUMN `gains` TEXT NULL").Error; err != nil {
			return fmt.Errorf("add weekly report gains: %w", err)
		}
	}
	if err := db.Exec("UPDATE " + quotedTable + " SET `gains` = '' WHERE `gains` IS NULL").Error; err != nil {
		return fmt.Errorf("backfill empty weekly report gains: %w", err)
	}
	if err := db.Exec("ALTER TABLE " + quotedTable + " MODIFY COLUMN `gains` TEXT NOT NULL").Error; err != nil {
		return fmt.Errorf("require weekly report gains: %w", err)
	}
	if err := db.Exec("ALTER TABLE " + quotedTable + " MODIFY COLUMN `group_id` BIGINT UNSIGNED NULL DEFAULT NULL").Error; err != nil {
		return fmt.Errorf("allow ungrouped weekly reports: %w", err)
	}
	return nil
}

func migrateAssignmentPublicationStatus(db *gorm.DB) error {
	if db.Migrator().HasColumn(&model.Assignment{}, "PublicationStatus") {
		return nil
	}
	return db.Migrator().AddColumn(&model.Assignment{}, "PublicationStatus")
}

func migrateAssignmentGroupWideDefault(db *gorm.DB) error {
	return db.Migrator().AlterColumn(&model.Assignment{}, "IsGroupWide")
}

func migrateAssignmentPublishIdempotency(db *gorm.DB) error {
	if !db.Migrator().HasColumn(&model.Assignment{}, "PublishRequestID") {
		if err := db.Migrator().AddColumn(&model.Assignment{}, "PublishRequestID"); err != nil {
			return err
		}
	}
	if !db.Migrator().HasColumn(&model.Assignment{}, "PublishRequestHash") {
		if err := db.Migrator().AddColumn(&model.Assignment{}, "PublishRequestHash"); err != nil {
			return err
		}
	}
	if !db.Migrator().HasIndex(&model.Assignment{}, "uk_assignment_publish_request") {
		if err := db.Migrator().CreateIndex(&model.Assignment{}, "PublishRequestID"); err != nil {
			return err
		}
	}
	return nil
}

func migrateInterviewResultNotifications(db *gorm.DB) error {
	if err := db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
		&model.InterviewResultRevision{},
		&model.InterviewResultNotification{},
	); err != nil {
		return err
	}

	// Results saved before notification tracking was introduced cannot safely
	// be assumed delivered or undelivered. Record them as unknown and require
	// an explicit operator check before any resend.
	var registrations []model.Registration
	if err := db.Preload("User").Preload("Form").Preload("PreferredGroup").
		Where("interviewed_at IS NOT NULL AND (recruitment_status = ? OR (recruitment_status = ? AND rejected_stage = ?))",
			model.RecruitmentStatusAdmitted, model.RecruitmentStatusRejected, model.RecruitmentRejectedStageInterview).
		Find(&registrations).Error; err != nil {
		return err
	}
	for _, registration := range registrations {
		var count int64
		if err := db.Model(&model.InterviewResultRevision{}).
			Where("registration_id = ?", registration.ID).Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			continue
		}
		createdAt := registration.UpdatedAt.UTC()
		if registration.InterviewedAt != nil && !registration.InterviewedAt.IsZero() {
			createdAt = registration.InterviewedAt.UTC()
		}
		revision := model.InterviewResultRevision{
			RegistrationID: registration.ID,
			Revision:       1,
			ResultStatus:   registration.RecruitmentStatus,
			ActorID:        registration.InterviewerID,
			Reason:         migrationStringPtr("迁移前已有面试结果；历史邮件状态未知，补发前需核对邮件服务商记录。"),
			CreatedAt:      createdAt,
		}
		if err := db.Create(&revision).Error; err != nil {
			return err
		}
		recipient := ""
		if registration.ContactEmail != nil && *registration.ContactEmail != "" {
			recipient = *registration.ContactEmail
		} else {
			recipient = registration.User.Email
		}
		notification := model.InterviewResultNotification{
			RegistrationID: registration.ID,
			RevisionID:     revision.ID,
			Status:         model.InterviewNotificationLegacyUnknown,
			Recipient:      recipient,
			Subject:        "历史面试结果通知待核对",
			Body:           "本结果在邮件状态跟踪上线前登记。请先核对邮件服务商记录，再决定是否补发。",
			CreatedAt:      createdAt,
			UpdatedAt:      createdAt,
		}
		if err := db.Create(&notification).Error; err != nil {
			return err
		}
	}
	return nil
}

func migrateInterviewSessionFormAssociation(db *gorm.DB) error {
	if err := db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.InterviewSession{}); err != nil {
		return err
	}
	// Preserve historical sessions as unassigned when their registration
	// history spans forms or no registration refers to them. Only an unambiguous
	// one-form relationship is safe to carry forward.
	return db.Exec(`
		UPDATE interview_sessions AS sessions
		JOIN (
			SELECT interview_session_id, MIN(form_id) AS form_id
			FROM registrations
			WHERE interview_session_id IS NOT NULL
			GROUP BY interview_session_id
			HAVING COUNT(DISTINCT form_id) = 1
		) AS linked ON linked.interview_session_id = sessions.id
		SET sessions.form_id = linked.form_id
		WHERE sessions.form_id IS NULL
	`).Error
}

func migrateInterviewScheduling(db *gorm.DB) error {
	if err := db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(
		&model.InterviewSession{},
		&model.Registration{},
	); err != nil {
		return err
	}
	return db.Model(&model.Registration{}).
		Where("interview_attendance IS NULL OR interview_attendance = ?", "").
		Updates(interviewSchedulingBackfillUpdates()).Error
}

func interviewSchedulingBackfillUpdates() map[string]any {
	return map[string]any{
		"interview_attendance": model.InterviewAttendancePending,
		"interview_session_id": nil,
	}
}

type recruitmentBackfill struct {
	PreferredGroupID *uint64
	Status           string
	RejectedStage    *string
	ScreenedBy       *uint64
	ScreenedAt       *time.Time
	ScreeningRemark  *string
	InterviewerID    *uint64
	InterviewedAt    *time.Time
	InterviewRemark  *string
}

func migrateRecruitmentWorkflow(db *gorm.DB) error {
	if err := db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.Registration{}); err != nil {
		return err
	}

	var registrations []model.Registration
	// Only legacy rows without a canonical preferred group need backfilling.
	// This also makes the migration safe to resume after a partial failure:
	// rows already migrated, plus records created by the new workflow, are left intact.
	if err := db.Where("preferred_group_id IS NULL").Preload("Interviews").Find(&registrations).Error; err != nil {
		return err
	}
	for index := range registrations {
		backfill := buildRecruitmentBackfill(&registrations[index])
		updates := map[string]any{
			"preferred_group_id": backfill.PreferredGroupID,
			"recruitment_status": backfill.Status,
			"rejected_stage":     backfill.RejectedStage,
			"screened_by":        backfill.ScreenedBy,
			"screened_at":        backfill.ScreenedAt,
			"screening_remark":   backfill.ScreeningRemark,
			"interviewer_id":     backfill.InterviewerID,
			"interviewed_at":     backfill.InterviewedAt,
			"interview_remark":   backfill.InterviewRemark,
		}
		if err := db.Model(&model.Registration{}).Where("id = ?", registrations[index].ID).Updates(updates).Error; err != nil {
			return err
		}
	}
	return nil
}

func buildRecruitmentBackfill(registration *model.Registration) recruitmentBackfill {
	if registration == nil {
		return recruitmentBackfill{Status: model.RecruitmentStatusPendingScreening}
	}

	preferredGroupID := registration.Group1ID
	canonicalInterviewGroupID := registration.Group1ID
	if registration.FinalStatus == model.RegistrationFinalStatusAdmitted && registration.FinalGroupID != nil {
		// A historical admission is authoritative. Production currently has no
		// second-choice admissions, but keep the migration lossless if another
		// environment contains one.
		preferredGroupID = registration.FinalGroupID
		canonicalInterviewGroupID = registration.FinalGroupID
	}

	var primaryInterview *model.RegistrationInterview
	if canonicalInterviewGroupID != nil {
		for index := range registration.Interviews {
			if registration.Interviews[index].GroupID == *canonicalInterviewGroupID {
				primaryInterview = &registration.Interviews[index]
				break
			}
		}
	}

	status := model.RecruitmentStatusPendingScreening
	var rejectedStage *string
	switch {
	case registration.Status == model.RegistrationStatusCancelled || registration.Group1Status == model.RegistrationStatusCancelled:
		status = model.RecruitmentStatusWithdrawn
	case registration.FinalStatus == model.RegistrationFinalStatusAdmitted:
		status = model.RecruitmentStatusAdmitted
	case registration.FinalStatus == model.RegistrationFinalStatusRejected:
		status = model.RecruitmentStatusRejected
		stage := model.RecruitmentRejectedStageScreening
		if primaryInterview != nil {
			stage = model.RecruitmentRejectedStageInterview
		}
		rejectedStage = migrationStringPtr(stage)
	case primaryInterview != nil:
		switch primaryInterview.Status {
		case model.RegistrationInterviewPassed:
			// Legacy interview success was not itself the authoritative final
			// admission signal. Only final_status=admitted may become admitted
			// during backfill; otherwise keep the candidate actionable rather
			// than guessing a final result.
			status = model.RecruitmentStatusPendingInterview
		case model.RegistrationInterviewFailed:
			status = model.RecruitmentStatusRejected
			rejectedStage = migrationStringPtr(model.RecruitmentRejectedStageInterview)
		default:
			status = model.RecruitmentStatusPendingInterview
		}
	case registration.Group1Status == model.RegistrationStatusApproved:
		status = model.RecruitmentStatusPendingInterview
	case registration.Group1Status == model.RegistrationStatusRejected:
		status = model.RecruitmentStatusRejected
		rejectedStage = migrationStringPtr(model.RecruitmentRejectedStageScreening)
	case registration.Group1Status == model.RegistrationStatusCancelled:
		status = model.RecruitmentStatusWithdrawn
	}

	result := recruitmentBackfill{
		PreferredGroupID: preferredGroupID,
		Status:           status,
		RejectedStage:    rejectedStage,
		ScreenedBy:       registration.ReviewerID1,
		ScreenedAt:       registration.ReviewedAt1,
		ScreeningRemark:  registration.ReviewRemark1,
	}
	if primaryInterview != nil {
		result.InterviewerID = primaryInterview.InterviewerID
		result.InterviewedAt = primaryInterview.InterviewedAt
		result.InterviewRemark = primaryInterview.Remark
	}
	return result
}

func migrationStringPtr(value string) *string {
	return &value
}

// migrateAdminScopes is the historical v6 schema/identity normalization. The
// legacy scope columns remain for compatibility, but organization identities
// must never change a user's system role or delete their group membership.
func migrateAdminScopes(db *gorm.DB) error {
	if err := db.Set("gorm:table_options", "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4").AutoMigrate(&model.User{}, &model.UserGroupMember{}); err != nil {
		return err
	}
	// Before this migration, role=1 meant leader. Keep that identity when the
	// current enum reserves 1 for the retired group-admin value and 2 for leader.
	if err := db.Model(&model.UserGroupMember{}).Where("role = ?", 1).Update("role", 2).Error; err != nil {
		return err
	}
	return nil
}

// RunMigrations applies every unapplied migration in order. Each version has
// its own transaction and is recorded only after its schema change succeeds.
func RunMigrations(ctx context.Context, db *gorm.DB, appEnv string) error {
	if db == nil {
		return fmt.Errorf("database is nil")
	}
	if err := db.WithContext(ctx).Exec(`CREATE TABLE IF NOT EXISTS schema_migrations (version BIGINT UNSIGNED PRIMARY KEY, applied_at DATETIME NOT NULL) ENGINE=InnoDB`).Error; err != nil {
		return fmt.Errorf("create schema_migrations: %w", err)
	}

	for _, item := range migrationRegistry(appEnv) {
		var count int64
		if err := db.WithContext(ctx).Table("schema_migrations").Where("version = ?", item.version).Count(&count).Error; err != nil {
			return fmt.Errorf("check migration %d: %w", item.version, err)
		}
		if count > 0 {
			continue
		}
		if err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			if err := item.apply(tx); err != nil {
				return err
			}
			return tx.Table("schema_migrations").Create(map[string]any{
				"version": item.version, "applied_at": time.Now(),
			}).Error
		}); err != nil {
			return fmt.Errorf("apply migration %d: %w", item.version, err)
		}
	}

	if err := seedDevelopmentMockData(db.WithContext(ctx), appEnv); err != nil {
		return fmt.Errorf("seed development data: %w", err)
	}
	if err := seedAcceptanceTestData(db.WithContext(ctx), appEnv); err != nil {
		return fmt.Errorf("seed acceptance test data: %w", err)
	}
	return nil
}
