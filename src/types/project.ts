import type { TechDetails } from "@/lib/techDetails";
import type { Impact } from "@/lib/impact";

export type ProjectStatus = "Live" | "Maintenance" | "Deprecated";

export interface Project {
  id: string;
  name: string;
  description: string;
  liveUrl: string;
  repoUrl: string;
  techStack: string[];
  deploymentDate: string;
  status: ProjectStatus;
  thumbnail: string | null;
  notes: string;
  notesLocked?: boolean;
  features: string[];
  securityMeasures: string[];
  securityNotes: string;
  techDetails: TechDetails;
  impact: Impact;
  pinned?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type ProjectFormData = Omit<Project, "id" | "createdAt">;
