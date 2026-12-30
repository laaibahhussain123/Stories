import { DictionaryClient } from "@/components/DictionaryClient";

export default function DictionaryPage() {
  return (
    <>
      <h1>My Dictionary</h1>
      <p className="muted">Words you saved from the stories. They stay on this device.</p>
      <DictionaryClient />
    </>
  );
}
