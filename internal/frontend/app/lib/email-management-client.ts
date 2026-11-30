import { apiRequest } from "~/lib/api-client";
import type { EmailNotificationTemplates, EmailTemplateVariable } from "~/lib/email-templates";

export interface EmailManagementConfig {
  from: string;
  configured: boolean;
  notificationTemplates: EmailNotificationTemplates;
  availableVariables: EmailTemplateVariable[];
}

export async function getEmailManagementConfig(): Promise<EmailManagementConfig> {
  return apiRequest<EmailManagementConfig>("/api/admin/system-config/email");
}

export async function saveEmailNotificationTemplates(templates: EmailNotificationTemplates): Promise<EmailManagementConfig> {
  return apiRequest<EmailManagementConfig>("/api/admin/system-config/email/templates", {
    method: "PUT",
    body: { templates },
  });
}

export async function testEmailSystemConfig(input: { to: string }): Promise<void> {
  await apiRequest("/api/admin/system-config/email/test", {
    method: "POST",
    body: input,
  });
}

export interface CustomEmailRecipient {
  userId: number;
  name: string;
  email: string;
  studentId: string;
}

export interface CustomRecipientPreview {
  recipients: CustomEmailRecipient[];
  issues: Array<{ value: string; message: string; candidates?: CustomEmailRecipient[] }>;
}

export interface CustomEmailResult {
  email: string;
  name: string;
  subject: string;
  accepted: boolean;
  receipt?: string;
  error?: string;
  recorded: boolean;
  requestId: string;
  createdAt: string;
}

const customEmailPath = "/api/admin/system-config/email/custom";

export function resolveCustomEmailRecipients(mode: "email" | "student" | "group", values: string[]) {
  return apiRequest<CustomRecipientPreview>(customEmailPath + "/recipients", { method: "POST", body: { mode, values } });
}

export function sendCustomEmail(input: { recipient: CustomEmailRecipient; subject: string; body: string; image?: string; requestId: string }) {
  return apiRequest<CustomEmailResult>(customEmailPath + "/send", { method: "POST", body: input });
}

export function listCustomEmailHistory() {
  return apiRequest<CustomEmailResult[]>(customEmailPath + "/history", { cache: "no-store" });
}
