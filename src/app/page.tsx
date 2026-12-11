import { redirect } from "next/navigation";

// Funnld is the pipeline: the home page goes straight to the board.
export default function Home() {
  redirect("/pipeline");
}
