import { redirect } from "next/navigation";
import { getStaffContext } from "@/lib/auth/staff";

export default async function Home() {
  redirect((await getStaffContext()) ? "/dashboard" : "/login");
}
