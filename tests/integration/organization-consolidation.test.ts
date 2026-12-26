import { describe, expect, it } from "vitest";
import { ORG_NAV, ORG_ROUTE_GROUPS } from "@/components/layout/RoleNav";

describe("Organization Coordinator V2 consolidation", () => {
  it("exposes exactly 5 primary sidebar navigation destinations", () => {
    const items = ORG_NAV.flatMap((group) => group.items);
    expect(items).toHaveLength(5);
    expect(items.map((item) => item.label)).toEqual([
      "Dashboard",
      "Students & Approvals",
      "Academic Progress",
      "Reports & Certificates",
      "Settings & Support",
    ]);
    expect(items.map((item) => item.href)).toEqual([
      "/dashboard/organization",
      "/dashboard/organization/students",
      "/dashboard/organization/academics",
      "/dashboard/organization/reports",
      "/dashboard/organization/settings",
    ]);
  });

  it("maps legacy organization routes to their consolidated parent workspace", () => {
    expect(ORG_ROUTE_GROUPS["/dashboard/admin/action-center"]).toBe("/dashboard/organization/students");
    expect(ORG_ROUTE_GROUPS["/dashboard/organization/attendance"]).toBe("/dashboard/organization/academics");
    expect(ORG_ROUTE_GROUPS["/dashboard/organization/schedules"]).toBe("/dashboard/organization/academics");
    expect(ORG_ROUTE_GROUPS["/dashboard/organization/resources"]).toBe("/dashboard/organization/academics");
    expect(ORG_ROUTE_GROUPS["/dashboard/organization/certificates"]).toBe("/dashboard/organization/reports");
    expect(ORG_ROUTE_GROUPS["/dashboard/organization/support"]).toBe("/dashboard/organization/settings");
  });
});
