import { getPublishedView } from "@/lib/published";
import { ReminderCard } from "@/components/ReminderCard";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const view = getPublishedView();
  // The calendar fallback starts today, or on launch day if the app has not launched yet.
  const calendarStart = view.state.today > view.launchDate ? view.state.today : view.launchDate;
  return (
    <>
      <h1>Settings</h1>
      <ReminderCard calendarStart={calendarStart} />
      <section className="card">
        <h2>Your data</h2>
        <p className="muted">
          Your progress and saved words stay on this device. Recordings are never saved: they exist only while you are on the question, and the
          microphone is off when you press Stop or leave.
        </p>
      </section>
    </>
  );
}
