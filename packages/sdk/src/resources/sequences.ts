import type { RootMail } from "../client";
import type { Enrollment, ListResponse, PageParams, Sequence, SequenceAnalytics } from "../types";

export interface SequenceParams {
  name: string;
  status?: "active" | "paused";
  trigger?: Record<string, unknown>;
  steps?: Record<string, unknown>[];
}

export class Sequences {
  constructor(private readonly client: RootMail) {}

  list(params: PageParams = {}): Promise<ListResponse<Sequence>> {
    return this.client.request({ method: "GET", path: "/v1/sequences", query: { ...params } });
  }

  get(id: string): Promise<Sequence> {
    return this.client.request({ method: "GET", path: `/v1/sequences/${id}` });
  }

  /** The sequence's engagement funnel plus per-step drop-off. */
  analytics(id: string): Promise<SequenceAnalytics> {
    return this.client.request({ method: "GET", path: `/v1/sequences/${id}/analytics` });
  }

  create(params: SequenceParams): Promise<Sequence> {
    return this.client.request({ method: "POST", path: "/v1/sequences", body: params });
  }

  update(id: string, params: Partial<SequenceParams>): Promise<Sequence> {
    return this.client.request({ method: "PATCH", path: `/v1/sequences/${id}`, body: params });
  }

  delete(id: string): Promise<{ deleted: boolean }> {
    return this.client.request({ method: "DELETE", path: `/v1/sequences/${id}` });
  }

  enroll(id: string, email: string): Promise<Enrollment> {
    return this.client.request({ method: "POST", path: `/v1/sequences/${id}/enroll`, body: { email } });
  }

  enrollments(id: string, params: PageParams = {}): Promise<ListResponse<Enrollment>> {
    return this.client.request({ method: "GET", path: `/v1/sequences/${id}/enrollments`, query: { ...params } });
  }

  /** Remove a contact from a sequence (stops further steps). */
  cancelEnrollment(id: string, enrollmentId: string): Promise<Enrollment> {
    return this.client.request({
      method: "POST",
      path: `/v1/sequences/${id}/enrollments/${enrollmentId}/cancel`,
    });
  }
}
