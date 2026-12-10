package model

import "time"

type CampusCompetition struct {
	ID               uint64    `json:"id" gorm:"type:bigint unsigned;primaryKey;autoIncrement"`
	Name             string    `json:"name" gorm:"size:200;not null"`
	Season           string    `json:"season" gorm:"size:80;not null"`
	RegistrationOpen bool      `json:"registrationOpen" gorm:"not null;default:false"`
	CreatedAt        time.Time `json:"createdAt" gorm:"type:datetime(6);not null"`
	UpdatedAt        time.Time `json:"updatedAt" gorm:"type:datetime(6);not null"`
}

type CampusCompetitionTeam struct {
	ID            uint64            `json:"id" gorm:"type:bigint unsigned;primaryKey;autoIncrement;uniqueIndex:uk_campus_team_event,priority:1"`
	CompetitionID uint64            `json:"competitionId" gorm:"type:bigint unsigned;not null;index;uniqueIndex:uk_campus_team_event,priority:2"`
	CaptainID     uint64            `json:"-" gorm:"type:bigint unsigned;not null;index"`
	Name          string            `json:"name" gorm:"size:100;not null"`
	BadgeURL      string            `json:"badgeUrl" gorm:"size:500;not null;default:''"`
	Slogan        string            `json:"slogan" gorm:"size:300;not null;default:''"`
	CreatedAt     time.Time         `json:"createdAt" gorm:"type:datetime(6);not null"`
	UpdatedAt     time.Time         `json:"updatedAt" gorm:"type:datetime(6);not null"`
	Competition   CampusCompetition `json:"-" gorm:"foreignKey:CompetitionID;constraint:OnDelete:RESTRICT"`
	Captain       User              `json:"-" gorm:"foreignKey:CaptainID;constraint:OnDelete:RESTRICT"`
}

type CampusCompetitionMember struct {
	CompetitionID uint64                `json:"-" gorm:"type:bigint unsigned;primaryKey;autoIncrement:false"`
	UserID        uint64                `json:"-" gorm:"type:bigint unsigned;primaryKey;autoIncrement:false"`
	TeamID        uint64                `json:"-" gorm:"type:bigint unsigned;not null;index:idx_campus_member_team,priority:1"`
	Position      string                `json:"position" gorm:"size:20;not null"`
	Team          CampusCompetitionTeam `json:"-" gorm:"foreignKey:TeamID,CompetitionID;references:ID,CompetitionID;constraint:OnDelete:RESTRICT"`
	User          User                  `json:"-" gorm:"foreignKey:UserID;constraint:OnDelete:RESTRICT"`
}
