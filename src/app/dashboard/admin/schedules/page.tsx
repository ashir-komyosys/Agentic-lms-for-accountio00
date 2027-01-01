import { redirect } from "next/navigation";

export default function AdminSchedulesRedirectPage() {
  redirect("/dashboard/admin/attendance?tab=timetable");
}
