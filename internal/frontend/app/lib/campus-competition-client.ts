import { apiRequest } from "~/lib/api-client";

export const campusPositions = [
  ["mechanical", "机械"],
  ["electrical", "电控"],
  ["vision", "视觉"],
  ["ai", "AI"],
] as const;
export type CampusPosition = typeof campusPositions[number][0];

export interface CampusEvent {
  id: number;
  name: string;
  season: string;
  registrationOpen: boolean;
}

export interface CampusMember {
  userId: number;
  name: string;
  position: CampusPosition;
}

export interface CampusTeam {
  id: number;
  name: string;
  badgeUrl: string;
  slogan: string;
  counts: Partial<Record<CampusPosition, number>>;
  total: number;
  captainId?: number;
  members?: CampusMember[];
}

export interface CampusTeams {
  viewerId?: number;
  myTeamId?: number;
  isCaptain: boolean;
  teams: CampusTeam[];
}

export interface CampusTeamInput {
  name: string;
  badgeUrl: string;
  slogan: string;
  captainId: number;
  members: { userId: number; position: CampusPosition | "" }[];
  consent: boolean;
}

export function campusAPI(admin = false) {
  return admin ? "/api/admin/campus-competition/events" : "/api/campus-competition/events";
}

export const campusClient = {
  events: (admin: boolean, signal?: AbortSignal) => apiRequest<CampusEvent[]>(campusAPI(admin), { signal }),
  teams: (id: number, admin: boolean, signal?: AbortSignal) => apiRequest<CampusTeams>(`${campusAPI(admin)}/${id}/teams`, { signal }),
  members: (id: number, query: string, admin: boolean, signal?: AbortSignal) =>
    apiRequest<Pick<CampusMember, "userId" | "name">[]>(`${campusAPI(admin)}/${id}/members?q=${encodeURIComponent(query)}`, { signal }),
  saveEvent: (id: number | undefined, body: Omit<CampusEvent, "id">, signal?: AbortSignal) =>
    apiRequest<CampusEvent>(`${campusAPI(true)}${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", body, signal }),
  uploadBadge: (id: number, file: File, admin: boolean, signal?: AbortSignal) => {
    const body = new FormData();
    body.set("badge", file);
    return apiRequest<{ badgeUrl: string }>(`${campusAPI(admin)}/${id}/badge`, { method: "POST", body, signal });
  },
  saveTeam: (eventId: number, teamId: number | undefined, body: CampusTeamInput, admin: boolean, signal?: AbortSignal) =>
    apiRequest<{ id: number }>(`${campusAPI(admin)}/${eventId}/teams${teamId ? `/${teamId}` : ""}`, { method: teamId ? "PUT" : "POST", body, signal }),
  cancelTeam: (eventId: number, teamId: number, signal?: AbortSignal) =>
    apiRequest<null>(`${campusAPI(true)}/${eventId}/teams/${teamId}`, { method: "DELETE", signal }),
};

export const campusError = (error: unknown) => error instanceof Error ? error.message : "操作失败，请稍后重试";
