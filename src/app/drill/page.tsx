import { redirect } from "next/navigation";

/** Sessions start from the settings form; old /drill?… links land there. */
export default function DrillIndex() {
  redirect("/");
}
