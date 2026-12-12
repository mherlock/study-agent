import Admin from "@/components/Admin";
import EditCourse from "@/components/AdminEdit";

// The course id is read in the browser (useParams), so the page itself stays static.
export default function EditCoursePage() {
  return <Admin><EditCourse /></Admin>;
}
